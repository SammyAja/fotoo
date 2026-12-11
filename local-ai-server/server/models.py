"""Manajer model: muat saat dibutuhkan, bongkar saat idle, fallback CPU, dan laporan perangkat yang jujur."""
import gc
import threading
import time

import numpy as np
import onnxruntime as ort

from . import config, gpu

_OOM = ("out of memory", "failed to allocate", "cudaerrormemoryallocation", "cuda failure 2", "bfc_arena", "alloc")


class ModelError(RuntimeError):
    pass


class Loaded:
    def __init__(self, session, device, load_ms, reason=None):
        self.session, self.device, self.load_ms, self.reason = session, device, load_ms, reason
        self.last_used = time.time()


class ModelManager:
    def __init__(self):
        self.sessions: dict[str, Loaded] = {}
        self.loading: set[str] = set()
        self.lock = threading.RLock()
        self.run_lock = threading.Lock()  # satu inferensi pada satu waktu (satu GPU)
        threading.Thread(target=self._sweeper, daemon=True).start()

    # ---- pemuatan ----
    def _make(self, name: str, force_cpu: bool) -> Loaded:
        path = config.model_path(name)
        if not path:
            raise ModelError(f"Model '{name}' belum diunduh. Jalankan setup.bat atau tools/download_models.py {name}.")
        so = ort.SessionOptions()
        so.log_severity_level = 3
        want_gpu = gpu.cuda_available() and not force_cpu and not config.FORCE_CPU
        providers = ["CPUExecutionProvider"]
        if want_gpu:
            providers = [("CUDAExecutionProvider", {
                "device_id": 0, "arena_extend_strategy": "kSameAsRequested",
                "gpu_mem_limit": int(config.GPU_MEM_LIMIT_GB * 1024 ** 3), "cudnn_conv_algo_search": "HEURISTIC",
            }), "CPUExecutionProvider"]
        t = time.time()
        sess = ort.InferenceSession(str(path), so, providers=providers)
        actual = sess.get_providers()[0]
        on_gpu = actual == "CUDAExecutionProvider"
        reason = None
        if want_gpu and not on_gpu:
            reason = "CUDA diminta tetapi ONNX Runtime jatuh ke CPU (cek DLL CUDA/cuDNN)"
        elif not want_gpu:
            reason = "CUDA tidak tersedia atau dinonaktifkan" if not force_cpu else "fallback CPU"
        return Loaded(sess, "GPU (CUDA)" if on_gpu else "CPU", int((time.time() - t) * 1000), reason)

    def get(self, name: str, force_cpu: bool = False) -> Loaded:
        with self.lock:
            cur = self.sessions.get(name)
            if cur and not (force_cpu and cur.device != "CPU"):
                cur.last_used = time.time()
                return cur
            if cur:
                self.unload(name)
            if config.MODELS[name]["kind"] == "seg":  # hanya satu model segmentasi di memori
                for other in [n for n in self.sessions if config.MODELS[n]["kind"] == "seg" and n != name]:
                    self.unload(other)
            self.loading.add(name)
            try:
                loaded = self._make(name, force_cpu)
            finally:
                self.loading.discard(name)
            self.sessions[name] = loaded
            return loaded

    def unload(self, name: str | None = None) -> list[str]:
        with self.lock:
            names = [name] if name else list(self.sessions)
            done = []
            for n in names:
                if self.sessions.pop(n, None) is not None:
                    done.append(n)
            gc.collect()  # sesi ONNX Runtime yang dilepas ikut membebaskan VRAM
            return done

    def _sweeper(self):
        while True:
            time.sleep(15)
            now = time.time()
            with self.lock:
                for n, s in list(self.sessions.items()):
                    if now - s.last_used > config.IDLE_UNLOAD_SEC:
                        self.unload(n)

    # ---- inferensi ----
    def run(self, name: str, feed_fn):
        """feed_fn(session) -> outputs. Mengembalikan (outputs, info). Jika VRAM habis, ulangi di CPU dan lapor jujur."""
        with self.run_lock:
            t0 = time.time()
            loaded = self.get(name)
            fallback = None
            try:
                outs = feed_fn(loaded.session)
            except Exception as e:  # noqa: BLE001
                if loaded.device != "CPU" and any(k in str(e).lower() for k in _OOM):
                    self.unload(name)
                    loaded = self.get(name, force_cpu=True)
                    fallback = "VRAM tidak cukup, diulang di CPU"
                    outs = feed_fn(loaded.session)
                else:
                    raise
            loaded.last_used = time.time()
            smi = gpu.nvidia_smi()
            info = {"model": name, "device": loaded.device, "ms": int((time.time() - t0) * 1000),
                    "fallback": fallback or loaded.reason, "vram_used_mb": smi["vram_used_mb"] if smi else None,
                    "vram_total_mb": smi["vram_total_mb"] if smi else None}
            return outs, info

    def status(self) -> dict:
        out = {}
        for n, c in config.MODELS.items():
            p = config.model_path(n)
            s = self.sessions.get(n)
            out[n] = {"label": c["label"], "kind": c["kind"], "downloaded": bool(p),
                      "size_mb": round(p.stat().st_size / 1e6, 1) if p else None,
                      "state": "loading" if n in self.loading else "ready" if s else "unloaded",
                      "device": s.device if s else None, "load_ms": s.load_ms if s else None}
        return out

    def devices(self) -> dict:
        return {n: s.device for n, s in self.sessions.items()}


manager = ModelManager()
