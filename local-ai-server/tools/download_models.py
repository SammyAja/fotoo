"""Mengunduh model segmentasi sekali saja. Model yang sudah ada dengan ukuran benar dilewati (tidak diunduh ulang).
Pemakaian: python tools/download_models.py [birefnet-lite] [isnet] [birefnet-portrait] [birefnet-general]"""
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from server import config  # noqa: E402


def download(name: str) -> bool:
    cfg = config.MODELS.get(name)
    if not cfg or not cfg["url"]:
        print(f"[!] Model '{name}' tidak dikenal atau sudah disertakan.")
        return False
    config.MODELS_DIR.mkdir(parents=True, exist_ok=True)
    dest = config.MODELS_DIR / cfg["file"]
    if dest.exists() and dest.stat().st_size == cfg["size"]:
        print(f"[OK] {name}: sudah ada ({dest.stat().st_size / 1e6:.0f} MB), dilewati.")
        return True
    part = dest.with_suffix(dest.suffix + ".part")
    print(f"[..] Mengunduh {name} ({cfg['size'] / 1e6:.0f} MB) dari GitHub...")
    try:
        with urllib.request.urlopen(cfg["url"], timeout=60) as r, open(part, "wb") as f:
            done, last = 0, -1
            while chunk := r.read(1 << 20):
                f.write(chunk); done += len(chunk)
                pct = done * 100 // cfg["size"]
                if pct != last and pct % 10 == 0:
                    print(f"     {pct}%"); last = pct
        if part.stat().st_size != cfg["size"]:
            raise IOError(f"ukuran {part.stat().st_size} tidak sama dengan yang diharapkan {cfg['size']}")
        part.replace(dest)
        print(f"[OK] {name} tersimpan: {dest}")
        return True
    except Exception as e:  # noqa: BLE001
        part.unlink(missing_ok=True)
        print(f"[GAGAL] {name}: {e}\n        Periksa koneksi internet lalu jalankan ulang. Model lain tetap aman.")
        return False


if __name__ == "__main__":
    names = sys.argv[1:] or [config.DEFAULT_SEG]
    sys.exit(0 if all([download(n) for n in names]) else 1)
