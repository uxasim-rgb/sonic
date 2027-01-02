# Changelog

## 3.1.0

- `play()` option `touch`: `"soft"` is a little gentler, `"firm"` is brighter and louder. The default is `"normal"`.
- Sounds with more than one note take their time. Each note rings longer and the next one waits a little more. `click`, `typing` and `select` are as quick as before, and every sound is as loud as before.
- The playground has a Touch control.

## 3.0.0

**Breaking:** `sonic-flow` is now a small set of 16 sounds. The 852 sounds of version 2 moved, unchanged, to `sonic-flow/library`. Change the import and everything works as before.

- 16 new, quieter sounds. The more often one is heard, the softer it is. About 4 kB minified and gzipped.
- `setTheme()`: glass, wood, felt or bell, with your own `pitch`, `length`, `tone` and `space`.
- `addSound()` and `getParts()`: sounds of your own, made of six kinds of part.
- `data-sf-typing` plays a soft tap for each letter.
- Sounds asked for before the first click are dropped instead of all playing at once later.
- The audio hardware rests when nothing has played for 20 seconds.
- A playground on the site to make sounds, share them by link and save them as WAV. The library has its own page at `/library/`.
- The main import has no default export and no `window.SonicFlow`. The library keeps both.

## 2.1.0

- `setEnabled(on)`: your own sound setting. `false` silences everything, `true` plays even with reduced motion on, `null` (the default) follows the system.
- `bind()` returns a function that removes its listeners.
- `data-sf-press` and `data-sf-release` answer Enter and Space.
- TypeScript types in `src/index.d.ts`, with every sound name.
- `setVolume()`, `setPitch()` and `play()`'s `volume` ignore values that aren't numbers, with a warning. Before, one bad value broke every sound after it. Pitch is limited to 24 semitones either way.
- Where audio is blocked or missing, `play()` stays silent instead of throwing, and `getOutput()` returns `null`.

## 2.0.0

- Every sound rebuilt. The 26 core sounds are struck from glass, wood, felt and bell; the rest are designed from their names.
- 152 new sounds, 852 in all. No names removed.
- `play()` options `emphasis`, `direction` and `input`.
- `getOutput()` for an analyser or a recorder.
- Levels matched per category.

## 1.0.2

- 700 sounds, `play`, `bind`, `setVolume`, `setPitch`, `getSounds`.
