import { useSyncExternalStore } from 'react';

const synth = typeof speechSynthesis === 'undefined' ? null : speechSynthesis;
const koreanVoice = () => synth?.getVoices().find((v) => v.lang.replace('_', '-').toLowerCase().startsWith('ko'));

/** False when the browser has no Korean voice (voices may arrive late). */
export function useKoreanVoice(): boolean {
  return useSyncExternalStore(
    (changed) => {
      synth?.addEventListener('voiceschanged', changed);
      return () => synth?.removeEventListener('voiceschanged', changed);
    },
    () => Boolean(koreanVoice()),
  );
}

/** Stops what is playing and drops anything still queued. */
export const stopSpeech = () => synth?.cancel();
// Some browsers keep talking across a reload or tab close.
globalThis.addEventListener?.('pagehide', stopSpeech);

export function speak(text: string, rate: number) {
  const voice = koreanVoice();
  if (!synth || !voice) return;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text.replace(/^[가나]: /gm, ''));
  utterance.voice = voice;
  utterance.lang = voice.lang;
  utterance.rate = rate;
  synth.speak(utterance);
}
