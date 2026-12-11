// Pengaturan cetak. Ukuran dan DPI bisa diubah; default sesuai LP-T360 (78 x 100 mm, 203 DPI).
export const DEFAULTS = {
  widthMm: 78, heightMm: 100, dpi: 203, marginMm: 2,
  density: 8, speed: 4, copies: 1, bleChunk: 100, bleDelay: 15, // paket BLE: nilai awal, sesuaikan saat uji
  protocol: 'tspl', media: 'gap', gapMm: 3, direction: 0, // sementara: sesuaikan setelah spesifikasi printer dipastikan
  mode: 'floyd', threshold: 128,
  brightness: 0, contrast: 0, exposure: 0, gamma: 1, sharpness: 0, grayAmount: 100,
  cropL: 0, cropR: 0, cropT: 0, cropB: 0,
  tBrightness: 0, tContrast: 0, // penyesuaian tahap thermal (setelah AI)
  aiLevel: 'balanced', aiBg: 'clean', maskSens: 50, maskGrow: 0, brushSize: 30,
  zoom: 1, offsetX: 0, offsetY: 0, rotate: 0,
};

export const mmToDots = (mm, dpi) => Math.round((mm / 25.4) * dpi);

export class PrintSettings {
  constructor() { this.v = { ...DEFAULTS }; }
  set(key, val) { this.v[key] = val; }
  reset(keys) { keys.forEach(k => (this.v[k] = DEFAULTS[k])); }
  // Lebar dibulatkan ke kelipatan 8 dot agar pas 1 byte per 8 piksel.
  get dots() {
    const w = Math.max(8, Math.round(mmToDots(this.v.widthMm, this.v.dpi) / 8) * 8);
    return { w, h: Math.max(8, mmToDots(this.v.heightMm, this.v.dpi)) };
  }
}
