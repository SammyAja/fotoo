// Memilih protokol dan membangun data cetak dari bitmap 1-bit. Belum mengirim apa pun (itu tugas Fase 3).
import { encodeTspl } from './protocols/TsplEncoder.js';
import { encodeEscPos } from './protocols/EscPosEncoder.js';

export const PROTOCOLS = {
  tspl: { label: 'TSPL (printer label)', encode: encodeTspl },
  escpos: { label: 'ESC/POS raster', encode: encodeEscPos },
};

export function buildJob(packed, settings, overrides = {}) {
  const o = { ...settings, ...overrides };
  const proto = PROTOCOLS[o.protocol];
  if (!proto) throw new Error('Protokol printer tidak dikenal. Pilih TSPL atau ESC/POS.');
  if (!packed || !packed.width || packed.width % 8 !== 0) throw new Error('Bitmap belum siap atau lebarnya tidak valid.');
  const { bytes, summary } = proto.encode(packed, o);
  return { protocol: o.protocol, bytes, size: bytes.length, summary };
}

// Memecah data untuk dikirim bertahap (ukuran paket ditentukan transport di Fase 3).
export function chunk(bytes, size) {
  const out = [];
  for (let i = 0; i < bytes.length; i += size) out.push(bytes.subarray(i, i + size));
  return out;
}
