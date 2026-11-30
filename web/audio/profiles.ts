/**
 * Sound profiles per holiday theme (Requirement 18.4, 18.5): instruments,
 * background music, the frightened-mode loop, and sound effects.
 *
 * Melodies are written as `note:beats` tokens (`r` = rest), e.g.
 * `'D5:1 F5:.5 E5:.5'`. An instrument override can follow: `A5:.25@organ`.
 *
 * Music: Halloween and Thanksgiving melodies are original; Christmas uses
 * "Jingle Bells" (James Lord Pierpont, 1857, public domain). Nothing imitates
 * the original Pac-Man sounds.
 */

import type { GameEvent } from '@core';
import { INSTRUMENTS, glide, midiToFreq, noteToMidi, whoosh } from './synth.js';
import type { InstrumentName } from './synth.js';

export interface NoteEvent {
  /** MIDI note, or null for a rest. */
  midi: number | null;
  beats: number;
  instrument?: InstrumentName;
  velocity?: number;
}

export interface Voice {
  instrument: InstrumentName;
  /** Linear gain for this voice within the track. */
  volume: number;
  notes: NoteEvent[];
}

export interface Track {
  bpm: number;
  voices: Voice[];
}

export type SfxName = GameEvent['type'];

/** Plays a sound effect at time `t` into `out`. `event` carries details (e.g. combo index). */
export type Sfx = (ctx: BaseAudioContext, out: AudioNode, t: number, event: GameEvent) => void;

export interface SoundProfile {
  themeId: string;
  main: Track;
  frightened: Track;
  sfx: Partial<Record<SfxName, Sfx>>;
}

// ---------------------------------------------------------------------------
// Notation helpers
// ---------------------------------------------------------------------------

/** Parses `'D5:1 F5:.5 r:1 A5:.25@organ'` into note events. */
export function seq(text: string): NoteEvent[] {
  return text
    .trim()
    .split(/\s+/)
    .map((tok) => {
      const [main, inst] = tok.split('@');
      const [name, beats] = main.split(':');
      const b = Number(beats);
      if (!Number.isFinite(b) || b <= 0) throw new Error(`Bad beats in "${tok}"`);
      return {
        midi: name === 'r' ? null : noteToMidi(name),
        beats: b,
        instrument: inst as InstrumentName | undefined,
      };
    });
}

/**
 * Builds an accompaniment from chords (one per bar, as note-name lists) and a
 * pattern of chord-tone indexes played every `step` beats.
 */
export function arp(chords: string[][], pattern: number[], step: number, beatsPerBar = 4): NoteEvent[] {
  const out: NoteEvent[] = [];
  for (const chord of chords) {
    const midis = chord.map(noteToMidi);
    for (let b = 0, i = 0; b < beatsPerBar - 1e-9; b += step, i++) {
      const idx = pattern[i % pattern.length];
      out.push({ midi: midis[idx % midis.length], beats: step });
    }
  }
  return out;
}

/** Repeats a single note (or rest when midi is null) to fill `beats`. */
function pulse(note: string | null, step: number, beats: number, velocity = 1): NoteEvent[] {
  const midi = note === null ? null : noteToMidi(note);
  return Array.from({ length: Math.round(beats / step) }, () => ({ midi, beats: step, velocity }));
}

/** Total length of a note list in beats. */
export function lengthInBeats(notes: readonly NoteEvent[]): number {
  return notes.reduce((n, e) => n + e.beats, 0);
}

// ---------------------------------------------------------------------------
// SFX helpers
// ---------------------------------------------------------------------------

const play = (
  inst: InstrumentName,
  ctx: BaseAudioContext,
  out: AudioNode,
  note: string | number,
  t: number,
  dur: number,
  vel = 1,
) => INSTRUMENTS[inst](ctx, out, midiToFreq(typeof note === 'number' ? note : noteToMidi(note)), t, dur, vel);

/** Plays notes one after another, `step` seconds apart. */
const run = (
  inst: InstrumentName,
  ctx: BaseAudioContext,
  out: AudioNode,
  notes: (string | number)[],
  t: number,
  step: number,
  vel = 1,
) => notes.forEach((n, i) => play(inst, ctx, out, n, t + i * step, step * 1.1, vel));

