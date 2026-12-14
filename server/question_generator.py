"""Automatic "what did you hear?" questions for a Short (D-053). Connection point to an AI service.

Runs only on this server, only when the app asks (once per video, not on every answer). The API key is read by the
Anthropic SDK from the server's environment (ANTHROPIC_API_KEY or an `ant auth login` profile); it is never sent to
the app, logged or committed. Not set up yet: the `anthropic` package is not installed in the server's Python and no
key exists, so every request ends in NotConfigured. Paid calls need the owner's approval first (docs/16_SHORTS.md).

The app re-checks everything this returns (src/domain/clips/questions.ts); nothing here is trusted as correct.
"""

import json
import os

MODEL = os.getenv("KORVOCA_QUESTION_MODEL", "claude-opus-5-5")
MAX_LINES = 200  # a Short has at most ~70 pieces; more means a bad request


class NotConfigured(Exception):
    pass


SYSTEM = """You write listening questions for learners of Korean from the automatic transcript of a short video.
Each question checks what was actually said in the video: one transcript line is shown with part of it blanked,
and the learner picks which of 4 forms they heard.

Rules:
- At most 3 questions. Fewer, or none, is fine: never force a question. In `note`, say in English why there are fewer than 3.
- One learning target per question: a particle (조사), an ending (어미), a grammar pattern, or a word.
- The answer must be copied exactly from the line: `line` is the line number given, and charStart/charEnd are
  character offsets (0-based, end exclusive, counting every character including spaces) so that
  text[charStart:charEnd] == answer. You may blank only a particle or ending inside a word.
- Never change, complete or correct the transcript. Use only lines exactly as given.
- Skip lines that look misrecognised, are fragments, or whose meaning is unclear. Skip slang and insults.
- Choices: exactly 4, all different, the answer among them once. Distractors are the same kind as the answer
  (particles with particles, endings with similar endings) and must be wrong in this sentence. If another choice
  could also be correct, do not use that question.
- translationEn: a natural English translation of the whole line. explanationEn: one or two short sentences on the target.
"""

SCHEMA = {
    "type": "object",
    "properties": {
        "questions": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "line": {"type": "integer"},
                    "charStart": {"type": "integer"},
                    "charEnd": {"type": "integer"},
                    "answer": {"type": "string"},
                    "choices": {"type": "array", "items": {"type": "string"}},
                    "targetType": {"type": "string", "enum": ["particle", "ending", "grammar", "word"]},
                    "target": {"type": "string"},
                    "translationEn": {"type": "string"},
                    "explanationEn": {"type": "string"},
                },
                "required": ["line", "charStart", "charEnd", "answer", "choices", "targetType", "target", "translationEn", "explanationEn"],
                "additionalProperties": False,
            },
        },
        "note": {"type": "string"},
    },
    "required": ["questions", "note"],
    "additionalProperties": False,
}


def clean_lines(body: dict) -> list[dict]:
    """The lines the app sent, as {line, text}; raises ValueError on anything malformed."""
    lines = body.get("lines")
    if not isinstance(lines, list) or not 0 < len(lines) <= MAX_LINES:
        raise ValueError("send {\"lines\": [{\"line\": 0, \"text\": \"...\"}, ...]}")
    out = []
    for item in lines:
        if not isinstance(item, dict) or not isinstance(item.get("line"), int) or not isinstance(item.get("text"), str):
            raise ValueError("each line needs an integer `line` and a string `text`")
        out.append({"line": item["line"], "text": item["text"][:500]})
    return out


def user_message(lines: list[dict]) -> str:
    """Only line numbers and text are sent to the AI service: no times, title, video id or learner data."""
    return "Transcript lines (JSON):\n" + json.dumps(lines, ensure_ascii=False)


def generate(lines: list[dict]) -> tuple[dict, str]:
    """Returns (output, model that answered). Raises NotConfigured if no AI service is set up."""
    try:
        import anthropic  # not installed yet: installing it is part of the approval step
    except ImportError as e:
        raise NotConfigured("The AI service is not set up on this server (the anthropic package is not installed).") from e
    client = anthropic.Anthropic()  # credentials from the environment; missing ones raise AuthenticationError
    try:
        response = client.beta.messages.create(
            model=MODEL,
            max_tokens=16000,
            thinking={"type": "adaptive"},
            output_config={"effort": "medium", "format": {"type": "json_schema", "schema": SCHEMA}},
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            system=SYSTEM,
            messages=[{"role": "user", "content": user_message(lines)}],
        )
    except anthropic.AuthenticationError as e:
        raise NotConfigured("The AI service is not set up on this server (no valid credentials).") from e
    if response.stop_reason != "end_turn":
        raise RuntimeError(f"The AI service stopped early ({response.stop_reason}).")
    text = next(b.text for b in response.content if b.type == "text")
    return json.loads(text), response.model
