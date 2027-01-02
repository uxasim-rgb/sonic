/**
 * Sonic core: 16 interface sounds, each in four materials, synthesized live.
 * play(name) · setTheme('glass' | 'wood' | 'felt' | 'bell', { pitch, length, tone, space }) · setVolume(0..1) · setEnabled(on) · bind() · addSound(name, parts, { gain, space })
 */

// Mode ratios and levels come from the physics of each object.
const MODES = {
  glass: [[1, 1], [2.756, .3], [5.404, .08]],
  wood: [[1, 1], [3.01, .2], [6.1, .05]],
  felt: [[1, 1], [4.02, .1]],
  bell: [[.5, .3], [1, 1], [1.19, .26], [1.5, .2], [2, .22], [2.52, .07]],
};
// What makes a material feel like itself: how long it rings, how it is tuned, how the mallet lands, how much room it gets.
const THEMES = {
  glass: { ring: 1, tune: 0, atk: .003, hit: ['bandpass', 2900, 1.4, .003, .3], room: .5 },
  wood: { ring: .42, tune: 0, atk: .0015, hit: ['bandpass', 1500, 2, .009, .7], room: .16 },
  felt: { ring: .75, tune: -5, atk: .006, hit: ['lowpass', 700, -3, .008, .6], room: .32 },
  bell: { ring: 1.3, tune: 0, atk: .002, hit: ['bandpass', 2300, 1.2, .002, .2], room: .8 },
};

// Measured gains: they put every sound on its loudness target in every material.
const GAIN = /*GAIN*/{"glass":{"click":0.891,"typing":0.501,"select":0.339,"toggle-on":0.124,"toggle-off":0.119,"open":0.19,"close":0.201,"page-in":0.218,"copy":0.258,"undo":0.175,"delete":0.22,"success":0.254,"warning":0.271,"error":0.257,"loading":0.235,"notification":0.293},"wood":{"click":1.274,"typing":0.716,"select":0.646,"toggle-on":0.194,"toggle-off":0.197,"open":0.309,"close":0.321,"page-in":0.343,"copy":0.422,"undo":0.254,"delete":0.295,"success":0.37,"warning":0.416,"error":0.349,"loading":0.366,"notification":0.414},"felt":{"click":0.966,"typing":0.531,"select":0.403,"toggle-on":0.144,"toggle-off":0.142,"open":0.23,"close":0.228,"page-in":0.247,"copy":0.316,"undo":0.195,"delete":0.205,"success":0.295,"warning":0.308,"error":0.273,"loading":0.275,"notification":0.357},"bell":{"click":0.725,"typing":0.447,"select":0.282,"toggle-on":0.096,"toggle-off":0.1,"open":0.159,"close":0.164,"page-in":0.185,"copy":0.239,"undo":0.142,"delete":0.19,"success":0.219,"warning":0.211,"error":0.225,"loading":0.183,"notification":0.248}}/*END*/;
// Targets in dB below success. The more often a sound is heard, the softer it is.
export const LEVEL = {
  typing: -16, select: -12, 'toggle-on': -12, 'toggle-off': -12, click: -8, loading: -8,
  open: -6, close: -6, copy: -6, undo: -6, 'page-in': -6, delete: -5,
  warning: -1, success: 0, error: 0, notification: 0,
};
// Echo, as a multiple of the material's own. The sounds heard most get very little, so quick ones never blur together.
export const SPACE = { click: .25, typing: .15 };
// How hard it is touched: [tone, volume]. A firmer touch is brighter as well as louder, a softer one rounder and quieter.
const TOUCH = { soft: [-.25, .82], firm: [.75, 1.45] };
const OFTEN = new Set(['typing', 'click', 'select', 'toggle-on', 'toggle-off']);

