# Korvoca transcript server

Turns a YouTube Shorts link into a Korean transcript for the "Learn from a YouTube Short" screen.
Why it exists, policy notes and test results: `docs/16_SHORTS.md` (D-049).

## Needs

- ReelDigest installed in its venv: `C:\dev\reelshorttexttest\reel-digest` (yt-dlp, faster-whisper)
- ffmpeg (ReelDigest finds it on PATH or in WinGet installs)
- The faster-whisper `medium` model is downloaded on first use (~1.5 GB)

No API keys or secrets for transcripts. Automatic questions (D-053) need an AI service that is NOT set up:
the `anthropic` package is not installed and no key exists, so `POST /questions` answers `503 generator_not_configured`.
Setting it up costs money and sends transcript text to Anthropic: get the owner's approval first (docs/16_SHORTS.md).

## Run

```powershell
C:\dev\reelshorttexttest\reel-digest\venv\Scripts\python.exe server\transcribe_server.py
npm run dev   # app at http://localhost:5173, talks to http://localhost:8787
```

| Variable | Default | Meaning |
| --- | --- | --- |
| `KORVOCA_HOST` | `127.0.0.1` | Address to listen on |
| `KORVOCA_PORT` | `8787` | Port |
| `KORVOCA_ORIGINS` | `http://localhost:5173,http://localhost:4173` | Browser origins allowed (CORS) |
| `WHISPER_MODEL_SIZE` | `medium` | faster-whisper model |
| `YOUTUBE_MAX_DURATION` | `180` | Longest video accepted, seconds |

The app reads the server address from `VITE_TRANSCRIPT_SERVER` at build time (default `http://localhost:8787`).

## API

- `GET /health` → `{ok, model, queued}`
- `POST /jobs {"url": "https://youtube.com/shorts/<id>"}` → `202 {jobId, videoId, status: "queued"}`, or `400 {error: {kind: "invalid_url"}}`
- `GET /jobs/<jobId>` → `{status: queued|processing|done|failed, stage: downloading|transcribing, result?: {title, segments[{start,end,text}], engine}, error?: {kind: video_unavailable|no_speech|transcription_failed, message}}`; `404` if the server restarted

- `POST /questions {"lines": [{"line": 0, "text": "..."}]}` → `200 {output: {questions, note}, model}`, `503 {error: {kind: "generator_not_configured"}}`, `502 {error: {kind: "generation_failed"}}` or `400 invalid_request`. Synchronous; only line numbers and text go to the AI service. `KORVOCA_QUESTION_MODEL` sets the model (default `claude-opus-5-5`).

One job at a time. Jobs are kept in memory only. The audio file is deleted after transcription.

## Test

```powershell
cd server; python -m unittest test_transcribe_server.py
```
