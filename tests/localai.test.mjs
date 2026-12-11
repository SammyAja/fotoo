// Jalankan: node tests/localai.test.mjs
import assert from 'node:assert/strict';
const store = {}; globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
let last; let reply = { ok: true, status: 200, json: async () => ({ status: 'online' }), headers: new Map(), blob: async () => 'b' };
globalThis.fetch = async (url, init) => { last = { url, init }; if (reply instanceof Error) throw reply; return reply; };
const { LocalAiClient, LocalAiError } = await import('../js/ai/LocalAiClient.js');
const c = new LocalAiClient(); c.save('http://127.0.0.1:8765/', 'abc');

assert.equal(c.url, 'http://127.0.0.1:8765'); assert.equal(store['localAi.token'], 'abc');
await c.health();
assert.equal(last.url, 'http://127.0.0.1:8765/health'); assert.equal(last.init.targetAddressSpace, 'loopback'); assert.equal(last.init.headers['X-Local-Token'], undefined);
await c.gpuStatus(); assert.equal(last.init.headers['X-Local-Token'], 'abc');

reply = { ok: false, status: 401, headers: new Map(), json: async () => ({}) };
await assert.rejects(() => c.gpuStatus(), e => e instanceof LocalAiError && e.code === 'auth');
reply = new TypeError('Failed to fetch');
await assert.rejects(() => c.health(), e => e.code === 'offline' && /start-ai-server\.bat/.test(e.message));
reply = { ok: false, status: 503, statusText: 'x', headers: new Map(), json: async () => ({ detail: 'Model belum diunduh' }) };
await assert.rejects(() => c.gpuStatus(), e => /Model belum diunduh/.test(e.message));
console.log('Uji klien AI lokal lulus.');
