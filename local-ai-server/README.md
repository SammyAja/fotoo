# Server AI Lokal — Thermal Photo Studio

Alur: **Website (Vercel) → server lokal 127.0.0.1 → GPU NVIDIA (CUDA) → pemrosesan gambar → cetak thermal**.
Foto hanya diproses di laptop ini. Tidak ada API cloud dan tidak ada biaya. Foto tidak ditulis ke disk.

## Instalasi (sekali)
1. Pasang **driver NVIDIA** terbaru (cek dengan `nvidia-smi` di Command Prompt).
2. Pasang **Python 3.12** dari python.org, centang "Add python.exe to PATH".
3. Klik dua kali `setup.bat`. Ia membuat `.venv`, memasang paket (termasuk CUDA 12 dan cuDNN 9 dari pip, sekitar 2 GB), menanyakan alamat Vercel Anda, menjalankan diagnosis CUDA, lalu mengunduh model BiRefNet lite (224 MB) sekali saja.

## Menjalankan
Klik dua kali `start-ai-server.bat`. Ia memeriksa Python dan CUDA, melewati unduhan jika model sudah ada, lalu menjalankan server dan menampilkan **Token**.
Model dimuat saat pertama dipakai dan dibongkar otomatis setelah 180 detik tidak dipakai (VRAM kembali bebas).

## Menghubungkan website
**Opsi A, website Vercel (HTTPS) ke server lokal.** Di tahap *2 AI Cleanup* isi alamat `http://127.0.0.1:8765` dan token, lalu tekan **Hubungkan**.
Chrome/Edge akan meminta izin "Jaringan lokal/Loopback" (Local Network Access): pilih Izinkan. Jika sudah terlanjur memblokir, buka ikon gembok > Setelan situs.
Alamat Vercel harus terdaftar di `.env` (`AI_ALLOWED_ORIGINS=https://nama-app.vercel.app`), lalu jalankan ulang server.

**Opsi B, tanpa CORS/izin browser.** Buka `http://127.0.0.1:8765` (website yang sama disajikan oleh server lokal). Web Bluetooth tetap bisa dipakai karena 127.0.0.1 termasuk secure context.

## Endpoint
`GET /health` (tanpa token), `GET /gpu-status`, `GET /model-status`, `POST /remove-background`, `POST /advanced-cleanup`, `POST /thermal-optimize`, `POST /unload`.
Semua selain `/health` memerlukan header `X-Local-Token`.

## Keamanan
Hanya listen di 127.0.0.1 (tidak bisa diubah lewat konfigurasi); validasi header Host (anti DNS rebinding) dan Origin; token acak di `.token` (tidak pernah disajikan lewat web); hanya PNG/JPEG, maks 15 MB dan 4096 px; tidak ada penyimpanan foto.

## GPU, VRAM, dan model
- Perangkat yang dilaporkan adalah yang benar-benar dipakai ONNX Runtime. Jika CUDA gagal dimuat, server berjalan di CPU dan mengatakannya.
- Presisi FP32 (TF32 pada RTX 40-series). **FP16 belum diterapkan.** BiRefNet FP16 sering bermasalah saat konversi dan tidak bisa saya uji tanpa GPU.
- Batas arena VRAM 5 GB (`AI_GPU_MEM_GB`). Jika VRAM habis, proses diulang di CPU dan dilaporkan sebagai fallback.
- `birefnet-lite` (224 MB) adalah default. `birefnet-portrait` dan `birefnet-general` (973 MB) lebih detail untuk rambut tetapi butuh VRAM jauh lebih besar; coba hanya jika `birefnet-lite` kurang rapi: `python tools\download_models.py birefnet-portrait`, lalu `AI_SEG_MODEL=birefnet-portrait` di `.env`. `isnet` (179 MB) adalah cadangan ringan.
- RMBG tidak dipakai: RMBG-2.0 berlisensi non-komersial dan harus disetujui lewat akun Hugging Face; BiRefNet berlisensi MIT.
- Denoise: DnCNN grayscale blind (KAIR, MIT), sekitar 2,7 MB, sudah disertakan. Model ini dilatih pada noise Gaussian, jadi pada foto dengan noise sensor yang berat hasilnya bisa kurang sempurna.

## Uji
    python -m unittest tests.test_server -v      (dari folder local-ai-server)
    python tools\check_env.py                    (diagnosis CUDA nyata)
