import test from 'node:test';
import assert from 'node:assert/strict';

// A stand-in audio context that counts notes and only starts when the test says so.
let notes = 0, start;
const param = () => new Proxy({ value: 0 }, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => ((o[k] = v), true) });
const node = () => new Proxy({}, { get: (o, k) => (k in o ? o[k] : (o[k] = /^(connect|start|stop)$/.test(k) ? () => {} : param())), set: (o, k, v) => ((o[k] = v), true) });
class FakeContext {
  state = 'suspended'; currentTime = 0; sampleRate = 8000; destination = {};
  resume() { return new Promise(r => { start = () => { this.state = 'running'; r(); }; }); }
  suspend() { return Promise.resolve(); }
  createBuffer(c, n) { return { getChannelData: () => new Float32Array(n) }; }
  createOscillator() { notes++; return node(); }
}
for (const k of ['Gain', 'BiquadFilter', 'DynamicsCompressor', 'Convolver', 'BufferSource']) FakeContext.prototype['create' + k] = node;
globalThis.window = { AudioContext: FakeContext };
const core = await import('../src/index.js');
const wait = ms => new Promise(r => setTimeout(r, ms));

test('sixteen sounds, four materials, each with a level', () => {
  assert.equal(core.getSounds().length, 16);
  assert.deepEqual(core.getThemes(), ['glass', 'wood', 'felt', 'bell']);
  assert.deepEqual(Object.keys(core.LEVEL).sort(), core.getSounds().sort());
});
test('sounds asked for before the first click are dropped, not played at once later', async () => {
  for (const s of ['success', 'error', 'open']) core.play(s);
  await wait(260); start(); await wait(10);
  assert.equal(notes, 0);
});
test('once audio runs every sound plays in every material, and mute is silent', () => {
  for (const theme of core.getThemes()) for (const s of core.getSounds()) { notes = 0; core.play(s, { theme }); assert.ok(notes > 0, `${theme} ${s}`); }
  core.setEnabled(false); notes = 0; core.play('success'); assert.equal(notes, 0); core.setEnabled(null);
});
test('bind plays for live controls and stays silent for disabled ones', () => {
  const on = {}; globalThis.document = { addEventListener: (k, f) => (on[k] = f), removeEventListener: k => delete on[k] };
  const el = off => ({ dataset: { sf: 'click' }, closest: q => (q === '[data-sf]' ? el(off) : off ? {} : null) });
  const stop = core.bind();
  notes = 0; on.click({ target: el(true) }); assert.equal(notes, 0);
  on.click({ target: el(false) }); assert.ok(notes > 0);
  stop(); assert.equal(Object.keys(on).length, 0);
});
test('pitch, length and tone shape a sound, and nonsense is ignored', () => {
  core.setTheme('wood', { pitch: 5, length: 1.5, tone: -.5, space: 2 }); notes = 0; core.play('success'); assert.ok(notes > 0);
  core.setTheme('wood', { pitch: NaN, length: 'long', tone: 99 }); notes = 0; core.play('error', { pitch: 1e9 }); assert.ok(notes > 0);
  core.setTheme('glass');
});
test('soft and firm touch play, and an unknown touch is just normal', () => {
  const Gain = FakeContext.prototype.createGain, made = []; FakeContext.prototype.createGain = () => { const g = Gain(); made.push(g); return g; };
  const loud = touch => { made.length = 0; core.play('success', { touch }); return made[0].gain.value; }, normal = loud();
  assert.ok(loud('soft') < normal && loud('firm') > normal);
  for (const t of ['normal', 'constructor', null, 3]) assert.equal(loud(t), normal);
  FakeContext.prototype.createGain = Gain;
});
test('a sound of your own plays, and broken parts are dropped or tamed', () => {
  core.addSound('order-sent', [{ part: 'note', pitch: 600, length: 90 }, { part: 'constructor' }, null, { part: 'tone', pitch: Infinity, to: -5, start: 1e9 }], { gain: 99 });
  assert.equal(core.getParts('order-sent').length, 2); assert.ok(core.getParts('order-sent')[1].start <= 2000);
  for (const theme of core.getThemes()) { notes = 0; core.play('order-sent', { theme }); assert.ok(notes > 0); }
  notes = 0; core.play('constructor'); core.play('never-made'); assert.equal(notes, 0);
  core.addSound('nothing', 'not a list'); core.play('nothing'); assert.equal(notes, 0);
});
test('types, docs and the site all know the same sixteen, and the file stays small', async () => {
  const { readFileSync } = await import('node:fs'), { gzipSync } = await import('node:zlib'), read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  for (const f of ['src/index.d.ts', 'README.md', 'llms.txt', 'site/home.js']) for (const n of Object.keys(core.LEVEL)) assert.ok(new RegExp(`["\'\`\\s]${n}["\'\`:]`).test(read(f)), `${n} is missing from ${f}`);
  for (const k of Object.keys(core)) assert.match(read('src/index.d.ts'), new RegExp(`export (function|const) ${k}\\b`));
  assert.ok(gzipSync(read('src/index.js')).length < 7000);
});
