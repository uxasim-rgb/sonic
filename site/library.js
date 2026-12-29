import { play, setVolume } from '/src/library.js';
import { SD } from '/sounds.js';
import { PRINTS } from '/prints.js';
import { $, $$, store, copy, roving, mark, wave, esc, lines } from '/site/ui.js';

const BY = new Map(SD.map(s => [s.id, s])), CATS = [...new Set(SD.map(s => s.cat))];
const LABEL = { ai: 'AI', iot: 'IoT', devops: 'DevOps' }, label = c => LABEL[c] || c[0].toUpperCase() + c.slice(1);
// Each sound's real envelope, drawn ahead of time: 48 levels from 0 to 1, and how long it rings.
const SHAPE = new Map(PRINTS.map(([id, ms, s]) => [id, { ms, v: [...s].map(c => (parseInt(c, 36) / 35) ** 1.6) }]));
// The material is the last one its description names. Metal rings like a bell; plain tones have none.
const made = s => { const m = s.d.toLowerCase().match(/glass|wood|felt|bell|metal/g)?.at(-1); return m === 'metal' ? 'bell' : m || ''; };
// Only the 26 struck sounds answer to emphasis.
const CORE = new Set('click press release hover typing select toggle-on toggle-off check uncheck open close modal-open modal-close page-in page-out undo success error warning delete copy notification complete alert loading'.split(' '));
const kit = new Set((() => { try { return JSON.parse(store('sf-stars') || '[]').filter(id => BY.has(id)); } catch { return []; } })());

let now = BY.get(new URLSearchParams(location.search).get('s')) || SD[0], family = 'all', as = ['js', 'html', 'react'].includes(store('sf-copy-as')) ? store('sf-copy-as') : 'js';
const set = { emphasis: 'normal', direction: 'none' };

// ---- the wall ----
const wall = $('#wall'), search = $('#search'), list = $('#list'), view = wave($('#scope canvas'));
const path = v => { let d = ''; for (let i = 0; i < 24; i++) { const h = Math.max(.5, Math.max(v[i * 2], v[i * 2 + 1]) * 14); d += `M${i * 5 + 2} ${15 - h}v${2 * h}`; } return d; };
wall.innerHTML = SD.map(s => `<button data-id="${s.id}" tabindex="-1" title="${s.d}"><svg class="${made(s)}" viewBox="0 0 120 30" aria-hidden="true"><path d="${path(SHAPE.get(s.id).v)}"/></svg>${s.id}</button>`).join('');
const tiles = new Map($$('button', wall).map(b => [b.dataset.id, b])), words = SD.map(s => `${s.id} ${label(s.cat)} ${s.d}`.toLowerCase());
search.placeholder = `Search ${SD.length} sounds`; $('#fams').textContent = CATS.length;

function families() {
  const row = (id, name, n) => `<button data-cat="${id}" aria-pressed="${id === family}">${name}<small>${n}</small></button>`;
  list.innerHTML = row('all', 'All', SD.length) + (kit.size || family === 'kit' ? row('kit', 'Your kit', kit.size) : '') + CATS.map(c => row(c, label(c), SD.filter(s => s.cat === c).length)).join('');
}
function filter(top = true) {
  const terms = search.value.toLowerCase().split(/\s+/).filter(Boolean); let n = 0;
  SD.forEach((s, i) => { const on = (family === 'all' || (family === 'kit' ? kit.has(s.id) : s.cat === family)) && terms.every(t => words[i].includes(t)); tiles.get(s.id).hidden = !on; n += on; });
  $('#count').textContent = n; wall.hidden = !n; $('#none').hidden = !!n; if (top) wall.scrollTop = 0;
  if (!n) { const q = search.value.trim(); $('#nonetext').textContent = family === 'kit' && !q ? 'Your kit is empty. Turn on "In your kit" for any sound.' : `Nothing called "${q}"${family === 'all' ? '.' : family === 'kit' ? ' in your kit.' : ` in ${label(family)}.`}`; $('#all').textContent = family === 'all' ? 'Clear search' : 'Search every family'; }
  stop();
}
const shown = () => [...tiles.values()].filter(b => !b.hidden);
// One tile takes the Tab key, and the arrows move from there.
function stop() { const l = shown(), at = tiles.get(now.id); tiles.forEach(b => b.tabIndex = -1); const b = at.hidden ? l[0] : at; if (b) b.tabIndex = 0; }

