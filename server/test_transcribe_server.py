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