/** Builds the SFX set from a lead instrument and a key (root note + scale). */
function makeSfx(lead: InstrumentName, root: string, minor: boolean): Partial<Record<SfxName, Sfx>> {
  const r = noteToMidi(root);
  const third = minor ? 3 : 4;
  const triad = [r, r + third, r + 7, r + 12];
  let dotFlip = false;
  return {
    'game-start': (ctx, out, t) => run(lead, ctx, out, [...triad, r + 12 + third, r + 19], t, 0.11, 0.9),
    dot: (ctx, out, t) => {
      dotFlip = !dotFlip;
      play(lead, ctx, out, dotFlip ? r + 12 : r + 19, t, 0.05, 0.35);
    },
    'power-pellet': (ctx, out, t) => run(lead, ctx, out, triad.map((n) => n + 12), t, 0.07, 0.8),
    'ghost-pellet': (ctx, out, t) => {
      whoosh(ctx, out, 400, 3000, t, 0.6, 0.8);
      glide(ctx, out, 'sine', midiToFreq(r + 12), midiToFreq(r + 31), t, 0.6, 0.8, 7);
    },
    'ghost-mode-end': (ctx, out, t) => {
      glide(ctx, out, 'sine', midiToFreq(r + 31), midiToFreq(r + 12), t, 0.45, 0.6, 7);
    },
    // End-of-mode warnings: a tick-tock that follows the visual flash. Frightened
    // Mode gets a bright bell; Ghost Mode gets a soft sine sweep, so the two
    // can be told apart when both are running.
    'frightened-warning': (ctx, out, t, e) => {
      const normal = e.type === 'frightened-warning' && e.normal;
      play('bell', ctx, out, normal ? r + 26 : r + 31, t, 0.12, 0.7);
    },
    'ghost-warning': (ctx, out, t, e) => {
      const normal = e.type === 'ghost-warning' && e.normal;
      const hi = midiToFreq(r + 24);
      const lo = midiToFreq(r + 12);
      glide(ctx, out, 'sine', normal ? hi : lo, normal ? lo : hi, t, 0.16, 0.8);
    },
    'eat-enemy': (ctx, out, t, e) => {
      const combo = e.type === 'eat-enemy' ? e.comboIndex : 0;
      const base = r + 12 + combo * 4;
      glide(ctx, out, 'square', midiToFreq(base), midiToFreq(base + 12), t, 0.18, 0.7);
      play(lead, ctx, out, base + 12, t + 0.16, 0.2, 0.8);
    },
    'bonus-life': (ctx, out, t) => run('bell', ctx, out, [r + 24, r + 31, r + 24, r + 31, r + 36], t, 0.09, 0.9),
    death: (ctx, out, t) => {
      glide(ctx, out, 'square', midiToFreq(r + 19), midiToFreq(r - 5), t, 1.1, 0.7, 9);
      play('kick', ctx, out, r, t + 1.1, 0.2, 1);
    },
    'game-over': (ctx, out, t) =>
      run(lead, ctx, out, [r + 7, r + 6, r + 5, r + 3, r], t + 1.3, 0.28, 0.9),
    'level-clear': (ctx, out, t) =>
      run(lead, ctx, out, [r, r + 4, r + 7, r + 12, r + 7, r + 12, r + 16, r + 19], t, 0.09, 0.9),
    'level-start': (ctx, out, t) => run(lead, ctx, out, [r + 7, r + 12], t, 0.12, 0.8),
    pause: (ctx, out, t) => run(lead, ctx, out, [r + 12, r + 7], t, 0.07, 0.6),
    resume: (ctx, out, t) => run(lead, ctx, out, [r + 7, r + 12], t, 0.07, 0.6),
  };
}

/** Fast "danger is gone, chase them" loop for frightened mode. */
function frightenedTrack(lead: InstrumentName, a: string, b: string, bassNote: string): Track {
  const bar = seq(`${a}:.25 ${b}:.25 ${a}:.25 ${b}:.25`);
  const notes: NoteEvent[] = [];
  for (let i = 0; i < 4; i++) notes.push(...bar);
  return {
    bpm: 150,
    voices: [
      { instrument: lead, volume: 0.55, notes },
      { instrument: 'bass', volume: 0.8, notes: pulse(bassNote, 0.5, 4) },
    ],
  };
}

// ---------------------------------------------------------------------------
// Halloween — D minor, organ and theremin (original melody)
// ---------------------------------------------------------------------------

const halloweenMelody = seq(`
  D5:1 F5:.5 E5:.5 D5:1 A4:1
  Bb4:1.5 A4:.5 G4:1 F4:1
  G4:1 Bb4:1 D5:1 C#5:1
  D5:3 r:1
  A5:.25@organ G5:.25@organ A5:1.5@organ r:2
  G5:.5@organ F5:.5@organ E5:.5@organ D5:.5@organ C#5:1@organ D5:1@organ
  A4:.25@organ G4:.25@organ A4:1.5@organ r:2
  E4:.5@organ F4:.5@organ C#4:1@organ D4:2@organ
`);

const halloween: SoundProfile = {
  themeId: 'halloween',
  main: {
    bpm: 100,
    voices: [
      { instrument: 'theremin', volume: 0.9, notes: halloweenMelody },
      {
        instrument: 'bass',
        volume: 0.7,
        notes: arp(
          [
            ['D3', 'F3', 'A3'],
            ['Bb2', 'D3', 'F3'],
            ['G2', 'Bb2', 'D3'],
            ['A2', 'C#3', 'E3'],
            ['D3', 'F3', 'A3'],
            ['D3', 'F3', 'A3'],
            ['D3', 'F3', 'A3'],
            ['A2', 'C#3', 'E3'],
          ],
          [0, 2, 1, 2],
          0.5,
        ),
      },
      { instrument: 'kick', volume: 0.5, notes: pulse('D2', 2, 32) },
    ],
  },
  frightened: frightenedTrack('theremin', 'D5', 'A5', 'D2'),
  sfx: makeSfx('organ', 'D4', true),
};

