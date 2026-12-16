import { otherWords } from '../domain/content/validate';
import { grade, normalize } from '../domain/grading/grade';
import { createScheduler, dueDate, eligibility, FSRS_CONFIG, FSRS_MODEL, recall, type Scheduler } from '../domain/learning/fsrs';
import { ambiguousSlip, decide, exposure, settledBy } from '../domain/learning/rating';
import { selectWords } from '../domain/learning/select';
import { advance, answerItem, openItem } from '../domain/learning/session';
import { chargeWord, claimRewards, emptyUsage, FREE_DAILY_WORDS, localDate, markCompleted } from '../domain/learning/usage';
import type { Content } from './content';
import type { KorvocaDb } from './db';
import { awardBadges, badgeTables } from './growth';
import { createRepository, StaleSessionError } from './repository';
import type { DailyUsage, HintKind, InputMode, ItemState, Level, Session, UserSettings, WordState } from './types';

export const defaultSettings = (): UserSettings => ({
  id: 'me',
  userId: crypto.randomUUID(),
  onboardingDone: false,
  level: 'beginner',
  dailyGoal: FREE_DAILY_WORDS,
  inputMode: 'wordCard',
  highlightTarget: true,
  showSyllableCount: true,
  showHints: true,
  autoPlayAudio: true,
  speechRate: 1,
  plan: 'free',
  useAppKeyboard: false,
});

export type Draft = Partial<Pick<ItemState, 'input' | 'tiles' | 'hints' | 'inputMode' | 'modesUsed' | 'switches'>>;

export type StartResult = { session: Session } | { reason: 'goalDone' | 'limit' | 'nothing' | 'locked' };

