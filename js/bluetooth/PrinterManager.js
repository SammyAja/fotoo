// Mengirim data cetak lewat koneksi aktif, dengan progres, pembatalan, dan penanganan error.
import { PrinterError, toPrinterError } from './errors.js';

export class PrinterManager {
  busy = false; abort = null;
  constructor(bt) { this.bt = bt; }

  async print(job, { onProgress } = {}) {
    if (this.busy) throw new PrinterError('busy');
    this.busy = true;
    this.abort = new AbortController();
    try {
      if (!this.bt.connected && this.bt.state === 'disconnected') await this.bt.reconnect();
      if (!this.bt.connected) throw new PrinterError('notconnected');
      await this.bt.transport.write(job.bytes, onProgress, this.abort.signal);
      return { sent: job.size, simulated: !this.bt.transport.isReal };
    } catch (e) {
      throw toPrinterError(e);
    } finally { this.busy = false; }
  }

  cancel() { this.abort?.abort(); }
}
