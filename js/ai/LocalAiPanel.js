// Panel status "AI GPU lokal": server online/offline, GPU, CUDA, model, VRAM, perangkat, dan waktu proses.
import { LocalAiClient, lnaState } from './LocalAiClient.js';

const $ = id => document.getElementById(id);
const HELP = 'Server lokal belum berjalan. Buka folder local-ai-server dan jalankan start-ai-server.bat, tunggu sampai muncul tulisan "Token", lalu tekan Hubungkan. Sementara itu, AI Cleanup memakai pembersih bawaan browser (CPU).';

export class LocalAiPanel {
  constructor() {
    this.client = new LocalAiClient();
    this.s = { online: false, auth: false, gpu: null, models: null, last: null, error: '', perm: 'prompt' };
    $('laiUrl').value = this.client.url; $('laiToken').value = this.client.token;
    $('laiConnect').addEventListener('click', () => this.refresh(true));
    $('laiUnload').addEventListener('click', async () => { try { await this.client.unload(); } catch (e) { this.s.error = e.message; } this.refresh(true); });
    this.render();
  }

  get ready() { return this.s.online && this.s.auth; }
  get enabled() { return $('useGpu').checked && this.ready; }
  setLast(meta) { this.s.last = meta; this.render(); }

  start() { this.stop(); this.refresh(false); this.timer = setInterval(() => this.refresh(false), 8000); }
  stop() { clearInterval(this.timer); }

  async refresh(userInitiated) {
    if (userInitiated) this.client.save($('laiUrl').value.trim(), $('laiToken').value.trim());
    const sameOrigin = (() => { try { return new URL(this.client.url).origin === location.origin; } catch { return false; } })();
    this.s.perm = sameOrigin ? 'granted' : await lnaState();
    if (this.s.perm === 'prompt' && !userInitiated) { this.s.error = 'Tekan "Hubungkan" agar browser meminta izin akses jaringan lokal.'; return this.render(); }
    if (this.s.perm === 'denied') { this.s.online = false; this.s.error = 'Browser memblokir akses ke jaringan lokal. Buka ikon gembok di address bar > Setelan situs > izinkan "Jaringan lokal/Loopback".'; return this.render(); }
    try {
      await this.client.health(); this.s.online = true; this.s.error = '';
      try { this.s.gpu = await this.client.gpuStatus(); this.s.models = await this.client.modelStatus(); this.s.auth = true; }
      catch (e) { this.s.auth = false; this.s.error = e.message; }
    } catch (e) { this.s.online = false; this.s.auth = false; this.s.gpu = this.s.models = null; this.s.error = e.message; }
    this.render();
  }

  render() {
    const { online, auth, gpu, models, last } = this.s, smi = gpu?.nvidia_smi;
    const seg = models ? Object.entries(models.models).filter(([, m]) => m.kind === 'seg') : [];
    const segReady = seg.find(([, m]) => m.state === 'ready'), segLoading = seg.find(([, m]) => m.state === 'loading'), segDl = seg.find(([, m]) => m.downloaded);
    const rows = [
      ['Local AI Server', online ? 'Online' : 'Offline', online ? 'ok' : 'bad'],
      ['GPU', smi ? smi.name : online && auth ? 'Tidak terdeteksi (nvidia-smi)' : '-', smi ? 'ok' : ''],
      ['CUDA', auth ? (gpu.cuda_available ? 'Available' : 'Unavailable (CPU)') : '-', auth ? (gpu.cuda_available ? 'ok' : 'bad') : ''],
      ['AI Model', !auth ? '-' : segLoading ? 'Loading' : segReady ? `Ready (${segReady[0]})` : segDl ? 'Belum dimuat (dimuat saat dipakai)' : 'Belum diunduh', segReady ? 'ok' : ''],
      ['VRAM', smi ? `${smi.vram_used_mb} / ${smi.vram_total_mb} MB` : '-', ''],
      ['Processing Device', last?.device || '-', last?.device?.startsWith('GPU') ? 'ok' : ''],
      ['Processing Time', last?.ms != null ? `${(last.ms / 1000).toFixed(1)} s` : '-', ''],
    ];
    $('laiStatus').innerHTML = rows.map(([k, v, c]) => `<dt>${k}</dt><dd class="${c}">${v}</dd>`).join('');
    const help = $('laiHelp');
    help.hidden = online && auth;
    help.textContent = !online ? `${this.s.error ? this.s.error + ' ' : ''}${HELP}` : this.s.error;
    if (gpu?.note) help.hidden = false, help.textContent = gpu.note;
  }
}
