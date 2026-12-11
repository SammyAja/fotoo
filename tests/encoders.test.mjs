// Jalankan: node tests/encoders.test.mjs
import assert from 'node:assert/strict';
import { pack } from '../js/BitmapConverter.js';
import { buildJob, chunk } from '../js/print/ThermalPrintEngine.js';

const base = { widthMm: 2, heightMm: 1, density: 8, speed: 4, copies: 2, media: 'gap', gapMm: 3, direction: 0 };
const bits = new Uint8Array(16 * 4); bits[0] = 1; // hanya piksel kiri-atas hitam
const p = pack(bits, 16, 4);

// TSPL: bit 0 = hitam
const t = buildJob(p, { ...base, protocol: 'tspl' });
const txt = new TextDecoder('latin1').decode(t.bytes);
assert(txt.startsWith('SIZE 2 mm,1 mm\r\nGAP 3 mm,0 mm\r\nDIRECTION 0,0\r\nDENSITY 8\r\nSPEED 4\r\nCLS\r\n'));
const cmd = 'BITMAP 0,0,2,4,0,', at = txt.indexOf(cmd) + cmd.length;
assert.equal(t.bytes[at], 0x7f); assert.equal(t.bytes[at + 1], 0xff);
assert([...t.bytes.slice(at + 2, at + 8)].every(b => b === 0xff));
assert(txt.endsWith('\r\nPRINT 1,2\r\n'));

// TSPL tanpa gap dan dengan blackIsZero:false
assert(new TextDecoder().decode(buildJob(p, { ...base, protocol: 'tspl', media: 'continuous' }).bytes).includes('GAP 0 mm,0 mm'));
assert.equal(buildJob(p, { ...base, protocol: 'tspl', blackIsZero: false }).bytes[at], 0x80);

// ESC/POS: bit 1 = hitam, 2 salinan
const e = buildJob(p, { ...base, protocol: 'escpos' }).bytes;
assert.deepEqual([...e.slice(0, 10)], [0x1b, 0x40, 0x1d, 0x76, 0x30, 0, 2, 0, 4, 0]);
assert.equal(e[10], 0x80);
assert.equal(e.length, 2 + 2 * (8 + 8 + 3));

// ESC/POS: gambar tinggi dipecah jadi pita 255 baris
const tall = pack(new Uint8Array(8 * 300), 8, 300);
const eb = buildJob(tall, { ...base, protocol: 'escpos', copies: 1 }).bytes;
let cmds = 0; for (let i = 0; i < eb.length - 2; i++) if (eb[i] === 0x1d && eb[i + 1] === 0x76 && eb[i + 2] === 0x30) cmds++;
assert.equal(cmds, 2);

assert.deepEqual(chunk(new Uint8Array(10), 4).map(c => c.length), [4, 4, 2]);
assert.throws(() => buildJob(p, { ...base, protocol: 'xyz' }));
console.log('Semua uji encoder lulus.');
