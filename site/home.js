import { play, setTheme, setVolume, setEnabled, bind, render } from '/src/index.js';
import { $, $$, store, MATS, COLORS, copy, roving, mark, wave, heard, esc, lines } from '/site/ui.js';

// What each sound is for. The order is also the order of the keys.
const SOUNDS = {
  click: 'Pressing a button', typing: 'Each letter typed', select: 'Picking from a list', copy: 'Copied to the clipboard',
  'toggle-on': 'Switching on', 'toggle-off': 'Switching off', open: 'Opening a menu', close: 'Closing a menu',
  'page-in': 'Moving to another view', undo: 'Taking a step back', delete: 'Removing something', loading: 'Work has started',
  success: 'It worked', warning: 'Needs a look first', error: 'It did not work', notification: 'Something arrived',
};
const IDS = Object.keys(SOUNDS), KEYS = '12345678qwertyui';
let mat = MATS.includes(store('sf-mat')) ? store('sf-mat') : 'glass', now = 'success', hover = false, asked = 0;

const list = $('#list'), stage = $('#stage'), view = wave($('canvas', stage));
list.innerHTML = IDS.map((id, i) => `<button data-id="${id}" style="--c:${COLORS[id]}" aria-keyshortcuts="${KEYS[i]}"><i></i>${id}</button>`).join('');
$('#sound').innerHTML = IDS.map(id => `<option>${id}</option>`).join('');

async function show() {
  const mine = ++asked, buffer = await render(now, mat, 1.6), ms = heard(buffer); if (mine !== asked) return;
  view.show(buffer, ms * 1.15, COLORS[now]); $('#ms').textContent = `${ms} ms`;
}
function choose(id) {
  now = id; $$('button', list).forEach(b => b.setAttribute('aria-pressed', b.dataset.id === id));
  $('#use').textContent = SOUNDS[id]; $('#name').textContent = id; $('#sound').value = id; $('#edit').href = `/playground/?from=${id}`; stage.setAttribute('aria-label', `Play ${id} again`);
  return show();
}
function strike(id) { play(id, { force: true }); if (id === now) view.play(); else choose(id).then(() => view.play()); }

// A mouse sounds on the way down, which feels immediate. Touch and keyboard use the click.
let mouse = false;
list.addEventListener('pointerdown', e => { mouse = e.pointerType === 'mouse'; const b = e.target.closest('button'); if (mouse && b && e.button === 0) strike(b.dataset.id); });
list.addEventListener('click', e => { const b = e.target.closest('button'); if (b && !(mouse && e.detail)) strike(b.dataset.id); });
list.addEventListener('pointerover', e => { const b = e.target.closest('button'); if (hover && b && e.pointerType === 'mouse' && !b.contains(e.relatedTarget)) strike(b.dataset.id); });
stage.addEventListener('click', () => strike(now));
$('#sound').addEventListener('change', e => strike(e.target.value));
// The keys work while the list or the waveform has focus, so they never get in the way of typing or a screen reader.
$('#app').addEventListener('keydown', e => { const i = KEYS.indexOf(e.key.toLowerCase()); if (i < 0 || e.ctrlKey || e.metaKey || e.altKey || !e.target.closest('#list,#stage')) return; e.preventDefault(); strike(IDS[i]); });

function material(id, sound) { mat = id; store('sf-mat', id); setTheme(id); mark($('.mats'), b => b.dataset.m === id, 'aria-checked'); show(); if (sound) strike(now); }
roving($('.mats'), b => material(b.dataset.m, true));
const vol = $('#vol'), range = $('input', vol), loud = () => { vol.style.setProperty('--v', range.value); vol.classList.toggle('low', range.value < 34); $('output', vol).textContent = range.value; setVolume(range.value / 100); };
range.addEventListener('input', loud); range.addEventListener('change', () => strike(now)); loud();
$('#hover').addEventListener('click', e => { hover = !hover; e.currentTarget.setAttribute('aria-checked', hover); play(hover ? 'toggle-on' : 'toggle-off', { force: true }); });

// ---- the moving row of moments. The second copy is only there to make the loop. ----
const belt = $('#belt'); belt.innerHTML = IDS.map(id => `<li><button data-id="${id}">${SOUNDS[id]} <b>${id}</b></button></li>`).join('');
const twin = belt.cloneNode(true); twin.removeAttribute('id'); twin.setAttribute('aria-hidden', 'true'); $$('button', twin).forEach(b => b.tabIndex = -1); belt.after(twin);
$('.belt').addEventListener('click', e => { const b = e.target.closest('button'); if (b) strike(b.dataset.id); });

// ---- examples and cards ----
bind(); setEnabled(null);
$('.try nav').addEventListener('click', e => { const b = e.target.closest('button'); if (b) $$('.try nav button').forEach(x => x.setAttribute('aria-pressed', x === b)); });
$('#cards').addEventListener('click', e => {
  const say = e.target.closest('button')?.dataset.say; if (!say) return;
  if (say === 'typing') [0, 130, 240, 390].forEach(t => setTimeout(play, t, 'typing', { force: true }));
  else if (say === 'all') MATS.forEach((theme, i) => setTimeout(play, i * 480, 'select', { theme, force: true }));
  else play(say, { force: true });
});

// ---- install and code ----
const TOOLS = ['npm install', 'pnpm add', 'yarn add', 'bun add']; let tool = 0;
$('#cmd').addEventListener('click', e => { tool = (tool + 1) % 4; e.currentTarget.textContent = `${TOOLS[tool]} sonic-flow`; play('select'); });
$('#cmdcopy').addEventListener('click', e => copy(e.currentTarget.parentNode, $('#cmd').textContent, play));
const FILES = {
  'index.html': `<!-- name the sound on the element -->\n<button data-sf="click">Save</button>\n<input type="checkbox" data-sf-toggle>\n<input type="text" data-sf-typing>`,
  'app.js': `import { bind, play, setTheme } from 'sonic-flow'\n\nsetTheme('wood')  // glass, wood, felt or bell\nbind()            // turns on the attributes\n\nconst saved = await save()\nplay(saved ? 'success' : 'error')`,
};
const tabs = $('.tabs'); let file = 'index.html';
const tab = b => { file = b.textContent; mark(tabs, x => x === b, 'aria-selected'); $('#code').innerHTML = lines(esc(FILES[file]).replace(/(&lt;!--.*?--&gt;|\/\/.*)|(data-sf[a-z-]*(?:="[a-z]+")?|'[^']*')/g, (m, c) => c ? `<em>${m}</em>` : `<b>${m}</b>`)); };
roving(tabs, b => { tab(b); play('select'); }); tab($('button', tabs));
$('#codecopy').addEventListener('click', e => copy(e.currentTarget.parentNode, FILES[file], play));
$('#agent').addEventListener('click', e => copy(e.currentTarget, 'Read https://sonic.uxasim.com/llms.txt, then add Sonic sounds to this project where they help.', play));
choose(now); material(mat);
