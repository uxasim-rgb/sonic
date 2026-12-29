// Shared by every page: small helpers, light and dark, copying, and drawing a sound.
export const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
export const MATS = ['glass', 'wood', 'felt', 'bell'];
export const COLORS = { click: '#8a8883', typing: '#c99a2e', select: '#3f9fd8', copy: '#7d7be0', 'toggle-on': '#3aa66a', 'toggle-off': '#a0896c', open: '#2fa3a0', close: '#5b86b8', 'page-in': '#cf8a4c', undo: '#b06fc4', delete: '#d2574c', loading: '#4c7fe0', success: '#1fa971', warning: '#e08a1e', error: '#e2503f', notification: '#e0609a' };
export const still = matchMedia('(prefers-reduced-motion: reduce)');
export const esc = t => t.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
export const lines = html => html.split('\n').map(l => `<span>${l}</span>`).join('');
const COPY = '<svg width="13" height="13" viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5 15H4.500A2.500 2.500 0 0 1 2 12.500v-8A2.500 2.500 0 0 1 4.500 2h8A2.500 2.500 0 0 1 15 4.500V5"/></svg>', DONE = '<svg width="13" height="13" viewBox="0 0 24 24"><path d="m5 12.500 4.500 4.500L19 7.500"/></svg>';
$$('.cp').forEach(e => e.innerHTML = COPY);

/** Copies text. When the browser refuses, shows it in a box to copy by hand. */
export async function copy(button, text, play) {
  const say = $("#say"), mark = $(".cp", button);
  try { await navigator.clipboard.writeText(text); play?.('copy'); } catch { prompt('Copying is blocked here. Copy it from this box:', text); return; }
  say.textContent = 'Copied'; if (mark) mark.innerHTML = DONE;
  setTimeout(() => { if (mark) mark.innerHTML = COPY; say.textContent = ''; }, 1400);
}
$('#mode').addEventListener('click', () => { const r = document.documentElement, dark = r.dataset.theme !== 'dark'; if (dark) r.dataset.theme = 'dark'; else delete r.dataset.theme; store('sf-mode', dark ? 'dark' : 'light'); store('sf-theme', dark ? 'dark' : 'light'); dispatchEvent(new Event('resize')); });

/** Arrow keys move inside a group where one choice is on. */
export function roving(group, pick) {
  group.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const l = $$('button', group), b = l[(l.indexOf(document.activeElement) + d + l.length) % l.length]; b.focus(); pick(b); });
  group.addEventListener('click', e => { const b = e.target.closest('button'); if (b) pick(b); });
}
export const mark = (group, on, attr) => $$('button', group).forEach(b => { const me = on(b); b.setAttribute(attr, me); b.tabIndex = me ? 0 : -1; });

/** A canvas that shows the real waveform and fills in while it plays. */
export function wave(canvas) {
  let peaks = [], span = 500, color = '#888', from = -1e9, raf = 0, watch = () => {};
  function paint() {
    cancelAnimationFrame(raf); const d = Math.min(devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight, g = canvas.getContext('2d'); if (!w) return;
    canvas.width = w * d; canvas.height = h * d; g.scale(d, d);
    const gone = performance.now() - from, on = !still.matches && gone < span, n = peaks.length, gap = w / (n || 1);
    peaks.forEach((v, i) => { const t = Math.max(2, v * h * .84); g.globalAlpha = on && gone < i / n * span ? .22 : 1; g.fillStyle = v < .004 ? '#9996' : color; g.beginPath(); g.roundRect(i * gap + gap / 2 - 1, (h - t) / 2, 2, t, 1); g.fill(); });
    watch(on); if (on) raf = requestAnimationFrame(paint);
  }
  new ResizeObserver(paint).observe(canvas); addEventListener('resize', paint);
  return {
    show(buffer, ms, c) {
      const d = buffer.getChannelData(0), n = Math.max(20, Math.round(canvas.clientWidth / 5)), step = ms * 48 / n; span = ms; color = c; peaks = [];
      for (let i = 0; i < n; i++) { let m = 0; for (let j = 480 + i * step | 0; j < 480 + (i + 1) * step; j++) m = Math.max(m, Math.abs(d[j] || 0)); peaks.push(m); }
      const top = Math.max(...peaks) || 1; peaks = peaks.map(v => v / top); paint();
    },
    bars(list, ms, c) { peaks = list; span = ms; color = c; paint(); },
    play() { from = performance.now(); paint(); }, watch(f) { watch = f; },
  };
}
/** Milliseconds until a sound is 40 dB under its peak. */
export function heard(buffer) { const d = buffer.getChannelData(0), e = []; for (let i = 480; i + 240 <= d.length; i += 240) { let s = 0; for (let j = i; j < i + 240; j++) s += d[j] * d[j]; e.push(s); } const top = Math.max(...e); return top ? (e.findLastIndex(v => v > top * 1e-4) + 1) * 5 : 0; }
