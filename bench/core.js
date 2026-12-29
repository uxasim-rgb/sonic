// Dev only: measures the 16 sounds in every material and returns gains, lengths and faults.
import { analyse } from "./bench.js";
import { LEVEL, getSounds, getThemes, render } from '../src/index.js';
export const SUCCESS = -26; // dB, K-weighted, loudest 100 ms, at the default volume
export async function calibrate(gains = {}) {
  const gain = {}, len = {}, faults = [], loud = {};
  for (const th of getThemes()) for (const s of getSounds()) {
    const buf = await render(s, th), a = analyse(buf, 'notification', s), now = gains[th]?.[s] ?? 1;
    (gain[th] ??= {})[s] = +(now * 10 ** ((SUCCESS + LEVEL[s] - a.loud) / 20)).toFixed(3);
    (len[th] ??= {})[s] = heard(buf); (loud[th] ??= {})[s] = +a.loud.toFixed(1);
    const bad = (a.issues || []).filter(i => !/quiet|loud|level/i.test(i)); if (bad.length) faults.push([th, s, ...bad]);
  }
  return { gain, len, loud, faults };
}
// Milliseconds until the sound is 40 dB under its peak, which is about when it stops being heard.
function heard(buf) { const d = buf.getChannelData(0), w = 240, e = []; for (let i = 480; i + w <= d.length; i += w) { let s = 0; for (let j = i; j < i + w; j++) s += d[j] * d[j]; e.push(s); } const top = Math.max(...e); return (e.findLastIndex(v => v > top * 1e-4) + 1) * 5; }
// The other libraries, through the same meter at their own default volume.
export async function other(url, names) {
  const out = {};
  for (const n of names) {
    let cur; class Off extends OfflineAudioContext { constructor() { super(2, 144000, 48000); this._o = 0; cur = this; } get currentTime() { return this._o; } get state() { return 'running'; } resume() { return Promise.resolve(); } }
    const A = window.AudioContext, S = window.setTimeout; window.AudioContext = Off;
    try { const m = await import(url + '?r=' + Math.random()); m.setEnabled?.(true); window.setTimeout = (f, ms = 0) => { if (ms < 900 && cur) { cur._o += ms / 1000; try { f(); } finally { cur._o -= ms / 1000; } } return 0; };
      m.play(n); await Promise.resolve(); window.setTimeout = S; cur._o = 0; const a = analyse(await cur.startRendering(), 'notification', n); out[n] = a.silent ? 'silent' : +a.loud.toFixed(1); } catch (e) { out[n] = String(e.message); } finally { window.setTimeout = S; window.AudioContext = A; }
  }
  return out;
}
