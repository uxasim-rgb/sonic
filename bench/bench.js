/**
 * Sonic benchmark. Renders every sound offline and scores how smooth and
 * premium it is, using rules drawn from the best synthesized UI sound sets:
 *
 *   onset     no instant jump from silence (heard as a click at the start)
 *   cutoff    no sudden stop while still audible (a click at the end)
 *   harsh     little energy above 5 kHz, where sounds turn tiring
 *   hold      no flat, organ-like plateaus: real objects ring down
 *   long      UI sounds finish quickly (ambient and loops excepted)
 *   peak      never near clipping
 *   rumble    nothing wasted below 40 Hz
 *   level     loudness close to its category's target (K-weighted, loudest 100 ms)
 *
 * Every sound starts at 100 and loses points per problem. Usage:
 *   /bench/?a=/lab/v1.js&b=/src/library.js
 */

export const SR = 48000;
const LEN = SR * 3;

// Loudness targets by kind of sound (dB, K-weighted, loudest 100 ms).
const QUIET = ['interaction', 'form', 'selection', 'gesture', 'navigation', 'accessibility', 'media'];
const BED = ['ambient', 'loops'];
const BIG = ['gaming', 'arcade', 'retro', 'nostalgia', 'cinematic', 'reward'];
// Soft variants sit 3 dB under their kind and hard ones 2 dB over, so families keep their intent.
export function target(cat, name = '') {
  const base = QUIET.includes(cat) ? -27 : BED.includes(cat) ? -30 : BIG.includes(cat) ? -22 : -24;
  return base + (/-soft(-|$)/.test(name) ? -3 : /-hard(-|$)/.test(name) ? 2 : 0);
}
const LONG_OK = cat => BED.includes(cat) || cat === 'cinematic';

// ---- rendering ----------------------------------------------------------
// Each render loads a fresh copy of the module against an offline context.
// setTimeout is replaced so delayed notes are scheduled at their real offset.
export async function render(url, name) {
  let cur;
  class Off extends OfflineAudioContext {
    constructor() { super(2, LEN, SR); this._o = 0; cur = this; }
    get currentTime() { return this._o; }
    resume() { return Promise.resolve(); }
  }
  const RealAC = window.AudioContext, realST = window.setTimeout, realRandom = Math.random;
  let seed = 7;
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  window.AudioContext = Off;
  window.setTimeout = (fn, ms = 0) => { cur._o += ms / 1000; try { fn(); } finally { cur._o -= ms / 1000; } return 0; };
  try {
    const m = await import(url.startsWith('blob:') ? url : url + (url.includes('?') ? '&' : '?') + 'r=' + realRandom());
    if (m.getOutput) m.getOutput();
    m.play(name, { force: true });
  } finally {
    window.setTimeout = realST; window.AudioContext = RealAC; Math.random = realRandom;
  }
  cur._o = 0;
  return cur.startRendering();
}

// ---- analysis -----------------------------------------------------------
function biquad(x, b, a) {
  const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
// ITU-R BS.1770 K-weighting at 48 kHz.
const KW = [
  [[1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, .73248077421585]],
  [[1, -2, 1], [1, -1.99004745483398, .99007225036621]],
];
const kweight = x => KW.reduce((s, [b, a]) => biquad(s, b, a), x);

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k], ai = im[i + k], br = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, bi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ar + br; im[i + k] = ai + bi; re[i + k + len / 2] = ar - br; im[i + k + len / 2] = ai - bi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

const db = x => 20 * Math.log10(Math.max(x, 1e-12));

