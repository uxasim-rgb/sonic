/** Types for sonic-flow. The full library has its own in library.d.ts. */

/** The sixteen sounds. */
export type SoundName =
  | "click"
  | "typing"
  | "select"
  | "toggle-on"
  | "toggle-off"
  | "open"
  | "close"
  | "page-in"
  | "copy"
  | "undo"
  | "delete"
  | "success"
  | "warning"
  | "error"
  | "loading"
  | "notification";
/** What the sounds are made of. */
export type Theme = "glass" | "wood" | "felt" | "bell";

/** How hard a sound is touched. */
export type Touch = "soft" | "normal" | "firm";

/** How you shape every sound. */
export interface Shape {
  /** Semitones, -12 to 12. Default 0. */
  pitch?: number;
  /** A multiple, 0.5 to 2. Default 1. */
  length?: number;
  /** From soft (-1) to bright (1). Default 0. */
  tone?: number;
  /** Echo, as a multiple from 0 to 3. Default 1. */
  space?: number;
}
export interface PlayOptions extends Shape {
  /** A material for this call only. */
  theme?: Theme;
  /** 0 to 1, for this call only. Replaces the volume you set. */
  volume?: number;
  /** How hard it is touched. Firm is brighter and louder, soft is rounder and quieter. Default "normal". */
  touch?: Touch;
  /** Leans the pitch up a little for forward, down for back. */
  direction?: "forward" | "back";
  /** Plays even when sounds are off. For a sound the person asked to hear, like a preview. */
  force?: boolean;
}
/** One part of a sound. */
export interface Part {
  part: "note" | "tone" | "buzz" | "knock" | "tick" | "air";
  /** Hertz, 40 to 8000. */
  pitch?: number;
  /** Hertz to slide to. For tone, buzz and air. */
  to?: number;
  /** Milliseconds from the beginning, 0 to 2000. Default 0. */
  start?: number;
  /** Milliseconds, 2 to 2000. Default 100. */
  length?: number;
  /** 0 to 1. Default 0.3. */
  level?: number;
  /** How hard a note is struck, 0 to 2. Default 0.6. */
  strike?: number;
  /** Milliseconds to fade in, 0 to 500. For note, tone and buzz. */
  fade?: number;
}
export interface SoundOptions {
  /** Loudness of the whole sound, 0 to 2. Default 0.3. The playground works this out for you. */
  gain?: number;
  /** Echo, as a multiple from 0 to 3. Default 1. */
  space?: number;
}

/** Plays a sound. Does nothing where there is no Web Audio. */
export function play(name: SoundName | (string & {}), options?: PlayOptions): void;
/** Picks the material, and how it is shaped. */
export function setTheme(theme: Theme, shape?: Shape): void;
/** 0 to 1. The default is 0.7. */
export function setVolume(volume: number): void;
/** The person's own sound setting. false is silent, true plays even with reduced motion on, null (the default) follows the system. */
export function setEnabled(on: boolean | null): void;
/** Listens for data-sf, data-sf-toggle and data-sf-typing on the whole page. Returns a function that stops it. */
export function bind(): () => void;
/** Adds a sound of your own, or replaces one of the sixteen. */
export function addSound(name: string, parts: Part[], options?: SoundOptions): void;
/** The parts of a sound, as a copy you can change. */
export function getParts(name: string): Part[];
/** Every sound name, yours included. */
export function getSounds(): string[];
export function getThemes(): Theme[];
/** How loud each sound is next to success, in dB. */
export const LEVEL: Record<SoundName, number>;
/** Echo of the sounds that have less than the usual 1. */
export const SPACE: { click: number; typing: number };
/** Renders a sound, or a list of parts, to an audio buffer. */
export function render(sound: string | Part[], theme?: Theme, seconds?: number, shape?: Shape, options?: SoundOptions & { touch?: Touch }): Promise<AudioBuffer>;
