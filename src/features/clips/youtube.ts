import { useEffect, useRef } from 'react';

// YouTube IFrame Player API (D-054): lets the app stop playback at a fractional second.
// The embed's own `end` parameter takes whole seconds only, so up to ~1 s of the next speaker was heard.
// Docs: https://developers.google.com/youtube/iframe_api_reference

/** The few player calls the app uses. */
export interface YTPlayer {
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  playVideo(): void;
  pauseVideo(): void;
  getCurrentTime(): number;
  getPlaybackRate(): number;
  destroy(): void;
}

interface YTNamespace {
  Player: new (
    el: HTMLIFrameElement,
    opts: { events: { onReady?: () => void; onStateChange?: (e: { data: number }) => void; onError?: (e: { data: number }) => void } },
  ) => YTPlayer;
}

export const PLAYING = 1;
export const BUFFERING = 3;

let api: Promise<YTNamespace> | null = null;

/** Loads https://www.youtube.com/iframe_api once. Rejects if it cannot load (offline, blocked); the caller falls back. */
export function loadYouTubeApi(): Promise<YTNamespace> {
  const w = window as unknown as { YT?: YTNamespace; onYouTubeIframeAPIReady?: () => void };
  if (w.YT?.Player) return Promise.resolve(w.YT);
  api ??= new Promise((ok, fail) => {
    const before = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => (before?.(), ok(w.YT!));
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => ((api = null), fail(new Error('YouTube player API did not load')));
    document.head.append(s);
  });
  return api;
}

/**
 * Plays a time range of the embedded video and pauses at its fractional end (D-054).
 * `onError` gets the player's error code (e.g. 101/150: the owner does not allow embedding).
 * `onReady` runs once the player can take calls.
 */
export function useRangePlayer(embed: number, onError?: (code: number) => void, onReady?: () => void) {
  const error = useRef(onError);
  error.current = onError;
  const ready = useRef(onReady);
  ready.current = onReady;
  const frame = useRef<HTMLIFrameElement>(null);
  const api = useRef<YTPlayer | null>(null);
  const range = useRef<{ end: number; since: number } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    let gone = false;
    const stopAtEnd = () => {
      clearTimeout(timer.current);
      const p = api.current;
      const r = range.current;
      if (!p || !r) return;
      const left = r.end - p.getCurrentTime();
      if (left <= 0.03) {
        range.current = null;
        p.pauseVideo();
      } else timer.current = window.setTimeout(stopAtEnd, Math.min(left * 1000, 250) / (p.getPlaybackRate() || 1)); // re-check at least every 250 ms
    };
    loadYouTubeApi().then(
      (YT) => {
        if (gone || !frame.current) return;
        const p = new YT.Player(frame.current, {
          events: {
            onReady: () => ((api.current = p), ready.current?.()),
            onError: ({ data }) => error.current?.(data),
            onStateChange: ({ data }) => {
              if (data === PLAYING) return stopAtEnd();
              clearTimeout(timer.current);
              // The learner paused, ended or took over: stop managing the range (but not right after we started it).
              if (data !== BUFFERING && range.current && Date.now() - range.current.since > 1000) range.current = null;
            },
          },
        });
      },
      () => undefined, // no API: Play falls back to reloading the embed
    );
    return () => {
      gone = true;
      clearTimeout(timer.current);
      api.current = null;
      range.current = null;
    };
  }, [embed]);

  return {
    frame,
    play(start: number, end: number) {
      const p = api.current;
      if (!p) return false;
      range.current = { end, since: Date.now() };
      p.seekTo(start, true);
      p.playVideo();
      return true;
    },
  };
}

/** A request to show the player at a time range. A new `n` reloads the embed. */
export interface Seek {
  start: number;
  end: number;
  play: boolean;
  n: number;
}

// Cueing sets only the start (rounded down). The fallback Play, used when the player API is unavailable, adds
// `end` rounded up, so up to ~1 s of the next speech can be heard there. Play normally uses useRangePlayer.
export function embedUrl(videoId: string, seek: Seek | null) {
  const q = new URLSearchParams({ playsinline: '1', enablejsapi: '1', origin: window.location.origin });
  if (seek) {
    q.set('start', String(Math.floor(seek.start)));
    // Only the fallback Play sets `end`: on a cued embed it would also cut later API ranges at that whole second.
    if (seek.play) {
      q.set('end', String(Math.max(Math.ceil(seek.end), Math.floor(seek.start) + 1)));
      q.set('autoplay', '1');
    }
  }
  return `https://www.youtube.com/embed/${videoId}?${q}`;
}