/** Every method that changes progress runs in one transaction: all of it is saved, or none. */
export function createStudy(db: KorvocaDb, content: Content, now: () => Date = () => new Date()) {
  const repo = createRepository(db);
  // Built once (async); inside a transaction only its synchronous review() is called (docs/11 1.3).
  const scheduler = createScheduler();

  const settings = () =>
    db.transaction('rw', db.settings, async () => {
      const stored = await repo.getSettings();
      if (stored) return stored;
      const created = defaultSettings();
      await repo.saveSettings(created);
      return created;
    });

  const usageOf = async (date: string, goal: number) => (await db.dailyUsage.get(date)) ?? emptyUsage(date, goal);

  /** goalSnapshot keeps the goal the day was met with. */
  const meet = (usage: DailyUsage, goal: number) => db.dailyUsage.put({ ...usage, goalMetAt: now().getTime(), goalSnapshot: goal });

  /** Counts finished words toward the start date's goal. */
  async function recordCompleted(date: string, goal: number, wordIds: string[]) {
    const usage = markCompleted(await usageOf(date, goal), wordIds);
    if (!usage.goalMetAt && usage.completedWordIds.length >= goal) await meet(usage, goal);
    else await db.dailyUsage.put(usage);
  }

  /** What selection needs to know about studied words on `date`. Recall only orders due reviews. */
  const pool = (states: WordState[], usages: DailyUsage[], date: string, fsrs?: Scheduler) => ({
    // wordId -> last seen, for words answered cleanly at least once. Others still count as new.
    learned: new Map(states.filter((w) => w.completedAt).map((w) => [w.wordId, w.lastSeenAt])),
    cards: new Map(
      states.flatMap((w) =>
        w.fsrs
          ? [[w.wordId, { due: dueDate(w.fsrs.card) <= date, recall: fsrs ? recall(fsrs, w.fsrs.card, now()) : 0 }] as const]
          : [],
      ),
    ),
    // Shown at least once: answered (a word state) or only presented (charged on some date, D-016 6.3).
    seen: new Set([...states.map((w) => w.wordId), ...usages.flatMap((u) => u.countedWordIds)]),
  });

  /**
   * Shortage rule: with at least one word done and no daily candidate left on that date, the goal is met.
   * The free limit is not a shortage, so candidates are counted without it. `level` is the session's.
   */
  async function meetGoalIfExhausted(date: string, level: Level, goal: number) {
    const usage = await db.dailyUsage.get(date);
    if (!usage || usage.goalMetAt || !usage.completedWordIds.length) return;
    const left = selectWords({
      type: 'daily',
      wanted: 1,
      vocabulary: content.vocabulary,
      ...pool(await db.wordStates.toArray(), await db.dailyUsage.toArray(), date),
      excluded: new Set(usage.completedWordIds),
      level,
      plan: 'paid',
      counted: [],
    });
    if (!left.length) await meet(usage, goal);
  }

  /**
   * The long-term rating of a word's first item in this session (docs/11 2–4, 6). Runs inside the caller's
   * transaction and reads only stored state. Returns the card fields to merge into the word, or null.
   * A later showing of the word in the same session (requeue) finds the rating already there: history only.
   */
  async function judge(fsrs: Scheduler, session: Session, item: ItemState, ended: boolean) {
    const id = `${session.sessionId}:${item.wordId}`;
    if (await db.fsrsReviews.get(id)) return null;
    const answers = (await db.reviewLogs.where('sessionId').equals(session.sessionId).toArray())
      .filter((l) => l.wordId === item.wordId && !l.practice)
      .sort((a, b) => a.at - b.at);
    // No rating means no first rating yet, not a first showing: an answer from before DB v3 in this session
    // (a miss, a slip, an outcome) is never rated by v3, now or when the session ends (docs/11 5.4).
    // Nothing is written, so carried cues stay carried; the next session rates the word as usual.
    if (answers.some((l) => l.dbVersion !== 3 && l.recordVersion !== 3)) return null;
    const q = content.questions.find((x) => x.questionId === item.questionId);
    const level = content.vocabulary.find((v) => v.wordId === item.wordId)?.level;
    // A word removed from the content cannot be rated; the session can still be ended (D-029).
    if (!q || !level) return null;
    const seed = `${session.sessionId}:${item.questionId}`;
    // Hints without a matching log (before DB v3) have no time or method: counted, never guessed.
    const log = item.hintLog?.length === item.hints.length ? item.hintLog : null;
    const views = item.removalViews ?? [];
    const hints = item.hints.map((kind, i) => {
      const h = { kind, at: log?.[i]!.at ?? null, mode: log?.[i]!.mode ?? null };
      // The count setting as it was on screen; unknown is judged without it, never with today's setting.
      const own = exposure(h, q, level, seed, log?.[i]!.syllableCount ?? false);
      const later = own === 'partial' && kind === 'removeCards' ? settledBy(views, q, level, seed) : undefined;
      return { ...h, exposure: later ? ('reveal' as const) : own, revealAt: later ? later.at : h.at };
    });
    const carried = await db.cueCarries
      .where('wordId')
      .equals(item.wordId)
      .filter((c) => c.status === 'carried')
      .toArray();
    // Other real words: other vocabulary and this question's wrong-word cards.
    const others = new Set([...otherWords(item.wordId, content.vocabulary, content.questions), ...q.distractors.map(normalize)]);
    const attempts = item.attempts.attempts;
    const modes = answers[0]?.inputModes ?? item.modesUsed;
    const decision = decide(
      {
        verdicts: attempts.map((a) => a.verdict),
        outcome: item.attempts.outcome,
        ended,
        hints: hints.map((h) => h.exposure),
        modes,
        ambiguous: attempts.some((a) => a.verdict === 'typo' && ambiguousSlip(a.answer, others)),
        carried: carried.length,
      },
      q,
    );
    const t = now().getTime();
    if (decision.kind === 'pending') {
      // Carried even when the word is not due: the schedule stays, the exposure is not forgotten.
      await db.cueCarries.bulkAdd(
        hints
          .filter((h) => h.exposure === 'partial')
          .map((h, i) => ({
            cueId: `${id}:${i}`,
            wordId: item.wordId,
            sessionId: session.sessionId,
            questionId: item.questionId,
            kind: h.kind,
            at: h.at,
            source: 'hint' as const,
            status: 'carried' as const,
            releasedBy: null,
            releasedAt: null,
          })),
      );
      return null;
    }
    if (decision.kind !== 'rate') return null;

    // The time of the recall attempt, not of the save (docs/11 4).
    const revealAt = hints.find((h) => h.exposure === 'reveal')?.revealAt;
    const [evidenceAt, evidenceSource] = answers[0]
      ? [answers[0].at, 'answer' as const]
      : revealAt != null
        ? [revealAt, 'hint' as const]
        : [t, 'sessionEnd' as const];
    const state = await db.wordStates.get(item.wordId);
    const before = state?.fsrs?.card ?? null;
    const version = state?.cardVersion ?? 0;
    const at = new Date(evidenceAt);
    const verdict = eligibility(before, at);
    const after =
      verdict === 'apply' ? fsrs.review({ card: before ?? fsrs.newCard({ now: at }), grade: decision.rating, now: at }).card : null;
    const released = after ? carried.map((c) => c.cueId) : [];
    await db.fsrsReviews.add({
      id,
      sessionId: session.sessionId,
      wordId: item.wordId,
      questionId: item.questionId,
      rating: decision.rating,
      reason: decision.reason,
      evidenceAt,
      evidenceSource,
      decidedAt: t,
      savedAt: now().getTime(),
      applied: !!after,
      notAppliedReason: verdict === 'apply' ? null : verdict,
      ...(after ? { appliedCardVersion: version } : {}),
      cardVersionBefore: version,
      cardBefore: before,
      cardAfter: after,
      model: FSRS_MODEL,
      config: { ...FSRS_CONFIG },
      basis: {
        verdicts: attempts.map((a) => a.verdict),
        modes,
        hints: hints.map(({ revealAt: _, ...h }) => h),
        removalViews: views,
        carriedCueIds: carried.map((c) => c.cueId),
        releasedCueIds: released,
        switchesReliability: item.switchesReliability ?? 'unverified',
        historyWithoutCard: !!state && !before,
      },
    });
    if (!after) return null; // not due or superseded: the card and the carried cues stay as they are
    // Only the cues this rating read; one carried later stays.
    await db.cueCarries.bulkPut(carried.map((c) => ({ ...c, status: 'released' as const, releasedBy: id, releasedAt: t })));
    return {
      fsrs: { model: FSRS_MODEL, card: after },
      cardVersion: version + 1,
      dueAt: after.dueAt.getTime(),
      lastRating: decision.rating,
    } satisfies Partial<WordState>;
  }

  /**
   * "Remove wrong cards" stays on in every card method (AnswerArea). A screen showing the removed cards in a
   * method or count setting not yet on record is recorded, so the rating judges what was shown (docs/11 2.7).
   */
  function withView(item: ItemState, s: UserSettings): ItemState {
    if (item.attempts.outcome || item.inputMode === 'typing' || !item.hints.includes('removeCards')) return item;
    const same = (v: { mode: InputMode; syllableCount?: boolean }) =>
      v.mode === item.inputMode && (v.mode === 'wordCard' || v.syllableCount === s.showSyllableCount);
    const removals = (item.hintLog ?? []).filter((h) => h.kind === 'removeCards');
    if ([...removals, ...(item.removalViews ?? [])].some(same)) return item;
    const view = { at: now().getTime(), mode: item.inputMode, syllableCount: s.showSyllableCount };
    return { ...item, removalViews: [...(item.removalViews ?? []), view] };
  }

  /** With no session open today, the goal setting applies to today (docs/02, D-011). */
  async function meetSettingGoal(date: string, s: UserSettings) {
    if (date !== localDate(now())) return;
    const usage = await db.dailyUsage.get(date);
    if (!usage || usage.goalMetAt || !usage.completedWordIds.length) return;
    if ((await repo.getActiveSessions()).some((x) => x.learningDate === date)) return;
    if (usage.completedWordIds.length >= s.dailyGoal) await meet(usage, s.dailyGoal);
  }

  /** After a session closes: its own goal and level first, then today's setting. */
  async function settle(session: Session, s: UserSettings) {
    await meetGoalIfExhausted(session.learningDate, session.level ?? s.level, session.goal);
    await meetSettingGoal(session.learningDate, s);
  }

  async function assertFresh(session: Session) {
    const stored = await db.sessions.get(session.sessionId);
    if (stored?.revision !== session.revision) throw new StaleSessionError(session.sessionId);
  }

  return {
    content,
    settings,

    /** Merges only the changed fields into the latest stored settings, so another tab's changes survive. */
    saveSettings(patch: Partial<UserSettings>): Promise<UserSettings> {
      return db.transaction('rw', db.settings, db.sessions, db.dailyUsage, async () => {
        const next = { ...(await settings()), ...patch };
        if (next.plan === 'free') next.dailyGoal = Math.min(next.dailyGoal, FREE_DAILY_WORDS);
        await repo.saveSettings(next);
        await meetSettingGoal(localDate(now()), next);
        return next;
      });
    },

    async overview() {
      const s = await settings();
      const date = localDate(now());
      const usage = await usageOf(date, s.dailyGoal);
      const active = (await repo.getActiveSessions()).sort((a, b) => a.createdAt - b.createdAt);
      const open = active.find((x) => x.learningDate === date);
      // The goal that applies today: the one met with, else the open session's, else the setting.
      const goal = usage.goalMetAt ? usage.goalSnapshot : (open?.goal ?? s.dailyGoal);
      const t = now();
      const tomorrow = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1).getTime();
      const due = await db.wordStates.where('dueAt').below(tomorrow).count();
      return { settings: s, date, usage, goal, active, due, learned: await db.wordStates.count() };
    },

    getSession: (id: string) => db.sessions.get(id),

    /** The rating this session gave a word, and the word's current next review time. */
    async reviewOf(sessionId: string, wordId: string) {
      const review = await db.fsrsReviews.get(`${sessionId}:${wordId}`);
      return review ? { review, dueAt: (await db.wordStates.get(wordId))?.dueAt ?? null } : null;
    },

    /** Everything the word list shows about the learner: study state, shown words and saved words. */
    async library() {
      return {
        settings: await settings(),
        states: new Map((await db.wordStates.toArray()).map((w) => [w.wordId, w])),
        shown: new Set((await db.dailyUsage.toArray()).flatMap((u) => u.countedWordIds)),
        saved: new Set((await db.favorites.toArray()).map((f) => f.wordId)),
      };
    },

    /** Saves or unsaves a word. Paid only, checked here and not just in the UI (docs/01). Returns whether it is saved. */
    toggleFavorite(wordId: string): Promise<boolean> {
      return db.transaction('rw', db.settings, db.favorites, async () => {
        if ((await settings()).plan !== 'paid') throw new Error('Saving words is a paid feature');
        if (await db.favorites.get(wordId)) {
          await db.favorites.delete(wordId);
          return false;
        }
        await db.favorites.add({ wordId, savedAt: now().getTime() });
        return true;
      });
    },

    /**
     * At most one unfinished session per date; asking again returns it. A K-pop or MZ mini lesson (D-065) is the
     * one expression `wordId` names.
     */
    async start(type: Session['type'], count = 0, wordId?: string): Promise<StartResult> {
      const s = await settings();
      const fsrs = await scheduler;
      return db.transaction('rw', [db.sessions, db.dailyUsage, db.wordStates, db.favorites], async (): Promise<StartResult> => {
        const date = localDate(now());
        const active = await repo.getActiveSessions();
        const open = active.find((x) => x.learningDate === date);
        if (open) return { session: open };
        // Free: today's words and the lessons (D-060, D-062). Extra and saved-word study are paid (D-019, D-028).
        const course = type === 'fanLesson' ? 'kpop-fan' : type === 'mzLesson' ? 'mz' : type === 'videoLesson' ? 'v-drive' : undefined;
        const fan = !!course;
        const mini = type === 'fanLesson' || type === 'mzLesson';
        if (type !== 'daily' && !fan && s.plan !== 'paid') return { reason: 'locked' };
        const fanWords = content.vocabulary.filter((v) => v.course === course && (!wordId || v.wordId === wordId));
        const saved = new Set((await db.favorites.toArray()).map((f) => f.wordId));

        const usage = await usageOf(date, s.dailyGoal);
        // The fan lesson offers all its words; the free limit below still applies to each new one.
        const wanted = type === 'daily' ? s.dailyGoal - usage.completedWordIds.length : fan ? fanWords.length : count;
        if (wanted <= 0) {
          if (!usage.goalMetAt && usage.completedWordIds.length) await meet(usage, s.dailyGoal);
          return { reason: 'goalDone' };
        }
        const states = await db.wordStates.toArray();
        const wordIds = selectWords({
          type,
          wanted,
          // Saved-word study: the mixed extra-study order, limited to saved words (docs/12 6).
          vocabulary: type === 'favorites' ? content.vocabulary.filter((v) => saved.has(v.wordId)) : fan ? fanWords : content.vocabulary,
          ...pool(states, await db.dailyUsage.toArray(), date, fsrs),
          excluded: new Set([...active.flatMap((x) => x.wordIds), ...(type === 'daily' || fan ? usage.completedWordIds : [])]),
          // A word the learner saved on purpose is studied whatever its level.
          level: type === 'favorites' ? 'advanced' : s.level,
          plan: s.plan,
          counted: usage.countedWordIds,
          ...(course && { course }),
        });
        if (!wordIds.length) {
          if (type === 'daily') await meetGoalIfExhausted(date, s.level, s.dailyGoal);
          const limit = s.plan === 'free' && usage.countedWordIds.length >= FREE_DAILY_WORDS;
          return { reason: limit ? 'limit' : 'nothing' };
        }
        const queue = wordIds.flatMap((wordId) => {
          const mine = content.questions.filter((q) => q.wordId === wordId);
          // Video lesson (D-062): the sentence heard in the video, then the same expression in a new sentence
          // as practice. Only the first is rated; reviews later rotate through both as usual.
          if (type === 'videoLesson') {
            const heard = mine.find((q) => q.clip) ?? mine[0]!;
            const own = mine.filter((q) => q !== heard).map((q) => ({ wordId, questionId: q.questionId, practice: true as const }));
            return [{ wordId, questionId: heard.questionId }, ...own];
          }
          // Another day, another sentence: take the one after the last shown.
          const last = states.find((w) => w.wordId === wordId)?.lastQuestionId;
          const index = mine.findIndex((q) => q.questionId === last);
          // A mini lesson (D-065) goes on through the expression's other sentences as practice, like the video lesson.
          const order = mine.map((_, k) => mine[(index + 1 + k) % mine.length]!).slice(0, mini ? mine.length : 1);
          return order.map((q, k) => ({ wordId, questionId: q.questionId, ...(k > 0 && { practice: true as const }) }));
        });
        const session: Session = {
          sessionId: crypto.randomUUID(),
          learningDate: date,
          type,
          target: wordIds.length,
          goal: s.dailyGoal,
          level: s.level,
          createdAt: now().getTime(),
          wordIds,
          queue,
          current: null,
          completed: {},
          logSeq: 0,
          status: 'active',
          revision: 0,
        };
        await repo.createSession(session);
        if (!usage.goalMetAt) await db.dailyUsage.put({ ...usage, goalSnapshot: s.dailyGoal });
        return { session };
      });
    },

    /** Shows the next question and charges the free limit. 'limit' leaves the session untouched. */
    async present(session: Session): Promise<Session | 'limit'> {
      const s = await settings();
      return db.transaction('rw', db.sessions, db.dailyUsage, async (): Promise<Session | 'limit'> => {
        if (session.current || session.status !== 'active') return session;
        await assertFresh(session);
        const usage = await usageOf(session.learningDate, session.goal);
        const charged = chargeWord(usage, session.queue[0]!.wordId, s.plan);
        if (!charged) return 'limit';
        await db.dailyUsage.put(charged);
        // The lessons are about writing the expression yourself (D-060); the learner can still switch method.
        const lesson = session.type === 'fanLesson' || session.type === 'mzLesson' || session.type === 'videoLesson';
        return repo.saveSession(openItem(session, lesson ? 'typing' : s.inputMode));
      });
    },

    /**
     * Saves draft input, input-mode changes and hints. Attempts are only ever written by answer().
     * A method change that shows the removed cards in a new way records that view in the same save.
     */
    async update(session: Session, patch: Draft): Promise<Session> {
      if (!session.current) return session;
      return repo.saveSession({ ...session, current: withView({ ...session.current, ...patch }, await settings()) });
    },

    /** Records the screen about to be shown if it shows the removed cards in a way not yet on record. */
    async view(session: Session): Promise<Session> {
      const item = session.status === 'active' ? session.current : null; // an ended session shows no question
      const next = item && withView(item, await settings());
      return next && next !== item ? repo.saveSession({ ...session, current: next }) : session;
    },

    /** Records a hint with its time and input method. The caller shows it only after this resolves (D-013). */
    async hint(session: Session, kind: HintKind): Promise<Session> {
      const item = session.current;
      if (!item || item.attempts.outcome) return session;
      const { showSyllableCount } = await settings();
      const record = { kind, at: now().getTime(), mode: item.inputMode, syllableCount: showSyllableCount };
      return repo.saveSession({
        ...session,
        current: {
          ...item,
          hints: [...item.hints, kind],
          // Older items have no log; starting one now would misalign it with `hints`.
          ...(item.hintLog && { hintLog: [...item.hintLog, record] }),
          ...(kind === 'removeCards' && { tiles: [] }),
        },
      });
    },

    async answer(session: Session, text: string): Promise<Session> {
      const s = await settings();
      const fsrs = await scheduler;
      const tables = [db.sessions, db.wordStates, db.reviewLogs, db.dailyUsage, db.fsrsReviews, db.cueCarries];
      return db.transaction('rw', tables, async () => {
        await assertFresh(session);
        const item = session.current!;
        const q = content.questions.find((x) => x.questionId === item.questionId)!;
        const result = grade(text, q, item.inputMode, otherWords(item.wordId, content.vocabulary, content.questions));
        const at = now();
        const next = answerItem(session, text, result, localDate(at));
        await db.reviewLogs.add({
          eventId: `${session.sessionId}:${next.logSeq}`,
          sessionId: session.sessionId,
          wordId: item.wordId,
          questionId: item.questionId,
          at: at.getTime(),
          localDate: localDate(at),
          attemptNo: next.current!.attempts.attempts.length,
          answer: text,
          verdict: result.verdict,
          hints: item.hints,
          inputModes: item.modesUsed,
          switches: item.switches,
          ...(item.switchesReliability && { switchesReliability: item.switchesReliability }),
          ...(item.recordVersion && { recordVersion: item.recordVersion }),
          dbVersion: 3,
          rating: null, // ratings live in fsrsReviews (DB v3)
          appliedToFsrs: false,
          ...(item.practice && { practice: true as const }),
        });
        // Practice (D-062): kept as history only. The word's rating, review date and completion stay as its first item left them.
        if (item.practice) return repo.saveSession(next);
        // Decided once the first item has an outcome; a slip awaiting its correction is not decided yet.
        const card = next.current!.attempts.outcome ? await judge(fsrs, session, next.current!, false) : null;
        const state = await db.wordStates.get(item.wordId);
        await db.wordStates.put({
          fsrs: null,
          dueAt: null,
          lastRating: null,
          firstLearnedAt: at.getTime(),
          ...state,
          ...card,
          completedAt: state?.completedAt ?? (next.completed[item.wordId] ? at.getTime() : null),
          wordId: item.wordId,
          lastSeenAt: at.getTime(),
          lastQuestionId: item.questionId,
          contentVersion: q.contentVersion,
        });
        if (next.completed[item.wordId]) {
          await recordCompleted(session.learningDate, session.goal, [item.wordId]);
          // The last word may use up what is left: the goal is judged now, not on Continue.
          await meetGoalIfExhausted(session.learningDate, session.level ?? s.level, session.goal);
        }
        return repo.saveSession(next);
      });
    },

    /**
     * Gives the session up. Answers, finished words and free-limit charges stay; unfinished words are not
     * completed. The open question is kept as a record. No reward: that is granted on completion only.
     */
    async end(session: Session): Promise<Session> {
      const s = await settings();
      const fsrs = await scheduler;
      const tables = [db.sessions, db.dailyUsage, db.wordStates, db.reviewLogs, db.fsrsReviews, db.cueCarries];
      return db.transaction('rw', tables, async () => {
        await assertFresh(session);
        if (session.status !== 'active') return session;
        const item = session.current;
        const card = item && !item.practice && (await judge(fsrs, session, item, true));
        if (item && card) {
          // Answer shown but never answered: the word now has a card, so it gets a state of its own.
          const t = now().getTime();
          const q = content.questions.find((x) => x.questionId === item.questionId)!;
          const state = await db.wordStates.get(item.wordId);
          await db.wordStates.put({
            wordId: item.wordId,
            firstLearnedAt: t,
            completedAt: null,
            lastSeenAt: t,
            lastQuestionId: item.questionId,
            contentVersion: q.contentVersion,
            ...state,
            ...card,
          });
        }
        const saved = await repo.saveSession({ ...session, status: 'abandoned' });
        await settle(saved, s);
        return saved;
      });
    },

    async next(session: Session): Promise<Session> {
      const s = await settings();
      return db.transaction('rw', badgeTables(db), async () => {
        await assertFresh(session);
        const saved = await repo.saveSession(advance(session));
        if (saved.status !== 'completed') return saved;

        await recordCompleted(saved.learningDate, saved.goal, saved.wordIds);
        await settle(saved, s);

        const rewarded: string[] = [];
        for (const date of new Set(Object.values(saved.completed))) {
          const words = saved.wordIds.filter((id) => saved.completed[id] === date);
          const claim = claimRewards(await usageOf(date, saved.goal), words);
          await db.dailyUsage.put(claim.usage);
          rewarded.push(...claim.rewarded);
        }
        // add() rejects a second reward for the same session.
        await db.rewards.add({
          rewardId: saved.sessionId,
          wordIds: rewarded,
          steps: rewarded.length,
          grantedAt: now().getTime(),
          shownAt: null,
        });
        await awardBadges(db, now().getTime());
        return saved;
      });
    },
  };
}

export type Study = ReturnType<typeof createStudy>;
