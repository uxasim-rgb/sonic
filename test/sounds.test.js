// Plays every sound against a strict fake of the Web Audio API. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';

// The fake throws where browsers throw and records what each sound schedules.
const finite = v => { if (!Number.isFinite(v)) throw new TypeError(`non-finite value ${v}`); return v; };
const time = t => { if (finite(t) < 0) throw new RangeError(`negative time ${t}`); return t; };
class Param {
  constructor(value) { this.v = value; this.events = []; }
  get value() { return this.v; }
  set value(v) { this.v = finite(v); }
  setValueAtTime(v, t) { this.events.push([finite(v), time(t)]); }
  linearRampToValueAtTime(v, t) { this.events.push([finite(v), time(t)]); }
  exponentialRampToValueAtTime(v, t) { if (finite(v) === 0) throw new RangeError('exponential ramp to 0'); this.events.push([v, time(t)]); }
  setTargetAtTime(v, t, c) { if (finite(c) < 0) throw new RangeError('negative time constant'); this.events.push([finite(v), time(t)]); }
  cancelScheduledValues(t) { time(t); }
}
class Node {
  constructor(ctx, kind) { this.context = ctx; this.kind = kind; this.outs = []; ctx.nodes.push(this); }
  connect(to) { if (!to) throw new TypeError('connect() needs a target'); this.outs.push(to); return to; }
  disconnect() { this.outs = []; }
  start(t = 0, offset = 0, dur) { if (this.started !== undefined) throw new Error('start() called twice'); this.started = time(t); time(offset); if (dur !== undefined) time(dur); }
  stop(t = 0) { if (this.started === undefined) throw new Error('stop() before start()'); this.stopped = time(t); }
}
class FakeAudioContext {
  constructor() { this.nodes = []; this.currentTime = 0; this.sampleRate = 48000; this.destination = new Node(this, 'destination'); }
  createGain() { return Object.assign(new Node(this, 'gain'), { gain: new Param(1) }); }
  createOscillator() { return Object.assign(new Node(this, 'osc'), { type: 'sine', frequency: new Param(440), detune: new Param(0) }); }
  createBiquadFilter() { return Object.assign(new Node(this, 'filter'), { type: 'lowpass', frequency: new Param(350), Q: new Param(1), gain: new Param(0) }); }
  createBufferSource() { return Object.assign(new Node(this, 'noise'), { buffer: null, loop: false, playbackRate: new Param(1) }); }
  createConvolver() { return Object.assign(new Node(this, 'convolver'), { buffer: null }); }
  createDynamicsCompressor() { const p = () => new Param(0); return Object.assign(new Node(this, 'compressor'), { threshold: p(), knee: p(), ratio: p(), attack: p(), release: p() }); }
  createBuffer(channels, length, rate) {
    if (Math.trunc(length) < 1) throw new Error(`buffer length ${length}`);
    const data = new Float32Array(Math.trunc(length));
    return { length: data.length, sampleRate: rate, getChannelData: () => data };
  }
}

// The package schedules notes with window.setTimeout; a queue stands in so delayed notes run at once, in order.
const timers = [];
globalThis.window = { AudioContext: FakeAudioContext, setTimeout: (fn, ms = 0) => timers.push({ fn, ms }) };
function flushTimers() {
  for (let n = 0; timers.length; n++) {
    if (n > 10000) throw new Error('notes keep scheduling more notes forever');
    timers.sort((a, b) => a.ms - b.ms);
    const { fn, ms } = timers.shift();
    timers.forEach(t => { t.ms -= ms; });
    fn();
  }
}
const { play, bind, getSounds, getOutput, setVolume, setPitch, setEnabled } = await import('../src/library.js');
const { SD } = await import('../sounds.js');

// Plays one sound, runs its delayed notes, and returns the nodes it made.
function run(name, options) {
  const nodes = getOutput().context.nodes;
  nodes.length = 0;
  let seed = 1;
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  play(name, options);
  flushTimers();
  return nodes.slice();
}
const gains = nodes => nodes.filter(n => n.kind === 'gain').map(n => n.gain.events.map(e => e[0]));
// Tones only: oscillators wired into another node's param, directly or through a depth gain, are modulators, not pitches.
const modulates = o => !o.kind || (o.kind === 'gain' && o.outs.length && o.outs.every(x => !x.kind));
const tones = nodes => nodes.filter(n => n.kind === 'osc' && !n.outs.every(modulates)).map(n => n.frequency.events.length ? n.frequency.events[0][0] : n.frequency.value);

