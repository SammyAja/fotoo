// Web Bluetooth (BLE GATT). Hanya jalan jika printer memakai BLE. Perlu HTTPS atau localhost.
import { PrinterError, toPrinterError } from '../errors.js';
import { sleep, withTimeout } from '../utils.js';

// Kandidat service yang umum di printer thermal BLE. BELUM diverifikasi untuk LP-T360:
// jika printer tidak terdeteksi, isi UUID service asli (lihat lewat nRF Connect).
const CANDIDATES = [
  '000018f0-0000-1000-8000-00805f9b34fb', '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb', '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2', '0000ae30-0000-1000-8000-00805f9b34fb',
];

export class BleTransport {
  kind = 'ble'; isReal = true;
  device = null; char = null; onDisconnect = null;
  constructor(o = {}) { this.configure(o); }
  configure({ chunk = 100, delay = 15, extraUuids = [], timeoutMs = 12000 } = {}) {
    Object.assign(this, { chunk, delay, extraUuids, timeoutMs });
  }
  isConnected() { return !!(this.device?.gatt?.connected && this.char); }

  async connect() {
    if (!navigator.bluetooth) throw new PrinterError('unsupported');
    if ((await navigator.bluetooth.getAvailability?.()) === false) throw new PrinterError('off');
    try {
      if (!this.device) {
        this.device = await navigator.bluetooth.requestDevice({
          acceptAllDevices: true, optionalServices: [...CANDIDATES, ...this.extraUuids],
        });
        this.device.addEventListener('gattserverdisconnected', () => { this.char = null; this.onDisconnect?.(); });
      }
      await withTimeout(this._open(), this.timeoutMs, () => this.device.gatt.disconnect());
      return this.device.name || 'Printer BLE';
    } catch (e) { throw toPrinterError(e); }
  }

  async _open() {
    const server = await this.device.gatt.connect();
    for (const svc of await server.getPrimaryServices()) {
      const c = (await svc.getCharacteristics()).find(x => x.properties.writeWithoutResponse || x.properties.write);
      if (c) { this.char = c; return; }
    }
    this.device.gatt.disconnect();
    throw new PrinterError('incompatible');
  }

  async write(bytes, onProgress, signal) {
    if (!this.isConnected()) throw new PrinterError('lost');
    const c = this.char, fast = c.properties.writeWithoutResponse && c.writeValueWithoutResponse;
    for (let i = 0; i < bytes.length; i += this.chunk) {
      if (signal?.aborted) throw new PrinterError('cancelled');
      const part = bytes.subarray(i, i + this.chunk);
      try { await (fast ? c.writeValueWithoutResponse(part) : c.writeValue(part)); }
      catch (e) { throw this.isConnected() ? new PrinterError('write', e.message) : new PrinterError('lost'); }
      onProgress?.(Math.min(i + this.chunk, bytes.length), bytes.length);
      if (fast && this.delay) await sleep(this.delay);
    }
  }

  async disconnect() { this.char = null; this.device?.gatt?.disconnect(); }
}