let live = null, cur = null, T = THEMES.glass, lean = 1, soft = 1;
// Your own touch on a material: pitch in semitones, length as a multiple, tone from soft (-1) to bright (1), space as a multiple of the room.
const LIMIT = { pitch: [-12, 12, 0], length: [.5, 2, 1], tone: [-1, 1, 0], space: [0, 3, 1] };
const shape = (o, base) => Object.fromEntries(Object.entries(LIMIT).map(([k, [lo, hi, d]]) => [k, Number.isFinite(o?.[k]) ? Math.max(lo, Math.min(hi, o[k])) : base?.[k] ?? d]));
let mine = shape();
let theme = 'glass', volume = .7, enabled = null, idle = 0;
const last = {}, sounding = {};

// The output chain: no rumble, no hiss, a gentle limiter and one small shared room.
function graph(ctx) {
  const node = (type, f, q = .7, gain = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain; return b; };
  const bus = ctx.createGain(), room = ctx.createGain(), out = ctx.createGain(), comp = ctx.createDynamicsCompressor(), conv = ctx.createConvolver();
  comp.threshold.value = -14; comp.ratio.value = 3; comp.attack.value = .003; comp.release.value = .15;
  const chain = [bus, node('highpass', 60), node('lowpass', 9000, -3), node('highshelf', 5000, .7, -4), comp, out];
  chain.reduce((a, b) => (a.connect(b), b)); out.connect(ctx.destination);
  const rate = ctx.sampleRate, len = Math.floor(rate * .4), ir = ctx.createBuffer(2, len, rate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c); let lp = 0;
    for (let i = 0; i < len; i++) { const t = i / rate; lp += (.5 - .4 * Math.min(1, t / .25)) * (Math.random() * 2 - 1 - lp); d[i] = t < .006 ? 0 : lp * Math.exp(-t / .07); }
  }
  conv.buffer = ir; room.gain.value = .5; room.connect(conv); conv.connect(chain[1]);
  const noise = ctx.createBuffer(1, rate, rate), n = noise.getChannelData(0);
  for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
  return { ctx, bus, room, noise, out };
}

// ---- layers -------------------------------------------------------------
const hz = f => f * lean * 2 ** ((T.tune + T.pitch) / 12);
const when = at => at * (.5 + .5 * T.length); // longer sounds also leave a little more space between notes
const vary = (x, by) => x * (1 + (Math.random() * 2 - 1) * by);
function env(at, atk, ring, peak) {
  const g = cur.ctx.createGain(), t = cur.t + at;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + atk); g.gain.setTargetAtTime(0, t + atk, ring / 6.908);
  g.connect(cur.voice); return g;
}
function osc(f, at, stop, g) { const o = cur.ctx.createOscillator(); o.frequency.value = f; o.connect(g); o.start(cur.t + at); o.stop(cur.t + at + stop); return o; }
function noise(at, dur, type, f, q, g) {
  const s = cur.ctx.createBufferSource(), b = cur.ctx.createBiquadFilter();
  s.buffer = cur.noise; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q;
  s.connect(b); b.connect(g); s.start(cur.t + at, Math.random() * .8, dur); return b;
}
// The mallet landing. A pitch or length of your own replaces the one the material has.
function hit(at = 0, level = 1, own, long) { const [type, f0, q, r0, amp] = T.hit, f = own ? own * 2 ** (T.pitch / 12) : f0, ring = long ? long * T.length : r0; noise(at, ring * 1.3 + .02, type, vary(f * 2 ** (T.tone * .6), .04), q, env(at, .001, ring, amp * level * 2 ** T.tone)); }
// The object ringing: one sine per mode, higher modes dying sooner.
function note(f, { at = 0, ring = .3, level = .4, land = .6, fade = 0 } = {}) {
  at = when(at); const atk = Math.max(T.atk, fade); if (land) hit(at, level * land);
  for (const [ratio, amp] of T.modes) {
    const p = hz(f * ratio); if (p > 5200) continue;
    const r = Math.max(.03, ring * T.ring * T.length / ratio ** .7);
    osc(p, at, atk + r * 1.15 + .02, env(at, atk, r, level * amp * (ratio > 1 ? soft * 2 ** (T.tone * 1.4) : 1)));
  }
}
// A body knock: a sine dropping into its pitch.
function knock(f, { at = 0, ring = .05, level = .4 } = {}) {
  at = when(at); f *= 2 ** (T.pitch / 12); ring *= T.length;
  const o = osc(f, at, ring * 1.15 + .03, env(at, .002, ring, level)), t = cur.t + at;
  o.frequency.setValueAtTime(f * 1.4, t); o.frequency.exponentialRampToValueAtTime(f, t + .022);
}
// Air moving: filtered noise that swells in and sweeps.
function air(from, to, { at = 0, dur = .15, level = .3 } = {}) {
  at = when(at); dur *= T.length;
  const g = env(at, dur * .35, dur * 1.6, level), b = noise(at, dur * 3, 'bandpass', from, 1.2, g), t = cur.t + at;
  b.frequency.setValueAtTime(from, t); b.frequency.exponentialRampToValueAtTime(to, t + dur);
}

