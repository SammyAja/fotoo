import { PrintSettings, DEFAULTS } from './PrintSettings.js';
import { suggest } from './ImageProcessor.js';
import { MODES } from './DitheringEngine.js';
import { toMonoCanvas, blackRatio } from './BitmapConverter.js';
import { drawBitmap, drawOriginal, drawRGBA, drawGray } from './PrintPreview.js';
import { PhotoEditor } from './PhotoEditor.js';
import { initPrinterPanel } from './PrinterPanel.js';
import { buildJob, PROTOCOLS } from './print/ThermalPrintEngine.js';
import { Pipeline } from './Pipeline.js';
import { LocalAiPanel } from './ai/LocalAiPanel.js';
import { arrayToPng, canvasToPng, pngToArray } from './ai/LocalAiClient.js';

const $ = id => document.getElementById(id);
const settings = new PrintSettings(), P = new Pipeline();
let lai, pick = null, pickPts = [], pickKey = '', colorPng = null, img = null, packed = null, job = null, panel, stage = 'manual', view = 'manual', brush = null, aiDirty = false, queued = false;
const dims = () => settings.dots;

const SLIDERS = {
  manual: [
    ['Foto', [['zoom', 'Zoom', 0.5, 4, 0.05], ['offsetX', 'Geser kiri-kanan', -50, 50, 1], ['offsetY', 'Geser atas-bawah', -50, 50, 1],
      ['cropL', 'Crop kiri (%)', 0, 45, 1], ['cropR', 'Crop kanan (%)', 0, 45, 1], ['cropT', 'Crop atas (%)', 0, 45, 1], ['cropB', 'Crop bawah (%)', 0, 45, 1]]],
    ['Penyesuaian manual', [['brightness', 'Brightness', -100, 100, 1], ['contrast', 'Contrast', -100, 100, 1], ['exposure', 'Exposure', -100, 100, 1],
      ['gamma', 'Gamma', 0.3, 3, 0.05], ['sharpness', 'Sharpness', 0, 100, 1], ['grayAmount', 'Grayscale intensity', 0, 100, 1]]],
  ],
  ai: [['Deteksi subjek', [['maskSens', 'Sensitivitas subjek', 0, 100, 1], ['maskGrow', 'Perluas/persempit area (px)', -20, 40, 1], ['brushSize', 'Ukuran kuas (dot)', 10, 80, 2]]]],
  thermal: [
    ['Penyesuaian thermal', [['tBrightness', 'Brightness', -100, 100, 1], ['tContrast', 'Contrast', -100, 100, 1], ['threshold', 'Threshold', 0, 255, 1]]],
    ['Ukuran cetak', [['widthMm', 'Lebar (mm)', 20, 120, 1], ['heightMm', 'Tinggi (mm)', 20, 300, 1], ['dpi', 'Resolusi (DPI)', 150, 300, 1],
      ['marginMm', 'Margin putih (mm)', 0, 10, 0.5], ['density', 'Density', 1, 15, 1], ['speed', 'Speed', 1, 6, 1], ['gapMm', 'Jarak gap (mm)', 0, 10, 0.5], ['copies', 'Jumlah salinan', 1, 99, 1]]],
    ['Bluetooth (BLE)', [['bleChunk', 'Ukuran paket (byte)', 20, 512, 10], ['bleDelay', 'Jeda antar paket (ms)', 0, 100, 5]]],
  ],
};
const MANUAL_RESET = ['zoom', 'offsetX', 'offsetY', 'rotate', 'cropL', 'cropR', 'cropT', 'cropB', 'brightness', 'contrast', 'exposure', 'gamma', 'sharpness', 'grayAmount'];
const AI_RESET = ['maskSens', 'maskGrow', 'aiLevel', 'aiBg'];
const inputs = {};

