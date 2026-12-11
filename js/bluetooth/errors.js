const MSG = {
  unsupported: 'Browser ini tidak mendukung Web Bluetooth. Pakai Chrome di Android, atau aplikasi pendamping Android.',
  off: 'Bluetooth tidak aktif. Nyalakan Bluetooth di HP lalu coba lagi.',
  security: 'Izin Bluetooth ditolak. Izinkan akses Bluetooth untuk aplikasi/browser ini.',
  notfound: 'Printer tidak ditemukan atau tidak dipilih. Pastikan printer menyala dan dekat dengan HP.',
  timeout: 'Koneksi ke printer terlalu lama. Cek printer, lalu coba lagi.',
  incompatible: 'Printer terhubung, tapi tidak ada jalur kirim data yang cocok. Isi UUID service tambahan (cek lewat nRF Connect) atau pakai Android Bridge (SPP).',
  lost: 'Koneksi ke printer terputus. Hubungkan ulang lalu cetak lagi.',
  write: 'Data gambar gagal terkirim. Dekatkan printer dan coba lagi.',
  cancelled: 'Pencetakan dibatalkan. Matikan lalu nyalakan printer jika masih menunggu data.',
  notconnected: 'Printer belum terhubung.',
  busy: 'Printer masih mencetak. Tunggu sampai selesai.',
};
export class PrinterError extends Error {
  constructor(code, detail) { super(MSG[code] || detail || 'Terjadi kesalahan pada printer.'); this.code = code; this.detail = detail; }
}
export function toPrinterError(e) {
  if (e instanceof PrinterError) return e;
  const map = { NotFoundError: 'notfound', SecurityError: 'security', NetworkError: 'lost', NotSupportedError: 'incompatible', InvalidStateError: 'lost' };
  return new PrinterError(map[e?.name] || 'unknown', e?.message);
}