// ---------------------------------------------------------------------------
// Thanksgiving — G major, plucked strings, folk feel (original melody)
// ---------------------------------------------------------------------------

const thanksgivingMelody = seq(`
  G4:.5 B4:.5 D5:1 B4:.5 G4:.5 A4:1
  B4:1 C5:.5 B4:.5 A4:1 G4:1
  E4:.5 G4:.5 C5:1 B4:.5 A4:.5 G4:1
  A4:1 B4:.5 A4:.5 G4:.5 E4:.5 D4:1
  G4:.5 B4:.5 D5:1 E5:.5 D5:.5 B4:1
  C5:1 E5:.5 D5:.5 C5:1 B4:1
  A4:.5 B4:.5 C5:1 B4:.5 A4:.5 G4:.5 F#4:.5
  G4:3 r:1
`);

const thanksgiving: SoundProfile = {
  themeId: 'thanksgiving',
  main: {
    bpm: 112,
    voices: [
      { instrument: 'pluck', volume: 0.9, notes: thanksgivingMelody },
      {
        instrument: 'bass',
        volume: 0.65,
        notes: arp(
          [
            ['G2', 'B2', 'D3'],
            ['G2', 'B2', 'D3'],
            ['C3', 'E3', 'G3'],
            ['D3', 'F#3', 'A3'],
            ['G2', 'B2', 'D3'],
            ['C3', 'E3', 'G3'],
            ['A2', 'C3', 'E3'],
            ['G2', 'B2', 'D3'],
          ],
          [0, 2],
          1,
        ),
      },
      { instrument: 'tick', volume: 0.35, notes: pulse('C6', 1, 32) },
    ],
  },
  frightened: frightenedTrack('pluck', 'G5', 'D6', 'G2'),
  sfx: makeSfx('pluck', 'G4', false),
};

// ---------------------------------------------------------------------------
// Christmas — C major, bells and sleigh bells: "Jingle Bells" chorus (PD)
// ---------------------------------------------------------------------------

const jingleBells = seq(`
  E5:1 E5:1 E5:2
  E5:1 E5:1 E5:2
  E5:1 G5:1 C5:1.5 D5:.5
  E5:4
  F5:1 F5:1 F5:1.5 F5:.5
  F5:1 E5:1 E5:1 E5:.5 E5:.5
  E5:1 D5:1 D5:1 E5:1
  D5:2 G5:2
  E5:1 E5:1 E5:2
  E5:1 E5:1 E5:2
  E5:1 G5:1 C5:1.5 D5:.5
  E5:4
  F5:1 F5:1 F5:1.5 F5:.5
  F5:1 E5:1 E5:1 E5:.5 E5:.5
  G5:1 G5:1 F5:1 D5:1
  C5:4
`);

const christmas: SoundProfile = {
  themeId: 'christmas',
  main: {
    bpm: 120,
    voices: [
      { instrument: 'bell', volume: 0.9, notes: jingleBells },
      {
        instrument: 'bass',
        volume: 0.6,
        notes: arp(
          [
            ['C3', 'E3', 'G3'],
            ['C3', 'E3', 'G3'],
            ['C3', 'E3', 'G3'],
            ['C3', 'E3', 'G3'],
            ['F2', 'A2', 'C3'],
            ['C3', 'E3', 'G3'],
            ['D3', 'F#3', 'A3'],
            ['G2', 'B2', 'D3'],
            ['C3', 'E3', 'G3'],
            ['C3', 'E3', 'G3'],
            ['C3', 'E3', 'G3'],
            ['C3', 'E3', 'G3'],
            ['F2', 'A2', 'C3'],
            ['C3', 'E3', 'G3'],
            ['G2', 'B2', 'D3'],
            ['C3', 'E3', 'G3'],
          ],
          [0, 2],
          1,
        ),
      },
      { instrument: 'sleigh', volume: 0.5, notes: pulse('C6', 0.5, 64) },
    ],
  },
  frightened: frightenedTrack('bell', 'C6', 'G6', 'C3'),
  sfx: makeSfx('bell', 'C5', false),
};

export const SOUND_PROFILES: Record<string, SoundProfile> = {
  halloween,
  thanksgiving,
  christmas,
};

/** Profile for a theme id; falls back to Halloween for unknown ids. */
export function getSoundProfile(themeId: string): SoundProfile {
  return SOUND_PROFILES[themeId] ?? halloween;
}
