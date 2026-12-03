// Builds content/draft/<level>/{vocabulary,questions}.json from the authoring file content/draft/<level>.txt.
// Usage: node scripts/build-draft.mjs beginner
//
// Authoring format (one record per line, fields split by "|", lists split by ","):
//   = wordId | lemma | pos | meaning; meaning | romanization | grade
//   s|d | Korean with __ for the blank | English | highlight | answer | accepted | cards | tense errors | form errors | synonyms
// In a dialogue (d) " / " starts a new line. Lines starting with # are comments.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const level = process.argv[2];
if (!level) throw new Error('usage: node scripts/build-draft.mjs <level>');
const DRAFTED = '2026-12-03';
const list = (s) => (s ?? '').split(',').map((x) => x.trim()).filter(Boolean);

const vocabulary = [];
const questions = [];
let word = null;
readFileSync(new URL(`../content/draft/${level}.txt`, import.meta.url), 'utf8')
  .split(/\r?\n/)
  .forEach((line, i) => {
    if (!line.trim() || line.startsWith('#')) return;
    const f = line.split('|').map((x) => x.trim());
    const where = `line ${i + 1}`;
    if (f[0].startsWith('=')) {
      const [wordId, lemma, pos, meanings, romanization, grade] = [f[0].slice(1).trim(), ...f.slice(1)];
      if (!grade) throw new Error(`${where}: a word needs 6 fields`);
      word = {
        wordId,
        lemma,
        senseId: `${wordId}-1`,
        level,
        pos,
        meaningsEn: meanings.split(';').map((m) => m.trim()),
        romanization,
        sourceRefs: [`nikl-2017-grade-list:${grade}:${lemma}`, `draft:claude-${DRAFTED}`],
        license: 'Headword from NIKL 2017 grade list (KOGL type 1, credit required); meanings and sentences are original drafts',
        reviewStatus: 'draft',
        contentVersion: 1,
      };
      vocabulary.push(word);
      return;
    }
    if (!word) throw new Error(`${where}: a question before any word`);
    if (f.length !== 10) throw new Error(`${where}: a question needs 10 fields, has ${f.length}`);
    const [type, korean, english, highlight, answer, accepted, cards, tense, form, synonyms] = f;
    const dialogue = type === 'd';
    const n = questions.filter((q) => q.wordId === word.wordId).length + 1;
    const lines = (s) => (dialogue ? s.split(' / ').join('\n') : s);
    questions.push({
      questionId: `${word.wordId}-${n}`,
      wordId: word.wordId,
      senseId: word.senseId,
      type: dialogue ? 'dialogue' : 'sentence',
      koreanText: lines(korean).replace('__', '{{blank}}'),
      englishText: lines(english),
      ...(highlight && { targetHighlight: highlight }),
      expectedAnswer: answer,
      acceptedAnswers: list(accepted),
      distractors: list(cards),
      tenseErrors: list(tense),
      inflectionErrors: list(form),
      synonymAnswers: list(synonyms),
      hintData: { meaning: `${word.meaningsEn[0]} (${word.pos})` },
      sourceRefs: [`draft:claude-${DRAFTED}`],
      reviewStatus: 'draft',
      contentVersion: 1,
    });
  });

const dir = new URL(`../content/draft/${level}/`, import.meta.url);
mkdirSync(dir, { recursive: true });
writeFileSync(new URL('vocabulary.json', dir), `${JSON.stringify(vocabulary, null, 2)}\n`);
writeFileSync(new URL('questions.json', dir), `${JSON.stringify(questions, null, 2)}\n`);
console.log(`${level}: ${vocabulary.length} words, ${questions.length} questions`);