for (const [stg, groups] of Object.entries(SLIDERS)) for (const [title, items] of groups) {
  const fs = document.createElement('fieldset');
  fs.innerHTML = `<legend>${title}</legend>`;
  for (const [key, label, min, max, step] of items) {
    const w = document.createElement('label'); w.className = 'ctl';
    w.innerHTML = `<span class="top"><span>${label}</span><output></output></span><input type="range" min="${min}" max="${max}" step="${step}">`;
    const input = w.querySelector('input'), out = w.querySelector('output');
    const sync = () => { input.value = settings.v[key]; out.textContent = settings.v[key]; };
    sync();
    input.addEventListener('input', () => { settings.set(key, +input.value); sync(); changed(key); });
    inputs[key] = { sync };
    fs.append(w);
  }
  $('ctl-' + stg).append(fs);
}
const setValue = (k, v) => { settings.set(k, v); inputs[k]?.sync(); };
const resetKeys = keys => keys.forEach(k => setValue(k, DEFAULTS[k]));

function changed(key) {
  job = null; panel?.refresh();
  if (key === 'maskSens' || key === 'maskGrow') aiDirty = true;
  if (key !== 'brushSize') schedule();
}
const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; renderView(view); }); } };
const showError = msg => { $('error').hidden = !msg; $('error').textContent = msg || ''; };

// Pilihan: mode konversi, protokol, media
$('mode').innerHTML = Object.entries(MODES).map(([k, n]) => `<option value="${k}">${n}</option>`).join('');
$('mode').value = settings.v.mode;
$('mode').addEventListener('change', () => { settings.set('mode', $('mode').value); job = null; schedule(); });
$('protocol').innerHTML = Object.entries(PROTOCOLS).map(([k, p]) => `<option value="${k}">${p.label}</option>`).join('');
for (const k of ['protocol', 'media']) {
  $(k).value = settings.v[k];
  $(k).addEventListener('change', () => { settings.set(k, $(k).value); updateJob(); });
}
$('aiBg').addEventListener('change', () => { settings.set('aiBg', $('aiBg').value); aiDirty = true; aiStatus(); });
function syncAiControls() {
  document.querySelectorAll('#level button').forEach(b => b.classList.toggle('on', b.dataset.level === settings.v.aiLevel));
  $('aiBg').value = settings.v.aiBg;
}
document.querySelectorAll('#level button').forEach(b => b.addEventListener('click', () => { settings.set('aiLevel', b.dataset.level); aiDirty = true; syncAiControls(); aiStatus(); }));
syncAiControls();

function updateJob() {
  if (!packed) return;
  try {
    job = buildJob(packed, settings.v);
    $('jobInfo').textContent = `${PROTOCOLS[job.protocol].label} · ${(job.size / 1024).toFixed(1)} KB data cetak · ${settings.v.copies} salinan`;
    $('jobSummary').textContent = job.summary;
    $('saveJob').disabled = false;
  } catch (e) { job = null; $('saveJob').disabled = true; showError(e.message); }
  panel?.refresh();
}

function renderThermal() {
  const { w, h } = dims(), r = P.thermal(settings.v, w, h);
  packed = r.packed;
  drawBitmap($('after'), packed);
  $('stats').textContent = `${w}×${h} dot · ${(packed.data.length / 1024).toFixed(1)} KB · hitam ${(blackRatio(r.bits) * 100).toFixed(0)}% · ${r.ok ? '1-bit murni, lolos uji' : 'GAGAL uji bitmap'} · sumber: ${r.source}`;
  const d = r.density;
  $('densityInfo').textContent = `Estimasi beban cetak: ${d.level} (perkiraan heuristik, bukan jaminan keamanan thermal head). Hitam ${(d.coverage * 100).toFixed(0)}%, blok hitam pekat ${(d.solidShare * 100).toFixed(0)}%, garis hitam terpanjang ${d.longestRunMm.toFixed(1)} mm, baris tersibuk ${(d.maxRowCoverage * 100).toFixed(0)}%. ${d.advice}`;
  updateJob();
}