// A plain wave, with a second one bending it when there is a buzz. It can slide to another pitch.
function tone(f, { to = f, at = 0, ring = .2, level = .3, fade = .004, buzz = 0 } = {}) {
  at = when(at); ring *= T.length; const t = cur.t + at, stop = fade + ring * 1.15 + .02, o = osc(hz(f), at, stop, env(at, fade, ring, level));
  o.frequency.setValueAtTime(hz(f), t); o.frequency.exponentialRampToValueAtTime(hz(to), t + ring);
  if (buzz) { const depth = cur.ctx.createGain(); depth.gain.setValueAtTime(hz(f) * buzz, t); depth.gain.setTargetAtTime(0, t, ring / 5); depth.connect(o.frequency); osc(hz(f) * 1.41, at, stop, depth); }
}

// ---- the parts a sound is made of ----------------------------------------
const PARTS = {
  note: (l, at, ring) => note(l.pitch, { at, ring, level: l.level, land: l.strike, fade: l.fade }),
  tone: (l, at, ring) => tone(l.pitch, { to: l.to, at, ring, level: l.level, fade: Math.max(.004, l.fade) }),
  buzz: (l, at, ring) => tone(l.pitch, { to: l.to, at, ring, level: l.level * .6, fade: Math.max(.002, l.fade), buzz: 1.6 }),
  knock: (l, at, ring) => knock(l.pitch, { at, ring, level: l.level }),
  tick: (l, at, ring) => hit(when(at), l.level, l.pitch, ring),
  air: (l, at, ring) => air(l.pitch, l.to || l.pitch, { at, dur: ring, level: l.level }),
};
const between = (v, lo, hi, d) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d;
const clean = l => ({
  part: l.part, pitch: between(l.pitch, 40, 8000, l.part === 'tick' ? undefined : 440), to: between(l.to, 40, 8000), start: between(l.start, 0, 2000, 0),
  length: between(l.length, 2, 2000, l.part === 'tick' ? undefined : 100), level: between(l.level, 0, 1, .3), strike: between(l.strike, 0, 2, .6), fade: between(l.fade, 0, 500, 0),
});

