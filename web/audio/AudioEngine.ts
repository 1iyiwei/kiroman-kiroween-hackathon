/**
 * AudioEngine (Requirement 18.6–18.10): plays theme sound effects for game
 * events and loops theme music while the game is playing.
 *
 * Audio graph:
 *   track voices → track gain → ghost low-pass → music gain ─┐
 *   sound effects ─────────────────────────────→ sfx gain ───┴→ master → speakers
 *
 * The AudioContext is created on the first user gesture (`unlock()`), as
 * browsers require. Music is scheduled with a look-ahead sequencer driven by
 * `update()` from the frame loop.
 */

import type { GameEvent, GameSnapshot } from '@core';
import { INSTRUMENTS, midiToFreq } from './synth.js';
import { getSoundProfile } from './profiles.js';
import type { Track } from './profiles.js';

/** Minimal key/value storage (localStorage-compatible) for settings. */
export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const SOUND_KEY = 'kiroman.sound';
export const MUSIC_KEY = 'kiroman.music';

/** Offline renders peak at ~0.6 with music and several SFX at once, so 1.0 leaves headroom. */
const MASTER_VOLUME = 1.0;
const MUSIC_VOLUME = 0.32;
const SFX_VOLUME = 0.7;
/** How far ahead (seconds) the sequencer schedules notes. */
const LOOKAHEAD = 0.2;
/** Minimum spacing between dot sounds (Requirement 18.4). */
export const DOT_MIN_INTERVAL = 0.06;
/** Low-pass cutoff applied to the music in ghost mode, in Hz. */
const GHOST_CUTOFF = 700;
const OPEN_CUTOFF = 18000;

type TrackKind = 'main' | 'frightened';

/** Reads the persisted sound settings (both default to on). */
export function loadAudioSettings(storage?: SettingsStorage | null): { soundOn: boolean; musicOn: boolean } {
  const read = (k: string) => {
    try {
      return storage?.getItem(k) ?? null;
    } catch {
      return null;
    }
  };
  return { soundOn: read(SOUND_KEY) !== 'off', musicOn: read(MUSIC_KEY) !== 'off' };
}

/** Which music should play for a snapshot: main, frightened, or none. */
export function chooseTrack(snapshot: Pick<GameSnapshot, 'status' | 'enemies'>): TrackKind | null {
  if (snapshot.status !== 'playing' && snapshot.status !== 'paused') return null;
  return snapshot.enemies.some((e) => e.mode === 'frightened') ? 'frightened' : 'main';
}

/** One playing loop: per-voice position plus its own gain for fading. */
class TrackPlayer {
  readonly gain: GainNode;
  private readonly voices: { index: number; nextTime: number }[];
  private stopped = false;
  private suspended = false;