// ---- the inspector ----
const options = id => [CORE.has(id) && set.emphasis !== 'normal' && `emphasis: '${set.emphasis}'`, set.direction !== 'none' && `direction: '${set.direction}'`].filter(Boolean).join(', ');
function call() { const o = options(now.id), js = `play('${now.id}'${o ? `, { ${o} }` : ''})`; $('#note').hidden = as !== 'html' || !o; return as === 'html' ? `data-sf="${now.id}"` : as === 'react' ? `onClick={() => ${js}}` : js; }
function show() {
  const s = now, m = made(s), { ms, v } = SHAPE.get(s.id);
  view.bars(v, ms, getComputedStyle($('svg', tiles.get(s.id))).stroke);
  $('#mat').textContent = m; $('#ms').textContent = `${ms} ms`; $('#name').textContent = s.id; $('#desc').textContent = s.d + '.'; $('#where').textContent = label(s.cat);
  $('#emphasis').hidden = !CORE.has(s.id); $('#keep').setAttribute('aria-checked', kit.has(s.id)); $('#kit').hidden = !kit.size; $('#scope').setAttribute('aria-label', `Play ${s.id} again`);
  $('#code').textContent = call(); $('#get').setAttribute('aria-label', `Copy ${call()}`);
  $$('[aria-pressed=true]', wall).forEach(b => b.setAttribute('aria-pressed', false)); tiles.get(s.id).setAttribute('aria-pressed', true); stop();
}
function strike(id = now.id, input) {
  now = BY.get(id); show(); view.play();
  play(id, { force: true, input, emphasis: CORE.has(id) ? set.emphasis : undefined, direction: set.direction === 'none' ? undefined : set.direction });
  history.replaceState(null, '', `?s=${encodeURIComponent(id)}`);
}
const from = e => e.detail === 0 ? 'keyboard' : e.pointerType || 'mouse';
wall.addEventListener('click', e => { const b = e.target.closest('button'); if (b) strike(b.dataset.id, from(e)); });
wall.addEventListener('keydown', e => {
  const l = shown(), at = l.indexOf(document.activeElement), cols = getComputedStyle(wall).gridTemplateColumns.split(' ').length, d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
  if (!d || at < 0) return; e.preventDefault(); const b = l[at + d]; if (b) { strike(b.dataset.id, 'keyboard'); b.focus(); }
});
list.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; family = b.dataset.cat; $$('button', list).forEach(x => x.setAttribute('aria-pressed', x === b)); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); filter(); play('select', { force: true }); });
search.addEventListener('input', () => filter());
search.addEventListener('keydown', e => { if (e.key === 'Escape') { search.value = ''; filter(); } else if (e.key === 'Enter' || e.key === 'ArrowDown') { const b = shown()[0]; if (b) { e.preventDefault(); strike(b.dataset.id, 'keyboard'); if (e.key === 'ArrowDown') b.focus(); } } });
$('#all').addEventListener('click', () => { if (family === 'all') search.value = ''; family = 'all'; families(); filter(); search.focus(); });
addEventListener('keydown', e => { const k = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k', slash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest?.('input,textarea,select'); if (k || slash) { e.preventDefault(); search.focus(); search.select(); } });
$('#scope').addEventListener('click', e => strike(now.id, from(e)));

for (const k of ['emphasis', 'direction']) { const g = $(`#${k} .seg`), on = () => mark(g, b => b.dataset.v === set[k], 'aria-checked'); on(); roving(g, b => { set[k] = b.dataset.v; on(); strike(); }); }
const calls = $('.call .tabs'), pick = v => { as = v; mark(calls, b => b.dataset.v === as, 'aria-selected'); }; pick(as); roving(calls, b => { pick(b.dataset.v); store('sf-copy-as', as); show(); play('select', { force: true }); });
const vol = $('#vol'), range = $('input', vol), loud = () => { vol.style.setProperty('--v', range.value); vol.classList.toggle('low', range.value < 34); $('output', vol).textContent = range.value; setVolume(range.value / 100); };
const saved = store('sf-volume'); if (saved !== null && saved >= 0 && saved <= 100) range.value = saved;
range.addEventListener('input', () => { loud(); store('sf-volume', range.value); }); range.addEventListener('change', () => strike()); loud();
$('#keep').addEventListener('click', () => { const on = !kit.has(now.id); if (on) kit.add(now.id); else kit.delete(now.id); store('sf-stars', JSON.stringify([...kit])); families(); if (family === 'kit') filter(false); show(); play(on ? 'toggle-on' : 'toggle-off', { force: true }); });
$('#get').addEventListener('click', e => copy(e.currentTarget, call(), play));
$('#link').addEventListener('click', e => copy(e.currentTarget, `${location.origin}/library/?s=${encodeURIComponent(now.id)}`, play));
$('#kit').addEventListener('click', e => copy(e.currentTarget, `import { play } from 'sonic-flow/library'\n\n// Your Sonic kit\nexport const kit = {\n${SD.filter(s => kit.has(s.id)).map(s => `  '${s.id}': () => play('${s.id}'),`).join('\n')}\n}\n`, play));

// ---- install and code ----
const TOOLS = ['npm install', 'pnpm add', 'yarn add', 'bun add']; let tool = 0;
$('#cmd').addEventListener('click', e => { tool = (tool + 1) % 4; e.currentTarget.textContent = `${TOOLS[tool]} sonic-flow`; play('select'); });
$('#cmdcopy').addEventListener('click', e => copy(e.currentTarget.parentNode, $('#cmd').textContent, play));
const FILES = {
  'index.html': `<!-- name the sound on the element -->\n<button data-sf-press data-sf-release>Save</button>\n<button data-sf="cart-add">Add to cart</button>\n<input type="checkbox" data-sf-toggle>`,
  'app.js': `import { bind, play } from 'sonic-flow/library'\n\nbind()  // turns on the attributes\n\nconst paid = await pay()\nplay(paid ? 'payment' : 'error', { emphasis: 'strong' })`,
  'App.jsx': `import { useEffect } from 'react'\nimport { bind, play } from 'sonic-flow/library'\n\nexport default function App() {\n  useEffect(() => bind(), [])  // cleans up after itself\n  return <button onClick={() => play('cart-add')}>Add to cart</button>\n}`,
};
const tabs = $('#files'); let file;
const tab = b => { file = b.textContent; mark(tabs, x => x === b, 'aria-selected'); $('#file').innerHTML = lines(esc(FILES[file]).replace(/(&lt;!--.*?--&gt;|\/\/.*)|(data-sf[a-z-]*(?:="[a-z-]+")?|'[^']*')/g, (m, c) => c ? `<em>${m}</em>` : `<b>${m}</b>`)); };
roving(tabs, b => { tab(b); play('select'); }); tab($('button', tabs));
$('#filecopy').addEventListener('click', e => copy(e.currentTarget.parentNode, FILES[file], play));
$('#agent').addEventListener('click', e => copy(e.currentTarget, 'Read https://sonic.uxasim.com/llms.txt, then add Sonic sounds to this project where they help.', play));

families(); filter(); show();
// A shared link opens with its sound in view. The theme button changes the grey used for plain tones.
{ const b = tiles.get(now.id); wall.scrollTop = b.offsetTop - wall.offsetTop - wall.clientHeight / 2 + 35; }
$('#mode').addEventListener('click', show);
