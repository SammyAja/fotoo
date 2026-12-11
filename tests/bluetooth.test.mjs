// Jalankan: node tests/bluetooth.test.mjs
import assert from 'node:assert/strict';
const sent = []; let failWrite = false;
globalThis.window = {
  addEventListener() {},
  AndroidPrinter: {
    status: () => '{"ok":true}',
    listPairedDevices: () => '[{"name":"LP","address":"AA:BB"}]',
    connect: a => (a === 'AA:BB' ? '{"ok":true,"name":"LP-T360"}' : '{"ok":false,"code":"notfound"}'),
    write: b64 => { if (failWrite) return '{"ok":false,"code":"lost"}'; sent.push(Buffer.from(b64, 'base64')); return '{"ok":true}'; },
    disconnect: () => '{"ok":true}',
  },
};
const { BluetoothManager } = await import('../js/bluetooth/BluetoothManager.js');
const { PrinterManager } = await import('../js/bluetooth/PrinterManager.js');

const bytes = Uint8Array.from({ length: 10000 }, (_, i) => i % 256);
const job = { bytes, size: bytes.length };

// Android Bridge: data utuh dan progres sampai 100%
const bt = new BluetoothManager(), pm = new PrinterManager(bt);
bt.setTransport('android');
await assert.rejects(() => pm.print(job), e => e.code === 'notconnected');
await assert.rejects(() => bt.connect('ZZ'), e => e.code === 'notfound');
await bt.connect('AA:BB');
assert(bt.connected);
let last = 0; const r = await pm.print(job, { onProgress: (a, b) => { last = a / b; } });
assert.equal(last, 1); assert.equal(r.simulated, false);
assert.deepEqual(Buffer.concat(sent), Buffer.from(bytes));

// Koneksi terputus saat kirim
failWrite = true;
await assert.rejects(() => pm.print(job), e => e.code === 'lost');
assert.equal(pm.busy, false);

// Simulasi ditandai jelas
bt.setTransport('sim'); await bt.connect();
assert.match(bt.name + ' ' + 'x', /simulasi/i);
assert.equal((await pm.print(job)).simulated, true);

// Pembatalan
const p = pm.print(job); pm.cancel();
await assert.rejects(() => p, e => e.code === 'cancelled');
console.log('Semua uji Bluetooth/PrinterManager lulus.');
