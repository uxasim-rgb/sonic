/**
 * Measures every sound once and returns what the package and the site need:
 * a level per sound (so each lands on its kind's loudness target), its fingerprint
 * for the site's wall, and a few traits for checking that no two sounds are alike.
 * Run in the browser: (await import('/bench/calibrate.js')).calibrate()
 * Reload the page before each run: every render keeps a copy of the package in memory, and a
 * second run in the same page can crash the tab. Don't press Run on /bench/ at the same time.
 */
import { render, analyse, SR } from './bench.js';

// 48 steps of the envelope down to -50 dB, as base36: 0 is -54 dB or quieter, z is the peak.
function print(buf) {
  const L = buf.getChannelData(0), R = buf.getChannelData(1), w = 240, env = [];
  for (let i = 0; i + w <= L.length; i += w) { let s = 0; for (let j = i; j < i + w; j++) { const m = (L[j] + R[j]) / 2; s += m * m; } env.push(10 * Math.log10(s / w + 1e-20)); }
  const top = Math.max(...env);
  let last = 0; env.forEach((v, i) => { if (v - top > -50) last = i; });
  const dur = (last + 1) * 5, steps = [];
  for (let k = 0; k < 48; k++) {
    const a = Math.floor(k * (last + 1) / 48), b = Math.max(a + 1, Math.floor((k + 1) * (last + 1) / 48));
    const v = Math.max(...env.slice(a, b)) - top;
    steps.push(Math.max(0, Math.min(35, Math.round((v + 54) / 54 * 35))).toString(36));
  }
  return { dur, str: steps.join('') };
}
// Brightness over time: zero crossings in four slices of the sound, a rough pitch contour.
function contour(buf, dur) {
  const L = buf.getChannelData(0), n = Math.max(4, Math.floor(dur / 1000 * SR)), out = [];
  for (let q = 0; q < 4; q++) {
    const a = Math.floor(q * n / 4), b = Math.floor((q + 1) * n / 4); let z = 0;
    for (let i = a + 1; i < b; i++) if ((L[i - 1] < 0) !== (L[i] < 0)) z++;
    out.push(Math.round(z / ((b - a) / SR) / 2));
  }
  return out;
}

export async function calibrate(sounds, url = '/src/library.js', onProgress) {
  const out = {};
  let i = 0;
  // The package is fetched once; each render imports a fresh copy from memory.
  const code = await (await fetch(url, { cache: 'reload' })).text();
  const fresh = () => URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  for (const { id, cat } of sounds) {
    try {
      const u = fresh(), buf = await render(u, id);
      URL.revokeObjectURL(u);
      const a = analyse(buf, cat, id), p = print(buf);
      out[id] = { cat, score: a.score, issues: a.issues, off: a.off, loud: a.loud, centroid: a.centroid, dur: p.dur, print: p.str, contour: contour(buf, p.dur) };
    } catch (e) { out[id] = { cat, score: 0, issues: ['throws: ' + e.message] }; }
    if (onProgress) onProgress(++i);
  }
  return out;
}
