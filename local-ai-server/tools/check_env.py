"""Diagnosis lingkungan: Python, ONNX Runtime, driver NVIDIA, dan uji nyata apakah CUDA benar-benar dipakai."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

print(f"Python        : {sys.version.split()[0]}")
try:
    import onnxruntime as ort
    import cv2, fastapi, numpy  # noqa: F401, E401
except ImportError as e:
    print(f"[GAGAL] Paket belum terpasang ({e}). Jalankan setup.bat.")
    sys.exit(1)

from server import config, gpu  # noqa: E402

print(f"ONNX Runtime  : {ort.__version__}  providers={ort.get_available_providers()}")
smi = gpu.nvidia_smi()
if smi:
    print(f"GPU (smi)     : {smi['name']} | VRAM {smi['vram_used_mb']}/{smi['vram_total_mb']} MB | driver {smi['driver']}")
else:
    print("GPU (smi)     : nvidia-smi tidak ditemukan. Pasang driver NVIDIA terbaru (Game Ready/Studio).")

p = config.model_path("dncnn")
if not p:
    print("[GAGAL] models/dncnn_gray_blind.onnx tidak ada. Jalankan: python tools/export_dncnn.py")
    sys.exit(1)

import numpy as np  # noqa: E402
x = np.random.rand(1, 1, 256, 256).astype(np.float32)
so = ort.SessionOptions(); so.log_severity_level = 3
for label, prov in (("CUDA", ["CUDAExecutionProvider", "CPUExecutionProvider"]), ("CPU", ["CPUExecutionProvider"])):
    try:
        s = ort.InferenceSession(str(p), so, providers=prov)
        used = s.get_providers()[0]
        s.run(None, {s.get_inputs()[0].name: x})
        ok = (label == "CUDA" and used == "CUDAExecutionProvider") or label == "CPU"
        print(f"Uji {label:<9}: {'OK, berjalan di ' + used if ok else 'GAGAL, ONNX Runtime jatuh ke ' + used}")
        if label == "CUDA" and used == "CUDAExecutionProvider":
            print("\n==> HASIL: CUDA aktif. Inferensi AI akan memakai GPU NVIDIA.")
            sys.exit(0)
    except Exception as e:  # noqa: BLE001
        print(f"Uji {label:<9}: GAGAL ({str(e).splitlines()[0][:120]})")
print("\n==> HASIL: berjalan di CPU (lebih lambat). Penyebab umum: driver NVIDIA lama, DLL CUDA/cuDNN 12 tidak termuat,")
print("    atau paket 'onnxruntime' (CPU) terpasang bersamaan dengan 'onnxruntime-gpu'. setup.bat sudah mencoba memperbaikinya.")
sys.exit(0)  # tetap lanjut: server bisa jalan di CPU
