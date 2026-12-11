# Aplikasi pendamping Android (untuk printer Bluetooth Classic / SPP)

Browser tidak bisa membuka koneksi SPP, jadi web dimuat di WebView dan data cetak dikirim lewat
`window.AndroidPrinter` (Kotlin). Dipakai hanya jika LP-T360 ternyata SPP. Jika BLE, jalur Web Bluetooth cukup.
File Kotlin ini belum saya kompilasi (tidak ada Android SDK di sini), jadi uji dulu di Android Studio.

## Langkah
1. Android Studio: New Project > Empty Views Activity, package `com.example.thermalphoto`, minSdk 24.
2. Tambah dependency di `app/build.gradle(.kts)`: `androidx.webkit:webkit` (versi terbaru) dan `androidx.appcompat:appcompat`.
3. Salin `PrinterBridge.kt` dan `MainActivity.kt` ke folder package, lalu samakan `AndroidManifest.xml`.
4. Salin isi folder web (`index.html`, `css/`, `js/`) ke `app/src/main/assets/www/`.
5. Pasangkan printer dulu lewat Pengaturan Bluetooth HP (PIN umum 0000 atau 1234). Aplikasi hanya menampilkan printer yang sudah dipasangkan.

## Batasan
- Tombol "Kamera" di dalam WebView belum jalan. Ambil foto dengan aplikasi kamera, lalu pilih lewat "Pilih foto".
- Status kertas habis tidak terbaca. Hanya kegagalan kirim data yang terdeteksi.