test('every sound plays, stops, and follows volume and pitch', () => {
  for (const name of getSounds()) {
    let nodes;
    try { nodes = run(name); } catch (e) { assert.fail(`${name} throws: ${e.message}`); }
    assert.ok(nodes.some(n => n.started !== undefined), `${name} plays nothing`);
    for (const n of nodes) if (n.kind === 'osc') assert.ok(n.stopped !== undefined, `${name} never stops`);

    setVolume(0.1);
    const quiet = gains(run(name));
    setVolume(0.7);
    assert.deepEqual(gains(run(name, { volume: 0.1 })), quiet, `${name} ignores play()'s volume`);

    const base = tones(nodes);
    setPitch(12);
    const up = tones(run(name));
    setPitch(0);
    base.forEach((f, i) => assert.ok(Math.abs(up[i] - 2 * f) < 1e-6 * f, `${name} ignores setPitch()`));
  }
});

test('the site catalog and the package list the same sounds', () => {
  assert.deepEqual(SD.map(s => s.id).sort(), getSounds().sort());
});

test('bind() listens once on the page and follows the real toggle state', () => {
  const handlers = {};
  globalThis.Element = class {};
  globalThis.document = {
    addEventListener: (type, fn) => (handlers[type] ||= []).push(fn),
    removeEventListener: (type, fn) => { handlers[type] = handlers[type].filter(h => h !== fn); },
  };
  const unbind = bind();
  assert.equal(bind(), unbind, 'a second bind() returns the same cleanup');
  assert.equal(handlers.pointerdown.length, 1, 'a second bind() added listeners');
  assert.ok(!handlers.mousedown && !handlers.touchstart, 'mouse plus touch listeners play twice on phones');

  const element = (attrs, props) => {
    const el = Object.assign(new Element(), props);
    el.getAttribute = name => (name in attrs ? attrs[name] : null);
    el.closest = sel => (sel.slice(1, -1) in attrs ? el : null);
    return el;
  };
  const clicked = el => {
    const nodes = getOutput().context.nodes;
    nodes.length = 0;
    handlers.click.forEach(h => h({ target: el }));
    flushTimers();
    return tones(nodes);
  };
  const off = tones(run('toggle-off')), on = tones(run('toggle-on'));
  assert.notDeepEqual(off, on);
  // Both started on, so this click turns them off.
  assert.deepEqual(clicked(element({ 'data-sf-toggle': '' }, { type: 'checkbox', checked: false })), off);
  assert.deepEqual(clicked(element({ 'data-sf-toggle': '', 'aria-checked': 'true' }, {})), off);

  // Enter and Space press a control the way a pointer does; a held key does not repeat it.
  const pressed = (key, repeat = false) => {
    const nodes = getOutput().context.nodes;
    nodes.length = 0;
    handlers.keydown.forEach(h => h({ target: element({ 'data-sf-press': '' }, {}), key, repeat }));
    flushTimers();
    return nodes.length;
  };
  assert.ok(pressed('Enter') > 0 && pressed(' ') > 0, 'Enter and Space play press');
  assert.equal(pressed('a'), 0, 'other keys stay silent');
  assert.equal(pressed('Enter', true), 0, 'a held key repeats');

  unbind();
  assert.ok(Object.values(handlers).every(h => h.length === 0), 'unbind() left listeners behind');
  assert.notEqual(bind(), unbind, 'bind() after unbind() starts fresh');
});

test("bad settings are ignored, and setEnabled() is the person's own choice", () => {
  const warn = console.warn; console.warn = () => {};
  const base = gains(run('success'));
  setVolume(NaN); setVolume('loud'); setPitch(NaN); setPitch(Infinity);
  play('success', { volume: NaN });
  console.warn = warn;
  assert.deepEqual(gains(run('success')), base, 'a bad value changed the sound');

  window.matchMedia = () => ({ matches: true });
  assert.equal(run('success').length, 0, 'reduced motion on: silent by default');
  setEnabled(true);
  assert.ok(run('success').length > 0, 'setEnabled(true) plays even with reduced motion on');
  setEnabled(false);
  assert.equal(run('success', { force: true }).length, 0, 'setEnabled(false) silences everything');
  setEnabled(null);
  delete window.matchMedia;
  assert.ok(run('success').length > 0);
});

test('the package stays under its size budget', async () => {
  const { readFileSync } = await import('node:fs');
  const { gzipSync } = await import('node:zlib');
  const kb = gzipSync(readFileSync(new URL('../src/library.js', import.meta.url))).length / 1024;
  assert.ok(kb < 25, `src/library.js is ${kb.toFixed(1)} kB gzipped, over the 25 kB budget`);
});

test('the TypeScript types list every sound', async () => {
  const { readFileSync } = await import('node:fs');
  const dts = readFileSync(new URL('../src/library.d.ts', import.meta.url), 'utf8');
  const typed = [...dts.split('export interface')[0].matchAll(/\| "([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(typed.sort(), getSounds().sort(), 'src/index.d.ts is out of date');
});
