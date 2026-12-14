"""Korvoca transcript server (D-049): turns a YouTube Shorts link into a Korean transcript.

Why a server: speech recognition (faster-whisper) and the audio download (yt-dlp, ffmpeg) cannot run in a
browser PWA. This server only transcribes; it stores nothing about the learner and does not sync study records.

Run it with ReelDigest's Python (it imports reel_digest from that venv), see server/README.md:
    C:\\dev\\reelshorttexttest\\reel-digest\\venv\\Scripts\\python.exe server\\transcribe_server.py

Standard library only on top of ReelDigest. Jobs live in memory; the app keeps finished results itself.
"""

import json
import os
import queue
import re
import sys
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import question_generator

# Fixed settings for Korean Shorts; set before reel_digest reads its config (its .env does not override these).
os.environ.setdefault("WHISPER_MODEL_SIZE", "medium")
os.environ.setdefault("WHISPER_LANGUAGE", "ko")
os.environ.setdefault("WHISPER_DEVICE", "cpu")
os.environ.setdefault("WHISPER_COMPUTE_TYPE", "int8")
os.environ.setdefault("YOUTUBE_MAX_DURATION", "180")  # Shorts are at most 3 minutes
os.environ.setdefault("AUTO_INSTALL", "no")

HOST = os.getenv("KORVOCA_HOST", "127.0.0.1")
PORT = int(os.getenv("KORVOCA_PORT", "8787"))
# Origins allowed to call the server from a browser, comma separated.
ALLOWED_ORIGINS = {o.strip() for o in os.getenv("KORVOCA_ORIGINS", "http://localhost:5173,http://localhost:4173").split(",") if o.strip()}

SHORTS_URL = re.compile(r"^https?://(?:www\.|m\.)?youtube\.com/shorts/([A-Za-z0-9_-]{11})(?:[/?#].*)?$")


def shorts_id(url: str) -> str | None:
    """The 11-character video id of a YouTube Shorts link, or None for any other link."""
    m = SHORTS_URL.match(url.strip())
    return m.group(1) if m else None


def classify(error: Exception) -> str:
    """Error kind the app shows: the video could not be reached, or transcription itself failed."""
    name = type(error).__name__
    text = str(error).lower()
    if name in ("DownloadError", "ExtractorError") or any(
        k in text for k in ("private", "unavailable", "removed", "sign in", "age", "too long", "could not fetch", "http error")
    ):
        return "video_unavailable"
    return "transcription_failed"


# shortcut: jobs are never evicted and vanish on restart; fine for a demo, add expiry before any shared hosting.
jobs: dict[str, dict] = {}
jobs_lock = threading.Lock()
work: "queue.Queue[str]" = queue.Queue()


def update(job_id: str, **fields) -> None:
    with jobs_lock:
        jobs[job_id].update(fields)


def worker() -> None:
    # Imported here so the server answers /health (and reports a missing setup) without loading the model.
    try:
        from reel_digest.downloader import AudioDownloader
        from reel_digest.transcriber import FasterWhisperTranscriber

        downloader = AudioDownloader()
        transcriber = FasterWhisperTranscriber()
        setup_error = None
    except Exception as e:  # wrong Python or missing ReelDigest: fail each job with the reason instead of hanging
        setup_error = f"Server setup problem: {type(e).__name__}: {e}"
        print(setup_error, file=sys.stderr)
    while True:
        job_id = work.get()
        job = jobs[job_id]
        started = time.monotonic()
        audio = None
        try:
            if setup_error:
                raise RuntimeError(setup_error)
            update(job_id, status="processing", stage="downloading")
            audio, title, _ = downloader.download(job["url"])
            update(job_id, stage="transcribing")
            result = transcriber.transcribe(audio)
            segments = [{"start": round(s.start, 2), "end": round(s.end, 2), "text": s.text} for s in result.segments if s.text.strip()]
            elapsed = round(time.monotonic() - started, 1)
            if not segments:
                update(job_id, status="failed", stage=None, error={"kind": "no_speech", "message": "No speech was found in this video."}, elapsedSec=elapsed)
            else:
                update(
                    job_id,
                    status="done",
                    stage=None,
                    elapsedSec=elapsed,
                    result={
                        "videoId": job["videoId"],
                        "title": title,
                        "language": result.language,
                        "duration": round(result.duration, 1),
                        "segments": segments,
                        "engine": f"faster-whisper {transcriber.model_size} ({transcriber.compute_type}, {transcriber.device})",
                    },
                )
        except Exception as e:  # report every failure to the app instead of leaving the job hanging
            print(f"[job {job_id}] {type(e).__name__}: {e}", file=sys.stderr)
            update(job_id, status="failed", stage=None, error={"kind": classify(e), "message": str(e)[:300]}, elapsedSec=round(time.monotonic() - started, 1))
        finally:
            if audio and os.path.exists(audio):
                try:
                    os.remove(audio)  # the audio is only needed for transcription; never kept
                except OSError:
                    pass


