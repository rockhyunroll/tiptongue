import { useState } from 'react';
import { Button, ICONS, PixelIcon } from '../../components/ui';
import type { Question } from '../../data/content-schema';
import { embedUrl, useRangePlayer, type Seek } from '../clips/youtube';

/**
 * The sentence in the original video (D-062): the official player, cued at the sentence; the learner presses
 * Listen to play its range, as often as they like. Nothing plays on its own.
 */
export function OriginalClip({ clip }: { clip: NonNullable<Question['clip']> }) {
  const [seek, setSeek] = useState<Seek>({ start: clip.start, end: clip.end, play: false, n: 0 });
  const [error, setError] = useState<number | null>(null);
  const player = useRangePlayer(seek.n, setError);
  // Without the player API (blocked, still loading) the embed is reloaded to play from the range's whole seconds.
  const listen = () => player.play(clip.start, clip.end) || setSeek((s) => ({ ...s, play: true, n: s.n + 1 }));
  return (
    <div className="space-y-2">
      <iframe
        key={seek.n}
        ref={player.frame}
        title="YouTube video player"
        src={embedUrl(clip.videoId, seek)}
        allow="autoplay; encrypted-media; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
        // On a short screen the video gets smaller so the sentence and the answer still fit (D-063).
        className="mx-auto block aspect-video max-h-[26dvh] w-full max-w-[calc(26dvh*16/9)] rounded-2xl bg-black"
      />
      <Button primary className="min-h-12 w-full" onClick={listen}>
        <PixelIcon icon={ICONS.speaker} /> Listen to the original
      </Button>
      {error !== null && (
        <p role="alert" className="text-sm text-red-700">
          The video cannot play here. You can still answer.
        </p>
      )}
    </div>
  );
}
