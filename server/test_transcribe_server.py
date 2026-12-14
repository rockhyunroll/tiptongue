"""Run: python -m unittest server/test_transcribe_server.py  (no ReelDigest needed)."""

import unittest

from transcribe_server import classify, shorts_id


class DownloadError(Exception):
    pass


class ShortsLinkTest(unittest.TestCase):
    def test_accepts_shorts_links(self):
        self.assertEqual(shorts_id("https://www.youtube.com/shorts/mg_qLZcGPFk"), "mg_qLZcGPFk")
        self.assertEqual(shorts_id(" https://youtube.com/shorts/mg_qLZcGPFk?si=abc "), "mg_qLZcGPFk")
        self.assertEqual(shorts_id("https://m.youtube.com/shorts/mg_qLZcGPFk/"), "mg_qLZcGPFk")

    def test_rejects_everything_else(self):
        for url in [
            "https://www.youtube.com/watch?v=mg_qLZcGPFk",
            "https://www.instagram.com/reel/abc/",
            "https://evil.example/youtube.com/shorts/mg_qLZcGPFk",
            "https://www.youtube.com/shorts/short",
            "",
        ]:
            self.assertIsNone(shorts_id(url), url)


class ClassifyTest(unittest.TestCase):
    def test_kinds(self):
        self.assertEqual(classify(DownloadError("Video unavailable")), "video_unavailable")
        self.assertEqual(classify(RuntimeError("yt-dlp could not fetch this video")), "video_unavailable")
        self.assertEqual(classify(RuntimeError("CUDA out of memory")), "transcription_failed")


if __name__ == "__main__":
    unittest.main()


class QuestionGeneratorTest(unittest.TestCase):
    def test_clean_lines_keeps_only_line_and_text(self):
        from question_generator import clean_lines, user_message

        lines = clean_lines({"lines": [{"line": 3, "start": 1.0, "end": 2.0, "text": "저는 승소율이 매우 높죠"}]})
        self.assertEqual(lines, [{"line": 3, "text": "저는 승소율이 매우 높죠"}])
        self.assertNotIn("start", user_message(lines))

    def test_clean_lines_rejects_bad_input(self):
        from question_generator import clean_lines

        for body in [{}, {"lines": []}, {"lines": [{"line": "0", "text": "a"}]}, {"lines": ["a"]}]:
            with self.assertRaises(ValueError):
                clean_lines(body)

    def test_no_call_without_model_or_key(self):
        import os
        import sys
        from unittest import mock

        import question_generator

        fake = mock.MagicMock()  # stands in for the SDK: must never be reached
        line = [{"line": 0, "text": "안녕하세요"}]
        for env in [{}, {"KORVOCA_QUESTION_MODEL": "m"}, {"ANTHROPIC_API_KEY": "k"}, {"KORVOCA_QUESTION_MODEL": " ", "ANTHROPIC_API_KEY": "k"}]:
            with mock.patch.dict(os.environ, env, clear=True), mock.patch.dict(sys.modules, {"anthropic": fake}):
                with self.assertRaises(question_generator.NotConfigured):
                    question_generator.generate(line)
        fake.Anthropic.assert_not_called()
        with mock.patch.dict(os.environ, {"KORVOCA_QUESTION_MODEL": "m", "ANTHROPIC_API_KEY": "k"}, clear=True), mock.patch.dict(sys.modules, {"anthropic": None}):
            with self.assertRaisesRegex(question_generator.NotConfigured, "not installed"):
                question_generator.generate(line)

    def test_request_has_set_model_no_fallback_and_reports_usage(self):
        import json
        import os
        import sys
        from types import SimpleNamespace as NS
        from unittest import mock

        import question_generator

        fake = mock.MagicMock()
        text = json.dumps({"questions": [], "note": "none"})
        fake.Anthropic.return_value.messages.create.return_value = NS(
            stop_reason="end_turn", model="m-served", usage=NS(input_tokens=1200, output_tokens=900), content=[NS(type="text", text=text)]
        )
        with mock.patch.dict(os.environ, {"KORVOCA_QUESTION_MODEL": "m", "ANTHROPIC_API_KEY": "k"}, clear=True), mock.patch.dict(sys.modules, {"anthropic": fake}):
            result = question_generator.generate([{"line": 0, "text": "안녕하세요"}])
        kwargs = fake.Anthropic.return_value.messages.create.call_args.kwargs
        self.assertEqual(kwargs["model"], "m")
        self.assertNotIn("fallbacks", kwargs)
        self.assertNotIn("betas", kwargs)
        self.assertEqual(fake.Anthropic.call_args.kwargs["max_retries"], 0)
        self.assertEqual(result, {"output": {"questions": [], "note": "none"}, "model": "m-served", "usage": {"inputTokens": 1200, "outputTokens": 900}, "stopReason": "end_turn"})