function drawAi() {
  const s = settings.v, { w, h } = dims(), man = P.manual(s, w, h);
  const base = P.cleaned && !P.stale ? P.cleaned : man.gray;
  drawGray($('ai'), base, w, h, $('showMask').checked || brush || pick ? P.mask(s, w, h) : null);
  if (pickKey === P.geoKey) { // tandai titik ketukan: hijau = pilih, merah = kecualikan
    const ctx = $('ai').getContext('2d');
    for (const [x, y, l] of pickPts) { ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.fillStyle = l ? '#1fa95b' : '#d93025'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke(); }
  }
  aiStatus();
}

function aiStatus() {
  const st = P.stats;
  let t = !P.cleaned ? 'AI belum dijalankan. Tampilan menunjukkan hasil manual dengan area subjek yang terdeteksi (ungu).'
    : P.stale ? 'Edit manual berubah, hasil AI sebelumnya kedaluwarsa. Jalankan ulang.'
    : `${st.label} selesai di ${st.device}${st.ms != null ? ` (${(st.ms / 1000).toFixed(1)} s)` : ''}. Perubahan rata-rata (skala 0-255): subjek ${st.subject.toFixed(1)}, background ${st.background.toFixed(1)}. Periksa wajah di tab AI.${P.neural ? ' Mask dari model AI.' : ''}`;
  if (P.cleaned && !P.stale && aiDirty) t += ' Pengaturan berubah sejak proses terakhir, tekan Retry AI Cleanup.';
  if (P.applied) t += ' Hasil AI sudah diterapkan.';
  $('aiInfo').textContent = stage === 'ai' ? t : '';
  $('runAI').textContent = P.cleaned ? 'Retry AI Cleanup' : 'Jalankan AI Cleanup';
}

function renderView(v) {
  if (!img) return;
  showError();
  const s = settings.v, { w, h } = dims();
  try {
    if (v === 'before') drawOriginal($('before'), P.geometry(s, w, h).src);
    else if (v === 'manual') drawRGBA($('manual'), w, h, P.manual(s, w, h).rgba);
    else if (v === 'ai') drawAi();
    else renderThermal();
  } catch (e) { showError('Gagal memproses foto: ' + e.message); }
  if (v !== 'after') $('stats').textContent = '';
  if (v !== 'after') { $('densityInfo').textContent = ''; $('jobInfo').textContent = ''; $('jobSummary').textContent = ''; }
  $('ai').classList.toggle('brushing', !!brush && v === 'ai');
}

function setView(v) {
  view = v;
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.view === v));
  for (const id of ['before', 'manual', 'ai', 'after']) $(id).hidden = !img || id !== v;
}

function goStage(name) {
  if (!img && name !== 'manual') return showError('Pilih foto dulu.');
  stage = name;
  document.querySelectorAll('[data-stage]').forEach(el => (el.hidden = el.dataset.stage !== name));
  document.querySelectorAll('.step').forEach(b => b.classList.toggle('on', b.dataset.go === name));
  const v = { manual: 'manual', ai: 'ai', thermal: 'after' }[name];
  if (name !== 'ai') brush = null;
  if (name !== 'ai') pick = null;
  syncBrushButtons(); syncPickButtons(); setView(v); renderView(v); aiStatus();
  if (name === 'ai') lai?.start(); else lai?.stop();
}
document.querySelectorAll('.step').forEach(b => b.addEventListener('click', () => goStage(b.dataset.go)));
document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => { setView(t.dataset.view); renderView(t.dataset.view); }));

new PhotoEditor({
  fileInput: $('fileInput'), cameraInput: $('cameraInput'),
  onImage: i => { img = i; P.setImage(i); aiDirty = false; job = null; $('empty').hidden = true; goStage('manual'); },
  onError: showError,
});

