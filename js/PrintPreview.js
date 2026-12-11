import { pixel } from './BitmapConverter.js';
// Menggambar bitmap 1-bit (data yang nanti dikirim ke printer) dengan tampilan kertas thermal.
export function drawBitmap(canvas, p) {
  canvas.width = p.width; canvas.height = p.height;
  const ctx = canvas.getContext('2d'), img = ctx.createImageData(p.width, p.height);
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
    const k = (y * p.width + x) * 4, on = pixel(p, x, y);
    img.data[k] = on ? 34 : 246; img.data[k + 1] = on ? 32 : 243; img.data[k + 2] = on ? 38 : 234; img.data[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

export function drawOriginal(canvas, src) {
  canvas.width = src.width; canvas.height = src.height;
  canvas.getContext('2d').drawImage(src, 0, 0);
}

export function drawRGBA(canvas, w, h, rgba) {
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
}

// Grayscale Float32; mask (opsional) memberi rona ungu pada area yang dianggap subjek.
export function drawGray(canvas, g, w, h, mask) {
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d'), img = ctx.createImageData(w, h);
  for (let i = 0, k = 0; i < g.length; i++, k += 4) {
    const v = g[i], m = mask ? mask[i] * 0.35 : 0;
    img.data[k] = v * (1 - m) + 109 * m; img.data[k + 1] = v * (1 - m) + 79 * m; img.data[k + 2] = v * (1 - m) + 194 * m; img.data[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
