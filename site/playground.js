import { addSound, play, setTheme, getParts, getSounds, render, SPACE } from '/src/index.js';
import { $, $$, store, MATS, COLORS, copy, roving, mark, wave, heard, esc, lines } from '/site/ui.js';

// ---- the six parts ----
const ABOUT = {
  note: 'Rings in the material you picked.', tone: 'A plain, smooth wave. It can slide.', buzz: 'A rough, electric tone. It can slide.',
  knock: 'A low bump, like a knuckle on a door.', tick: 'A tiny tap that is over at once.', air: 'A breath of moving air.',
};
const FIRST = {
  note: { pitch: 587.33, length: 200, level: .35, strike: .4 }, tone: { pitch: 523.25, length: 160, level: .3 }, buzz: { pitch: 329.63, length: 140, level: .3 },
  knock: { pitch: 185, length: 50, level: .35 }, tick: { pitch: 2637.02, length: 6, level: .6 }, air: { pitch: 493.88, to: 1396.91, length: 160, level: .25 },
};
// How often a sound is heard decides how loud it may be, in dB.
const OFTEN = { 'All day': -38, Often: -32, Rarely: -26 };
const RANGE = { note: [48, 100], tone: [48, 100], buzz: [40, 88], knock: [30, 67], tick: [79, 119], air: [55, 110] };
const LONG = { knock: [10, 300, 5], tick: [2, 60, 1] };
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const midi = hz => Math.round(69 + 12 * Math.log2(hz / 440)), hertz = m => +(440 * 2 ** ((m - 69) / 12)).toFixed(2);
const say = (hz, part) => part === 'tick' || part === 'air' ? hz < 1000 ? `${Math.round(hz)} Hz` : `${(hz / 1000).toFixed(1)} kHz` : NAMES[midi(hz) % 12] + (Math.floor(midi(hz) / 12) - 1);

// ---- the set of sounds, kept in this browser ----
const slug = t => String(t).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32);
const free = (name, skip) => { let n = name, i = 2; while (set.sounds.some(s => s !== skip && s.name === n)) n = `${name}-${i++}`; return n; };
const usual = name => ['typing', 'click', 'select', 'toggle-on', 'toggle-off'].includes(name) ? 'All day' : ['success', 'warning', 'error', 'notification'].includes(name) ? 'Rarely' : 'Often';
const from = name => ({ name, often: usual(name), space: SPACE[name] ?? 1, parts: getParts(name).map(p => p.part === 'tick' ? { ...p, pitch: p.pitch || 2637.02, length: p.length || 6 } : p) });
const starter = () => ({ mat: 'glass', sounds: ['click', 'select', 'success', 'error'].map(from) });
// Anything loaded from a link or from storage goes through the engine's own checks first.
function tidy(raw) {
  if (!raw || !Array.isArray(raw.sounds)) return null;
  const sounds = raw.sounds.slice(0, 40).map((s, i) => { addSound('_check', s?.parts); return { name: slug(s?.name) || `sound-${i + 1}`, often: Object.hasOwn(OFTEN, s?.often) ? s.often : 'Often', space: Number.isFinite(s?.space) ? Math.max(0, Math.min(3, s.space)) : 1, parts: getParts('_check').map(p => p.part === 'tick' ? { ...p, pitch: p.pitch || 2637.02, length: p.length || 6 } : p) }; });
  return sounds.length ? { mat: MATS.includes(raw.mat) ? raw.mat : 'glass', sounds } : null;
}
const read = t => { try { return tidy(JSON.parse(t)); } catch { return null; } };
const pack = o => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unpack = t => { try { return read(new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))); } catch { return null; } };

let set = read(store('sf-set')) || starter(), at = 0, sel = 0, past = [], next = [], last = JSON.stringify(set);
const cur = () => set.sounds[at], part = () => cur().parts[sel];
function commit(sound = true) {
  const t = JSON.stringify(set); if (t !== last) { past.push(last); if (past.length > 100) past.shift(); next = []; last = t; store('sf-set', t); }
  show(); hear(sound);
}
function travel(a, b) { if (!a.length) return; b.push(last); last = a.pop(); set = JSON.parse(last); store('sf-set', last); at = Math.min(at, set.sounds.length - 1); sel = Math.min(sel, Math.max(0, cur().parts.length - 1)); show(); hear(true); }