$('rotate').addEventListener('click', () => { setValue('rotate', (settings.v.rotate + 90) % 360); changed('rotate'); });
$('auto').addEventListener('click', () => {
  if (!img) return showError('Pilih foto dulu sebelum memakai saran otomatis.');
  const { w, h } = dims(), sg = suggest(P.geometry(settings.v, w, h).base);
  setValue('brightness', sg.brightness); setValue('contrast', sg.contrast); changed('brightness');
});
$('reset').addEventListener('click', () => { resetKeys(MANUAL_RESET); P.resetAI(); aiDirty = false; changed('reset'); });
$('resetAI').addEventListener('click', () => { resetKeys(AI_RESET); syncAiControls(); P.resetAI(); aiDirty = false; renderView('ai'); });

// Alur AI
$('toAI').addEventListener('click', () => goStage('ai'));
$('backManual').addEventListener('click', () => goStage('manual'));
$('backManual2').addEventListener('click', () => goStage('manual'));
$('backAI').addEventListener('click', () => goStage('ai'));
$('skipAI').addEventListener('click', () => { P.applied = false; goStage('thermal'); });
$('applyAI').addEventListener('click', () => {
  if (!P.cleaned || P.stale) return showError('Jalankan AI Cleanup dulu.');
  if (aiDirty) return showError('Pengaturan berubah sejak proses terakhir. Tekan Retry AI Cleanup dulu.');
  P.applied = true; goStage('thermal');
});
// AI Cleanup lewat server lokal (GPU bila tersedia): hapus background neural -> mask -> denoise + cleanup.
async function runAIServer() {
  const s = settings.v, { w, h } = dims(), geo = P.geometry(s, w, h), man = P.manual(s, w, h), t0 = performance.now();
  let segMeta = null;
  if (!P.neural) {
    const r = await lai.client.removeBackground(await canvasToPng(geo.src));
    P.setNeural((await pngToArray(r.blob, w, h)).map(v => v / 255)); segMeta = r.meta;
  }
  const mask = await arrayToPng(P.mask(s, w, h), w, h, 255), gray = await arrayToPng(man.gray, w, h, 1);
  const r = await lai.client.advancedCleanup({ gray, mask, level: s.aiLevel, background: s.aiBg });
  const meta = r.meta;
  P.setCleaned(await pngToArray(r.blob, w, h), { ...meta.stats, device: meta.device, ms: Math.round(performance.now() - t0), model: meta.model });
  lai.setLast({ device: meta.device, ms: meta.ms + (segMeta?.ms || 0) });
  if (meta.fallback && meta.device === 'CPU') showError('Catatan: server memproses di CPU. ' + meta.fallback);
}

$('runAI').addEventListener('click', async () => {
  if (!img) return showError('Pilih foto dulu.');
  const btn = $('runAI'); btn.disabled = true; btn.textContent = 'Memproses…'; showError();
  await new Promise(r => setTimeout(r, 30)); // beri waktu UI menampilkan status
  const { w, h } = dims();
  try {
    if (lai.enabled) {
      try { await runAIServer(); }
      catch (e) { // server gagal: jangan macet, pakai pembersih browser dan jujur soal perangkatnya
        showError(`Server AI lokal gagal (${e.message}). Memakai pembersih browser (CPU).`);
        P.neural = null; const t = performance.now(); P.runAI(settings.v, w, h); P.stats.ms = Math.round(performance.now() - t); lai.refresh(false);
      }
    } else { const t = performance.now(); P.runAI(settings.v, w, h); P.stats.ms = Math.round(performance.now() - t); lai.setLast({ device: 'Browser (CPU)', ms: P.stats.ms }); }
    aiDirty = false; setView('ai'); renderView('ai');
  } catch (e) { showError('AI Cleanup gagal: ' + e.message + '. Coba level Light.'); }
  finally { btn.disabled = false; aiStatus(); }
});
$('showMask').addEventListener('change', () => renderView('ai'));