class Handler(BaseHTTPRequestHandler):
    def _send(self, code: int, body: dict) -> None:
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _cors(self) -> None:
        origin = self.headers.get("Origin")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._cors()
        self.send_header("Access-Control-Allow-Methods", "GET, POST")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self) -> None:
        if self.path == "/health":
            return self._send(200, {"ok": True, "model": os.environ["WHISPER_MODEL_SIZE"], "queued": work.qsize()})
        m = re.fullmatch(r"/jobs/([0-9a-f]{32})", self.path)
        with jobs_lock:
            job = dict(jobs[m.group(1)]) if m and m.group(1) in jobs else None
        if not job:
            return self._send(404, {"error": {"kind": "not_found", "message": "No such job. The server may have restarted."}})
        job.pop("url", None)
        self._send(200, job)

    def do_POST(self) -> None:
        if self.path == "/questions":
            return self._questions()
        if self.path != "/jobs":
            return self._send(404, {"error": {"kind": "not_found", "message": "Unknown path."}})
        try:
            length = int(self.headers.get("Content-Length") or 0)
            if length > 4096:
                raise ValueError
            url = str(json.loads(self.rfile.read(length) or b"{}").get("url", ""))
        except (ValueError, json.JSONDecodeError):
            return self._send(400, {"error": {"kind": "invalid_url", "message": "Send JSON like {\"url\": \"...\"}."}})
        video_id = shorts_id(url)
        if not video_id:
            return self._send(400, {"error": {"kind": "invalid_url", "message": "Only YouTube Shorts links (youtube.com/shorts/...) are supported."}})
        job_id = uuid.uuid4().hex
        with jobs_lock:
            jobs[job_id] = {"jobId": job_id, "videoId": video_id, "url": f"https://www.youtube.com/shorts/{video_id}", "status": "queued", "stage": None, "createdAt": time.time()}
        work.put(job_id)
        self._send(202, {"jobId": job_id, "videoId": video_id, "status": "queued"})

    def _questions(self) -> None:
        """Generates questions from transcript lines the app sends (D-053). Synchronous: one AI call per request."""
        try:
            length = int(self.headers.get("Content-Length") or 0)
            if length > 200_000:
                raise ValueError("request too large")
            lines = question_generator.clean_lines(json.loads(self.rfile.read(length) or b"{}"))
        except (ValueError, json.JSONDecodeError) as e:
            return self._send(400, {"error": {"kind": "invalid_request", "message": str(e)}})
        try:
            result = question_generator.generate(lines)
        except question_generator.NotConfigured as e:
            return self._send(503, {"error": {"kind": "generator_not_configured", "message": str(e)}})
        except question_generator.GenerationError as e:
            print(f"[questions] failed model={e.model} usage={e.usage} {e}", file=sys.stderr)
            return self._send(502, {"error": {"kind": "generation_failed", "message": str(e)}, "model": e.model, "usage": e.usage})
        except Exception as e:  # the transcript is never printed, only the error type
            print(f"[questions] {type(e).__name__}", file=sys.stderr)
            return self._send(502, {"error": {"kind": "generation_failed", "message": type(e).__name__}})
        # Usage is logged so cost can be checked; the transcript and key are not.
        print(f"[questions] model={result['model']} usage={result['usage']} lines={len(lines)}", file=sys.stderr)
        self._send(200, result)

    def log_message(self, fmt: str, *args) -> None:
        sys.stderr.write("%s %s\n" % (self.log_date_time_string(), fmt % args))


def main() -> None:
    threading.Thread(target=worker, daemon=True).start()  # one job at a time: whisper medium uses most of the CPU
    print(f"Korvoca transcript server on http://{HOST}:{PORT}  (model {os.environ['WHISPER_MODEL_SIZE']}, origins {sorted(ALLOWED_ORIGINS)})")
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()


if __name__ == "__main__":
    main()
