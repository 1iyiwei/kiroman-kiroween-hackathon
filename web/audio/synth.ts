/**
 * Synthesized instruments (Requirement 18.3). Every sound is built at runtime
 * from Web Audio oscillators, noise, filters and gain envelopes; no audio
 * files are used.
 *
 * Each instrument plays one note: `play(ctx, out, freq, time, duration, velocity)`.
 * `time` is in AudioContext seconds; `velocity` is 0..1.
 */

export type InstrumentName =
  | 'organ'
  | 'theremin'
  | 'pluck'
  | 'bell'
  | 'square'
  | 'bass'
  | 'sleigh'
  | 'tick'
  | 'kick';

export type Instrument = (
  ctx: BaseAudioContext,
  out: AudioNode,
  freq: number,
  time: number,
  duration: number,
  velocity: number,
) => void;

/** MIDI note number → frequency in Hz (A4 = 69 = 440 Hz). */
export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const NOTE_INDEX: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Note name such as `C4`, `F#3`, `Bb5` → MIDI number. Throws on bad input. */
export function noteToMidi(name: string): number {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!m) throw new Error(`Bad note name: ${name}`);
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return 12 * (Number(m[3]) + 1) + NOTE_INDEX[m[1]] + acc;
}

/** Attack / hold / exponential release envelope on a gain node's gain. */
function envelope(
  g: GainNode,
  time: number,
  peak: number,
  attack: number,
  hold: number,
  release: number,
): number {
  const p = Math.max(0.0001, peak);
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(p, time + attack);
  g.gain.setValueAtTime(p, time + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, time + attack + hold + release);
  return time + attack + hold + release;
}

function osc(
  ctx: BaseAudioContext,
  type: OscillatorType,
  freq: number,
  dest: AudioNode,
  start: number,
  stop: number,
): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  o.connect(dest);
  o.start(start);
  o.stop(stop + 0.05);
  return o;
}

let noiseBuffer: AudioBuffer | null = null;
let noiseCtx: BaseAudioContext | null = null;

/** A shared 1-second white-noise buffer per context. */
export function getNoise(ctx: BaseAudioContext): AudioBuffer {
  if (noiseBuffer && noiseCtx === ctx) return noiseBuffer;
  const len = Math.floor(ctx.sampleRate);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  noiseBuffer = buf;
  noiseCtx = ctx;
  return buf;
}

function noise(
  ctx: BaseAudioContext,
  dest: AudioNode,
  start: number,
  stop: number,
): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = getNoise(ctx);
  src.loop = true;
  src.connect(dest);
  src.start(start, Math.random() * 0.5);
  src.stop(stop + 0.05);
  return src;
}

// ---------------------------------------------------------------------------
// Instruments
// ---------------------------------------------------------------------------

/** Church-organ-like tone: additive sines (drawbars 1, 2, 3, 4) with slight vibrato. */
const organ: Instrument = (ctx, out, f, t, d, v) => {
  const g = ctx.createGain();
  g.connect(out);
  const end = envelope(g, t, 0.22 * v, 0.02, Math.max(0, d - 0.06), 0.12);
  const vib = ctx.createOscillator();
  const vibGain = ctx.createGain();
  vib.frequency.value = 5.5;
  vibGain.gain.value = f * 0.004;
  vib.connect(vibGain);
  vib.start(t);
  vib.stop(end + 0.05);
  [
    [1, 0.6],
    [2, 0.3],
    [3, 0.18],
    [4, 0.08],
  ].forEach(([mult, amp]) => {
    const pg = ctx.createGain();
    pg.gain.value = amp;
    pg.connect(g);
    const o = osc(ctx, 'sine', f * mult, pg, t, end);
    vibGain.connect(o.frequency);
  });
};

/** Theremin: sine with a gentle swell and wide vibrato. */
const theremin: Instrument = (ctx, out, f, t, d, v) => {
  const g = ctx.createGain();
  g.connect(out);
  const end = envelope(g, t, 0.28 * v, Math.min(0.08, d / 3), Math.max(0, d - 0.12), 0.15);
  const o = osc(ctx, 'sine', f, g, t, end);
  o.frequency.setValueAtTime(f * 0.985, t);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.06);
  const vib = ctx.createOscillator();
  const vibGain = ctx.createGain();
  vib.frequency.value = 6;
  vibGain.gain.value = f * 0.012;
  vib.connect(vibGain).connect(o.frequency);
  vib.start(t);
  vib.stop(end + 0.05);
};

/** Plucked string: saw + triangle through a low-pass filter that closes quickly. */
const pluck: Instrument = (ctx, out, f, t, d, v) => {
  const g = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 2;
  lp.frequency.setValueAtTime(Math.min(9000, f * 8), t);
  lp.frequency.exponentialRampToValueAtTime(Math.max(200, f * 1.2), t + 0.25);
  lp.connect(g);
  g.connect(out);
  const end = envelope(g, t, 0.3 * v, 0.004, 0.02, Math.min(0.9, 0.25 + d * 0.5));
  osc(ctx, 'sawtooth', f, lp, t, end);
  const tri = osc(ctx, 'triangle', f * 2, lp, t, end);
  tri.detune.value = 4;
};

