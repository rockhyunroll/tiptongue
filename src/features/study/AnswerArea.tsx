import { Button } from '../../components/ui';
import type { Question } from '../../data/content-schema';
import type { Draft } from '../../data/study';
import type { ItemState, Level } from '../../data/types';
import { autoSubmitLength, cardsAfterRemoval, tiles, wordChoices } from '../../domain/learning/cards';
import { assemble, toJamo } from '../../domain/input/hangul';
import { Keyboard } from './Keyboard';

interface Props {
  item: ItemState;
  question: Question;
  level: Level;
  seed: string;
  showSyllableCount: boolean;
  useAppKeyboard: boolean;
  busy: boolean;
  onDraft: (patch: Draft) => void;
  onSubmit: (answer: string) => void;
  onToggleKeyboard: () => void;
}

export function cardText(item: ItemState, question: Question, level: Level, seed: string): string {
  if (item.inputMode === 'typing' || item.inputMode === 'wordCard') return item.input;
  const cards = tiles(question, item.inputMode, level, seed);
  const picked = item.tiles.map((i) => cards[i]!.text);
  return item.inputMode === 'jamoCard' ? assemble(picked) : picked.join('');
}

function shownChoices(item: ItemState, question: Question, level: Level, seed: string): string[] {
  return item.hints.includes('removeCards')
    ? cardsAfterRemoval(question, 'wordCard', level, seed)
    : wordChoices(question, seed);
}

/** The cards the current input method is showing. */
export function onScreen(item: ItemState, question: Question, level: Level, seed: string): string[] {
  if (item.inputMode === 'typing') return [];
  if (item.inputMode === 'wordCard') return shownChoices(item, question, level, seed);
  const removed = item.hints.includes('removeCards');
  return tiles(question, item.inputMode, level, seed)
    .filter((card) => !(removed && card.extra))
    .map((card) => card.text);
}

export function AnswerArea(props: Props) {
  const { item, question, level, seed, busy } = props;
  const removed = item.hints.includes('removeCards');

  if (item.inputMode === 'wordCard') {
    const tried = item.attempts.attempts.map((a) => a.answer);
    return (
      <div className="grid grid-cols-2 gap-3">
        {shownChoices(item, question, level, seed).map((choice) => (
          <Button key={choice} className="tile" disabled={busy || tried.includes(choice)} onClick={() => props.onSubmit(choice)}>
            {choice}
          </Button>
        ))}
      </div>
    );
  }

  const text = cardText(item, question, level, seed);
  const check = (
    <Button primary className="w-full" disabled={busy || !text.trim()} onClick={() => props.onSubmit(text)}>
      Check
    </Button>
  );

  if (item.inputMode === 'typing') {
    const type = (input: string) => props.onDraft({ input });
    return (
      <div className="space-y-2">
        <input
          autoFocus
          readOnly={busy}
          lang="ko"
          aria-label="Your answer in Korean"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          inputMode={props.useAppKeyboard ? 'none' : 'text'}
          className="w-full rounded-2xl border border-slate-300 bg-white p-3 font-serif text-xl"
          value={item.input}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            // Enter that only finishes an IME composition must not submit (229 covers older engines).
            if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229) return;
            e.preventDefault();
            // A held key's auto-repeat is not a new try, as on Continue.
            if (!e.repeat && !busy && item.input.trim()) props.onSubmit(item.input);
          }}
        />
        {check}
        <Button className="w-full text-sm" onClick={props.onToggleKeyboard}>
          {props.useAppKeyboard ? 'Use device keyboard' : 'Use on-screen Korean keyboard'}
        </Button>
        {props.useAppKeyboard && (
          <Keyboard
            onKey={(jamo) => type(assemble([...toJamo(item.input), jamo]))}
            onDelete={() => type(assemble(toJamo(item.input).slice(0, -1)))}
          />
        )}
      </div>
    );
  }

  const cards = tiles(question, item.inputMode, level, seed);
  const auto = autoSubmitLength(question, item.inputMode, props.showSyllableCount);
  const pick = (index: number) => {
    const next = [...item.tiles, index];
    if (next.length === auto) props.onSubmit(cardText({ ...item, tiles: next }, question, level, seed));
    else props.onDraft({ tiles: next });
  };
  return (
    <div className="space-y-2">
      <output aria-label="Your answer" className="block min-h-14 rounded-2xl border border-slate-300 bg-white p-3 text-center font-serif text-xl font-bold">
        {text}
      </output>
      <div className="flex flex-wrap justify-center gap-2">
        {cards.map((card, i) =>
          removed && card.extra ? null : (
            <Button
              key={i}
              data-testid="tile"
              className="tile min-h-14! min-w-14"
              disabled={busy || item.tiles.includes(i) || (auto !== null && item.tiles.length >= auto)}
              onClick={() => pick(i)}
            >
              {card.text}
            </Button>
          ),
        )}
      </div>
      <Button className="w-full" disabled={!item.tiles.length} onClick={() => props.onDraft({ tiles: item.tiles.slice(0, -1) })}>
        Delete last
      </Button>
      {auto === null && check}
    </div>
  );
}
