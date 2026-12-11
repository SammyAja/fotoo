// Mengelola koneksi: pilih jalur (BLE / Android Bridge / Simulasi), status, reconnect, notifikasi putus.
import { BleTransport } from './transports/BleTransport.js';
import { AndroidBridgeTransport } from './transports/AndroidBridgeTransport.js';
import { SimulationTransport } from './transports/SimulationTransport.js';
import { toPrinterError } from './errors.js';
import { sleep } from './utils.js';

export const TRANSPORTS = {
  android: { label: 'Android Bridge (SPP)', create: o => new AndroidBridgeTransport(o), available: () => typeof window !== 'undefined' && !!window.AndroidPrinter },
  ble: { label: 'Web Bluetooth (BLE)', create: o => new BleTransport(o), available: () => typeof navigator !== 'undefined' && !!navigator.bluetooth },
  sim: { label: 'Simulasi (tanpa printer)', create: () => new SimulationTransport(), available: () => true },
};

export class BluetoothManager extends EventTarget {
  transport = null; state = 'idle'; name = '';

  setTransport(kind, opts) {
    this.transport?.disconnect?.();
    this.transport = TRANSPORTS[kind].create(opts);
    this.transport.onDisconnect = () => {
      if (this.state === 'connected') this._set('disconnected', 'Printer terputus. Tekan Hubungkan untuk mencoba lagi.');
    };
    this._set('idle', 'Belum terhubung');
  }

  get connected() { return this.state === 'connected' && this.transport.isConnected(); }

  async connect(target) {
    this._set('connecting', 'Menghubungkan…');
    try {
      this.name = await this.transport.connect(target);
      this._set('connected', `Terhubung ke ${this.name}${this.transport.isReal ? '' : ' (SIMULASI, tanpa printer)'}`);
    } catch (e) {
      const pe = toPrinterError(e);
      this._set('error', pe.message);
      throw pe;
    }
  }

  async reconnect(target, retries = 2) {
    let last;
    for (let i = 0; i <= retries; i++) {
      try { return await this.connect(target); } catch (e) { last = e; await sleep(800 * (i + 1)); }
    }
    throw last;
  }

  async disconnect() {
    if (!this.transport) return;
    try { await this.transport.disconnect(); } catch { /* abaikan */ }
    this._set('idle', 'Belum terhubung');
  }

  _set(state, message) {
    this.state = state;
    this.dispatchEvent(new CustomEvent('status', { detail: { state, message } }));
  }
}