/** Bell / glockenspiel: inharmonic additive partials with exponential decay. */
const bell: Instrument = (ctx, out, f, t, d, v) => {
  const ring = Math.max(0.6, Math.min(1.6, d * 1.5));
  [
    [1, 0.5, 1],
    [2.76, 0.25, 0.6],
    [5.4, 0.12, 0.35],
    [8.93, 0.06, 0.2],
  ].forEach(([mult, amp, decay]) => {
    const g = ctx.createGain();
    g.connect(out);
    const end = envelope(g, t, amp * 0.35 * v, 0.002, 0, ring * decay);
    osc(ctx, 'sine', f * mult, g, t, end);
  });
};

/** Chiptune square lead through a soft low-pass. */
const square: Instrument = (ctx, out, f, t, d, v) => {
  const g = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 3200;
  lp.connect(g);
  g.connect(out);
  const end = envelope(g, t, 0.12 * v, 0.005, Math.max(0, d - 0.04), 0.05);
  osc(ctx, 'square', f, lp, t, end);
};

/** Round bass: triangle plus a quiet sine an octave down. */
const bass: Instrument = (ctx, out, f, t, d, v) => {
  const g = ctx.createGain();
  g.connect(out);
  const end = envelope(g, t, 0.32 * v, 0.01, Math.max(0, d * 0.7), 0.08);
  osc(ctx, 'triangle', f, g, t, end);
  const sub = ctx.createGain();
  sub.gain.value = 0.4;
  sub.connect(g);
  osc(ctx, 'sine', f / 2, sub, t, end);
};

/** Sleigh bells: short high band-passed noise jingle. */
const sleigh: Instrument = (ctx, out, _f, t, _d, v) => {
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 7500;
  bp.Q.value = 1.2;
  const g = ctx.createGain();
  bp.connect(g);
  g.connect(out);
  const end = envelope(g, t, 0.18 * v, 0.002, 0.01, 0.12);
  noise(ctx, bp, t, end);
};

/** Woodblock-like tick: very short band-passed noise. */
const tick: Instrument = (ctx, out, f, t, _d, v) => {
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = f > 0 ? f : 1800;
  bp.Q.value = 6;
  const g = ctx.createGain();
  bp.connect(g);
  g.connect(out);
  const end = envelope(g, t, 0.25 * v, 0.001, 0.005, 0.05);
  noise(ctx, bp, t, end);
};

/** Soft kick: sine with a fast downward pitch sweep. */
const kick: Instrument = (ctx, out, _f, t, _d, v) => {
  const g = ctx.createGain();
  g.connect(out);
  const end = envelope(g, t, 0.45 * v, 0.002, 0.02, 0.18);
  const o = osc(ctx, 'sine', 120, g, t, end);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.15);
};

export const INSTRUMENTS: Record<InstrumentName, Instrument> = {
  organ,
  theremin,
  pluck,
  bell,
  square,
  bass,
  sleigh,
  tick,
  kick,
};

// ---------------------------------------------------------------------------
// Effects helpers used by sound profiles
// ---------------------------------------------------------------------------

/** A pitch glide on one oscillator (for whooshes, zaps and the death sound). */
export function glide(
  ctx: BaseAudioContext,
  out: AudioNode,
  type: OscillatorType,
  from: number,
  to: number,
  t: number,
  duration: number,
  velocity: number,
  vibratoHz = 0,
): void {
  const g = ctx.createGain();
  g.connect(out);
  const end = envelope(g, t, 0.22 * velocity, 0.01, Math.max(0, duration - 0.1), 0.09);
  const o = osc(ctx, type, from, g, t, end);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + duration);
  if (vibratoHz > 0) {
    const vib = ctx.createOscillator();
    const vg = ctx.createGain();
    vib.frequency.value = vibratoHz;
    vg.gain.value = Math.min(from, to) * 0.04;
    vib.connect(vg).connect(o.frequency);
    vib.start(t);
    vib.stop(end + 0.05);
  }
}

/** A band-passed noise sweep (wind / whoosh). */
export function whoosh(
  ctx: BaseAudioContext,
  out: AudioNode,
  fromHz: number,
  toHz: number,
  t: number,
  duration: number,
  velocity: number,
): void {
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.5;
  bp.frequency.setValueAtTime(fromHz, t);
  bp.frequency.exponentialRampToValueAtTime(toHz, t + duration);
  const g = ctx.createGain();
  bp.connect(g);
  g.connect(out);
  const end = envelope(g, t, 0.3 * velocity, duration * 0.3, duration * 0.2, duration * 0.5);
  noise(ctx, bp, t, end);
}
