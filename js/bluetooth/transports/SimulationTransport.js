// SIMULASI: tidak ada data yang dikirim ke printer. Hanya untuk menguji alur UI.
import { PrinterError } from '../errors.js';
import { sleep } from '../utils.js';

export class SimulationTransport {
  kind = 'sim'; isReal = false; onDisconnect = null; connected = false; received = 0;
  configure() {}
  isConnected() { return this.connected; }
  async connect() { await sleep(300); this.connected = true; return 'Printer simulasi'; }
  async write(bytes, onProgress, signal) {
    if (!this.connected) throw new PrinterError('lost');
    const step = 2048;
    for (let i = 0; i < bytes.length; i += step) {
      if (signal?.aborted) throw new PrinterError('cancelled');
      this.received += Math.min(step, bytes.length - i);
      onProgress?.(Math.min(i + step, bytes.length), bytes.length);
      await sleep(5);
    }
  }
  async disconnect() { this.connected = false; }
}
