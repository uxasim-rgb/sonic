# Sonic

Quiet sounds for your interface. Sixteen of them, in glass, wood, felt or bell, made live with the Web Audio API. No audio files, no dependencies.

[![Live demo](https://img.shields.io/badge/demo-sonic.uxasim.com-d63400?style=flat-square)](https://sonic.uxasim.com/)
[![npm](https://img.shields.io/npm/v/sonic-flow?style=flat-square&color=d63400)](https://www.npmjs.com/package/sonic-flow)
[![License](https://img.shields.io/badge/license-MIT-d63400?style=flat-square)](./LICENSE)
[![Ask DeepWiki](https://img.shields.io/badge/ask-DeepWiki-d63400?style=flat-square)](https://deepwiki.com/uxasim-rgb/sonic)

**[Hear them](https://sonic.uxasim.com/)** · **[Make your own](https://sonic.uxasim.com/playground/)** · **[Full library of 852](https://sonic.uxasim.com/library/)**

Coming from version 2? See [Moving from 2 to 3](#moving-from-2-to-3). It is one line.

## Install

```bash
npm install sonic-flow
```

No bundler? Load it as an ES module:

```html
<script type="module">
  import { bind } from "https://unpkg.com/sonic-flow@3";
  bind();
</script>
```

## Quick start

In HTML, name the sound on the element and call `bind()` once.

```html
<button data-sf="click">Save</button>
<input type="checkbox" data-sf-toggle>
<input type="text" data-sf-typing>
```

```js
import { bind } from "sonic-flow";
bind();
```

In code, play a result once you know it.

```js
import { play, setTheme } from "sonic-flow";

setTheme("wood");

const saved = await save();
play(saved ? "success" : "error");
```

## The sounds

| Sound | Use it for |
|---|---|
| `click` | Pressing a button |
| `typing` | Each letter typed |
| `select` | Picking from a list |
| `toggle-on`, `toggle-off` | A switch |
| `open`, `close` | A menu or a dialog |
| `page-in` | Moving to another view |
| `copy` | Copied to the clipboard |
| `undo` | Taking a step back |
| `delete` | Removing something |
| `loading` | Work has started |
| `success` | It worked |
| `warning` | Needs a look first |
| `error` | It did not work |
| `notification` | Something arrived |

The more often a sound is heard, the softer it is. Typing is the quietest.

## Functions

### `play(name, options?)`

```js
play("success");
play("success", { theme: "bell" });    // this call only
play("copy", { volume: 0.4 });         // 0 to 1, this call only
play("page-in", { direction: "back" }); // leans the pitch down; "forward" leans it up
play("delete", { touch: "firm" });     // brighter and louder; "soft" is a little gentler
play("click", { force: true });        // even when sounds are off, for a preview button
```

### `setTheme(name, shape?)`

`"glass"` (the default), `"wood"`, `"felt"` or `"bell"`. Add a shape to make the whole set your own.

```js
setTheme("felt", { pitch: 3, length: 1.4, tone: -0.5, space: 2 });
```

| Shape | Range | Default |
|---|---|---|
| `pitch` | -12 to 12 semitones | 0 |
| `length` | 0.5 to 2 times | 1 |
| `tone` | -1 (soft) to 1 (bright) | 0 |
| `space` | 0 to 3 times the echo | 1 |

### `setVolume(value)`

0 to 1. Starts at 0.7.

### `setEnabled(on)`

For a sound switch in your settings. `false` is silent. `true` plays even with reduced motion on, because the person asked for it. `null`, the default, follows the system.

### `bind()`

Listens on the whole page, including for elements added later. Returns a function that stops it. Disabled controls stay silent.

| Attribute | Plays |
|---|---|
| `data-sf="name"` | The sound you name, on click |
| `data-sf-toggle` | `toggle-on` or `toggle-off`, when a checkbox changes |
| `data-sf-typing` | `typing`, for each letter |

### `getSounds()`, `getThemes()`

Lists of names.

## Your own sounds

Build one in the [playground](https://sonic.uxasim.com/playground/) and copy the code, or write it by hand.

```js
import { addSound, play } from "sonic-flow";

addSound("order-sent", [
  { part: "tick", pitch: 2600, length: 6, level: 0.5 },
  { part: "note", pitch: 587, length: 200, level: 0.35 },
  { part: "note", pitch: 880, start: 80, length: 320, level: 0.35 },
], { gain: 0.25 });

play("order-sent");
```

Every part takes `pitch` in hertz, `start` and `length` in milliseconds, and `level` from 0 to 1.

| Part | What it is | Also takes |
|---|---|---|
| `note` | Rings in the material you picked | `strike`, `fade` |
| `tone` | A plain, smooth wave | `to`, `fade` |
| `buzz` | A rough, electric tone | `to`, `fade` |
| `knock` | A low bump | |
| `tick` | A tiny tap | |
| `air` | A breath of moving air | `to` |

`gain` sets how loud the whole sound is, and `space` its echo. Use the name of one of the sixteen to replace it. `getParts("success")` gives you a copy of any sound to start from.

## React

```tsx
import { useEffect } from "react";
import { bind, play } from "sonic-flow";

function App() {
  useEffect(() => bind(), []); // bind() returns its cleanup

  async function save() {
    const ok = await saveDraft();
    play(ok ? "success" : "error");
  }

  return <button data-sf="click" onClick={save}>Save</button>;
}
```

## The full library

All 852 sounds from version 2 are still here, unchanged, under their own import.

```js
import { play } from "sonic-flow/library";
play("cart-add");
```

It has its own functions and attributes (`data-sf-hover`, `data-sf-press`, `setPitch`, `emphasis` and more), described on the [library page](https://sonic.uxasim.com/library/#api). It is under 25 kB gzipped. Pick one import or the other; you rarely need both.

## Good to know

- Sounds stay silent for people who ask for reduced motion, unless you call `setEnabled(true)` for them.
- Never let a sound be the only signal. Show the result too.
- Browsers hold sound back until the first click or key. Sounds asked for before that are dropped, not played late.
- The audio hardware rests after 20 seconds without a sound.
- Works in Chrome 93, Firefox 92, Safari 15.4, Edge 93 and later.

## Moving from 2 to 3

`sonic-flow` is now the small set of sixteen. To keep everything as it was, change the import:

```diff
- import { play, bind } from "sonic-flow";
+ import { play, bind } from "sonic-flow/library";
```

From a CDN, use `https://unpkg.com/sonic-flow@3/src/library.js`, or stay on `sonic-flow@2`.

To move to the small set instead: use `data-sf="click"` in place of `data-sf-press` and `data-sf-release`, remove `data-sf-hover`, and use `setTheme(name, { pitch })` in place of `setPitch()`.

## Working on Sonic

```bash
npm run dev   # the site
npm test      # plays every sound against a stand-in AudioContext
```

`src/index.js` holds the sixteen and `src/library.js` the full library. See [CHANGELOG.md](./CHANGELOG.md) for every release.

## License

MIT, by [Asim](https://uxasim.com/)
