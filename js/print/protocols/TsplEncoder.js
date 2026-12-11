// Encoder TSPL (bahasa printer label). Mengembalikan { bytes, summary }.
// Catatan: pada TSPL BITMAP, bit 0 = titik hitam (blackIsZero:true). Jika hasil cetak terbalik, ubah ke false.
import { repack } from '../../BitmapConverter.js';
import { ascii, concat } from '../bytes.js';

const n = v => String(Number(v));

export function encodeTspl(p, o) {
  const { widthMm, heightMm, density = 8, speed = 4, copies = 1, media = 'gap', gapMm = 3, direction = 0, blackIsZero = true } = o;
  const mediaCmd = media === 'continuous' ? 'GAP 0 mm,0 mm'
    : media === 'blackmark' ? `BLINE ${n(gapMm)} mm,0 mm`
    : `GAP ${n(gapMm)} mm,0 mm`;
  const lines = [
    `SIZE ${n(widthMm)} mm,${n(heightMm)} mm`, mediaCmd, `DIRECTION ${direction},0`,
    `DENSITY ${Math.min(15, Math.max(0, density | 0))}`, `SPEED ${n(speed)}`, 'CLS',
  ];
  const bitmapCmd = `BITMAP 0,0,${p.rowBytes},${p.height},0,`;
  const head = ascii(lines.join('\r\n') + '\r\n' + bitmapCmd);
  const tail = ascii(`\r\nPRINT 1,${Math.max(1, copies | 0)}\r\n`);
  const bytes = concat(head, repack(p, !blackIsZero), tail);
  return { bytes, summary: [...lines, `${bitmapCmd}<${p.rowBytes * p.height} byte>`, `PRINT 1,${copies}`].join('\n') };
}
