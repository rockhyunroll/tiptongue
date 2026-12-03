// Regenerates the human review table from the sample JSON.
import { readFileSync, writeFileSync } from 'node:fs';

const read = (f) => JSON.parse(readFileSync(new URL(`../content/sample/${f}`, import.meta.url), 'utf8'));
const vocabulary = read('vocabulary.json');
const questions = read('questions.json');
const cell = (v) => (Array.isArray(v) ? v.join(', ') : v).replaceAll('\n', '<br>') || '-';

let out = '# 샘플 검토표 (개발용 미검수)\n\n문장별로 한국어, 영어, 정답 목록, 오답 후보를 확인해 주세요.\n';
for (const v of vocabulary) {
  out += `\n## ${v.lemma} (${v.level}, ${v.pos}) - ${v.meaningsEn.join('; ')}\n`;
  for (const q of questions.filter((x) => x.wordId === v.wordId)) {
    out += `\n**${q.questionId}** (${q.type})\n\n> ${q.koreanText.replace('{{blank}}', '\\_\\_\\_\\_').replaceAll('\n', '<br>')}<br>${q.englishText.replaceAll('\n', '<br>')}\n\n`;
    out += '| 대표 정답 | 허용 | 시제 오류 | 활용 오류 | 유의어 | 단어 카드 오답 |\n|---|---|---|---|---|---|\n';
    out += `| ${[q.expectedAnswer, q.acceptedAnswers, q.tenseErrors, q.inflectionErrors, q.synonymAnswers, q.distractors].map(cell).join(' | ')} |\n`;
  }
}
writeFileSync(new URL('../content/sample/REVIEW.md', import.meta.url), out);
