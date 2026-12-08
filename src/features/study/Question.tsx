import type { Question } from '../../data/content-schema';
import { normalize } from '../../domain/grading/grade';

export function Sentence({ question, blank, peek }: { question: Question; blank: string; peek?: boolean }) {
  const [before, after] = question.koreanText.split('{{blank}}');
  return (
    <p lang="ko" className="font-serif text-2xl leading-[2.1] font-medium whitespace-pre-line">
      {before}
      <span data-testid="blank" className={peek ? 'blank text-slate-400!' : 'blank'}>
        {/* A hidden syllable is drawn as an underline (D-036). */}
        {[...blank].map((c, i) => (c === '○' ? <span key={i} className="slot">○</span> : c))}
      </span>
      {after}
    </p>
  );
}

export function Translation({ question, highlight }: { question: Question; highlight: boolean }) {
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
