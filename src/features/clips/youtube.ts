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
  Player: new (el: HTMLIFrameElement, opts: { events: { onReady?: () => void; onStateChange?: (e: { data: number }) => void } }) => YTPlayer;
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
