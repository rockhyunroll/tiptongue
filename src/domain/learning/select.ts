import type { Vocabulary } from '../../data/content-schema';
import type { Level, Session, UserSettings } from '../../data/types';
import { FREE_DAILY_WORDS } from './usage';

const LEVELS: Level[] = ['beginner', 'intermediate', 'advanced'];
// shortcut: hardcoded demo opening, remove after the 2026-12-10 presentation.
const DEMO_FIRST = ['meokda', 'saram', 'jip', 'gada', 'ikda'];

export interface SelectInput {
  type: Session['type'];
  wanted: number;
  vocabulary: Vocabulary[];
  /** wordId -> when it was last studied, for words completed at least once. */
  learned: ReadonlyMap<string, number>;
  /** Words with an FSRS card: due on the selection date or earlier, and how likely they are recalled now. */
  cards: ReadonlyMap<string, { due: boolean; recall: number }>;
  /** Words answered at least once (In progress while not completed). */
  seen: ReadonlySet<string>;
  /** Words held by unfinished sessions or already completed today. */
  excluded: ReadonlySet<string>;
  level: Level;
  plan: UserSettings['plan'];
  counted: string[];
  /** New words come only from this course (absent: the basic course). Reviews come from every course. */
  course?: Vocabulary['course'];
}

/**
 * Order (docs/11 6.3): due reviews (least likely recalled first) → learned words without a card
 * (longest unseen first) → In progress → New. Extra study may add words not yet due; those keep their
 * schedule (history only). The goal is never raised for reviews: `wanted` bounds every list.
 */
export function selectWords(input: SelectInput): string[] {
  const { type, wanted, vocabulary, learned, cards, seen, excluded, level, plan, counted, course } = input;
  const open = vocabulary.filter((v) => !excluded.has(v.wordId));
  const due = open
    .filter((v) => cards.get(v.wordId)?.due)
    .sort((a, b) => cards.get(a.wordId)!.recall - cards.get(b.wordId)!.recall);
  const byLastSeen = (list: Vocabulary[]) => list.sort((a, b) => learned.get(a.wordId)! - learned.get(b.wordId)!);
  const cardless = byLastSeen(open.filter((v) => learned.has(v.wordId) && !cards.has(v.wordId)));
  const early = byLastSeen(open.filter((v) => learned.has(v.wordId) && cards.has(v.wordId) && !cards.get(v.wordId)!.due));
  // Not yet completed, chosen level first, then lower levels; higher levels are not introduced.
  // Another course's words are never new here (D-059); a course lesson takes its own words whatever the level.
  const isNew = (v: Vocabulary) => v.course === course && !learned.has(v.wordId) && !cards.get(v.wordId)?.due;
  const unlearned = course
    ? open.filter(isNew)
    : LEVELS.slice(0, LEVELS.indexOf(level) + 1)
        .reverse()
        .flatMap((l) => open.filter((v) => v.level === l && isNew(v)));
  const inProgress = unlearned.filter((v) => seen.has(v.wordId));
  // Every level opens with the same five for the class demo.
  // Skipped unless all five exist, so the small test sample keeps its own order.
  const demo = DEMO_FIRST.every((id) => vocabulary.some((v) => v.wordId === id)) ? DEMO_FIRST : [];
  const rank = (v: Vocabulary) => demo.indexOf(v.wordId) + 1 || demo.length + 1;
  const fresh = unlearned.filter((v) => !seen.has(v.wordId)).sort((a, b) => rank(a) - rank(b));
  const ordered =
    type === 'daily' || type === 'fanLesson' || type === 'mzLesson' || type === 'videoLesson'
      ? [...due, ...cardless, ...inProgress, ...fresh]
      : type === 'extraReview'
        ? [...due, ...cardless, ...early]
        : [...due, ...cardless, ...inProgress, ...fresh, ...early];

  let quota = plan === 'free' ? FREE_DAILY_WORDS - counted.length : Infinity;
  const picked: string[] = [];
  for (const { wordId } of ordered) {
    if (picked.length >= wanted) break;
    if (!counted.includes(wordId)) {
      if (quota <= 0) continue;
      quota--;
    }
    picked.push(wordId);
  }
  return picked;
}
