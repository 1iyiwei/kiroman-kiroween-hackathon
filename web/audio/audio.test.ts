/**
 * Audio data and logic tests (Requirement 18). Sound itself is checked by
 * ear; these tests check the music data, track selection, settings, and that
 * every instrument and SFX builds a valid Web Audio graph.
 */
import { describe, it, expect } from 'vitest';
import { SOUND_PROFILES, arp, lengthInBeats, seq } from './profiles.js';
import { INSTRUMENTS, midiToFreq, noteToMidi } from './synth.js';
import { AudioEngine, chooseTrack, loadAudioSettings, MUSIC_KEY, SOUND_KEY } from './AudioEngine.js';
import type { GameEvent, GameSnapshot } from '@core';

// ---------------------------------------------------------------------------
// Strict mock of the parts of Web Audio the synth uses. Like real browsers,
// it rejects exponential ramps to values <= 0 and non-finite values.
// ---------------------------------------------------------------------------

class MockParam {
  value = 0;
  private check(v: number, t: number) {
    if (!Number.isFinite(v) || !Number.isFinite(t)) throw new RangeError(`non-finite ${v} @ ${t}`);
  }
  setValueAtTime(v: number, t: number) { this.check(v, t); this.value = v; return this; }
  linearRampToValueAtTime(v: number, t: number) { this.check(v, t); return this; }
  exponentialRampToValueAtTime(v: number, t: number) {
    this.check(v, t);
    if (v <= 0) throw new RangeError('exponential ramp to <= 0');
    return this;
  }
  setTargetAtTime(v: number, t: number, c: number) { this.check(v, t); if (!(c > 0)) throw new RangeError('tc'); return this; }
  cancelScheduledValues() { return this; }
}

class MockNode {
  connections = 0;
  connect(dest: unknown) { this.connections++; return dest; }
  disconnect() {}
}

class MockSource extends MockNode {
  frequency = new MockParam();
  detune = new MockParam();
  type = 'sine';
  started = 0;
  stopped = 0;
  buffer: unknown = null;
  loop = false;
  start(t = 0) { if (!Number.isFinite(t)) throw new RangeError('start'); this.started++; }
  stop(t = 0) { if (!Number.isFinite(t)) throw new RangeError('stop'); this.stopped++; }
}

class MockContext {
  currentTime = 1;
  sampleRate = 8000;
  state = 'running';
  destination = new MockNode();
  sources: MockSource[] = [];
  createGain() { return Object.assign(new MockNode(), { gain: new MockParam() }); }
  createOscillator() { const s = new MockSource(); this.sources.push(s); return s; }
  createBufferSource() { const s = new MockSource(); this.sources.push(s); return s; }
  createBiquadFilter() {
    return Object.assign(new MockNode(), { type: 'lowpass', frequency: new MockParam(), Q: new MockParam() });
  }
  createBuffer(_c: number, len: number) { const d = new Float32Array(len); return { getChannelData: () => d }; }
  resume() { return Promise.resolve(); }
}

const ALL_EVENTS: GameEvent[] = [
  { type: 'game-start' },
  { type: 'dot' },
  { type: 'power-pellet' },
  { type: 'ghost-pellet' },
  { type: 'eat-enemy', comboIndex: 3 },
  { type: 'bonus-life' },
  { type: 'death', livesLeft: 0 },
  { type: 'game-over' },
  { type: 'level-clear', level: 1 },
  { type: 'level-start', level: 2 },
  { type: 'frightened-end' },
  { type: 'ghost-mode-end' },
  { type: 'frightened-warning', normal: false },
  { type: 'frightened-warning', normal: true },
  { type: 'ghost-warning', normal: false },
  { type: 'ghost-warning', normal: true },
  { type: 'pause' },
  { type: 'resume' },
];

function snap(status: GameSnapshot['status'], frightened = false, ghostMode = false): GameSnapshot {
  return {
    status,
    enemies: [{ mode: frightened ? 'frightened' : 'chase' }],
    kiro: { ghostMode },
  } as unknown as GameSnapshot;
}

// ---------------------------------------------------------------------------

describe('notation', () => {
  it('parses notes and rests', () => {
    expect(noteToMidi('A4')).toBe(69);
    expect(noteToMidi('C#5')).toBe(73);
    expect(noteToMidi('Bb2')).toBe(46);
    expect(midiToFreq(69)).toBeCloseTo(440);
    expect(seq('D5:1 r:.5 A4:.5@organ')).toEqual([
      { midi: 74, beats: 1, instrument: undefined },
      { midi: null, beats: 0.5, instrument: undefined },
      { midi: 69, beats: 0.5, instrument: 'organ' },
    ]);
    expect(() => seq('H4:1')).toThrow();
    expect(() => seq('C4:0')).toThrow();
  });

  it('builds accompaniment from chords', () => {
    const notes = arp([['C3', 'E3', 'G3']], [0, 2], 1);
    expect(notes.map((n) => n.midi)).toEqual([48, 55, 48, 55]);
    expect(lengthInBeats(notes)).toBe(4);
  });
});

