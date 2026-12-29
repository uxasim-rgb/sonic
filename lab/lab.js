import { play as playOld } from '/lab/v1.js';
import { play as playNew } from '/src/library.js';
import { SD } from '/sounds.js';

// Round 4: the whole library. Old is the live 1.1 library, New is the revamped package.
const CORE = ['click', 'press', 'release', 'hover', 'typing', 'select', 'toggle-on', 'toggle-off', 'check', 'uncheck', 'open', 'close',
  'modal-open', 'modal-close', 'page-in', 'page-out', 'undo', 'success', 'error', 'warning', 'delete', 'copy', 'notification', 'complete', 'alert', 'loading'];
const VERDICTS = ['New is better', 'Same', 'Old is better'];
const KEY = 'sonic-lab-verdicts-4';
const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
const save = () => localStorage.setItem(KEY, JSON.stringify(saved));

const list = document.getElementById('list'), search = document.getElementById('q'), countEl = document.getElementById('count');
let emphasis = 'normal', abTimer, current = 0, rows = [];

const old = n => playOld(n, { force: true });
const neu = n => playNew(n, { force: true, emphasis });
const both = n => { clearTimeout(abTimer); old(n); abTimer = setTimeout(() => neu(n), 900); };

document.getElementById('emphasis').addEventListener('click', e => {
  const b = e.target.closest('button[data-em]');
  if (!b) return;
  emphasis = b.dataset.em;
  e.currentTarget.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
});

const groups = [['Core set', SD.filter(s => CORE.includes(s.id))]];
for (const s of SD) {
  if (CORE.includes(s.id)) continue;
  let g = groups.find(x => x[0] === s.cat);
  if (!g) groups.push(g = [s.cat, []]);
  g[1].push(s);
}

function rowHtml(s) {
  const v = saved[s.id] || {};
  return `<div><div class="name">${s.id}</div><div class="note">${s.d || ''}</div></div>
    <div class="row">
      <button type="button" data-act="old">Old</button>
      <button type="button" data-act="new" class="new">New</button>
      <button type="button" data-act="both">Old then new</button>
    </div>
    <div class="verdict" role="group" aria-label="Verdict for ${s.id}">
      <span>Verdict</span>
      ${VERDICTS.map(x => `<button type="button" data-verdict="${x}" aria-pressed="${v.v === x}">${x}</button>`).join('')}
      <input type="text" placeholder="Note" aria-label="Note for ${s.id}" value="${(v.note || '').replace(/"/g, '&quot;')}">
    </div>`;
}

for (const [title, sounds] of groups) {
  const h = document.createElement('li');
  h.className = 'group'; h.dataset.group = title; h.textContent = `${title} (${sounds.length})`;
  list.append(h);
  for (const s of sounds) {
    const li = document.createElement('li');
    li.dataset.name = s.id; li.dataset.group = title;
    li.dataset.text = `${s.id} ${s.cat} ${s.d || ''}`.toLowerCase();
    li.innerHTML = rowHtml(s);
    list.append(li);
  }
}

list.addEventListener('click', e => {
  const li = e.target.closest('li[data-name]');
  if (!li) return;
  const n = li.dataset.name, b = e.target.closest('button');
  setCurrent(rows.indexOf(li));
  if (!b) return;
  if (b.dataset.act === 'old') old(n);
  if (b.dataset.act === 'new') neu(n);
  if (b.dataset.act === 'both') both(n);
  if (b.dataset.verdict) setVerdict(n, b.dataset.verdict);
});
list.addEventListener('input', e => {
  const li = e.target.closest('li[data-name]');
  if (li) { (saved[li.dataset.name] ||= {}).note = e.target.value; save(); }
});

function filter() {
  const q = search.value.trim().toLowerCase();
  const shown = new Set();
  list.querySelectorAll('li[data-name]').forEach(li => {
    const ok = !q || li.dataset.text.includes(q);
    li.hidden = !ok; if (ok) shown.add(li.dataset.group);
  });
  list.querySelectorAll('li.group').forEach(h => { h.hidden = !shown.has(h.dataset.group); });
  rows = [...list.querySelectorAll('li[data-name]:not([hidden])')];
  countEl.textContent = `${rows.length} sounds`;
  setCurrent(0);
}
search.addEventListener('input', filter);

function setCurrent(i) {
  if (!rows.length) return;
  current = (i + rows.length) % rows.length;
  rows.forEach((li, j) => li.setAttribute('aria-current', j === current));
}
function setVerdict(n, v) {
  (saved[n] ||= {}).v = v; save();
  list.querySelector(`[data-name="${n}"]`).querySelectorAll('[data-verdict]').forEach(b => b.setAttribute('aria-pressed', b.dataset.verdict === v));
}
filter();

document.addEventListener('keydown', e => {
  if (e.target.matches('input') || e.metaKey || e.ctrlKey || e.altKey || !rows.length) return;
  const n = rows[current].dataset.name, k = e.key.toLowerCase();
  if (k === 'arrowdown') { setCurrent(current + 1); rows[current].scrollIntoView({ block: 'nearest' }); }
  else if (k === 'arrowup') { setCurrent(current - 1); rows[current].scrollIntoView({ block: 'nearest' }); }
  else if (k === 'a') old(n);
  else if (k === 'b') neu(n);
  else if (k === ' ') both(n);
  else if (k === '1' || k === '2' || k === '3') setVerdict(n, VERDICTS[+k - 1]);
  else return;
  e.preventDefault();
});

document.getElementById('copy').addEventListener('click', async () => {
  const judged = Object.entries(saved).filter(([, v]) => v.v || v.note);
  const text = judged.length ? judged.map(([n, v]) => `${n}: ${v.v || 'not judged'}${v.note ? ` (${v.note})` : ''}`).join('\n') : 'Nothing judged yet';
  try { await navigator.clipboard.writeText(text); document.getElementById('copied').textContent = `Copied ${judged.length}. Paste it in the chat.`; }
  catch { document.getElementById('copied').textContent = 'Copy blocked. Select the verdicts by hand.'; }
});