// ---- the sixteen --------------------------------------------------------
// Pitch in hertz, start and length in milliseconds.
const N = (pitch, start, length, level, strike) => clean({ part: 'note', pitch, start, length, level, strike });
const K = (pitch, start, length, level) => clean({ part: 'knock', pitch, start, length, level });
const A = (pitch, to, length, level) => clean({ part: 'air', pitch, to, length, level });
const SOUNDS = {
  click: [clean({ part: 'tick', level: .8 }), K(240, 0, 40, .3), N(587.33, 0, 70, .3, 0)],
  typing: [N(880, 0, 40, .3, 1.1)],
  select: [N(1046.5, 0, 110, .4), K(330, 0, 30, .12)],
  'toggle-on': [N(659.25, 0, 125, .3), N(987.77, 56, 212, .38)],
  'toggle-off': [N(987.77, 0, 100, .28), N(659.25, 56, 212, .4)],
  open: [A(420, 1500, 188, .22), N(523.25, 11, 275, .24, .2), N(783.99, 79, 425, .32, .2)],
  close: [A(1400, 420, 150, .2), N(523.25, 0, 175, .26, .2), N(349.23, 68, 300, .4, .3)],
  'page-in': [A(600, 1100, 125, .1), N(440, 0, 200, .34, .4), N(587.33, 68, 275, .38, .4)],
  copy: [N(783.99, 0, 125, .42), N(783.99, 96, 250, .3)],
  undo: [N(587.33, 0, 195, .3, .4), N(493.88, 88, 270, .35, .4), N(392, 175, 345, .4, .4)],
  delete: [N(329.63, 0, 125, .3), N(246.94, 79, 250, .42), K(130, 79, 100, .35)],
  success: [N(523.25, 0, 600, .3, .4), N(659.25, 88, 700, .33, .4), N(783.99, 175, 800, .36, .4)],
  warning: [N(440, 0, 300, .4), N(587.33, 0, 240, .16, 0), N(440, 200, 450, .4), N(587.33, 200, 240, .16, 0)],
  error: [N(293.66, 0, 240, .4), K(140, 0, 90, .25), N(220, 138, 450, .46), N(233.08, 138, 300, .16, 0)],
  loading: [N(587.33, 0, 270, .3, .25), N(698.46, 162, 270, .26, .25), N(880, 325, 270, .22, .25)],
  notification: [N(783.99, 0, 675, .34, .4), N(1174.66, 138, 850, .3, .3)],
};
// Sounds heard often change a little each time. Typing also moves between a few pitches.
const WOBBLE = { click: .015, typing: .01, select: .004 }, KEYS = [1, 1.1225, 1.1892, 1.3348, .8909];
const added = new Map();
const known = name => added.has(name) || Object.hasOwn(SOUNDS, name);

function strike(g, name, id, amount, own, made = added.get(name), touch) {
  const keep = [cur, T], voice = g.ctx.createGain(), send = g.ctx.createGain();
  const [tone, loud] = Object.hasOwn(TOUCH, touch ?? '') ? TOUCH[touch] : [0, 1];
  T = { ...THEMES[id], ...own, modes: MODES[id] }; T.atk *= 2 ** -(T.tone + Math.min(0, tone)); T.tone = Math.max(-1, Math.min(1, T.tone + tone)); amount *= loud;
  voice.gain.value = amount * (made ? made.gain : GAIN[id][name]); send.gain.value = T.room * T.space * (made ? made.space : SPACE[name] ?? 1);
  // Soft also means darker: the top is taken off before the sound leaves.
  const lp = g.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = -3; lp.frequency.value = 9000 * 2 ** (Math.min(0, T.tone) * 2.6);
  voice.connect(lp); lp.connect(g.bus); lp.connect(send); send.connect(g.room);
  cur = { ...g, voice, t: g.ctx.currentTime + (g.at || 0) };
  const near = made ? 1 : vary(1, WOBBLE[name] || 0) * (name === 'typing' ? KEYS[Math.random() * 5 | 0] : 1);
  try { for (const l of made ? made.parts : SOUNDS[name]) PARTS[l.part]({ ...l, pitch: l.pitch && l.pitch * near, fade: l.fade / 1000 }, l.start / 1000, l.length / 1000); } finally { [cur, T] = keep; }
  return voice;
}

