// Jembatan ke aplikasi pendamping Android (WebView + Kotlin). Dipakai untuk printer Bluetooth Classic (SPP).
import { PrinterError } from '../errors.js';
import { sleep } from '../utils.js';

const STEP = 4096; // byte per panggilan ke Kotlin
const parse = s => JSON.parse(s);

export class AndroidBridgeTransport {
  kind = 'android'; isReal = true; onDisconnect = null; connected = false; address = null;
  constructor(o = {}) {
    this.bridge = window.AndroidPrinter;
    this.configure(o);
    window.addEventListener('printer-disconnected', () => { this.connected = false; this.onDisconnect?.(); });
  }
  configure({ timeoutMs = 12000 } = {}) { this.timeoutMs = timeoutMs; }
  isConnected() { return this.connected; }

  _check() {
    if (!this.bridge) throw new PrinterError('unsupported');
    const r = parse(this.bridge.status());
    if (!r.ok) throw new PrinterError(r.code);
  }
  async listDevices() { this._check(); return parse(this.bridge.listPairedDevices()); }

  async connect(address) {
    this._check();
    address = address || this.address;
    if (!address) throw new PrinterError('notfound');
    const r = parse(this.bridge.connect(address, this.timeoutMs));
    if (!r.ok) throw new PrinterError(r.code || 'notfound', r.error);
    this.address = address; this.connected = true;
    return r.name || address;
  }

  async write(bytes, onProgress, signal) {
    if (!this.connected) throw new PrinterError('lost');
    for (let i = 0; i < bytes.length; i += STEP) {
      if (signal?.aborted) throw new PrinterError('cancelled');
      const part = bytes.subarray(i, i + STEP);
      const r = parse(this.bridge.write(btoa(String.fromCharCode.apply(null, part))));
      if (!r.ok) { this.connected = false; throw new PrinterError(r.code === 'lost' ? 'lost' : 'write', r.error); }
      onProgress?.(Math.min(i + STEP, bytes.length), bytes.length);
      await sleep(0); // beri waktu UI menggambar progres
    }
  }

  async disconnect() { this.connected = false; try { this.bridge?.disconnect(); } catch { /* abaikan */ } }
}
