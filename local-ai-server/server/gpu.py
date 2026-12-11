"""Status GPU/CUDA yang jujur: dibaca dari nvidia-smi dan dari provider yang benar-benar dipakai ONNX Runtime."""
import subprocess

import onnxruntime as ort

try:  # ORT >= 1.21: muat DLL CUDA/cuDNN dari paket pip nvidia-* (atau PyTorch bila ada)
    ort.preload_dlls()
except Exception:
    pass


def nvidia_smi() -> dict | None:
    try:
        out = subprocess.run(
            ["nvidia-smi", "--query-gpu=name,memory.total,memory.used,driver_version,temperature.gpu", "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=5, check=True).stdout.strip().splitlines()[0]
        name, total, used, driver, temp = [x.strip() for x in out.split(",")]
        return dict(name=name, vram_total_mb=int(total), vram_used_mb=int(used), driver=driver, temperature_c=int(temp))
    except Exception:
        return None


def cuda_available() -> bool:
    return "CUDAExecutionProvider" in ort.get_available_providers()


def gpu_status(loaded_devices: dict) -> dict:
    smi = nvidia_smi()
    return {
        "nvidia_smi": smi,
        "onnxruntime": ort.__version__,
        "providers_available": ort.get_available_providers(),
        "cuda_available": cuda_available(),
        "models_device": loaded_devices,  # perangkat yang benar-benar dipakai tiap model yang sedang dimuat
        "note": None if cuda_available() else "CUDAExecutionProvider tidak tersedia: semua proses berjalan di CPU. Jalankan tools/check_env.py untuk diagnosis.",
    }
