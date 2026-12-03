import type { Question } from '../../data/content-schema';
import { normalize } from '../../domain/grading/grade';

export function Sentence({ question, blank }: { question: Question; blank: string }) {
  const [before, after] = question.koreanText.split('{{blank}}');
  return (
    <p lang="ko" className="text-2xl leading-relaxed whitespace-pre-line">
      {before}
      <span data-testid="blank" className="border-b-4 border-slate-900 px-2 font-bold">
        {blank}
      </span>
      {after}
    </p>
  );
}

export function Translation({ question, highlight }: { question: Question; highlight: boolean }) {
  const target = highlight ? question.targetHighlight : undefined;
  const at = target ? question.englishText.indexOf(target) : -1;
  return (
    <p className="whitespace-pre-line text-slate-600">
      {at < 0 || !target ? (
        question.englishText
      ) : (
        <>
          {question.englishText.slice(0, at)}
          <mark>{target}</mark>
          {question.englishText.slice(at + target.length)}
        </>
      )}
    </p>
  );
}

export const emptyBlank = (answer: string, showCount: boolean) =>
  showCount ? '○'.repeat(normalize(answer).length) : '    ';
