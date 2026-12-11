// Mengemas bit hitam-putih menjadi bitmap 1-bit: 8 piksel per byte, bit paling kiri = MSB.
// Default 1 = hitam (konvensi ESC/POS). TSPL BITMAP memakai 0 = hitam, jadi encoder Fase 2 memakai invert:true.
export function pack(bits, w, h, { invert = false } = {}) {
  const rowBytes = Math.ceil(w / 8), data = new Uint8Array(rowBytes * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    if (bits[y * w + x]) data[y * rowBytes + (x >> 3)] |= 0x80 >> (x & 7);
  if (invert) for (let i = 0; i < data.length; i++) data[i] ^= 0xff;
  return { data, rowBytes, width: w, height: h, inverted: invert };
}

export function pixel(p, x, y) {
  const on = (p.data[y * p.rowBytes + (x >> 3)] & (0x80 >> (x & 7))) !== 0;
  return p.inverted ? !on : on; // true = hitam
}

// Uji: bitmap yang dikemas harus identik dengan bit sumbernya.
export function selfCheck(bits, p) {
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++)
    if (pixel(p, x, y) !== !!bits[y * p.width + x]) return false;
  return true;
}

export function blackRatio(bits) {
  let n = 0;
  for (let i = 0; i < bits.length; i++) n += bits[i];
  return n / bits.length;
}

// Kanvas murni hitam (0,0,0) dan putih (255,255,255) tanpa abu-abu, untuk ekspor PNG simulasi.
export function toMonoCanvas(p) {
  const c = document.createElement('canvas');
  c.width = p.width; c.height = p.height;
  const ctx = c.getContext('2d'), img = ctx.createImageData(p.width, p.height);
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
    const k = (y * p.width + x) * 4, v = pixel(p, x, y) ? 0 : 255;
    img.data[k] = img.data[k + 1] = img.data[k + 2] = v; img.data[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// Data bitmap dengan nilai bit hitam yang diminta (1 untuk ESC/POS, 0 untuk TSPL).
export function repack(p, blackIsOne) {
  const current = p.inverted ? 0 : 1;
  if (current === (blackIsOne ? 1 : 0)) return p.data;
  return p.data.map(b => b ^ 0xff);
}