// Kuas koreksi area subjek
function syncBrushButtons() { document.querySelectorAll('#brushes [data-brush]').forEach(b => b.classList.toggle('on', b.dataset.brush === brush)); }
document.querySelectorAll('#brushes [data-brush]').forEach(b => b.addEventListener('click', () => { brush = brush === b.dataset.brush ? null : b.dataset.brush; pick = null; syncBrushButtons(); renderView('ai'); }));

// Ketuk untuk memilih orang/objek (SAM di server lokal)
function syncPickButtons() { document.querySelectorAll('#picks [data-pick]').forEach(b => b.classList.toggle('on', b.dataset.pick === pick)); $('ai').classList.toggle('brushing', (!!brush || !!pick) && view === 'ai'); }
document.querySelectorAll('#picks [data-pick]').forEach(b => b.addEventListener('click', () => { pick = pick === b.dataset.pick ? null : b.dataset.pick; brush = null; syncBrushButtons(); syncPickButtons(); if (pick && !lai.enabled) showError('Pilih dengan ketuk butuh server AI lokal yang online. Jalankan start-ai-server.bat lalu tekan Hubungkan.'); }));
$('clearPick').addEventListener('click', () => { pickPts = []; P.neural = null; P.softKey = ''; aiDirty = !!P.cleaned; renderView('ai'); });
async function selectByTap(e) {
  if (!lai.enabled) return showError('Pilih dengan ketuk butuh server AI lokal yang online.');
  const c = $('ai'), r = c.getBoundingClientRect(), { w, h } = dims(), geo = P.geometry(settings.v, w, h);
  if (pickKey !== P.geoKey) { pickPts = []; pickKey = P.geoKey; colorPng = null; }
  pickPts.push([Math.round((e.clientX - r.left) * c.width / r.width), Math.round((e.clientY - r.top) * c.height / r.height), pick === 'add' ? 1 : 0]);
  if (!pickPts.some(p => p[2] === 1)) { renderView('ai'); return showError('Ketuk dulu pada orang yang ingin dipilih.'); }
  showError(); $('aiInfo').textContent = 'Memilih subjek di server lokal…';
  try {
    colorPng ||= await canvasToPng(geo.src);
    const res = await lai.client.segmentPoints(colorPng, pickPts);
    P.setNeural((await pngToArray(res.blob, w, h)).map(v => v / 255)); P.clearEdits();
    aiDirty = true; $('showMask').checked = true; lai.setLast({ device: res.meta.device, ms: (res.meta.ms || 0) + (res.meta.encoder_ms || 0) });
  } catch (err) { pickPts.pop(); showError(err.message); }
  renderView('ai');
}
$('clearEdits').addEventListener('click', () => { P.clearEdits(); aiDirty = !!P.cleaned; renderView('ai'); });
let painting = false;
function paint(e) {
  const c = $('ai'), r = c.getBoundingClientRect();
  P.paint((e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height, settings.v.brushSize, brush === 'protect' ? 1 : -1);
  aiDirty = !!P.cleaned; schedule();
}
$('ai').addEventListener('pointerdown', e => { if (pick && view === 'ai') return selectByTap(e); if (!brush || view !== 'ai') return; painting = true; $('ai').setPointerCapture(e.pointerId); paint(e); });
$('ai').addEventListener('pointermove', e => { if (painting) paint(e); });
$('ai').addEventListener('pointerup', () => { painting = false; });

$('savePng').addEventListener('click', () => {
  if (!packed) return showError('Belum ada hasil. Buka langkah Thermal dulu.');
  toMonoCanvas(packed).toBlob(b => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'thermal-photo-simulasi.png'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
});
$('saveJob').addEventListener('click', () => {
  if (!job) return showError('Belum ada data cetak. Buka langkah Thermal dulu.');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([job.bytes], { type: 'application/octet-stream' }));
  a.download = `thermal-photo-${job.protocol}.bin`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

lai = new LocalAiPanel();
panel = initPrinterPanel({ getJob: () => job, getSettings: () => settings.v, showError });
setView('manual');
