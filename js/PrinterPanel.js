// Menghubungkan panel "Printer" di UI ke BluetoothManager dan PrinterManager.
import { BluetoothManager, TRANSPORTS } from './bluetooth/BluetoothManager.js';
import { PrinterManager } from './bluetooth/PrinterManager.js';

const $ = id => document.getElementById(id);

export function initPrinterPanel({ getJob, getSettings, showError }) {
  const bt = new BluetoothManager(), printer = new PrinterManager(bt);
  const sel = $('transport');
  const avail = Object.entries(TRANSPORTS).filter(([, t]) => t.available());
  sel.innerHTML = avail.map(([k, t]) => `<option value="${k}">${t.label}</option>`).join('');
  sel.value = TRANSPORTS.android.available() ? 'android' : TRANSPORTS.ble.available() ? 'ble' : 'sim';

  const opts = () => {
    const s = getSettings();
    return { chunk: s.bleChunk, delay: s.bleDelay, extraUuids: $('uuid').value.split(',').map(x => x.trim().toLowerCase()).filter(Boolean) };
  };

  async function loadDevices() {
    try {
      const list = await bt.transport.listDevices();
      $('device').innerHTML = list.map(d => `<option value="${d.address}">${d.name || 'Tanpa nama'} (${d.address})</option>`).join('')
        || '<option value="">Belum ada printer yang dipasangkan di Pengaturan Bluetooth HP</option>';
    } catch (e) { showError(e.message); }
  }

  async function applyTransport() {
    showError();
    bt.setTransport(sel.value, opts());
    $('deviceRow').hidden = sel.value !== 'android';
    $('uuidRow').hidden = sel.value !== 'ble';
    if (sel.value === 'android') await loadDevices();
  }

  function refresh() {
    const ready = bt.connected && !!getJob();
    $('print').disabled = !(ready || printer.busy);
    $('print').textContent = printer.busy ? 'Batalkan' : bt.transport?.isReal === false ? 'Cetak (SIMULASI)' : 'Cetak ke printer';
  }

  bt.addEventListener('status', e => {
    const { state, message } = e.detail;
    $('btStatus').textContent = message;
    $('printerInfo').textContent = `Printer: IWARE LP-T360 · ${message}`;
    $('connect').disabled = state === 'connecting' || state === 'connected';
    $('disconnect').disabled = state !== 'connected';
    refresh();
  });

  sel.addEventListener('change', applyTransport);
  $('connect').addEventListener('click', async () => {
    showError();
    bt.transport.configure?.(opts());
    try { await bt.connect(sel.value === 'android' ? $('device').value : undefined); } catch (e) { showError(e.message); }
  });
  $('disconnect').addEventListener('click', () => bt.disconnect());

  $('print').addEventListener('click', async () => {
    if (printer.busy) return printer.cancel();
    const job = getJob();
    if (!job) return showError('Belum ada data cetak. Pilih foto dulu.');
    showError(); bt.transport.configure?.(opts());
    $('prog').hidden = false; $('prog').value = 0;
    try {
      const run = printer.print(job, { onProgress: (a, b) => { $('prog').value = (a / b) * 100; } });
      refresh();
      const r = await run;
      $('btStatus').textContent = r.simulated ? 'Simulasi selesai. Tidak ada data yang dikirim ke printer.' : 'Data terkirim ke printer. Cek hasil cetaknya.';
    } catch (e) { showError(e.message); }
    finally { $('prog').hidden = true; refresh(); }
  });

  applyTransport();
  return { refresh };
}