// ---- loudness: K-weighted, loudest 100 ms, so every sound lands where it should ----
function level(buffer) {
  const x = Float64Array.from(buffer.getChannelData(0));
  for (const [b0, b1, b2, a1, a2] of [[1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, .73248077421585], [1, -2, 1, -1.99004745483398, .99007225036621]]) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; }
  }
  let s = 0, top = 0; for (let i = 0; i < x.length; i++) { s += x[i] * x[i]; if (i >= 4800) s -= x[i - 4800] * x[i - 4800]; top = Math.max(top, s); } return 10 * Math.log10(top / 4800 * 2 + 1e-12);
}
const end = s => Math.max(0, ...s.parts.map(p => p.start + p.length)), gains = new Map();
async function gain(s) {
  const key = JSON.stringify([set.mat, s.often, s.space, s.parts]); if (gains.has(key)) return gains.get(key);
  let g = .3;
  for (let i = 0; i < 2 && s.parts.length; i++) { const l = level(await render(s.parts, set.mat, end(s) / 1000 + .5, undefined, { gain: g, space: s.space })); if (l < -100) break; g = Math.min(2, g * 10 ** ((OFTEN[s.often] - l) / 20)); }
  g = +g.toFixed(3); gains.set(key, g); return g;
}

// ---- hearing it ----
const view = wave($('#wave')); let turn = 0, span = 500, touch = 'normal';
async function hear(sound) {
  const mine = ++turn, s = cur(), g = await gain(s), buffer = await render(s.parts, set.mat, Math.max(span, 400) / 1000 + .6, undefined, { gain: g, space: s.space, touch }); if (mine !== turn) return;
  setTheme(set.mat); addSound('_now', s.parts, { gain: g, space: s.space }); view.show(buffer, span, COLORS[s.name] || '#2f9f9a'); $('#ms').textContent = s.parts.length ? `${heard(buffer)} ms` : '';
  if (sound && s.parts.length) { play('_now', { force: true, touch }); view.play(); } code();
}
// Pressing a part plays that part alone.
async function solo(p) { const g = await gain(cur()); addSound('_part', [{ ...p, start: 0 }], { gain: g, space: cur().space }); play('_part', { force: true, touch }); }

