// Klien untuk server AI lokal (FastAPI di 127.0.0.1). Foto hanya dikirim ke komputer ini, tidak ke layanan eksternal.
const DEFAULT_URL = 'http://127.0.0.1:8765';

export class LocalAiError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// Izin "Loopback network" Chrome (Local Network Access). Jangan menembak request tanpa klik pengguna jika masih 'prompt'.
export async function lnaState() {
  if (!navigator.permissions?.query) return 'prompt';
  try { return (await navigator.permissions.query({ name: 'loopback-network' })).state; } catch { return 'prompt'; }
}

export class LocalAiClient {
  constructor() {
    this.url = localStorage.getItem('localAi.url') || DEFAULT_URL;
    this.token = localStorage.getItem('localAi.token') || '';
  }
  save(url, token) {
    this.url = (url || DEFAULT_URL).replace(/\/$/, ''); this.token = token || '';
    localStorage.setItem('localAi.url', this.url); localStorage.setItem('localAi.token', this.token);
  }

  async _fetch(path, { method = 'GET', body, timeout = 15000, auth = true } = {}) {
    const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), timeout);
    const init = { method, body, signal: ctrl.signal, mode: 'cors', cache: 'no-store', headers: {} };
    if (auth) init.headers['X-Local-Token'] = this.token;
    init.targetAddressSpace = 'loopback'; // izinkan https -> http://127.0.0.1 setelah izin pengguna (Chrome LNA)
    let res;
    try { res = await fetch(this.url + path, init); }
    catch (e) {
      throw new LocalAiError(e.name === 'AbortError' ? 'timeout' : 'offline',
        e.name === 'AbortError' ? 'Server lokal terlalu lama merespons.' : 'Server lokal tidak terjangkau. Pastikan start-ai-server.bat berjalan dan situs ini diizinkan mengakses jaringan lokal.');
    } finally { clearTimeout(timer); }
    if (res.status === 401) throw new LocalAiError('auth', 'Token lokal salah atau kosong.');
    if (!res.ok) {
      let d = ''; try { d = (await res.json()).detail; } catch { /* abaikan */ }
      throw new LocalAiError('http', `Server lokal menolak (${res.status}): ${d || res.statusText}`);
    }
    return res;
  }

  async health() { return (await this._fetch('/health', { auth: false })).json(); }
  async gpuStatus() { return (await this._fetch('/gpu-status')).json(); }
  async modelStatus() { return (await this._fetch('/model-status')).json(); }
  async unload() { return (await this._fetch('/unload', { method: 'POST' })).json(); }

  async _image(path, form, timeout = 180000) {
    const res = await this._fetch(path, { method: 'POST', body: form, timeout });
    let meta = {}; try { meta = JSON.parse(res.headers.get('X-AI-Meta') || '{}'); } catch { /* abaikan */ }
    return { blob: await res.blob(), meta };
  }
  removeBackground(colorPng, model) {
    const f = new FormData(); f.append('image', colorPng, 'color.png'); if (model) f.append('model', model);
    return this._image('/remove-background', f);
  }
  // Ketuk untuk memilih: points = [[x, y, 1|0], ...] dalam piksel gambar (1 = pilih, 0 = kecualikan).
  segmentPoints(colorPng, points, refine = true) {
    const f = new FormData(); f.append('image', colorPng, 'color.png'); f.append('points', JSON.stringify(points)); f.append('refine', String(refine));
    return this._image('/segment-point', f);
  }
  advancedCleanup({ gray, mask, level, background }) {
    const f = new FormData();
    f.append('image', gray, 'gray.png'); f.append('mask', mask, 'mask.png'); f.append('level', level); f.append('background', background);
    return this._image('/advanced-cleanup', f);
  }
}

// ---- konversi lossless antara array piksel dan PNG 8-bit ----
export function arrayToPng(arr, w, h, scale = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'), img = ctx.createImageData(w, h);
  for (let i = 0, k = 0; i < arr.length; i++, k += 4) {
    const v = Math.max(0, Math.min(255, Math.round(arr[i] * scale)));
    img.data[k] = img.data[k + 1] = img.data[k + 2] = v; img.data[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return new Promise(r => c.toBlob(r, 'image/png'));
}
export const canvasToPng = canvas => new Promise(r => canvas.toBlob(r, 'image/png'));

export async function pngToArray(blob, w, h) {
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  if (bmp.width !== w || bmp.height !== h) throw new LocalAiError('size', 'Ukuran hasil dari server tidak cocok.');
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(bmp, 0, 0);
  const d = ctx.getImageData(0, 0, w, h).data, out = new Float32Array(w * h);
  for (let i = 0, k = 0; i < out.length; i++, k += 4) out[i] = d[k];
  return out;
}