export function analyse(buf, cat, name) {
  const L = buf.getChannelData(0), R = buf.getChannelData(1), n = L.length;
  const mono = new Float32Array(n);
  let peak = 0, nan = 0;
  for (let i = 0; i < n; i++) {
    if (Number.isNaN(L[i]) || Number.isNaN(R[i])) { nan++; continue; }
    mono[i] = (L[i] + R[i]) / 2; peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  }
  if (!peak) return { silent: true, nan, score: 0, issues: [nan ? 'NaN output' : 'silent'] };

  // Fine envelope (0.25 ms) for clicks, coarse (5 ms) for holds.
  const env = w => { const out = []; for (let i = 0; i + w <= n; i += w) { let s = 0; for (let j = i; j < i + w; j++) s += mono[j] * mono[j]; out.push(db(Math.sqrt(s / w))); } return out; };
  const fine = env(12), coarse = env(240);
  const top = Math.max(...coarse);
  // A click is a jump out of, or into, real silence: 2 ms below -40 dB on the quiet side.
  // (A wave crossing zero is not silence, so it never counts.)
  let onset = 0, cutoff = 0;
  const quiet = (from, to) => { for (let k = Math.max(0, from); k < Math.min(fine.length, to); k++) if (fine[k] - top > -40) return false; return true; };
  for (let i = 1; i < fine.length; i++) {
    const a = fine[i - 1] - top, b = fine[i] - top;
    if (b - a > 30 && b > -12 && quiet(i - 8, i)) onset++;
    if (a - b > 30 && a > -40 && quiet(i, i + 8)) cutoff++;
  }
  let lastAudible = 0;
  coarse.forEach((v, i) => { if (v - top > -60) lastAudible = i; });
  const duration = (lastAudible + 1) * 5;

  // Plateaus: 60 ms or more within 0.6 dB, while clearly audible.
  let held = 0, active = 0, run = 0;
  for (let i = 1; i < coarse.length; i++) {
    const lv = coarse[i] - top;
    if (lv > -40) active++;
    if (lv > -30 && Math.abs(coarse[i] - coarse[i - 1]) < .1) { run++; if (run === 12) held += 12; else if (run > 12) held++; }
    else run = 0;
  }
  const hold = active ? held / active : 0;

  // Spectrum: Hann-windowed 2048-point frames summed over the sound.
  const N = 2048, spec = new Float64Array(N / 2), hann = new Float32Array(N);
  for (let i = 0; i < N; i++) hann[i] = .5 - .5 * Math.cos(2 * Math.PI * i / (N - 1));
  const end = Math.min(n, (lastAudible + 2) * 240);
  for (let s = 0; s + N <= end; s += N / 2) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = mono[s + i] * hann[i];
    fft(re, im);
    for (let k = 0; k < N / 2; k++) spec[k] += re[k] * re[k] + im[k] * im[k];
  }
  let tot = 0, hi = 0, sub = 0, cen = 0;
  for (let k = 1; k < N / 2; k++) { const f = k * SR / N; tot += spec[k]; cen += f * spec[k]; if (f > 5000) hi += spec[k]; if (f < 40) sub += spec[k]; }
  const harsh = tot ? hi / tot : 0, rumble = tot ? sub / tot : 0, centroid = tot ? cen / tot : 0;

  // Loudness: K-weighted, loudest 100 ms window.
  const kl = kweight(L), kr = kweight(R), W = SR / 10;
  let lk = -Infinity;
  for (let s = 0; s + W <= n; s += SR / 100) {
    let e = 0; for (let i = s; i < s + W; i++) e += kl[i] * kl[i] + kr[i] * kr[i];
    lk = Math.max(lk, -.691 + 10 * Math.log10(Math.max(e / W, 1e-12)));
  }

  // Score.
  const issues = []; let score = 100;
  const hit = (pts, why) => { score -= pts; issues.push(why); };
  if (nan) hit(100, 'NaN output');
  if (onset) hit(Math.min(30, 15 + 5 * onset), `click at start x${onset}`);
  if (cutoff) hit(Math.min(30, 15 + 5 * cutoff), `click at end x${cutoff}`);
  if (harsh > .04) hit(Math.min(25, Math.round((harsh - .04) * 250)), `harsh ${(harsh * 100).toFixed(0)}% above 5 kHz`);
  if (!LONG_OK(cat) && hold > .2) hit(Math.min(20, Math.round((hold - .2) * 50)), `flat hold ${(hold * 100).toFixed(0)}%`);
  if (!LONG_OK(cat) && duration > 1500) hit(Math.min(15, Math.round((duration - 1500) / 100)), `long ${duration} ms`);
  if (db(peak) > -1) hit(15, `peak ${db(peak).toFixed(1)} dBFS`);
  if (rumble > .05) hit(10, `rumble ${(rumble * 100).toFixed(0)}% below 40 Hz`);
  const off = lk - target(cat, name);
  if (Math.abs(off) > 3) hit(Math.min(15, Math.round((Math.abs(off) - 3) * 2)), `level ${off > 0 ? '+' : ''}${off.toFixed(1)} dB`);
  return {
    score: Math.max(0, score), issues, peak: +db(peak).toFixed(1), loud: +lk.toFixed(1), off: +off.toFixed(1),
    duration, harsh: +(harsh * 100).toFixed(1), hold: +(hold * 100).toFixed(0), centroid: Math.round(centroid), onset, cutoff,
  };
}

export async function bench(url, sounds, onProgress) {
  const out = {};
  let i = 0;
  for (const { id, cat } of sounds) {
    try { out[id] = { cat, ...analyse(await render(url, id), cat, id) }; }
    catch (e) { out[id] = { cat, score: 0, issues: ['throws: ' + e.message] }; }
    if (onProgress && ++i % 25 === 0) onProgress(i);
  }
  return out;
}

export function summary(res) {
  const rows = Object.values(res), n = rows.length;
  const mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);
  const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
  const count = re => rows.filter(r => r.issues.some(x => re.test(x))).length;
  const byCat = {};
  for (const r of rows) (byCat[r.cat] ||= []).push(r);
  return {
    sounds: n,
    score: +mean(rows.map(r => r.score)).toFixed(1),
    perfect: rows.filter(r => r.score === 100).length,
    under80: rows.filter(r => r.score < 80).length,
    startClicks: count(/start/), endClicks: count(/at end/), harsh: count(/harsh/), flatHold: count(/hold/),
    long: count(/long/), clipping: count(/peak/), rumble: count(/rumble/), offLevel: count(/level/), broken: count(/NaN|silent|throws/),
    levelSpreadDb: +mean(Object.values(byCat).map(rs => sd(rs.filter(r => Number.isFinite(r.loud)).map(r => r.loud)))).toFixed(1),
  };
}
