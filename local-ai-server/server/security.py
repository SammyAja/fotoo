"""Validasi Host/Origin, token lokal, dan validasi unggahan gambar."""
import secrets

import cv2
import numpy as np
from fastapi import HTTPException, Request, UploadFile
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

from . import config

_TOKEN = config.get_token()


class GuardMiddleware(BaseHTTPMiddleware):
    """Menolak Host yang tidak dikenal (anti DNS rebinding) dan Origin yang tidak diizinkan."""
    async def dispatch(self, request: Request, call_next):
        if request.headers.get("host", "") not in config.ALLOWED_HOSTS:
            return JSONResponse({"detail": "Host tidak diizinkan"}, status_code=403)
        origin = request.headers.get("origin")
        if origin and origin.rstrip("/") not in config.ALLOWED_ORIGINS and request.method != "OPTIONS":
            return JSONResponse({"detail": "Origin tidak diizinkan"}, status_code=403)
        resp = await call_next(request)
        resp.headers["Cache-Control"] = "no-store"
        resp.headers["X-Content-Type-Options"] = "nosniff"
        return resp


def require_token(request: Request) -> None:
    got = request.headers.get("x-local-token", "")
    if not secrets.compare_digest(got.encode(), _TOKEN.encode()):
        raise HTTPException(401, "Token lokal salah atau belum diisi")


async def read_image(file: UploadFile, flags=cv2.IMREAD_UNCHANGED) -> np.ndarray:
    """Baca unggahan PNG/JPEG dengan batas ukuran, cek magic bytes, dan batas dimensi. Tidak menyimpan ke disk."""
    data = await file.read(config.MAX_UPLOAD + 1)
    if len(data) > config.MAX_UPLOAD:
        raise HTTPException(413, f"File terlalu besar (maks {config.MAX_UPLOAD // 1024 // 1024} MB)")
    if not (data.startswith(b"\x89PNG\r\n\x1a\n") or data.startswith(b"\xff\xd8\xff")):
        raise HTTPException(415, "Hanya PNG atau JPEG yang diterima")
    img = cv2.imdecode(np.frombuffer(data, np.uint8), flags)
    if img is None:
        raise HTTPException(400, "Gambar tidak bisa dibaca")
    h, w = img.shape[:2]
    if max(h, w) > config.MAX_SIDE or h * w > config.MAX_PIXELS:
        raise HTTPException(413, f"Dimensi terlalu besar (maks {config.MAX_SIDE}px per sisi)")
    return img