  constructor(
    private readonly ctx: AudioContext,
    out: AudioNode,
    readonly track: Track,
    readonly kind: TrackKind,
    readonly themeId: string,
  ) {
    this.gain = ctx.createGain();
    this.gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    this.gain.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 0.15);
    this.gain.connect(out);
    const start = ctx.currentTime + 0.05;
    this.voices = track.voices.map(() => ({ index: 0, nextTime: start }));
  }

  /** Schedules notes up to LOOKAHEAD seconds ahead. */
  schedule(): void {
    if (this.stopped || this.suspended) return;
    const secPerBeat = 60 / this.track.bpm;
    const horizon = this.ctx.currentTime + LOOKAHEAD;
    this.track.voices.forEach((voice, vi) => {
      const pos = this.voices[vi];
      // After a long stall, skip ahead rather than play a burst of old notes.
      if (pos.nextTime < this.ctx.currentTime - 0.25) pos.nextTime = this.ctx.currentTime + 0.02;
      let guard = 0;
      while (pos.nextTime < horizon && voice.notes.length > 0 && guard++ < 256) {
        const n = voice.notes[pos.index];
        const dur = n.beats * secPerBeat;
        if (n.midi !== null) {
          const inst = INSTRUMENTS[n.instrument ?? voice.instrument];
          const g = this.ctx.createGain();
          g.gain.value = voice.volume;
          g.connect(this.gain);
          inst(this.ctx, g, midiToFreq(n.midi), pos.nextTime, dur * 0.95, n.velocity ?? 1);
        }
        pos.nextTime += dur;
        pos.index = (pos.index + 1) % voice.notes.length;
      }
    });
  }

  /** Fades out and stops scheduling, keeping the position for `resume()`. */
  suspend(): void {
    if (this.suspended || this.stopped) return;
    this.suspended = true;
    const now = this.ctx.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setValueAtTime(this.gain.gain.value || 1, now);
    this.gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
  }

  /** Continues from the saved position. */
  resume(): void {
    if (!this.suspended || this.stopped) return;
    this.suspended = false;
    const now = this.ctx.currentTime;
    // Shift every voice by the same amount so they stay in sync.
    const earliest = Math.min(...this.voices.map((v) => v.nextTime));
    const shift = now + 0.05 - earliest;
    for (const v of this.voices) v.nextTime += shift;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setValueAtTime(0.0001, now);
    this.gain.gain.exponentialRampToValueAtTime(1, now + 0.15);
  }

  /** Fades out and releases the track. */
  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    const now = this.ctx.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setValueAtTime(Math.max(0.0001, this.gain.gain.value), now);
    this.gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    setTimeout(() => this.gain.disconnect(), 800);
  }
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ghostFilter: BiquadFilterNode | null = null;
  /** Main theme loop and frightened loop; main is suspended (not restarted) during frightened. */
  private players: Partial<Record<TrackKind, TrackPlayer>> = {};
  private lastDotTime = -Infinity;
  private soundOn: boolean;
  private musicOn: boolean;

  constructor(private readonly storage: SettingsStorage | null = null) {
    const s = loadAudioSettings(storage);
    this.soundOn = s.soundOn;
    this.musicOn = s.musicOn;
  }

  get isSoundOn(): boolean {
    return this.soundOn;
  }

  get isMusicOn(): boolean {
    return this.musicOn;
  }

  /** Creates or resumes the AudioContext. Call from a user gesture handler. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor =
        (globalThis as { AudioContext?: typeof AudioContext }).AudioContext ??
        (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return; // No Web Audio support: stay silent.
      const ctx = new Ctor();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.soundOn ? MASTER_VOLUME : 0;
      this.master.connect(ctx.destination);
      this.sfxGain = ctx.createGain();
      this.sfxGain.gain.value = SFX_VOLUME;
      this.sfxGain.connect(this.master);
      this.musicGain = ctx.createGain();
      this.musicGain.gain.value = this.musicOn ? MUSIC_VOLUME : 0;
      this.musicGain.connect(this.master);
      this.ghostFilter = ctx.createBiquadFilter();
      this.ghostFilter.type = 'lowpass';
      this.ghostFilter.frequency.value = OPEN_CUTOFF;
      this.ghostFilter.connect(this.musicGain);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /**
   * Suspends all audio (e.g. while the app is in the background) or resumes
   * it. Requirement 20.11.
   */
  setSuspended(suspended: boolean): void {
    if (!this.ctx) return;
    if (suspended) void this.ctx.suspend();
    else if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** Toggles all sound. Returns the new state. */
  toggleSound(): boolean {
    this.soundOn = !this.soundOn;
    this.save(SOUND_KEY, this.soundOn);
    this.ramp(this.master, this.soundOn ? MASTER_VOLUME : 0);
    return this.soundOn;
  }

  /** Toggles music only. Returns the new state. */
  toggleMusic(): boolean {
    this.musicOn = !this.musicOn;
    this.save(MUSIC_KEY, this.musicOn);
    this.ramp(this.musicGain, this.musicOn ? MUSIC_VOLUME : 0);
    return this.musicOn;
  }

  /**
   * Plays sound effects for `events` and keeps the music in step with the
   * snapshot: track choice, theme, pause, and the ghost-mode filter.
   */
  update(snapshot: GameSnapshot, themeId: string, events: readonly GameEvent[]): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || !this.ghostFilter) return;

    // Sound effects.
    const profile = getSoundProfile(themeId);
    const now = ctx.currentTime + 0.01;
    for (const e of events) {
      if (e.type === 'dot') {
        if (now - this.lastDotTime < DOT_MIN_INTERVAL) continue;
        this.lastDotTime = now;
      }
      profile.sfx[e.type]?.(ctx, this.sfxGain, now, e);
    }

    // Music tracks.
    const wanted = chooseTrack(snapshot);
    const paused = snapshot.status === 'paused';
    const themeChanged = Object.values(this.players).some((pl) => pl && pl.themeId !== themeId);
    if (wanted === null || themeChanged) this.stopAll();
    if (wanted !== null) {
      if (wanted === 'main') {
        this.players.frightened?.stop();
        delete this.players.frightened;
      } else {
        this.players.main?.suspend();
      }
      let active = this.players[wanted];
      if (!active) {
        const track = wanted === 'main' ? profile.main : profile.frightened;
        active = new TrackPlayer(ctx, this.ghostFilter, track, wanted, themeId);
        this.players[wanted] = active;
      }
      if (paused) active.suspend();
      else active.resume();
      active.schedule();
    }

    // Ghost mode: muffle the music.
    const cutoff = snapshot.kiro.ghostMode && snapshot.status === 'playing' ? GHOST_CUTOFF : OPEN_CUTOFF;
    if (Math.abs(this.ghostFilter.frequency.value - cutoff) > 1) {
      this.ghostFilter.frequency.setTargetAtTime(cutoff, ctx.currentTime, 0.08);
    }
  }

  private stopAll(): void {
    for (const pl of Object.values(this.players)) pl?.stop();
    this.players = {};
  }

  private ramp(node: GainNode | null, value: number): void {
    if (!node || !this.ctx) return;
    const now = this.ctx.currentTime;
    node.gain.cancelScheduledValues(now);
    node.gain.setTargetAtTime(value, now, 0.05);
  }

  private save(key: string, on: boolean): void {
    try {
      this.storage?.setItem(key, on ? 'on' : 'off');
    } catch {
      // Storage may be unavailable (private mode); settings then last for the session.
    }
  }
}
