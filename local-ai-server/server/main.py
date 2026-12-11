"""Server AI lokal Thermal Photo Studio. Hanya listen di 127.0.0.1."""
import json
import time

import cv2
import numpy as np
import uvicorn
from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from . import config, gpu, thermal
from .cleanup import advanced_cleanup
from .models import ModelError, manager
from .security import GuardMiddleware, read_image, require_token
from .segmentation import segment

VERSION = "1.0.0"
app = FastAPI(title="Thermal Photo Studio Local AI", docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(GuardMiddleware)
app.add_middleware(CORSMiddleware, allow_origins=config.ALLOWED_ORIGINS, allow_methods=["GET", "POST", "OPTIONS"],
                   allow_headers=["X-Local-Token", "Content-Type"], expose_headers=["X-AI-Meta"], max_age=600)


@app.exception_handler(ModelError)
async def _model_error(_, e: ModelError):
    return JSONResponse({"detail": str(e)}, status_code=503)


def _png(img: np.ndarray, meta: dict) -> Response:
    ok, buf = cv2.imencode(".png", img)
    if not ok:
        raise HTTPException(500, "Gagal membuat PNG")
    return Response(buf.tobytes(), media_type="image/png", headers={"X-AI-Meta": json.dumps(meta)})


def _gray(img: np.ndarray) -> np.ndarray:
    if img.ndim == 3:
        img = cv2.cvtColor(img[:, :, :3], cv2.COLOR_BGR2GRAY)
    if img.dtype != np.uint8:
        img = (img / 256).astype(np.uint8) if img.dtype == np.uint16 else img.astype(np.uint8)
    return img


@app.get("/health")
def health():
    return {"status": "online", "version": VERSION, "auth_required": True, "time": int(time.time())}


@app.get("/gpu-status", dependencies=[Depends(require_token)])
def gpu_status():
    return gpu.gpu_status(manager.devices())


@app.get("/model-status", dependencies=[Depends(require_token)])
def model_status():
    return {"models": manager.status(), "default_segmentation": config.DEFAULT_SEG, "idle_unload_sec": config.IDLE_UNLOAD_SEC}


@app.post("/unload", dependencies=[Depends(require_token)])
def unload():
    return {"unloaded": manager.unload()}


@app.post("/remove-background", dependencies=[Depends(require_token)])
async def remove_background(image: UploadFile = File(...), model: str | None = Form(None)):
    bgr = await read_image(image, cv2.IMREAD_COLOR)
    alpha, info = segment(bgr, model)
    return _png(alpha, info)


@app.post("/advanced-cleanup", dependencies=[Depends(require_token)])
async def advanced_cleanup_ep(image: UploadFile = File(...), mask: UploadFile | None = File(None), color: UploadFile | None = File(None),
                              level: str = Form("balanced"), background: str = Form("clean"), model: str | None = Form(None)):
    if level not in ("light", "balanced", "strong") or background not in ("clean", "white"):
        raise HTTPException(422, "level atau background tidak valid")
    gray = _gray(await read_image(image))
    seg_info = None
    if mask is not None:
        m = _gray(await read_image(mask))
    elif color is not None:
        m, seg_info = segment(await read_image(color, cv2.IMREAD_COLOR), model)
    else:
        raise HTTPException(422, "Kirim 'mask' atau 'color' agar subjek diketahui")
    if m.shape != gray.shape:
        m = cv2.resize(m, (gray.shape[1], gray.shape[0]), interpolation=cv2.INTER_LINEAR)
    out, stats, info = advanced_cleanup(gray, m.astype(np.float32) / 255.0, level, background)
    return _png(out, {**info, "stats": stats, "segmentation": seg_info})


@app.post("/thermal-optimize", dependencies=[Depends(require_token)])
async def thermal_optimize(image: UploadFile = File(...), mode: str = Form("floyd"), threshold: float = Form(128), brightness: float = Form(0),
                           contrast: float = Form(0), density: int = Form(8), dpi: int = Form(203), width_dots: int | None = Form(None)):
    if mode not in ("floyd", "atkinson", "threshold"):
        raise HTTPException(422, "mode tidak valid")
    g = _gray(await read_image(image)).astype(np.float64)
    if width_dots:
        wd = max(8, min(2048, width_dots // 8 * 8))
        g = cv2.resize(g, (wd, int(g.shape[0] * wd / g.shape[1])), interpolation=cv2.INTER_AREA)
    t0 = time.time()
    bits = thermal.dither(thermal.tone(g, brightness, contrast), mode, threshold)
    meta = {"device": "CPU (dithering)", "ms": int((time.time() - t0) * 1000), "size": [int(bits.shape[1]), int(bits.shape[0])],
            "density": thermal.density(bits, density, dpi)}
    return _png(np.where(bits == 1, 0, 255).astype(np.uint8), meta)


# Antarmuka web disajikan dari server yang sama (alternatif tanpa CORS/LNA). Hanya index.html, css/, js/ — bukan folder server.
if (config.WEB_ROOT / "index.html").exists():
    @app.get("/", include_in_schema=False)
    def index():
        return FileResponse(config.WEB_ROOT / "index.html")
    app.mount("/css", StaticFiles(directory=config.WEB_ROOT / "css"), name="css")
    app.mount("/js", StaticFiles(directory=config.WEB_ROOT / "js"), name="js")


def main():
    smi = gpu.nvidia_smi()
    print("=" * 60)
    print(f" Thermal Photo Studio - Server AI Lokal v{VERSION}")
    print(f" Alamat   : http://127.0.0.1:{config.PORT}  (hanya komputer ini)")
    print(f" Token    : {config.get_token()}   (tempel di kolom Token pada website)")
    print(f" GPU      : {smi['name'] + ', VRAM ' + str(smi['vram_total_mb']) + ' MB' if smi else 'nvidia-smi tidak ditemukan'}")
    print(f" CUDA ORT : {'tersedia' if gpu.cuda_available() else 'TIDAK tersedia (CPU saja)'}")
    print(f" Origin   : {', '.join(config.ALLOWED_ORIGINS)}")
    print(" Tekan Ctrl+C untuk berhenti.")
    print("=" * 60)
    uvicorn.run(app, host=config.HOST, port=config.PORT, log_level="warning", access_log=False)


if __name__ == "__main__":
    main()