// ---- drawing the page ----
const shapeOf = p => { let d = 'M0 34'; for (let i = 0; i <= 20; i++) { const t = i / 20, f = p.part === 'air' ? Math.sin(Math.PI * Math.min(1, t * 1.1)) : Math.min(1, t * p.length / (p.fade || 1)) * Math.exp(-3.2 * t); d += `L${i * 5} ${(34 - 30 * f * Math.min(1, .35 + p.level)).toFixed(1)}`; } return d + 'L100 34z'; };
function place(b, p) {
  const w = p.length / span * 100; b.style.left = `${p.start / span * 100}%`; b.style.width = `${w}%`; b.classList.toggle('in', w > 34);
  const t = `${p.part} ${say(p.pitch, p.part)}${p.to ? ` to ${say(p.to, p.part)}` : ''}`; $('span', b).textContent = t; $('path', b).setAttribute('d', shapeOf(p));
  b.setAttribute('aria-label', `${t}, starts at ${p.start} milliseconds, lasts ${p.length}. Arrow keys move it.`);
}
const share = (v, lo, hi) => (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * 100;
const slider = (key, label, min, max, step, value, text) => `<label class="field slide${share(value, min, max) < 34 ? ' low' : ''}" style="--v:${share(value, min, max)}"><span>${label}</span><output>${text}</output><input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${label}" aria-valuetext="${text}"></label>`;
const TEXT = { pitch: (v, p) => say(hertz(v), p.part), to: (v, p) => say(hertz(v), p.part), start: v => `${v} ms`, length: v => `${v} ms`, fade: v => `${v} ms`, level: v => `${Math.round(v * 100)}`, strike: v => v ? `${Math.round(v * 100)}` : 'none', space: v => v ? `${v}x` : 'none' };
function show() {
  const keep = document.activeElement?.closest?.('[data-k],[data-lane],[data-often]'), key = keep && (keep.dataset.k ? `[data-k="${keep.dataset.k}"]` : keep.dataset.lane ? `[data-lane="${sel}"]` : '[data-often][tabindex="0"]');
  const s = cur(), p = part(); span = Math.max(300, Math.ceil(end(s) * 1.25 / 100) * 100);
  mark($('.mats'), b => b.dataset.m === set.mat, 'aria-checked');
  $('#list').innerHTML = set.sounds.map((x, i) => `<button data-i="${i}" aria-pressed="${i === at}" style="--c:${COLORS[x.name] || '#2f9f9a'}"><i></i><span>${x.name}</span></button>`).join('');
  $('#count').textContent = set.sounds.length; $('#title').textContent = s.name; $('#undo').disabled = !past.length; $('#redo').disabled = !next.length;
  $('#lanes').innerHTML = s.parts.length ? s.parts.map((x, i) => `<div class="lane"><button class="block ${x.part}" data-lane="${i}" aria-pressed="${i === sel}"><svg viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true"><path/></svg><span></span><i class="grip"></i></button></div>`).join('') : '<p class="empty">Nothing here yet.<br>Add a part from the row above.</p>';
  $$('.block').forEach((b, i) => place(b, s.parts[i]));
  $('#rule').innerHTML = [0, 1, 2, 3, 4].map(i => `<span>${span / 4 * i}${i === 4 ? ' ms' : ''}</span>`).join('');
  let h = `<label class="field"><span>Name</span><input type="text" id="rename" value="${s.name}" maxlength="32" spellcheck="false" autocomplete="off"></label>
    <div class="field"><span id="ol">Heard</span><div class="seg" role="radiogroup" aria-labelledby="ol">${Object.keys(OFTEN).map(o => `<button role="radio" data-often="${o}" aria-checked="${o === s.often}" tabindex="${o === s.often ? 0 : -1}">${o}</button>`).join('')}</div></div>
    ${slider('space', 'Echo', 0, 3, .1, s.space, TEXT.space(s.space))}<button class="rm" id="drop" ${set.sounds.length < 2 ? 'disabled' : ''}>Remove this sound</button>`;
  if (p) {
    const [lo, hi] = RANGE[p.part], [a, b, c] = LONG[p.part] || [10, 1200, 10], slide = p.part === 'tone' || p.part === 'buzz' || p.part === 'air', row = (k, label, x, y, z, v) => slider(k, label, x, y, z, v, TEXT[k](v, p));
    h += `<div class="about"><b>${p.part[0].toUpperCase() + p.part.slice(1)}</b>${ABOUT[p.part]}</div>` + row('pitch', slide ? 'From' : 'Pitch', lo, hi, 1, midi(p.pitch)) + (slide ? row('to', 'To', lo, hi, 1, midi(p.to || p.pitch)) : '')
      + row('start', 'Start', 0, 1000, 5, p.start) + row('length', 'Length', a, b, c, p.length) + row('level', 'Level', 0, 1, .01, p.level)
      + (p.part === 'note' ? row('strike', 'Strike', 0, 1.2, .05, p.strike) : '') + (['note', 'tone', 'buzz'].includes(p.part) ? row('fade', 'Fade in', 0, 200, 5, p.fade || 0) : '') + '<button class="rm" id="cut">Remove this part</button>';
  }
  $('#inspect').innerHTML = h; if (key) $(key)?.focus({ preventScroll: true });
}
// Names stay in place while you move from the name box to a button, so the press is not lost.
function relabel() { $$('#list span').forEach((x, i) => x.textContent = set.sounds[i].name); $('#title').textContent = cur().name; }

// ---- the code ----
const short = n => String(+(+n).toFixed(3));
const line = p => { const o = [`part: '${p.part}'`, `pitch: ${short(p.pitch)}`]; if (p.to && p.to !== p.pitch) o.push(`to: ${short(p.to)}`); if (p.start) o.push(`start: ${short(p.start)}`); o.push(`length: ${short(p.length)}`, `level: ${short(p.level)}`); if (p.part === 'note' && p.strike !== .6) o.push(`strike: ${short(p.strike)}`); if (p.fade) o.push(`fade: ${short(p.fade)}`); return `  { ${o.join(', ')} },`; };
let text = '', writing = 0;
async function code() {
  const mine = ++writing, out = [`import { addSound, play, setTheme } from 'sonic-flow'`, '', `setTheme('${set.mat}')`];
  for (const s of set.sounds) if (s.parts.length) out.push('', `addSound('${s.name}', [`, ...s.parts.map(line), `], { gain: ${await gain(s)}${s.space !== 1 ? `, space: ${short(s.space)}` : ''} })`);
  if (mine !== writing) return; out.push('', `play('${cur().name}'${touch === 'normal' ? '' : `, { touch: '${touch}' }`})`); text = out.join('\n'); $('#code').innerHTML = lines(esc(text).replace(/'[^'\n]*'/g, '<b>$&</b>'));
}

// ---- your sounds ----
const go = i => { at = i; sel = 0; show(); hear(true); };
$('#list').addEventListener('click', e => { const b = e.target.closest('button'); if (b) go(+b.dataset.i); });
const put = s => { s.name = free(s.name); set.sounds.push(s); at = set.sounds.length - 1; sel = 0; commit(); };
$('#from').innerHTML = `<option value="" hidden></option><option value="-">Empty</option><optgroup label="Start from">${getSounds().filter(n => n[0] !== '_').map(n => `<option>${n}</option>`).join('')}</optgroup>`;
$('#from').addEventListener('change', e => { const v = e.target.value; e.target.value = ''; if (v) put(v === '-' ? { name: 'new-sound', often: 'Often', space: 1, parts: [] } : from(v)); });
// Any two or three notes of this scale sound good together.
$('#luck').addEventListener('click', () => {
  const scale = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84], any = l => l[Math.random() * l.length | 0], n = 1 + (Math.random() * 3 | 0), gap = any([50, 70, 90, 120]), parts = []; let i = Math.random() * 8 | 0;
  for (let k = 0; k < n; k++) { parts.push({ part: any(['note', 'note', 'note', 'tone']), pitch: hertz(scale[Math.max(0, Math.min(10, i))]), start: k * gap, length: 100 + 30 * (Math.random() * 8 | 0), level: .35, strike: .4 }); i += any([-2, -1, 1, 2, 3]); }
  const extra = any([null, 'knock', 'tick', 'air', 'buzz']); if (extra) parts.push({ part: extra, ...FIRST[extra], level: FIRST[extra].level * .6 });
  put(tidy({ sounds: [{ name: any(['soft', 'little', 'quick', 'warm', 'bright', 'round']) + '-' + any(['pebble', 'lantern', 'button', 'drop', 'spark', 'feather']), often: 'Often', parts }] }).sounds[0]);
});
$('#add').innerHTML = Object.keys(FIRST).map(p => `<button class="${p}" data-p="${p}" title="${ABOUT[p]}">+ ${p[0].toUpperCase() + p.slice(1)}</button>`).join('');
$('#add').addEventListener('click', e => { const p = e.target.closest('button')?.dataset.p; if (!p || cur().parts.length > 15) return; addSound('_check', [{ part: p, ...FIRST[p] }]); cur().parts.push(getParts('_check')[0]); sel = cur().parts.length - 1; commit(); });

// ---- moving parts: drag, or arrow keys ----
const lanes = $('#lanes'), hold = (v, lo, hi) => Math.max(lo, Math.min(hi, v)); let drag = null;
const most = p => LONG[p.part] || [10, 1200];
lanes.addEventListener('pointerdown', e => {
  const b = e.target.closest('.block'); if (!b || e.button) return; const i = +b.dataset.lane, p = cur().parts[i];
  if (i !== sel) { sel = i; show(); } const el = $(`[data-lane="${i}"]`); el.setPointerCapture(e.pointerId); el.focus({ preventScroll: true });
  drag = { p, el, x: e.clientX, start: p.start, length: p.length, grip: e.target.closest('.grip'), ms: span / el.parentNode.clientWidth, moved: false }; e.preventDefault();
});
lanes.addEventListener('pointermove', e => {
  if (!drag) return; const d = (e.clientX - drag.x) * drag.ms; if (!drag.moved && Math.abs(e.clientX - drag.x) < 3) return; drag.moved = true;
  if (drag.grip) { const [lo, hi, step = 10] = most(drag.p); drag.p.length = hold(Math.round((drag.length + d) / step) * step, lo, hi); } else drag.p.start = hold(Math.round((drag.start + d) / 5) * 5, 0, 1000);
  place(drag.el, drag.p);
});
const drop = () => { if (!drag) return; const { moved, p } = drag; drag = null; if (moved) commit(); else solo(p); };
lanes.addEventListener('pointerup', drop); lanes.addEventListener('pointercancel', drop);
lanes.addEventListener('click', e => { const b = e.target.closest('.block'); if (b && !e.detail) { sel = +b.dataset.lane; show(); $(`[data-lane="${sel}"]`).focus(); solo(part()); } });
lanes.addEventListener('keydown', e => {
  const b = e.target.closest('.block'); if (!b) return; sel = +b.dataset.lane; const p = part(), d = { ArrowRight: 1, ArrowLeft: -1 }[e.key], u = { ArrowUp: 1, ArrowDown: -1 }[e.key], [lo, hi, step = 10] = most(p);
  if (d && e.shiftKey) p.length = hold(p.length + d * step, lo, hi); else if (d) p.start = hold(p.start + d * 10, 0, 1000); else if (u) p.pitch = hertz(hold(midi(p.pitch) + u, ...RANGE[p.part])); else if (e.key === 'Delete' || e.key === 'Backspace') return e.preventDefault(), cut(); else return;
  e.preventDefault(); commit();
});
function cut() { cur().parts.splice(sel, 1); sel = Math.max(0, Math.min(sel, cur().parts.length - 1)); commit(); $(`[data-lane="${sel}"]`)?.focus({ preventScroll: true }); }

// ---- the inspector ----
const inspect = $('#inspect');
inspect.addEventListener('input', e => {
  const k = e.target.dataset.k; if (!k) return; const v = +e.target.value, p = part(), t = TEXT[k](v, p); if (k === 'space') cur().space = v; else p[k] = k === 'pitch' || k === 'to' ? hertz(v) : v;
  const f = e.target.parentNode, w = share(v, +e.target.min, +e.target.max); f.style.setProperty('--v', w); f.classList.toggle('low', w < 34); $('output', f).textContent = t; e.target.setAttribute('aria-valuetext', t); if (k !== 'space') place($(`[data-lane="${sel}"]`), p);
});
inspect.addEventListener('change', e => {
  if (e.target.dataset.k) return commit(); if (e.target.id !== 'rename') return;
  const n = slug(e.target.value); if (n) cur().name = free(n, cur()); e.target.value = cur().name; relabel(); const t = JSON.stringify(set); if (t !== last) { past.push(last); next = []; last = t; store('sf-set', t); $('#undo').disabled = false; $('#redo').disabled = true; } code();
});
inspect.addEventListener('keydown', e => { if (e.target.id === 'rename' && e.key === 'Enter') e.target.blur(); const o = e.target.dataset.often, d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!o || !d) return; e.preventDefault(); const l = Object.keys(OFTEN); cur().often = l[(l.indexOf(o) + d + 3) % 3]; commit(); });
inspect.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.often) { cur().often = b.dataset.often; commit(); } else if (b.id === 'cut') cut(); else if (b.id === 'drop') { set.sounds.splice(at, 1); at = Math.max(0, at - 1); sel = 0; commit(); } });
// How hard you play it. The sound itself stays the same, so this is not part of the set.
roving($('#touch'), b => { touch = b.dataset.t; mark($('#touch'), x => x === b, 'aria-checked'); hear(true); });
roving($('.mats'), b => { set.mat = b.dataset.m; commit(); });

