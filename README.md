# Sonic

852 UI sounds made from code with the Web Audio API. No audio files, no dependencies.

[![Live demo](https://img.shields.io/badge/demo-sonic.uxasim.com-22c55e?style=flat-square)](https://sonic.uxasim.com/)
[![npm](https://img.shields.io/npm/v/sonic-flow?style=flat-square&color=22c55e)](https://www.npmjs.com/package/sonic-flow)
[![License](https://img.shields.io/badge/license-MIT-22c55e?style=flat-square)](./LICENSE)

Every sound is built from oscillators and filtered noise at the moment it plays, so there is nothing to download. Call `play("success")` and it plays.

**[Hear every sound](https://sonic.uxasim.com/#sounds)**

---

## Install

```bash
npm install sonic-flow
```

Or with yarn or pnpm:

```bash
yarn add sonic-flow
```

```bash
pnpm add sonic-flow
```

No bundler? Load it as an ES module:

```html
<script type="module">
  import { bind } from "https://unpkg.com/sonic-flow@2";
  bind();
</script>
```

Loaded this way, the same functions are also on `window.SonicFlow`.

---

## Quick start

**Option A: data attributes.** Add `data-sf-*` to your elements and call `bind()` once.

```html
<button data-sf-press data-sf-release>Save</button>
<a href="/docs" data-sf-hover="hover-soft">Docs</a>
<input type="checkbox" data-sf-toggle>
```

```js
import { bind } from "sonic-flow";
bind();
```

The button sounds on press and on release, the link plays a soft hover, and the checkbox plays on or off to match its state.

**Option B: call `play()` yourself**, when you decide exactly when a sound fires.

```js
import { play } from "sonic-flow";

play("success");                  // at master volume
play("error", { volume: 0.3 });   // quieter, this call only
```

Play an outcome sound after the outcome, not on the click that started it. A success that plays before the save fails is worse than no sound.

```js
async function save() {
  try {
    await saveDraft();
    play("success");
  } catch {
    play("error");
  }
}
```

Types ship with the package, so every sound name autocompletes in TypeScript.

---

## What's in the box

852 sounds in 27 categories.

| Category | Sounds | Examples |
|---|---|---|
| **Feedback** | 50 | success, success-soft, success-bright, error, error-soft, error-shake |
| **Interaction** | 50 | hover, hover-soft, hover-sharp, click, click-soft, click-mech |
| **Notification** | 50 | notification, notify-soft, bell, chime, ping, ping-soft |
| **System** | 50 | unlock, lock, open, close, save, delete |
| **Form** | 50 | typing, backspace, enter, tab, select-all, copy |
| **Media** | 50 | play, pause, stop, skip, skip-back, vol-up |
| **Gesture** | 50 | pinch, zoom, pull, drop, drag, drop-zone |
| **Navigation** | 50 | page-in, page-out, tab-switch, tab-next, tab-prev, sidebar-open |
| **Commerce** | 50 | cart-add, cart-remove, checkout, payment, coupon, receipt |
| **Social** | 50 | like, unlike, follow, unfollow, share, comment |
| **AI** | 50 | ai-thinking, ai-streaming, ai-generating, ai-complete, ai-error, ai-typing |
| **Gaming** | 50 | score, level-up, coin, powerup, damage, heal |
| **Status** | 50 | online, offline, away, busy, connecting, connected |
| **Ambient** | 50 | ambient-hum, ambient-drone, ambient-pulse, ambient-breath, ambient-static, ambient-wind |
| **Retro** | 20 | retro-blip, retro-bloop, retro-laser, retro-jump, retro-coin, retro-powerup |
| **Arcade** | 18 | arcade-insert-coin, arcade-ready, arcade-go, arcade-high-score, arcade-game-over, arcade-continue |
| **Nostalgia** | 16 | dial-up, floppy-read, crt-on, crt-off, typewriter-key, typewriter-bell |
| **Loops** | 12 | loop-loading, loop-processing, loop-recording, loop-connecting, loop-scanning, loop-streaming |
| **Selection** | 8 | select, deselect, check, uncheck, expand, collapse |
| **Progress** | 10 | start, progress-step, queued, checkpoint, retry, blocked |
| **Reward** | 10 | reward, streak, rank-up, daily-bonus, multiplier, treasure |
| **Health** | 10 | heartbeat, breathe-in, breathe-out, meditation-bell, timer-tick, timer-complete |
| **Education** | 10 | correct-answer, wrong-answer, hint, quiz-start, quiz-end, lesson-complete |
| **DevOps** | 10 | build-start, build-pass, build-fail, deploy-start, deploy-success, deploy-fail |
| **Accessibility** | 8 | focus-ring, tab-navigate, screen-reader-enter, screen-reader-exit, landmark, skip-link |
| **IoT** | 10 | device-pair, device-unpair, sensor-trigger, sensor-clear, firmware-update, battery-low |
| **Cinematic** | 10 | dramatic-reveal, suspense, plot-twist, flashback, time-lapse, zoom-dramatic |

---

## Data attributes

| Attribute | Plays on | Default sound |
|---|---|---|
| `data-sf-hover` | Mouse enter | `hover` |
| `data-sf-press` | Pointer down (mouse, touch or pen), or Enter or Space | `press` |
| `data-sf-release` | Pointer up, or the key let go | `release` |
| `data-sf-toggle` | Click, matching the element's on or off state | `toggle-on` / `toggle-off` |
| `data-sf-focus` | Focus | `focus` |
| `data-sf-blur` | Blur | `blur` |
| `data-sf` | Click | the sound you name |

Hover, press and release take a sound name as their value: `data-sf-hover="hover-soft"`.

A toggle reads `checked` on a checkbox, and `aria-checked` or `aria-pressed` on other elements, so a switch that starts on plays the right sound.

---

## API

### `play(name, options?)`

Plays a sound by name.

```js
play("success");
play("notification", { volume: 0.5 });   // louder or quieter, this call only
play("success", { emphasis: "strong" }); // a payment, not an autosave
play("copy", { emphasis: "subtle" });    // a secondary action
play("page-in", { direction: "back" });  // leans the pitch down a little; "forward" leans it up
play("success", { force: true });        // plays even with reduced motion on
```

`emphasis` is `"subtle"`, `"normal"` (the default) or `"strong"`. Subtle drops the extra layers and strong adds a low one. The 26 core sounds respond to it: click, press, release, hover, typing, select, toggle-on, toggle-off, check, uncheck, open, close, modal-open, modal-close, page-in, page-out, undo, success, error, warning, delete, copy, notification, complete, alert and loading.

### `bind(options?)`

Listens on the whole page for `data-sf-*` elements, including ones added later. Calling it again does nothing. It returns a function that removes the listeners, for components that unmount.

```js
const unbind = bind();
bind({ volume: 0.6 });  // also sets master volume
unbind();               // stop listening
```

### `setVolume(value)`

Master volume, from 0 to 1. The default is 0.7.

```js
setVolume(0.5);
```

### `setPitch(semitones)`

Shifts the tones in every sound up or down by semitones, from -24 to 24. 0 is normal. Noise-based sounds stay as they are. A value that isn't a number is ignored with a warning, as it is for `setVolume()`.

```js
setPitch(2);   // two semitones up
setPitch(-3);  // three semitones down
setPitch(0);   // back to normal
```

### `setEnabled(on)`

Your sound setting, for a switch in your app's settings.

```js
setEnabled(false);  // silent, everything
setEnabled(true);   // plays, even with reduced motion on: they turned sounds on themselves
setEnabled(null);   // the default: silent only when the system asks for reduced motion
```

### `getSounds()`

Returns an array of every sound name.

```js
getSounds().length; // 852
```

### `getOutput()`

Returns the master `GainNode`, so you can connect an analyser or a recorder. It creates the audio context, so call it after a click or the first sound. Returns `null` where there is no Web Audio, such as a server render.

```js
const out = getOutput();
const analyser = out.context.createAnalyser();
out.connect(analyser);
```

---

## Framework examples

**React**

```tsx
import { useEffect } from "react";
import { bind, play } from "sonic-flow";

function App() {
  useEffect(() => bind(), []);  // bind() returns its cleanup

  async function save() {
    await saveDraft();
    play("success");  // after it worked, not on click
  }

  return <button data-sf-press onClick={save}>Save</button>;
}
```

**Vue**

```vue
<script setup>
import { onMounted, onUnmounted } from "vue";
import { bind } from "sonic-flow";
let unbind;
onMounted(() => { unbind = bind(); });
onUnmounted(() => unbind());
</script>

<template>
  <button data-sf-press data-sf-release>Save</button>
</template>
```

**Svelte**

```svelte
<script>
  import { onMount } from "svelte";
  import { bind } from "sonic-flow";
  onMount(() => bind());  // the returned cleanup runs on destroy
</script>

<button data-sf-press data-sf-release>Save</button>
```

**Next.js** (client component)

```tsx
"use client";
import { useEffect } from "react";
import { bind } from "sonic-flow";

export default function Page() {
  useEffect(() => bind(), []);
  return <button data-sf-press data-sf-release>Confirm</button>;
}
```

---

## How it sounds

- Notes fade the way struck objects do, never in straight lines, and nothing starts or stops abruptly, so no sound clicks.
- The core sounds are built from materials that say what kind of event it is: wood and keys for input, air for motion, a felt mallet for outcomes, glass and bell for presence.
- Every name says what you will hear. In `meow-soft-pop` or `lock-hard-clack`, the first word sets the pitch, the direction, the mood and the material, the middle word the weight, and the last word how it is played: a pop, a knock, a swell, a twang. Good news answers itself a fifth up, bad news a minor third down, and urgent things play twice.
- Sounds that are one particular thing have recipes of their own: a typewriter key, a camera shutter, a modem handshake, rain, a heartbeat. All of them are written from scratch.
- Buzzy waveforms are softened, and a gentle shelf keeps the top end easy for a full working day.
- Every sound plays at a level matched to its kind, through one gentle compressor and one faint shared room.
- Playing a sound again lets the last one go, and quick repeats of input sounds land lighter, with each strike a little different.
- `bind()` hears what pressed the control: a fingertip lands softer than a mouse, a pen sounds crisper, and keys play a little quieter. Pass `{ input: "touch" }` to `play()` to do the same yourself.

Run `npm run dev` and open `/bench/` for a benchmark that renders every sound and scores it for clicks, harshness, flat holds, length, clipping, rumble and level.

## Accessibility

- Sonic checks `prefers-reduced-motion` before every `play()` call. If the visitor has asked for reduced motion, sounds don't play, unless they turned sounds on in your settings: call `setEnabled(true)`. Give them that switch, and `setEnabled(false)` to turn sounds off.
- Pass `{ force: true }` only for a sound the visitor asked to hear, like a preview button.
- Sound should never be the only signal. Every success, error and warning also needs something people can see.
- `data-sf-press` and `data-sf-release` answer Enter and Space as well as a pointer.
- Hover and typing sounds are heard dozens of times a minute. Use them sparingly, and leave hover off on most controls.

---

## Size

`src/index.js` is 74 kB, under 25 kB gzipped and 21 kB with Brotli, and `npm test` fails if it grows past 25 kB gzipped. That covers all 852 sounds: the struck core set, the designer that builds the rest from their names, and a level for every sound.

---

## Browser support

| Chrome | Firefox | Safari | Edge |
|---|---|---|---|
| 66+ | 60+ | 14.1+ | 79+ |

Uses the standard Web Audio API.

---

## Tests

```bash
npm test
```

Plays every sound against a strict fake `AudioContext`. It fails if a sound throws, never stops, or ignores the volume or pitch, if `bind()` doubles up, or if the site's catalog and the package list different sounds.

---

## Contributing

```bash
git clone https://github.com/uxasim-rgb/sonic.git
cd sonic
npm run dev
```

The sounds live in `src/index.js`. The site's library reads names, categories and descriptions from `sounds.js`, and plays every sound through the package. Open an issue if you want a new sound or find a bug.

---

## What's new in 2.1

- `setEnabled()` for your own sound setting, which wins over the reduced motion default.
- `bind()` returns a cleanup function.
- `data-sf-press` and `data-sf-release` answer Enter and Space.
- TypeScript types, with every sound name.
- A bad volume or pitch is ignored with a warning instead of breaking every sound after it.
- A browser that blocks audio, or has none, leaves `play()` silent instead of throwing.

See [CHANGELOG.md](./CHANGELOG.md) for every release.

## What's new in 2.0

- Every sound was rebuilt. The 26 core sounds are struck from glass, wood, felt and bell, and the rest are designed from their names, so each one sounds like what it is called.
- 152 new sounds, 852 in all. No names were removed, so code written for 1.x keeps working.
- New `play()` options: `emphasis`, `direction` and `input`.
- New `getOutput()` returns the master output for an analyser or a recorder.
- Levels are matched per category, so nothing jumps out louder than its neighbours.

---

## License

MIT, by [Asim](https://uxasim.com/)
