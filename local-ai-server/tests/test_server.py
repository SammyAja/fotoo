"""Jalankan dari folder local-ai-server:  python -m unittest tests.test_server -v
Uji keamanan selalu jalan. Uji model hanya jika model sudah diunduh (lewati otomatis jika belum)."""
import json
import os
import sys
import unittest
from pathlib import Path

os.environ.setdefault("AI_ALLOWED_ORIGINS", "https://studio.example.vercel.app")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import cv2  # noqa: E402
import numpy as np  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from server import config  # noqa: E402
from server.main import app  # noqa: E402

c = TestClient(app, base_url=f"http://127.0.0.1:{config.PORT}")
TOK = {"X-Local-Token": config.get_token()}
HAS_SEG = any(config.model_path(n) for n in ("birefnet-lite", "isnet", "birefnet-portrait", "birefnet-general"))


def png(a):
    return cv2.imencode(".png", a)[1].tobytes()


class Security(unittest.TestCase):
    def test_health_open_but_validated(self):
        self.assertEqual(c.get("/health").json()["status"], "online")
        self.assertEqual(c.get("/health", headers={"Origin": "https://evil.example"}).status_code, 403)
        ok = c.get("/health", headers={"Origin": "https://studio.example.vercel.app"})
        self.assertEqual(ok.headers["access-control-allow-origin"], "https://studio.example.vercel.app")

    def test_rejects_foreign_host(self):
        self.assertEqual(TestClient(app, base_url="http://evil.example:8765").get("/health").status_code, 403)

    def test_token_required(self):
        for p in ("/gpu-status", "/model-status"):
            self.assertEqual(c.get(p).status_code, 401)
            self.assertEqual(c.get(p, headers={"X-Local-Token": "salah"}).status_code, 401)
            self.assertEqual(c.get(p, headers=TOK).status_code, 200)

    def test_token_file_not_served(self):
        for p in ("/.token", "/../.token", "/server/config.py", "/local-ai-server/.token"):
            self.assertIn(c.get(p).status_code, (404, 405))

    def test_upload_validation(self):
        self.assertEqual(c.post("/remove-background", headers=TOK, files={"image": ("a.png", b"GIF89a....", "image/png")}).status_code, 415)
        big = b"\x89PNG\r\n\x1a\n" + b"0" * (config.MAX_UPLOAD + 10)
        self.assertEqual(c.post("/remove-background", headers=TOK, files={"image": ("a.png", big, "image/png")}).status_code, 413)
        self.assertEqual(c.post("/advanced-cleanup", headers=TOK, files={"image": ("g.png", png(np.zeros((8, 8), np.uint8)), "image/png")}).status_code, 422)

    def test_gpu_status_is_honest(self):
        j = c.get("/gpu-status", headers=TOK).json()
        self.assertIn("cuda_available", j)
        if not j["cuda_available"]:
            self.assertIn("CPU", j["note"])


class Processing(unittest.TestCase):
    def test_thermal_optimize(self):
        g = np.tile(np.linspace(0, 255, 64, dtype=np.uint8), (64, 1))
        for mode in ("floyd", "atkinson", "threshold"):
            r = c.post("/thermal-optimize", headers=TOK, files={"image": ("g.png", png(g), "image/png")}, data={"mode": mode})
            self.assertEqual(r.status_code, 200)
            out = cv2.imdecode(np.frombuffer(r.content, np.uint8), 0)
            self.assertTrue(set(np.unique(out)) <= {0, 255})  # benar-benar 1-bit
            self.assertIn("density", json.loads(r.headers["x-ai-meta"]))

    def test_cleanup_preserves_subject(self):
        rng = np.random.default_rng(1)
        g = np.clip(120 + rng.normal(0, 25, (200, 160)), 0, 255).astype(np.uint8)
        g[60:150, 40:120] = 200; g[90:96, 60:66] = 30  # subjek + "mata"
        m = np.zeros((200, 160), np.uint8); m[60:150, 40:120] = 255
        r = c.post("/advanced-cleanup", headers=TOK, files={"image": ("g.png", png(g), "image/png"), "mask": ("m.png", png(m), "image/png")},
                   data={"level": "balanced", "background": "clean"})
        self.assertEqual(r.status_code, 200)
        meta = json.loads(r.headers["x-ai-meta"]); out = cv2.imdecode(np.frombuffer(r.content, np.uint8), 0)
        self.assertLess(meta["stats"]["subject"], 5)
        self.assertLess(out[92, 62], 100)                          # detail gelap di subjek tidak hilang
        self.assertLess(out[:40].std(), g[:40].std() * 0.5)        # noise background turun
        self.assertIn(meta["device"], ("GPU (CUDA)", "CPU"))       # perangkat dilaporkan apa adanya

    @unittest.skipUnless(HAS_SEG, "model segmentasi belum diunduh")
    def test_remove_background(self):
        img = np.full((256, 256, 3), 230, np.uint8); cv2.circle(img, (128, 128), 70, (40, 60, 200), -1)
        small = "isnet" if config.model_path("isnet") else None  # model terkecil yang ada (uji cepat)
        r = c.post("/remove-background", headers=TOK, files={"image": ("c.png", png(img), "image/png")}, data={"model": small} if small else None)
        self.assertEqual(r.status_code, 200)
        a = cv2.imdecode(np.frombuffer(r.content, np.uint8), 0)
        self.assertEqual(a.shape, (256, 256)); self.assertGreater(int(a[128, 128]), 128)


if __name__ == "__main__":
    unittest.main()
