/*
 * Sonic: site UI for sonic.uxasim.com.
 * Every sound plays through the npm package itself, so the site and the package can't drift apart.
 * The bars everywhere are fingerprints: each sound's real envelope, rendered offline (prints.js).
 */
import { play, setVolume, getOutput } from './src/library.js';
import { SD } from './sounds.js';
import { PRINTS } from './prints.js';

(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const BY_ID = new Map(SD.map(s => [s.id, s]));
  const INDEX = new Map(SD.map((s, i) => [s.id, i]));
  const CATS = [...new Set(SD.map(s => s.cat))];
  const COUNT = SD.reduce((m, s) => { m[s.cat] = (m[s.cat] || 0) + 1; return m; }, {});
  // The material a sound is struck from, read from its description: the last one named is the object
  // ("a felt mallet on glass" is glass). Metal rings like a bell. '' for tones with no material.
  const MAT_OF = id => {
    const m = ((BY_ID.get(id) || {}).d || '').toLowerCase().match(/glass|wood|felt|bell|metal/g);
    const last = m ? m[m.length - 1] : '';
    return last === 'metal' ? 'bell' : last;
  };
  const HAYSTACK = SD.map(s => `${s.id} ${s.cat} ${s.d}`.toLowerCase());
  const LABELS = { ai: 'AI', iot: 'IoT', devops: 'DevOps' };
  // The 26 core sounds respond to emphasis.
  const CORE = new Set(['click', 'press', 'release', 'hover', 'typing', 'select', 'toggle-on', 'toggle-off', 'check', 'uncheck', 'open', 'close',
    'modal-open', 'modal-close', 'page-in', 'page-out', 'undo', 'success', 'error', 'warning', 'delete', 'copy', 'notification', 'complete', 'alert', 'loading']);
  const PAGE = 72;

  const label = cat => LABELS[cat] || cat.charAt(0).toUpperCase() + cat.slice(1);
  const sentence = text => text.charAt(0).toUpperCase() + text.slice(1);
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const isTyping = el => el instanceof Element && el.closest('input, textarea, select, [contenteditable="true"]');
  const inputOf = e => (e && e.pointerType) || (e && e.detail === 0 ? 'keyboard' : 'mouse');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const store = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch { /* storage unavailable */ } },
  };

  const announcer = $('#announcer');
  function announce(message) {
    announcer.textContent = '';
    requestAnimationFrame(() => { announcer.textContent = message; });
  }

  // ── Fingerprints ─────────────────────────────────────────
  // 48 steps per sound, base36, 0 = -54 dB or quieter, z = the peak.
  const FP = new Map(PRINTS.map(([id, dur, str]) => [id, { dur, v: [...str].map(c => parseInt(c, 36)) }]));
  const ringOf = id => (FP.get(id) || { dur: 400 }).dur;
  const ringTime = id => { const d = ringOf(id); return d >= 1000 ? `${(d / 1000).toFixed(1)} s` : `${d} ms`; };
  function printSvg(id, n) {
    const f = FP.get(id);
    const v = f ? f.v : new Array(48).fill(0);
    const rects = [];
    for (let i = 0; i < n; i++) {
      const x = i * (v.length - 1) / (n - 1), a = Math.floor(x), b = Math.min(v.length - 1, a + 1);
      const val = v[a] + (v[b] - v[a]) * (x - a);
      const amp = Math.pow(10, ((val / 35) * 54 - 54) / 20);
      const h = Math.max(.05, Math.pow(amp, .5)) * 40;
      rects.push(`<rect x="${i * 4}" y="${(20 - h / 2).toFixed(2)}" width="2.4" height="${h.toFixed(2)}"/>`);
    }
    return `<svg class="print" viewBox="0 0 ${n * 4 - 1.6} 40" preserveAspectRatio="none" aria-hidden="true">${rects.join('')}</svg>`;
  }
  // Light the bars in step with the sound, then let them settle.
  function sweep(svg, id) {
    if (!svg || reduceMotion.matches) return;
    const rects = svg.querySelectorAll('rect'), dur = Math.max(160, ringOf(id));
    cancelAnimationFrame(svg.sweepRaf);
    const t0 = performance.now();
    const step = t => {
      const frac = (t - t0) / dur;
      rects.forEach((r, i) => r.classList.toggle('lit', frac <= 1.25 && i / rects.length <= frac));
      if (frac <= 1.25) svg.sweepRaf = requestAnimationFrame(step);
    };
    svg.sweepRaf = requestAnimationFrame(step);
  }

  // ── Scope ────────────────────────────────────────────────
  // The Expression console draws the live output, so emphasis and direction can be seen as well as heard.
  let analyser = null;
  const scope = (() => {
    const canvas = $('#console-scope'), g = canvas.getContext('2d');
    let w = 0, h = 0, buf = null, raf = 0, loudAt = 0, wokeAt = 0, colors = {};
    function size() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2), r = canvas.getBoundingClientRect();
      w = r.width; h = r.height;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const css = getComputedStyle(document.documentElement);
      colors = { idle: css.getPropertyValue('--line-strong').trim(), live: css.getPropertyValue('--brand').trim() };
    }
    function draw(data) {
      if (!w) return;
      const mid = h / 2;
      g.clearRect(0, 0, w, h);
      g.lineWidth = 1.5; g.lineJoin = 'round'; g.strokeStyle = data ? colors.live : colors.idle;
      g.beginPath();
      if (!data) { g.moveTo(0, mid); g.lineTo(w, mid); }
      else {
        const n = data.length, step = Math.max(1, Math.floor(n / w));
        for (let i = 0; i < n; i += step) {
          const x = (i / (n - 1)) * w, y = Math.max(1, Math.min(h - 1, mid - data[i] * h * 1.6));
          if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
      }
      g.stroke();
    }
    function tick(t) {
      raf = 0;
      let data = null;
      if (analyser) {
        if (!buf) buf = new Float32Array(analyser.fftSize);
        analyser.getFloatTimeDomainData(buf);
        let sum = 0; for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        if (Math.sqrt(sum / buf.length) > .002) loudAt = t;
        data = buf;
      }
      if (t - loudAt > 350 && t - wokeAt > 250) { draw(null); return; }
      if (!reduceMotion.matches) draw(data);
      raf = requestAnimationFrame(tick);
    }
    function refresh() { size(); if (!raf) draw(null); }
    let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(refresh, 100); });
    refresh();
    return { wake() { wokeAt = loudAt = performance.now(); if (!raf) raf = requestAnimationFrame(tick); }, refresh };
  })();

  // ── Playback ─────────────────────────────────────────────
  // Previews force playback, even with reduced motion on: the visitor asked to hear them.
  // Interface sounds (tabs, copy, theme) follow the header toggle and the package's reduced-motion rule.
  let uiSounds = store.get('sf-ui-sounds') !== 'off';
  function trigger(id, opts = {}) {
    play(id, { force: true, ...opts });
    const out = !analyser && getOutput();
    if (out) {
      analyser = out.context.createAnalyser();
      analyser.fftSize = 2048;
      out.connect(analyser);
    }
    scope.wake();
  }
  function uiSound(id) { if (uiSounds) play(id); }

  const uiBtn = $('#ui-sound-btn');
  function syncUiButton() {
    uiBtn.setAttribute('aria-pressed', String(uiSounds));
    uiBtn.title = `Interface sounds: ${uiSounds ? 'on' : 'off'}`;
  }
  uiBtn.addEventListener('click', () => {
    uiSounds = !uiSounds;
    store.set('sf-ui-sounds', uiSounds ? 'on' : 'off');
    syncUiButton();
    uiSound('toggle-on');
  });
  syncUiButton();

  // ── Theme ────────────────────────────────────────────────
  const root = document.documentElement;
  const darkQuery = matchMedia('(prefers-color-scheme: dark)');
  const themeBtn = $('#theme-btn');
  const currentTheme = () => root.dataset.theme || (darkQuery.matches ? 'dark' : 'light');
  function syncTheme() {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    themeBtn.setAttribute('aria-label', `Switch to ${next} theme`);
    themeBtn.title = `Switch to ${next} theme`;
    if (root.dataset.theme) $$('meta[name="theme-color"]').forEach(m => { m.content = root.dataset.theme === 'dark' ? '#0c0c0b' : '#f7f6f3'; });
    scope.refresh();
  }
  themeBtn.addEventListener('click', () => {
    root.dataset.theme = currentTheme() === 'dark' ? 'light' : 'dark';
    store.set('sf-theme', root.dataset.theme);
    syncTheme();
    uiSound('click-soft');
  });
  darkQuery.addEventListener('change', syncTheme);
  syncTheme();

  // ── Clipboard ────────────────────────────────────────────
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
      document.body.append(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch { /* no fallback left */ }
      ta.remove(); return ok;
    }
  }
  const toastEl = $('#toast');
  let toastTimer = 0;
  function toast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), 1800);
  }
  async function copyWithFeedback(btn, text, message = 'Copied to clipboard') {
    if (!(await copyText(text))) { toast('Copy was blocked by the browser'); return; }
    if (btn) {
      btn.classList.add('is-done');
      clearTimeout(btn.doneTimer);
      btn.doneTimer = setTimeout(() => btn.classList.remove('is-done'), 1600);
    }
    uiSound('success-soft');
    toast(message);
  }
  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-copy-from]');
    if (btn) copyWithFeedback(btn, $(btn.dataset.copyFrom).textContent.trim());
  });
  $('#code-copy').addEventListener('click', e => {
    const pane = $$('[id^="cp-"]').find(p => !p.hidden);
    if (pane) copyWithFeedback(e.currentTarget, pane.textContent.trim());
  });

  // ── Instrument ───────────────────────────────────────────
  // Four plates, one per material. Where you strike sets the emphasis: centre strong, edge soft.
  (() => {
    const root = $('#inst');
    if (!root) return;
    const MATS = {
      glass: { name: 'Glass', ids: ['complete', 'modal-open', 'loading'] },
      wood: { name: 'Wood', ids: ['toggle-on', 'click', 'release'] },
      felt: { name: 'Felt', ids: ['success', 'warning', 'copy', 'undo'] },
      bell: { name: 'Bell', ids: ['notification', 'alert', 'bell'] },
    };
    Object.values(MATS).forEach(m => { m.ids = m.ids.filter(id => BY_ID.has(id)); m.at = 0; });
    const wave = $('#inst-wave'), keys = { a: 'glass', s: 'wood', d: 'felt', f: 'bell' };

    function show(mat, id, emphasis) {
      const s = BY_ID.get(id);
      $('#inst-mat').textContent = MATS[mat].name;
      $('#inst-name').textContent = id;
      $('#inst-desc').textContent = sentence(s.d);
      $('#inst-meta').textContent = CORE.has(id) ? `rings ${ringTime(id)} · ${emphasis}` : `rings ${ringTime(id)}`;
      wave.innerHTML = printSvg(id, 60);
      return wave.querySelector('svg');
    }
    function strike(plate, e, x, y, forced) {
      const mat = plate.dataset.mat, m = MATS[mat];
      const id = m.ids[m.at++ % m.ids.length];
      // Distance from the plate's centre, 0 at the middle, 1 at the nearest edge.
      const r = Math.max(Math.abs(x - .5), Math.abs(y - .5)) * 2;
      const emphasis = forced || (r < .45 ? 'strong' : r < .85 ? 'normal' : 'subtle');
      trigger(id, { input: inputOf(e), emphasis: CORE.has(id) ? emphasis : undefined });
      sweep(show(mat, id, emphasis), id);
      plate.classList.add('is-struck');
      setTimeout(() => plate.classList.remove('is-struck'), 90);
      if (reduceMotion.matches) return;
      const box = plate.getBoundingClientRect(), ring = document.createElement('span');
      ring.className = 'ripple';
      ring.style.left = `${x * box.width}px`; ring.style.top = `${y * box.height}px`;
      ring.style.setProperty('--ring', `${Math.min(1.8, Math.max(.5, ringOf(id) / 1000))}s`);
      ring.style.setProperty('--reach', String(Math.round(Math.hypot(box.width, box.height) / 16 * (emphasis === 'strong' ? 1.1 : emphasis === 'normal' ? .8 : .5))));
      plate.append(ring);
      ring.addEventListener('animationend', () => ring.remove());
    }
    const at = (plate, e) => { const b = plate.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; };
    // A mouse or pen strikes on press. A finger strikes on tap, so a scroll that starts on a plate stays silent.
    let touched = false;
    $('#plates').addEventListener('pointerdown', e => {
      const plate = e.target.closest('.plate');
      touched = e.pointerType === 'touch';
      if (!plate || e.button > 0 || touched) return;
      strike(plate, e, ...at(plate, e));
    });
    // Keyboard and assistive clicks arrive with detail 0 and strike the middle of the plate.
    $('#plates').addEventListener('click', e => {
      const plate = e.target.closest('.plate');
      if (!plate) return;
      if (e.detail === 0) strike(plate, e, .5, .5, 'normal');
      else if (touched) strike(plate, { pointerType: 'touch' }, ...at(plate, e));
    });
    document.addEventListener('keydown', e => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target) || $('#palette').open) return;
      // Letter keys play only from the plates themselves, or from the page when interface sounds are on,
      // so the header switch turns these single-key shortcuts off (WCAG 2.1.4).
      const here = root.contains(document.activeElement);
      if (!here && (document.activeElement !== document.body || $('#ui-sound-btn').getAttribute('aria-pressed') === 'false')) return;
      const mat = keys[e.key.toLowerCase()];
      if (!mat) return;
      const b = root.getBoundingClientRect();
      if (b.bottom < 0 || b.top > innerHeight) return;
      strike(root.querySelector(`.plate[data-mat="${mat}"]`), { detail: 0 }, .5, .5, 'normal');
    });
    show('felt', 'success', 'normal');
  })();

  // ── Hero app and its track ───────────────────────────────
  // A small working to-do app. Every control plays a sound; the track records them in time.
  (() => {
    const list = $('#app-list'), input = $('#app-input'), toast = $('#app-toast');
    const rec = $('#rec'), lane = $('#rec-lane'), recTotal = $('#rec-total');
    const soundSwitch = $('#app-sound'), remind = $('#app-remind'), share = $('#app-share');
    let tasks = [
      { id: 1, text: 'Send the launch notes', done: false },
      { id: 2, text: 'Book a dentist appointment', done: true },
      { id: 3, text: 'Review the pricing page', done: false },
    ];
    let nextId = 4, filter = 'all', soundOn = true, lastDeleted = null, toastTimer = 0, heard = 0;

    // Track: tape that runs while you use the app and stops when you pause, so the take stays readable.
    const SPEED = .2; // px per ms of tape
    const RUN = 1400; // ms the tape keeps running after the last sound
    const blips = [];
    let trackRaf = 0, lastLabelAt = -1e9, tape = 0, lastFrame = 0, lastEvent = -1e9;
    function moveBlips(now) {
      tape += Math.min(50, now - lastFrame); lastFrame = now;
      const W = lane.clientWidth;
      for (let i = blips.length - 1; i >= 0; i--) {
        const b = blips[i], x = W - 24 - b.w - (tape - b.t) * SPEED;
        if (x + b.w < 0) { b.el.remove(); blips.splice(i, 1); continue; }
        b.el.style.transform = `translateX(${x.toFixed(1)}px)`;
      }
      rec.classList.toggle('has-items', blips.length > 0);
      const live = now - lastEvent < RUN;
      rec.classList.toggle('is-live', live);
      trackRaf = live && blips.length ? requestAnimationFrame(moveBlips) : 0;
    }
    function record(id, muted) {
      const now = performance.now(), dur = Math.max(120, ringOf(id)), w = Math.max(18, dur * SPEED);
      if (!trackRaf) lastFrame = now;
      lastEvent = now;
      const el = document.createElement('div');
      el.className = 'blip' + (muted ? ' muted' : '');
      el.style.width = `${w}px`;
      const showLabel = (tape - lastLabelAt) * SPEED > 66;
      if (showLabel) lastLabelAt = tape;
      el.innerHTML = printSvg(id, Math.max(4, Math.round(w / 4))) + (showLabel ? '<span></span>' : '');
      if (showLabel) el.querySelector('span').textContent = id;
      lane.append(el);
      blips.push({ el, t: tape, w, dur, muted });
      if (!muted) sweep(el.querySelector('svg'), id);
      heard++;
      recTotal.textContent = plural(heard, 'sound');
      if (reduceMotion.matches) {
        // No sliding: keep the latest few in a row.
        while (blips.length > 6) blips.shift().el.remove();
        let x = 18; blips.forEach(b => { b.el.style.transform = `translateX(${x}px)`; x += b.w + 12; });
        rec.classList.add('has-items');
        return;
      }
      if (!trackRaf) trackRaf = requestAnimationFrame(moveBlips);
    }
    function sfx(id, e, extra) {
      if (soundOn) trigger(id, { input: inputOf(e), ...extra });
      record(id, !soundOn);
    }

    function render() {
      const shown = tasks.filter(t => filter === 'all' || (filter === 'done') === t.done);
      list.replaceChildren(...shown.map(t => {
        const li = document.createElement('li');
        li.className = 'task' + (t.done ? ' done' : '');
        li.dataset.id = t.id;
        li.innerHTML = '<button class="tick" type="button" role="checkbox"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg></button><span class="task-text"></span><button class="del" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg></button>';
        li.querySelector('.task-text').textContent = t.text;
        const tick = li.querySelector('.tick');
        tick.setAttribute('aria-checked', String(t.done));
        tick.setAttribute('aria-label', t.text);
        li.querySelector('.del').setAttribute('aria-label', `Delete ${t.text}`);
        return li;
      }));
      if (!shown.length) {
        const li = document.createElement('li');
        li.className = 'app-empty';
        li.textContent = filter === 'done' ? 'Nothing finished yet.' : 'All clear for today.';
        list.append(li);
      }
      $('#app-count').textContent = `${tasks.filter(t => !t.done).length} open`;
    }
    function showToast(text, undo) {
      $('#toast-text').textContent = text;
      $('#toast-undo').hidden = !undo;
      toast.classList.add('is-on');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toast.classList.remove('is-on'), 3600);
    }

    list.addEventListener('click', e => {
      const li = e.target.closest('.task');
      if (!li) return;
      const t = tasks.find(x => x.id === Number(li.dataset.id));
      if (e.target.closest('.tick')) {
        t.done = !t.done;
        sfx(t.done ? 'check' : 'uncheck', e);
        render();
        const again = list.querySelector(`[data-id="${t.id}"] .tick`);
        if (again) again.focus();
        if (t.done && tasks.every(x => x.done)) setTimeout(() => { sfx('complete', e, { emphasis: 'strong' }); showToast('Everything done for today', false); }, 260);
      } else if (e.target.closest('.del')) {
        lastDeleted = { task: t, at: tasks.indexOf(t) };
        tasks = tasks.filter(x => x !== t);
        sfx('delete', e);
        render();
        showToast('Task deleted', true);
      }
    });
    $('#toast-undo').addEventListener('click', e => {
      if (!lastDeleted) return;
      tasks.splice(lastDeleted.at, 0, lastDeleted.task);
      lastDeleted = null;
      sfx('undo', e, { direction: 'back' });
      toast.classList.remove('is-on');
      render();
    });
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        const text = input.value.trim();
        if (!text) return;
        tasks.push({ id: nextId++, text, done: false });
        input.value = '';
        if (filter === 'done') setFilter('all', null, true);
        sfx('enter', e);
        render();
      } else if (e.key === 'Backspace') {
        if (input.value && !e.repeat) sfx('backspace', { pointerType: 'keyboard' });
      } else if (e.key.length === 1 && !e.repeat && !e.metaKey && !e.ctrlKey) {
        sfx('typing', { pointerType: 'keyboard' });
      }
    });
    const tabs = $$('#app-tabs button');
    function setFilter(f, e, quiet) {
      if (f === filter) return;
      const from = tabs.findIndex(b => b.dataset.f === filter), to = tabs.findIndex(b => b.dataset.f === f);
      filter = f;
      tabs.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.f === f)));
      if (!quiet) sfx(to > from ? 'tab-next' : 'tab-prev', e, { direction: to > from ? 'forward' : 'back' });
      render();
    }
    $('#app-tabs').addEventListener('click', e => { const b = e.target.closest('button[data-f]'); if (b) setFilter(b.dataset.f, e); });
    remind.addEventListener('click', e => {
      const on = remind.getAttribute('aria-checked') !== 'true';
      remind.setAttribute('aria-checked', String(on));
      sfx(on ? 'toggle-on' : 'toggle-off', e);
    });
    share.addEventListener('click', e => {
      sfx('send', e);
      share.textContent = 'Link copied';
      clearTimeout(share.t); share.t = setTimeout(() => { share.textContent = 'Share list'; }, 1600);
    });
    soundSwitch.addEventListener('click', e => {
      soundOn = !soundOn;
      soundSwitch.setAttribute('aria-checked', String(soundOn));
      if (soundOn) sfx('toggle-on', e);
      else record('toggle-off', true);
    });
    render();
  })();

  // ── Library: wall and inspector ──────────────────────────
  const wall = $('#wall'), search = $('#search'), catList = $('#cat-list'), moreBtn = $('#more-btn'), empty = $('#empty');
  const insPrint = $('#ins-print');
  const state = { cat: 'all', query: '', limit: PAGE };
  let current = BY_ID.get('success'), insEmphasis = 'normal';
  let copyAs = ['js', 'html', 'react'].includes(store.get('sf-copy-as')) ? store.get('sf-copy-as') : 'js';
  const stars = new Set((() => { try { return JSON.parse(store.get('sf-stars') || '[]').filter(id => BY_ID.has(id)); } catch { return []; } })());
  const saveStars = () => store.set('sf-stars', JSON.stringify([...stars]));
  // The same sound, written the way each kind of project calls it.
  function snippet(id) {
    const opt = CORE.has(id) && insEmphasis !== 'normal' ? `, { emphasis: "${insEmphasis}" }` : '';
    if (copyAs === 'html') return opt ? `data-sf="${id}" /* emphasis needs play() */` : `data-sf="${id}"`;
    if (copyAs === 'react') return `onClick={() => play("${id}"${opt})}`;
    return `play("${id}"${opt})`;
  }
  const linkTo = id => `${location.origin}${location.pathname}?s=${encodeURIComponent(id)}#sounds`;

  function inspect(s, { sound = true, e } = {}) {
    current = s;
    $('#ins-cat').textContent = label(s.cat);
    $('#ins-name').textContent = s.id;
    $('#ins-desc').textContent = sentence(s.d);
    $('#ins-ring').textContent = `rings ${ringTime(s.id)}`;
    $('#ins-index').textContent = `${INDEX.get(s.id) + 1} of ${SD.length}`;
    const code = snippet(s.id);
    $('#ins-code').textContent = code;
    $('#ins-copy').setAttribute('aria-label', `Copy ${code}`);
    const starred = stars.has(s.id);
    $('#ins-star').setAttribute('aria-pressed', String(starred));
    $('#ins-star').setAttribute('aria-label', starred ? 'Remove from your kit' : 'Add to your kit');
    $('#ins-star').title = starred ? 'Remove from your kit' : 'Add to your kit';
    insPrint.innerHTML = printSvg(s.id, 64);
    insPrint.dataset.mat = MAT_OF(s.id);
    $('#ins-em-block').hidden = !CORE.has(s.id);
    const fam = SD.filter(x => x.cat === s.cat), at = fam.indexOf(s), near = [];
    for (let k = 1; near.length < 6 && k < fam.length; k++) {
      if (fam[at + k]) near.push(fam[at + k]);
      if (near.length < 6 && fam[at - k]) near.push(fam[at - k]);
    }
    $('#ins-near').replaceChildren(...near.map(n => {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.id = n.id; b.textContent = n.id;
      return b;
    }));
    $$('.tile', wall).forEach(t => t.setAttribute('aria-current', String(t.dataset.id === s.id)));
    if (!sound) return;
    if (history.replaceState) history.replaceState(null, '', `?s=${encodeURIComponent(s.id)}${location.hash}`);
    trigger(s.id, { input: inputOf(e), emphasis: CORE.has(s.id) ? insEmphasis : undefined });
    sweep(insPrint.querySelector('svg'), s.id);
    sweep(wall.querySelector(`.tile[data-id="${CSS.escape(s.id)}"] svg`), s.id);
    announce(`${s.id}, ${s.d}`);
  }

  function matches() {
    const terms = state.query.toLowerCase().split(/\s+/).filter(Boolean);
    const inCat = s => state.cat === 'all' || (state.cat === 'starred' ? stars.has(s.id) : s.cat === state.cat);
    return SD.filter((s, i) => inCat(s) && terms.every(t => HAYSTACK[i].includes(t)));
  }
  function tile(s) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tile' + (stars.has(s.id) ? ' is-starred' : ''); b.dataset.id = s.id;
    b.setAttribute('aria-current', String(current && current.id === s.id));
    b.setAttribute('aria-label', `${s.id}: ${s.d}`);
    b.innerHTML = printSvg(s.id, 20) + '<span class="tile-name"></span>';
    b.querySelector('.tile-name').textContent = s.id;
    li.append(b);
    return li;
  }
  function render() {
    const list = matches(), shown = list.slice(0, state.limit), rest = list.length - shown.length;
    wall.replaceChildren(...shown.map(tile));
    moreBtn.hidden = rest <= 0;
    moreBtn.textContent = `Show ${Math.min(rest, PAGE)} more`;
    $('#result-count').textContent = rest > 0 ? `${shown.length} of ${list.length}` : plural(list.length, 'sound');
    empty.hidden = list.length > 0;
    $('#empty-q').textContent = state.query.trim();
    $('#empty-in').textContent = state.cat === 'all' ? '' : ` in ${state.cat === 'starred' ? 'your kit' : label(state.cat)}`;
    $('#empty-all').hidden = state.cat === 'all';
    $('#kit-copy').hidden = state.cat !== 'starred' || !stars.size;
  }
  // The Starred chip appears once there is something in the kit.
  function syncStarChip() {
    let chip = catList.querySelector('[data-cat="starred"]');
    if (!chip) {
      const li = document.createElement('li');
      chip = document.createElement('button');
      chip.type = 'button'; chip.className = 'cat'; chip.dataset.cat = 'starred';
      chip.innerHTML = '<span>Your kit</span><span class="count"></span>';
      li.append(chip);
      catList.firstChild.after(li);
    }
    chip.parentElement.hidden = !stars.size;
    chip.setAttribute('aria-pressed', String(state.cat === 'starred'));
    chip.lastChild.textContent = stars.size;
    if (!stars.size && state.cat === 'starred') selectCategory('all');
  }
  function selectCategory(cat) {
    state.cat = cat; state.limit = PAGE;
    $$('.cat', catList).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cat === cat)));
    render();
    const tools = $('#sounds .lib-tools');
    if (tools.getBoundingClientRect().top < 0) tools.scrollIntoView({ block: 'start' });
  }
  catList.append(...['all', ...CATS].map(cat => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'cat'; btn.dataset.cat = cat;
    btn.setAttribute('aria-pressed', String(cat === 'all'));
    btn.innerHTML = '<span></span><span class="count"></span>';
    btn.firstChild.textContent = cat === 'all' ? 'All' : label(cat);
    btn.lastChild.textContent = cat === 'all' ? SD.length : COUNT[cat];
    li.append(btn);
    return li;
  }));
  catList.addEventListener('click', e => {
    const btn = e.target.closest('.cat');
    if (!btn || btn.dataset.cat === state.cat) return;
    selectCategory(btn.dataset.cat);
    btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    uiSound('click-soft');
  });
  $('#empty-all').addEventListener('click', () => selectCategory('all'));
  syncStarChip();

  search.placeholder = `Search ${SD.length} sounds`;
  search.addEventListener('input', () => { state.query = search.value; state.limit = PAGE; render(); });
  search.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !search.value) return;
    e.preventDefault(); search.value = ''; state.query = ''; render();
  });
  moreBtn.addEventListener('click', () => {
    const first = state.limit;
    state.limit += PAGE;
    render();
    uiSound('click-soft');
    const added = wall.children[first];
    if (added) added.querySelector('.tile').focus({ preventScroll: true });
  });
  wall.addEventListener('click', e => {
    const b = e.target.closest('.tile');
    if (b) inspect(BY_ID.get(b.dataset.id), { e });
  });
  // Arrow keys move through the wall and play each sound, for quick auditioning.
  wall.addEventListener('keydown', e => {
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    const btn = e.target.closest('.tile');
    if (!btn) return;
    const buttons = $$('.tile', wall);
    const cols = getComputedStyle(wall).gridTemplateColumns.split(' ').length;
    const next = buttons[buttons.indexOf(btn) + { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key]];
    if (!next) return;
    e.preventDefault();
    next.focus();
    inspect(BY_ID.get(next.dataset.id), { e: { detail: 0 } });
  });
  $('#ins-play').addEventListener('click', e => inspect(current, { e }));
  $('#ins-copy').addEventListener('click', e => copyWithFeedback(e.currentTarget, $('#ins-code').textContent, `Copied ${$('#ins-code').textContent}`));
  $('#ins-as').addEventListener('click', e => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    copyAs = b.dataset.v;
    store.set('sf-copy-as', copyAs);
    $$('#ins-as button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    inspect(current, { sound: false });
    uiSound('click-soft');
  });
  $$('#ins-as button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.v === copyAs)));
  $('#ins-star').addEventListener('click', () => {
    const id = current.id, on = !stars.has(id);
    if (on) stars.add(id); else stars.delete(id);
    saveStars();
    const t = wall.querySelector(`.tile[data-id="${CSS.escape(id)}"]`);
    if (t) t.classList.toggle('is-starred', on);
    syncStarChip();
    if (state.cat === 'starred') render();
    inspect(current, { sound: false });
    uiSound(on ? 'toggle-on' : 'toggle-off');
    toast(on ? `Added ${id} to your kit` : `Removed ${id} from your kit`);
  });
  $('#ins-link').addEventListener('click', e => copyWithFeedback(e.currentTarget, linkTo(current.id), `Link to ${current.id} copied`));
  $('#kit-copy').addEventListener('click', e => {
    const ids = SD.filter(x => stars.has(x.id)).map(x => x.id);
    const text = `import { play } from "sonic-flow/library";\n\n// Your Sonic kit\nexport const kit = {\n${ids.map(id => `  "${id}": () => play("${id}"),`).join('\n')}\n};\n`;
    copyWithFeedback(e.currentTarget, text, `Copied a kit of ${plural(ids.length, 'sound')}`);
  });
  $('#ins-near').addEventListener('click', e => {
    const b = e.target.closest('button[data-id]');
    if (b) inspect(BY_ID.get(b.dataset.id), { e });
  });
  $('#ins-em').addEventListener('click', e => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    insEmphasis = b.dataset.v;
    $$('#ins-em button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    inspect(current, { e });
  });

  const volume = $('#volume'), volumeOut = $('#volume-out');
  function applyVolume(v) { volume.value = v; volumeOut.textContent = v; setVolume(v / 100); }
  const savedVolume = store.get('sf-volume');
  if (savedVolume !== null && Number(savedVolume) >= 0 && Number(savedVolume) <= 100) applyVolume(Number(savedVolume));
  volume.addEventListener('input', () => { applyVolume(Number(volume.value)); store.set('sf-volume', volume.value); });

  // ── Expression console ───────────────────────────────────
  const opts = { name: 'success', emphasis: 'normal', direction: '', input: 'mouse' };
  const consoleCode = $('#console-code'), stage = $('#expression .console-stage');
  stage.dataset.mat = MAT_OF(opts.name);
  function callText(html) {
    const q = v => html ? `<span class="tok-s">"${v}"</span>` : `"${v}"`;
    const parts = [];
    if (opts.emphasis !== 'normal') parts.push(`emphasis: ${q(opts.emphasis)}`);
    if (opts.direction) parts.push(`direction: ${q(opts.direction)}`);
    if (opts.input !== 'mouse') parts.push(`input: ${q(opts.input)}`);
    const fn = html ? '<span class="tok-a">play</span>' : 'play';
    return `${fn}(${q(opts.name)}${parts.length ? `, { ${parts.join(', ')} }` : ''})`;
  }
  const playConsole = () => trigger(opts.name, { emphasis: opts.emphasis, direction: opts.direction || undefined, input: opts.input });
  $$('#expression .seg[data-opt]').forEach(group => {
    group.addEventListener('click', e => {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      opts[group.dataset.opt] = b.dataset.v;
      $$('button', group).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      consoleCode.innerHTML = callText(true);
      stage.dataset.mat = MAT_OF(opts.name);
      playConsole();
    });
  });
  $('#console-play').addEventListener('click', playConsole);
  $('#console-copy').addEventListener('click', e => copyWithFeedback(e.currentTarget, callText(false), `Copied ${callText(false)}`));
  consoleCode.innerHTML = callText(true);

  // ── Tabs (install and code samples) ──────────────────────
  $$('[role="tablist"]').forEach(list => {
    const tabs = $$('[role="tab"]', list);
    function select(tab) {
      for (const t of tabs) {
        const on = t === tab;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
      }
    }
    list.addEventListener('click', e => {
      const tab = e.target.closest('[role="tab"]');
      if (!tab || tab.getAttribute('aria-selected') === 'true') return;
      select(tab); uiSound('click-soft');
    });
    list.addEventListener('keydown', e => {
      const i = tabs.indexOf(e.target.closest('[role="tab"]'));
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (i < 0 || to === undefined) return;
      e.preventDefault();
      const tab = tabs[(to + tabs.length) % tabs.length];
      select(tab); tab.focus(); uiSound('click-soft');
    });
  });

  // The header gains its hairline only once the page moves under it.
  const header = $('.site-header');
  const syncHeader = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
  window.addEventListener('scroll', syncHeader, { passive: true });
  syncHeader();

  // ── Palette ──────────────────────────────────────────────
  // Ctrl or Cmd + K from anywhere: find, audition with the arrow keys, open or copy.
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  $$('.mod-k').forEach(k => { k.textContent = isMac ? '⌘K' : 'Ctrl K'; });
  $$('.pal-foot .mod').forEach(k => { k.textContent = isMac ? '⌘' : 'Ctrl'; });
  const palette = $('#palette'), palQ = $('#pal-q'), palList = $('#pal-list'), palAud = $('#pal-audition');
  let palItems = [], palAt = 0, palReturn = null, audition = store.get('sf-audition') !== 'off';
  palAud.setAttribute('aria-checked', String(audition));

  // Name matches rank first, then family, then description; words can come in any order.
  function rank(q) {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return null;
    const scored = [];
    SD.forEach((s, i) => {
      if (!terms.every(t => HAYSTACK[i].includes(t))) return;
      let score = 0;
      for (const t of terms) {
        if (s.id === t) score += 100;
        else if (s.id.startsWith(t)) score += 40;
        else if (s.id.includes(t)) score += 20;
        else if (s.cat.startsWith(t)) score += 10;
        else score += 2;
      }
      scored.push([score - s.id.length * .1, s]);
    });
    return scored.sort((a, b) => b[0] - a[0]).slice(0, 60).map(x => x[1]);
  }
  const esc = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function highlight(id, q) {
    const t = q.trim().toLowerCase().split(/\s+/)[0];
    const at = t ? id.indexOf(t) : -1;
    return at < 0 ? esc(id) : `${esc(id.slice(0, at))}<mark>${esc(id.slice(at, at + t.length))}</mark>${esc(id.slice(at + t.length))}`;
  }
  function palRender() {
    const q = palQ.value;
    const ranked = rank(q);
    const groups = ranked ? [[`${ranked.length}${ranked.length === 60 ? ' or more' : ''} ${ranked.length === 1 ? 'match' : 'matches'}`, ranked]]
      : [...(stars.size ? [['Your kit', SD.filter(s => stars.has(s.id))]] : []), ['Core set', SD.filter(s => CORE.has(s.id))]];
    palItems = [];
    const html = [];
    groups.forEach(([title, list]) => {
      html.push(`<li class="pal-group" role="presentation">${esc(title)}</li>`);
      list.forEach(s => {
        const i = palItems.push(s) - 1;
        html.push(`<li class="pal-item" role="option" id="pal-${i}" data-i="${i}" aria-selected="false">${printSvg(s.id, 16)}<div><div class="pal-name">${highlight(s.id, q)}</div><div class="pal-desc">${esc(sentence(s.d))}</div></div><span class="pal-meta">${esc(label(s.cat))}<br>${ringTime(s.id)}</span></li>`);
      });
    });
    palList.innerHTML = palItems.length ? html.join('') : `<li class="pal-empty" role="presentation">Nothing called that yet. Try a feeling, like soft, bright or wood.</li>`;
    palMove(0, false);
  }
  function palMove(i, sound) {
    if (!palItems.length) { palQ.removeAttribute('aria-activedescendant'); return; }
    palAt = Math.max(0, Math.min(palItems.length - 1, i));
    $$('.pal-item', palList).forEach(el => el.setAttribute('aria-selected', String(Number(el.dataset.i) === palAt)));
    const el = $(`#pal-${palAt}`);
    palQ.setAttribute('aria-activedescendant', el.id);
    el.scrollIntoView({ block: 'nearest' });
    if (sound && audition) {
      trigger(palItems[palAt].id, { input: 'keyboard' });
      sweep(el.querySelector('svg'), palItems[palAt].id);
    }
  }
  function openPalette() {
    if (palette.open) return;
    palReturn = document.activeElement;
    palQ.value = '';
    palRender();
    palette.showModal();
    palQ.focus();
  }
  function closePalette() { palette.close(); }
  palette.addEventListener('close', () => { if (palReturn && palReturn.focus) palReturn.focus({ preventScroll: true }); });
  // Open the chosen sound in the library inspector.
  function palOpen(s) {
    closePalette();
    if (state.cat !== 'all' && state.cat !== s.cat) selectCategory('all');
    state.query = ''; search.value = '';
    const at = matches().indexOf(s);
    if (at >= state.limit) state.limit = Math.ceil((at + 1) / PAGE) * PAGE;
    render();
    inspect(s, { e: { detail: 0 } });
    const t = wall.querySelector(`.tile[data-id="${CSS.escape(s.id)}"]`);
    if (t) { t.scrollIntoView({ block: 'center', behavior: 'instant' }); t.focus({ preventScroll: true }); }
    else $('#sounds').scrollIntoView({ block: 'start', behavior: 'instant' });
  }
  palQ.addEventListener('input', palRender);
  palQ.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); palMove(palAt + (e.key === 'ArrowDown' ? 1 : -1), true); }
    else if (e.key === 'Enter' && palItems.length) {
      e.preventDefault();
      const s = palItems[palAt];
      if (e.metaKey || e.ctrlKey) copyWithFeedback(null, snippet(s.id), `Copied ${snippet(s.id)}`);
      else palOpen(s);
    }
  });
  palList.addEventListener('click', e => {
    const el = e.target.closest('.pal-item');
    if (!el) return;
    const i = Number(el.dataset.i);
    if (i === palAt) palOpen(palItems[i]);
    else palMove(i, true);
  });
  palette.addEventListener('click', e => { if (e.target === palette) closePalette(); });
  palAud.addEventListener('click', () => {
    audition = !audition;
    palAud.setAttribute('aria-checked', String(audition));
    store.set('sf-audition', audition ? 'on' : 'off');
    palQ.focus();
  });
  $('#kbar').addEventListener('click', openPalette);

  // ── Keyboard ─────────────────────────────────────────────
  document.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (palette.open) closePalette(); else openPalette(); return; }
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
    if (e.key === '/') { e.preventDefault(); search.focus(); search.select(); }
  });

  $$('[data-total]').forEach(el => { el.textContent = SD.length; });
  $$('[data-cats]').forEach(el => { el.textContent = CATS.length; });
  render();
  // A shared link (?s=name) opens straight to that sound.
  const linked = new URLSearchParams(location.search).get('s');
  if (linked && BY_ID.has(linked)) {
    current = BY_ID.get(linked);
    requestAnimationFrame(() => $('#sounds').scrollIntoView({ block: 'start', behavior: 'instant' }));
  }
  inspect(current, { sound: false });
})();