// ---- public -------------------------------------------------------------
export function play(name, o = {}) {
  if (!known(name)) { console.warn(`[sonic-flow] Unknown sound: "${name}"`); return; }
  if (typeof window === 'undefined' || (enabled === false && !o.force)) return;
  if (!o.force && enabled !== true && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  if (!live) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { live = graph(new AC({ latencyHint: 'interactive' })); } catch { return; }
  }
  const { ctx } = live;
  const go = () => {
    const t = ctx.currentTime, since = t - (last[name] ?? -9); last[name] = t;
    // A repeat lets the last one go quickly, so sounds never pile up or smear.
    sounding[name]?.gain.setTargetAtTime(0, t, .012);
    lean = o.direction === 'forward' ? 1.05 : o.direction === 'back' ? .95 : 1; soft = OFTEN.has(name) ? vary(.9, .15) : 1;
    const amount = (Number.isFinite(o.volume) ? Math.max(0, Math.min(1, o.volume)) : volume) * (OFTEN.has(name) && since < .2 ? .75 : 1);
    try { sounding[name] = strike(live, name, THEMES[o.theme] ? o.theme : theme, amount, shape(o, mine), undefined, o.touch); } finally { lean = soft = 1; }
    // Rest the audio hardware when nothing has played for a while.
    clearTimeout(idle); idle = setTimeout(() => ctx.suspend?.().catch(() => {}), 20000);
  };
  if (ctx.state === 'running') return go();
  // Before the first click a browser holds sound back. Late sounds are dropped, not saved up and played at once.
  const asked = performance.now();
  Promise.resolve(ctx.resume?.()).then(() => { if (performance.now() - asked < 200) go(); }).catch(() => {});
}
export function setTheme(id, own) { if (THEMES[id]) { theme = id; mine = shape(own); } else console.warn(`[sonic-flow] Unknown theme: "${id}"`); }
export function setVolume(v) { if (Number.isFinite(v)) volume = Math.max(0, Math.min(1, v)); }
export function setEnabled(on) { enabled = on === true || on === false ? on : null; }
export const getSounds = () => [...new Set([...Object.keys(SOUNDS), ...added.keys()])];
/** The parts of one of the sixteen, as a copy you can change. */
export const getParts = name => (added.get(name)?.parts || (Object.hasOwn(SOUNDS, name) ? SOUNDS[name] : [])).map(l => ({ ...l }));
const make = (parts, { gain, space } = {}) => ({ parts: (Array.isArray(parts) ? parts : []).filter(l => l && Object.hasOwn(PARTS, l.part)).slice(0, 16).map(clean), gain: between(gain, 0, 2, .3), space: between(space, 0, 3, 1) });
/** Adds a sound of your own, or replaces one of the sixteen. Then play(name) as usual. */
export function addSound(name, parts, options) { if (typeof name === 'string' && name) added.set(name, make(parts, options)); }
export const getThemes = () => Object.keys(THEMES);

let unbind = null;
/** Wires data-sf="name", data-sf-toggle and data-sf-typing anywhere on the page. Returns a function that removes the listeners. */
export function bind() {
  if (unbind || typeof document === 'undefined') return unbind || (() => {});
  const find = (e, attr) => { const el = e.target.closest?.(`[${attr}]`); return el && !el.closest(':disabled,[aria-disabled="true"]') ? el : null; };
  const click = e => { const el = find(e, 'data-sf'); if (el) play(el.dataset.sf || 'click'); };
  const change = e => { const el = find(e, 'data-sf-toggle'); if (el) play(el.checked ? 'toggle-on' : 'toggle-off'); };
  const input = e => { if (find(e, 'data-sf-typing')) play('typing'); };
  const all = { click, change, input };
  for (const k in all) document.addEventListener(k, all[k]);
  return unbind = () => { for (const k in all) document.removeEventListener(k, all[k]); unbind = null; };
}
/** Renders one sound, or a list of parts, to a buffer. For measuring, drawing and saving. */
export function render(sound, id = theme, seconds = 3, own, options) {
  const ctx = new OfflineAudioContext(2, 48000 * seconds, 48000);
  strike({ ...graph(ctx), at: .01 }, sound, id, .7, shape(own), typeof sound === 'string' ? undefined : make(sound, options), options?.touch);
  return ctx.startRendering();
}
