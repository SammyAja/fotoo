// Alur pemrosesan bertahap dengan cache: foto asli -> edit manual -> AI cleanup -> konversi thermal.
// Semua tahap bekerja di Float32 pada resolusi cetak, jadi tidak ada kompresi ulang yang menurunkan kualitas.
import { renderToCanvas, toGray, adjust, toneFn } from './ImageProcessor.js';
import { estimateSubject, finalizeMask, applyEdits, growAlpha } from './enhance/SubjectMask.js';
import { cleanup } from './enhance/CleanupEngine.js';
import { run } from './DitheringEngine.js';
import { pack, selfCheck } from './BitmapConverter.js';
import { estimateDensity } from './PrintDensity.js';

const GEO = ['dpi', 'marginMm', 'zoom', 'offsetX', 'offsetY', 'rotate', 'cropL', 'cropR', 'cropT', 'cropB'];
const TONE = ['exposure', 'brightness', 'contrast', 'gamma', 'sharpness', 'grayAmount'];
const key = (s, keys) => keys.map(k => s[k]).join('|');

export class Pipeline {
  constructor() { this.setImage(null); }

  setImage(img) {
    Object.assign(this, {
      img, geoKey: '', toneKey: '', geo: null, man: null, edit: null, autoKey: '', autoBin: null, softKey: '', soft: null,
      cleaned: null, stale: false, applied: false, stats: null, neural: null, w: 0, h: 0,
    });
  }

  geometry(s, w, h) {
    const k = `${w}x${h}|${key(s, GEO)}`;
    if (k !== this.geoKey) {
      const src = renderToCanvas(this.img, s, w, h);
      const rgba = src.getContext('2d').getImageData(0, 0, w, h).data;
      this.geo = { src, rgba, base: toGray(src) };
      this.geoKey = k; this.w = w; this.h = h; this.edit = null; this.toneKey = ''; this.neural = null;
    }
    return this.geo;
  }

  manual(s, w, h) {
    const geo = this.geometry(s, w, h), k = this.geoKey + '|' + key(s, TONE);
    if (k !== this.toneKey) {
      const gray = Float32Array.from(geo.base);
      adjust(gray, w, h, s);
      const lut = new Float32Array(256), t = toneFn(s), a = (s.grayAmount ?? 100) / 100;
      for (let v = 0; v < 256; v++) lut[v] = t(v);
      const rgba = new Uint8ClampedArray(geo.rgba.length);
      for (let i = 0, j = 0; i < gray.length; i++, j += 4) {
        rgba[j] = lut[geo.rgba[j]] * (1 - a) + gray[i] * a;
        rgba[j + 1] = lut[geo.rgba[j + 1]] * (1 - a) + gray[i] * a;
        rgba[j + 2] = lut[geo.rgba[j + 2]] * (1 - a) + gray[i] * a;
        rgba[j + 3] = 255;
      }
      this.man = { gray, rgba };
      if (this.cleaned) { this.stale = true; this.applied = false; } // hasil AI lama tidak cocok lagi
      this.toneKey = k;
    }
    return this.man;
  }

  // Mask dari server AI (alpha 0-1). Dipakai menggantikan deteksi heuristik selama geometri foto tidak berubah.
  setNeural(alpha) { this.neural = alpha; this.softKey = ''; }
  setCleaned(out, stats) { Object.assign(this, { cleaned: out, stale: false, applied: false, stats }); }

  baseMask(s, w, h) {
    if (this.neural) {
      const nk = `n|${this.geoKey}|${s.maskGrow}`;
      if (nk !== this.softKey) { this.soft = growAlpha(this.neural, w, h, s.maskGrow); this.softKey = nk; }
      return this.soft;
    }
    const geo = this.geometry(s, w, h), ak = `${this.geoKey}|${s.maskSens}`;
    if (ak !== this.autoKey) { this.autoBin = estimateSubject(geo.base, w, h, geo.rgba, s.maskSens); this.autoKey = ak; this.softKey = ''; }
    const sk = `${ak}|${s.maskGrow}`;
    if (sk !== this.softKey) { this.soft = finalizeMask(this.autoBin, w, h, { grow: s.maskGrow, feather: 6 }); this.softKey = sk; }
    return this.soft;
  }

  mask(s, w, h) { return applyEdits(this.baseMask(s, w, h), this.edit); }

  paint(x, y, r, val) {
    const { w, h } = this;
    if (!this.edit) this.edit = new Float32Array(w * h);
    for (let yy = Math.max(0, Math.floor(y - r)); yy <= Math.min(h - 1, Math.ceil(y + r)); yy++)
      for (let xx = Math.max(0, Math.floor(x - r)); xx <= Math.min(w - 1, Math.ceil(x + r)); xx++) {
        const d = Math.hypot(xx - x, yy - y) / r;
        if (d >= 1) continue;
        const wt = Math.min(1, (1 - d) * 2.5), i = yy * w + xx, e = this.edit[i];
        this.edit[i] = val > 0 ? Math.max(wt, Math.max(e, 0)) : Math.min(-wt, Math.min(e, 0));
      }
  }
  clearEdits() { this.edit = null; }
  resetAI() { this.cleaned = null; this.stale = false; this.applied = false; this.stats = null; this.edit = null; this.neural = null; this.softKey = ''; }

  runAI(s, w, h) {
    const man = this.manual(s, w, h), m = this.mask(s, w, h);
    const r = cleanup(man.gray, w, h, m, { level: s.aiLevel, bg: s.aiBg });
    Object.assign(this, { cleaned: r.out, stale: false, applied: false, stats: { ...r.stats, device: 'Browser (CPU)' } });
    return this.stats;
  }

  thermal(s, w, h) {
    const man = this.manual(s, w, h), useAI = !!(this.applied && this.cleaned && !this.stale);
    const g = Float32Array.from(useAI ? this.cleaned : man.gray);
    adjust(g, w, h, { brightness: s.tBrightness, contrast: s.tContrast }, s.mode === 'high' ? 40 : 0);
    const bits = run(s.mode, g, w, h, s), packed = pack(bits, w, h);
    return { bits, packed, ok: selfCheck(bits, packed), source: useAI ? 'hasil AI' : 'hasil manual', density: estimateDensity(bits, w, h, s.density, s.dpi) };
  }
}
