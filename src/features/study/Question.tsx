import type { Question } from '../../data/content-schema';
import { normalize } from '../../domain/grading/grade';

/** What goes into the blank while answering: typed in place, or built from cards. */
export type Entry =
  | {
      kind: 'typing';
      value: string;
      readOnly: boolean;
      appKeyboard: boolean;
      onChange: (value: string) => void;
      onEnter: () => void;
      /** Default true. The video lesson opens the keyboard only when the learner taps the blank (D-063). */
      autoFocus?: boolean;
      onFocus?: () => void;
    }
  | { kind: 'cards'; value: string };

export function Sentence({ question, blank, peek, entry }: { question: Pick<Question, 'koreanText'>; blank: string; peek?: boolean; entry?: Entry }) {
  const [before, after] = question.koreanText.split('{{blank}}');
  const value = entry?.value ?? '';
  return (
    <p lang="ko" className="font-serif text-2xl leading-[2.1] font-medium whitespace-pre-line">
      {before}
      {/* The hint and the answer share one cell, so the blank is as wide as the longer of the two. */}
      <span data-testid="blank" className={`blank *:[grid-area:1/1] ${peek ? 'text-slate-400!' : ''}`}>
        {/* pointer-events-none: the translucent hint is painted above the input; a tap must reach the input. */}
        <span className={`pointer-events-none ${value ? 'invisible' : entry ? 'opacity-60' : ''}`}>
          {/* A hidden syllable is drawn as an underline (D-036). */}
          {[...blank].map((c, i) => (c === '○' ? <span key={i} className="slot">○</span> : c))}
        </span>
        {entry?.kind === 'cards' && (
          <output aria-label="Your answer" className="text-slate-900">
            {value}
          </output>
        )}
        {entry?.kind === 'typing' && (
          <>
            {/* Sizes the cell to the typed text without adding to the blank's text. */}
            <span aria-hidden="true" data-value={value} className="invisible whitespace-pre after:content-[attr(data-value)]" />
            <input
              autoFocus={entry.autoFocus ?? true}
              onFocus={entry.onFocus}
              readOnly={entry.readOnly}
              lang="ko"
              aria-label="Your answer in Korean"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              inputMode={entry.appKeyboard ? 'none' : 'text'}
              className="w-0 min-w-full bg-transparent text-center text-slate-900 outline-none"
              value={value}
              onChange={(e) => entry.onChange(e.target.value)}
              onKeyDown={(e) => {
                // Enter that only finishes an IME composition must not submit (229 covers older engines).
                if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229) return;
                e.preventDefault();
                // A held key's auto-repeat is not a new try, as on Continue.
                if (!e.repeat) entry.onEnter();
              }}
            />
          </>
        )}
      </span>
      {after}
    </p>
  );
}

export function Translation({ question, highlight }: { question: Pick<Question, 'englishText' | 'targetHighlight'>; highlight: boolean }) {
  const target = highlight ? question.targetHighlight : undefined;
  const at = target ? question.englishText.indexOf(target) : -1;
  return (
    <p className="text-[17px] font-medium whitespace-pre-line text-slate-600">
      {at < 0 || !target ? (
        question.englishText
      ) : (
        <>
          {question.englishText.slice(0, at)}
          <mark className="bg-transparent font-bold text-[#14804d]">{target}</mark>
          {question.englishText.slice(at + target.length)}
        </>
      )}
    </p>
  );
}

export const emptyBlank = (answer: string, showCount: boolean) =>
  showCount ? '○'.repeat(normalize(answer).length) : '    ';
