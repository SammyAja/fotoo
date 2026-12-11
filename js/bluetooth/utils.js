import { PrinterError } from './errors.js';
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export function withTimeout(promise, ms, onTimeout) {
  let t;
  const timer = new Promise((_, rej) => { t = setTimeout(() => { onTimeout?.(); rej(new PrinterError('timeout')); }, ms); });
  return Promise.race([promise, timer]).finally(() => clearTimeout(t));
}