// ---- the rest ----
$('#play').addEventListener('click', () => hear(true));
$('#undo').addEventListener('click', () => travel(past, next)); $('#redo').addEventListener('click', () => travel(next, past));
$('#fresh').addEventListener('click', () => { set = starter(); at = sel = 0; commit(); });
addEventListener('keydown', e => {
  if (e.target.closest?.('input[type=text]')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? travel(next, past) : travel(past, next); } else if (e.key === ' ' && e.target === document.body) { e.preventDefault(); hear(true); }
});
$('#copycode').addEventListener('click', e => copy(e.currentTarget, text, play));
$('#share').addEventListener('click', e => copy(e.currentTarget, `${location.origin}${location.pathname}#s=${pack(set)}`, play));
$('#wav').addEventListener('click', async () => {
  const s = cur(); if (!s.parts.length) return;
  const b = await render(s.parts, set.mat, end(s) / 1000 + 1.2, undefined, { gain: await gain(s), space: s.space, touch }), l = b.getChannelData(0), r = b.getChannelData(1);
  let n = l.length; while (n > 480 && Math.abs(l[n - 1]) < 1e-4 && Math.abs(r[n - 1]) < 1e-4) n--;
  const v = new DataView(new ArrayBuffer(44 + n * 4)), word = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  word(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); word(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, 48000, true); v.setUint32(28, 192000, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); word(36, 'data'); v.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) [l, r].forEach((c, k) => v.setInt16(44 + i * 4 + k * 2, Math.max(-1, Math.min(1, c[i])) * 32767, true));
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([v], { type: 'audio/wav' })), download: `${s.name}.wav` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});

// A shared link opens as a new set, and Undo brings yours back. "from" adds one of the sixteen.
const link = unpack(location.hash.slice(3)), want = new URLSearchParams(location.search).get('from');
if (location.hash.startsWith('#s=') && link) { set = link; at = 0; } else if (getSounds().includes(want)) { const i = set.sounds.findIndex(s => s.name === want); if (i < 0) { set.sounds.push(from(want)); at = set.sounds.length - 1; } else at = i; }
if (location.hash || location.search) history.replaceState(null, '', location.pathname);
commit(false);
