# Changelog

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