describe('sound profiles', () => {
  for (const [id, profile] of Object.entries(SOUND_PROFILES)) {
    it(`${id}: every track has voices of equal length and known instruments`, () => {
      for (const track of [profile.main, profile.frightened]) {
        expect(track.bpm).toBeGreaterThan(0);
        const lengths = track.voices.map((v) => lengthInBeats(v.notes));
        expect(lengths.every((l) => Math.abs(l - lengths[0]) < 1e-9)).toBe(true);
        expect(lengths[0] % 4).toBe(0); // whole bars
        for (const v of track.voices) {
          expect(INSTRUMENTS[v.instrument]).toBeTypeOf('function');
          for (const n of v.notes) {
            if (n.instrument) expect(INSTRUMENTS[n.instrument]).toBeTypeOf('function');
          }
        }
      }
    });

    it(`${id}: every event sound builds a valid audio graph`, () => {
      const ctx = new MockContext();
      const out = ctx.createGain();
      for (const e of ALL_EVENTS) {
        profile.sfx[e.type]?.(ctx as unknown as BaseAudioContext, out as unknown as AudioNode, 1, e);
      }
      expect(ctx.sources.length).toBeGreaterThan(0);
      expect(ctx.sources.every((s) => s.started === 1 && s.stopped === 1)).toBe(true);
    });
  }

  it('every instrument builds a valid audio graph', () => {
    const ctx = new MockContext();
    const out = ctx.createGain();
    for (const inst of Object.values(INSTRUMENTS)) {
      inst(ctx as unknown as BaseAudioContext, out as unknown as AudioNode, 261.6, 1, 0.5, 1);
      inst(ctx as unknown as BaseAudioContext, out as unknown as AudioNode, 880, 2, 0.02, 0.3);
    }
    expect(ctx.sources.every((s) => s.started === 1 && s.stopped === 1)).toBe(true);
  });
});

describe('track selection', () => {
  it('plays music only while playing or paused', () => {
    expect(chooseTrack(snap('start'))).toBeNull();
    expect(chooseTrack(snap('dying'))).toBeNull();
    expect(chooseTrack(snap('level-transition'))).toBeNull();
    expect(chooseTrack(snap('game-over'))).toBeNull();
    expect(chooseTrack(snap('playing'))).toBe('main');
    expect(chooseTrack(snap('paused'))).toBe('main');
    expect(chooseTrack(snap('playing', true))).toBe('frightened');
  });
});

describe('settings', () => {
  function memoryStorage(init: Record<string, string> = {}) {
    const data = { ...init };
    return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = v; } };
  }

  it('defaults to sound and music on, and reads saved values', () => {
    expect(loadAudioSettings(null)).toEqual({ soundOn: true, musicOn: true });
    expect(loadAudioSettings(memoryStorage({ [SOUND_KEY]: 'off', [MUSIC_KEY]: 'on' }))).toEqual({
      soundOn: false,
      musicOn: true,
    });
  });

  it('persists toggles', () => {
    const storage = memoryStorage();
    const engine = new AudioEngine(storage);
    expect(engine.toggleSound()).toBe(false);
    expect(engine.toggleMusic()).toBe(false);
    expect(storage.data[SOUND_KEY]).toBe('off');
    expect(storage.data[MUSIC_KEY]).toBe('off');
    expect(new AudioEngine(storage).isSoundOn).toBe(false);
  });

  it('survives a throwing storage', () => {
    const bad = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
    const engine = new AudioEngine(bad);
    expect(engine.isSoundOn).toBe(true);
    expect(() => engine.toggleSound()).not.toThrow();
  });
});

describe('engine with a mock context', () => {
  it('schedules music, switches tracks and themes, and pauses without errors', () => {
    const g = globalThis as { AudioContext?: unknown };
    const saved = g.AudioContext;
    let ctx: MockContext | null = null;
    g.AudioContext = class extends MockContext { constructor() { super(); ctx = this; } };
    try {
      const engine = new AudioEngine(null);
      engine.unlock();
      expect(ctx).not.toBeNull();
      const c = ctx as unknown as MockContext;
      const step = (s: GameSnapshot, theme: string, events: GameEvent[] = []) => {
        c.currentTime += 0.05;
        engine.update(s, theme, events);
      };
      step(snap('playing'), 'halloween', [{ type: 'game-start' }]);
      const afterStart = c.sources.length;
      for (let i = 0; i < 40; i++) step(snap('playing'), 'halloween', [{ type: 'dot' }]);
      expect(c.sources.length).toBeGreaterThan(afterStart);
      step(snap('playing', true), 'halloween', [{ type: 'power-pellet' }]);
      step(snap('playing', true, true), 'halloween');
      step(snap('paused', true), 'halloween', [{ type: 'pause' }]);
      const pausedCount = c.sources.length;
      for (let i = 0; i < 20; i++) step(snap('paused', true), 'christmas');
      // While paused nothing new is scheduled (the theme switch only rebuilds the suspended track).
      expect(c.sources.length).toBe(pausedCount);
      step(snap('playing'), 'christmas', [{ type: 'resume' }]);
      for (let i = 0; i < 20; i++) step(snap('playing'), 'thanksgiving');
      step(snap('dying'), 'thanksgiving', [{ type: 'death', livesLeft: 1 }]);
      step(snap('game-over'), 'thanksgiving', [{ type: 'game-over' }]);
    } finally {
      g.AudioContext = saved;
    }
  });
});
