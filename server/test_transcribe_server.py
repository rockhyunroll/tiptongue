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

    def test_not_configured_without_sdk(self):
        import sys
        from unittest import mock

        import question_generator

        with mock.patch.dict(sys.modules, {"anthropic": None}):
            with self.assertRaises(question_generator.NotConfigured):
                question_generator.generate([{"line": 0, "text": "안녕하세요"}])
