// Encoder ESC/POS raster (GS v 0). Gambar dikirim per pita agar tidak melebihi buffer printer.
// Density/speed tidak ada di ESC/POS standar, jadi diabaikan di sini.
import { repack } from '../../BitmapConverter.js';
import { concat } from '../bytes.js';

export function encodeEscPos(p, o) {
  const { copies = 1, feedLines = 3, bandRows = 255 } = o;
  const data = repack(p, true), rb = p.rowBytes, parts = [Uint8Array.of(0x1b, 0x40)];
  let bands = 0;
  for (let c = 0; c < Math.max(1, copies | 0); c++) {
    for (let y = 0; y < p.height; y += bandRows) {
      const rows = Math.min(bandRows, p.height - y);
      parts.push(Uint8Array.of(0x1d, 0x76, 0x30, 0x00, rb & 255, rb >> 8, rows & 255, rows >> 8), data.subarray(y * rb, (y + rows) * rb));
      bands++;
    }
    parts.push(Uint8Array.of(0x1b, 0x64, feedLines));
  }
  return { bytes: concat(...parts), summary: `ESC @\nGS v 0 (raster ${rb * 8}x${p.height} dot, ${bands} pita)\nESC d ${feedLines}` };
}
