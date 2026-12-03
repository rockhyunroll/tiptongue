import { useState } from 'react';
import { Button } from '../../components/ui';

const ROWS = ['ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔ', 'ㅁㄴㅇㄹㅎㅗㅓㅏㅣ', 'ㅋㅌㅊㅍㅠㅜㅡ'];
const SHIFTED: Record<string, string> = { ㅂ: 'ㅃ', ㅈ: 'ㅉ', ㄷ: 'ㄸ', ㄱ: 'ㄲ', ㅅ: 'ㅆ', ㅐ: 'ㅒ', ㅔ: 'ㅖ' };

/** 2-set Korean keyboard. Compound vowels and finals are typed as two keys. */
export function Keyboard(props: { onKey: (jamo: string) => void; onDelete: () => void }) {
  const [shift, setShift] = useState(false);
  const key = 'min-h-11 flex-1 rounded border border-slate-400 bg-white text-lg';
  return (
    <div role="group" aria-label="Korean keyboard" className="space-y-1">
      {ROWS.map((row) => (
        <div key={row} className="flex gap-0.5">
          {[...row].map((base) => {
            const jamo = (shift && SHIFTED[base]) || base;
            return (
              <button
                key={base}
                type="button"
                className={key}
                onClick={() => {
                  props.onKey(jamo);
                  setShift(false);
                }}
              >
                {jamo}
              </button>
            );
          })}
        </div>
      ))}
      <div className="flex gap-1">
        <Button aria-pressed={shift} onClick={() => setShift(!shift)} className={shift ? 'font-bold underline' : ''}>
          Shift
        </Button>
        <Button className="flex-1" onClick={() => props.onKey(' ')}>
          Space
        </Button>
        <Button onClick={props.onDelete}>Delete</Button>
      </div>
    </div>
  );
}
