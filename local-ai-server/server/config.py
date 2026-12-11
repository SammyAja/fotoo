"""Konfigurasi server. Nilai bisa diubah lewat file .env (KEY=VALUE) di folder local-ai-server."""
import os
import secrets
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB_ROOT = ROOT.parent  # folder web (index.html, css/, js/)


def _load_env() -> None:
    f = ROOT / ".env"
    if f.exists():
        for line in f.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip())


_load_env()

HOST = "127.0.0.1"  # tetap, tidak bisa diubah lewat konfigurasi
PORT = int(os.getenv("AI_PORT", "8765"))
MODELS_DIR = Path(os.getenv("AI_MODELS_DIR", str(ROOT / "models")))
MAX_UPLOAD = int(os.getenv("AI_MAX_UPLOAD_MB", "15")) * 1024 * 1024
MAX_SIDE = 4096
MAX_PIXELS = 16_000_000
IDLE_UNLOAD_SEC = int(os.getenv("AI_IDLE_UNLOAD_SEC", "180"))
GPU_MEM_LIMIT_GB = float(os.getenv("AI_GPU_MEM_GB", "5.0"))  # batas arena VRAM ONNX Runtime (RTX 4060 Laptop = 8 GB)
DEFAULT_SEG = os.getenv("AI_SEG_MODEL", "birefnet-lite")
FORCE_CPU = os.getenv("AI_FORCE_CPU", "0") == "1"

_extra = [o.strip().rstrip("/") for o in os.getenv("AI_ALLOWED_ORIGINS", "").split(",") if o.strip()]
ALLOWED_ORIGINS = sorted({f"http://127.0.0.1:{PORT}", f"http://localhost:{PORT}", *_extra})
ALLOWED_HOSTS = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}

_DL = "https://github.com/danielgatis/rembg/releases/download/v0.0.0/"
MODELS = {
    "birefnet-lite": dict(kind="seg", label="BiRefNet general lite (Swin-T)", file="BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx",
                          url=_DL + "BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx", size=224005088, input=1024, norm=True),
    "birefnet-portrait": dict(kind="seg", label="BiRefNet portrait", file="BiRefNet-portrait-epoch_150.onnx",
                              url=_DL + "BiRefNet-portrait-epoch_150.onnx", size=972666916, input=1024, norm=True),
    "birefnet-general": dict(kind="seg", label="BiRefNet general", file="BiRefNet-general-epoch_244.onnx",
                             url=_DL + "BiRefNet-general-epoch_244.onnx", size=972666916, input=1024, norm=True),
    "isnet": dict(kind="seg", label="ISNet general use (ringan)", file="isnet-general-use.onnx",
                  url=_DL + "isnet-general-use.onnx", size=178648008, input=1024, norm=False),
    "dncnn": dict(kind="denoise", label="DnCNN grayscale blind denoiser", file="dncnn_gray_blind.onnx", url=None, size=None),
}
SEG_FALLBACK = ["birefnet-lite", "isnet"]


def model_path(name: str) -> Path | None:
    for d in (MODELS_DIR, ROOT / "models"):
        p = d / MODELS[name]["file"]
        if p.exists():
            return p
    return None


def get_token() -> str:
    """Token lokal: dibuat sekali, disimpan di .token (tidak pernah disajikan lewat web)."""
    f = ROOT / ".token"
    if not f.exists():
        f.write_text(secrets.token_urlsafe(24), encoding="utf-8")
    return f.read_text(encoding="utf-8").strip()
