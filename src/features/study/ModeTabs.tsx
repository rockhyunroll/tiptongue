import { useRef } from 'react';
import { Button } from '../../components/ui';
import type { InputMode } from '../../data/types';

const isBuild = (mode: InputMode) => mode === 'syllableCard' || mode === 'jamoCard';

/** Three ways to answer (D-031): pick, build, type. Records still say syllable or jamo cards. */
export function ModeTabs({ value, labels, disabled, onChange }: {
  value: InputMode;
  labels: [string, string, string];
  disabled?: boolean;
  onChange: (mode: InputMode) => void;
}) {
  // Build returns to the card type used last, so a jamo learner is not shown syllable cards again.
  const last = useRef<InputMode>('syllableCard');
  if (isBuild(value)) last.current = value;
  const button = (label: string, pressed: boolean, mode: () => InputMode) => (
    <Button key={label} disabled={disabled} aria-pressed={pressed} primary={pressed} onClick={() => onChange(mode())}>
      {label}
    </Button>
  );
  return (
    <div role="group" aria-label="Input method" className="space-y-1">
      <div className="grid grid-cols-3 gap-1">
        {button(labels[0], value === 'wordCard', () => 'wordCard')}
        {button(labels[1], isBuild(value), () => last.current)}
        {button(labels[2], value === 'typing', () => 'typing')}
      </div>
      {isBuild(value) && (
        <div role="group" aria-label="Card type" className="flex justify-center gap-1 text-sm">
          {button('Syllables', value === 'syllableCard', () => 'syllableCard')}
          {button('Jamo', value === 'jamoCard', () => 'jamoCard')}
        </div>
      )}
    </div>
  );
}
