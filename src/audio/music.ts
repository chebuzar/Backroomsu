/**
 * Generative chiptune/synthwave music made entirely with the Web Audio API — no audio
 * files, so there are no licensing questions and nothing to download.
 */

export type TrackId = 'menu' | 'world1' | 'world2' | 'world3' | 'boss';

interface TrackDef {
  bpm: number;
  /** MIDI note of the key's root. */
  root: number;
  /** Scale intervals (semitones). */
  scale: number[];
  /** Chord roots as scale degrees (0-based), one per bar. */
  progression: number[];
  /** 16-step patterns: 'x' hit, '.' rest. */
  kick: string;
  snare: string;
  hat: string;
  /** Bass rhythm; digits pick chord tones (0 root, 1 third, 2 fifth, 3 octave). */
  bass: string;
  /** Arp pattern of chord tones; '.' rest. */
  arp: string;
  arpWave: OscillatorType;
  bassWave: OscillatorType;
  padWave: OscillatorType;
  arpOctave: number;
  bright: number;
  bell?: boolean;
}

const MINOR = [0, 2, 3, 5, 7, 8, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];

export const TRACKS: Record<TrackId, TrackDef> = {
  menu: {
    bpm: 88,
    root: 57,
    scale: MINOR,
    progression: [0, 5, 2, 6],
    kick: '................',
    snare: '................',
    hat: '....x.......x...',
    bass: '0.......0...2...',
    arp: '0.2.1.3.2.1.0.2.',
    arpWave: 'triangle',
    bassWave: 'sine',
    padWave: 'sawtooth',
    arpOctave: 1,
    bright: 0.35,
    bell: true,
  },
  world1: {
    bpm: 112,
    root: 50,
    scale: DORIAN,
    progression: [0, 3, 4, 2],
    kick: 'x.......x.......',
    snare: '....x.......x...',
    hat: '..x...x...x...xx',
    bass: '0.0.3.0.0.2.0.3.',
    arp: '0120312001203123',
    arpWave: 'square',
    bassWave: 'triangle',
    padWave: 'sawtooth',
    arpOctave: 1,
    bright: 0.5,
  },
  world2: {
    bpm: 100,
    root: 52,
    scale: MINOR,
    progression: [0, 5, 2, 6],
    kick: 'x.........x.....',
    snare: '....x.......x...',
    hat: 'x.x.x.x.x.x.x.x.',
    bass: '0...0...2...1...',
    arp: '0.2.3.2.1.3.2.0.',
    arpWave: 'sine',
    bassWave: 'sine',
    padWave: 'triangle',
    arpOctave: 2,
    bright: 0.45,
    bell: true,
  },
  world3: {
    bpm: 122,
    root: 48,
    scale: MINOR,
    progression: [0, 5, 6, 4],
    kick: 'x...x...x...x...',
    snare: '....x.......x..x',
    hat: '.xx.xx.x.xx.xx.x',
    bass: '0030003000300230',
    arp: '0.1.2.3.2.1.0.3.',
    arpWave: 'sawtooth',
    bassWave: 'sawtooth',
    padWave: 'square',
    arpOctave: 1,
    bright: 0.55,
  },
  boss: {
    bpm: 144,
    root: 54,
    scale: MINOR,
    progression: [0, 5, 6, 4],
    kick: 'x..xx...x..xx...',
    snare: '....x.......x.xx',
    hat: 'xxxxxxxxxxxxxxxx',
    bass: '0303030302020202',
    arp: '0123321001233210',
    arpWave: 'square',
    bassWave: 'sawtooth',
    padWave: 'sawtooth',
    arpOctave: 1,
    bright: 0.7,
  },
};

const midiToHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

/** Schedules notes slightly ahead of time (classic "lookahead" Web Audio scheduler). */
export class MusicPlayer {
  private track: TrackDef | null = null;
  private trackGain: GainNode | null = null;
  private step = 0;
  private nextTime = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly noise: AudioBuffer;
  private readonly delay: DelayNode;
  private readonly delayGain: GainNode;
  current: TrackId | null = null;

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: GainNode,
  ) {
    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // Shared echo for arps (feedback delay).
    this.delay = ctx.createDelay(1);
    this.delayGain = ctx.createGain();
    this.delayGain.gain.value = 0.32;
    this.delay.connect(this.delayGain);
    this.delayGain.connect(this.delay);
    this.delayGain.connect(out);
  }

  play(id: TrackId): void {
    if (this.current === id) return;
    this.current = id;
    const ctx = this.ctx;
    // Fade out the previous track.
    if (this.trackGain) {
      const g = this.trackGain;
      g.gain.cancelScheduledValues(ctx.currentTime);
      g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
      g.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.8);
      setTimeout(() => g.disconnect(), 1000);
    }
    this.track = TRACKS[id];
    this.trackGain = ctx.createGain();
    this.trackGain.gain.setValueAtTime(0, ctx.currentTime);
    this.trackGain.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.2);
    this.trackGain.connect(this.out);
    this.delay.delayTime.value = (60 / this.track.bpm) * 0.75;
    this.step = 0;
    this.nextTime = ctx.currentTime + 0.1;
    if (!this.timer) this.timer = setInterval(() => this.schedule(), 25);
  }

  stop(): void {
    this.current = null;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.trackGain) {
      const g = this.trackGain;
      g.gain.setValueAtTime(g.gain.value, this.ctx.currentTime);
      g.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.5);
      setTimeout(() => g.disconnect(), 700);
      this.trackGain = null;
    }
  }

  private schedule(): void {
    const tr = this.track;
    const out = this.trackGain;
    if (!tr || !out || this.ctx.state !== 'running') return;
    const stepDur = 60 / tr.bpm / 4;
    // Recover gracefully if the scheduler fell behind (tab was throttled).
    if (this.nextTime < this.ctx.currentTime - 0.2) this.nextTime = this.ctx.currentTime + 0.05;
    while (this.nextTime < this.ctx.currentTime + 0.12) {
      this.playStep(tr, out, this.step, this.nextTime, stepDur);
      this.step++;
      this.nextTime += stepDur;
    }
  }

  private chordNotes(tr: TrackDef, degree: number): number[] {
    const sc = tr.scale;
    const note = (d: number) => tr.root + sc[((d % 7) + 7) % 7]! + 12 * Math.floor(d / 7);
    return [note(degree), note(degree + 2), note(degree + 4), note(degree) + 12];
  }

  private playStep(tr: TrackDef, out: GainNode, step: number, time: number, stepDur: number): void {
    const s = step % 16;
    const bar = Math.floor(step / 16);
    const chord = this.chordNotes(tr, tr.progression[bar % tr.progression.length]!);
    const section = Math.floor(bar / 8) % 2; // A/B variation every 8 bars

    if (s === 0) this.pad(chord, time, stepDur * 16, tr, out);
    if (tr.kick[s] === 'x') this.kick(time, out);
    if (tr.snare[s] === 'x' && !(section === 0 && bar % 8 === 0 && s < 8)) this.snare(time, out);
    if (tr.hat[s] === 'x') this.hat(time, out, s % 4 === 0 ? 0.06 : 0.035);
    const b = tr.bass[s];
    if (b && b !== '.')
      this.tone(chord[Number(b)]! - 12, time, stepDur * 1.8, tr.bassWave, 0.16, out, 600 + tr.bright * 600);
    const a = tr.arp[s];
    if (a && a !== '.' && !(section === 1 && s % 4 === 3)) {
      const n = chord[Number(a)]! + 12 * tr.arpOctave + (section === 1 && bar % 2 ? 12 : 0);
      if (tr.bell) this.bell(n, time, out);
      else this.tone(n, time, stepDur * 0.9, tr.arpWave, 0.05, out, 1800 + tr.bright * 2500, true);
    }
  }

  private env(g: GainNode, time: number, peak: number, attack: number, dur: number): void {
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(peak, time + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
  }

  private tone(
    midi: number,
    time: number,
    dur: number,
    wave: OscillatorType,
    vol: number,
    out: GainNode,
    cutoff: number,
    echo = false,
  ): void {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.value = midiToHz(midi);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = ctx.createGain();
    this.env(g, time, vol, 0.008, dur);
    osc.connect(f).connect(g).connect(out);
    if (echo) g.connect(this.delay);
    osc.start(time);
    osc.stop(time + dur + 0.05);
  }

  private bell(midi: number, time: number, out: GainNode): void {
    const ctx = this.ctx;
    for (const [mul, vol] of [
      [1, 0.05],
      [2.01, 0.018],
      [3.98, 0.01],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = midiToHz(midi) * mul;
      const g = ctx.createGain();
      this.env(g, time, vol, 0.004, 0.9);
      osc.connect(g).connect(out);
      g.connect(this.delay);
      osc.start(time);
      osc.stop(time + 1);
    }
  }

  private pad(chord: number[], time: number, dur: number, tr: TrackDef, out: GainNode): void {
    const ctx = this.ctx;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(400 + tr.bright * 500, time);
    f.frequency.linearRampToValueAtTime(900 + tr.bright * 900, time + dur * 0.5);
    f.frequency.linearRampToValueAtTime(400 + tr.bright * 500, time + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.045, time + 0.4);
    g.gain.setValueAtTime(0.045, time + dur - 0.3);
    g.gain.linearRampToValueAtTime(0.0001, time + dur);
    f.connect(g).connect(out);
    for (const n of chord.slice(0, 3)) {
      for (const det of [-7, 7]) {
        const osc = ctx.createOscillator();
        osc.type = tr.padWave;
        osc.frequency.value = midiToHz(n);
        osc.detune.value = det;
        osc.connect(f);
        osc.start(time);
        osc.stop(time + dur + 0.05);
      }
    }
  }

  private kick(time: number, out: GainNode): void {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(150, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.12);
    const g = ctx.createGain();
    this.env(g, time, 0.45, 0.002, 0.28);
    osc.connect(g).connect(out);
    osc.start(time);
    osc.stop(time + 0.3);
  }

  private noiseHit(
    time: number,
    out: GainNode,
    vol: number,
    dur: number,
    type: BiquadFilterType,
    freq: number,
  ): void {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    this.env(g, time, vol, 0.002, dur);
    src.connect(f).connect(g).connect(out);
    src.start(time, Math.random() * 0.5);
    src.stop(time + dur + 0.02);
  }

  private snare(time: number, out: GainNode): void {
    this.noiseHit(time, out, 0.16, 0.18, 'bandpass', 1800);
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, time);
    osc.frequency.exponentialRampToValueAtTime(120, time + 0.08);
    const g = this.ctx.createGain();
    this.env(g, time, 0.1, 0.002, 0.1);
    osc.connect(g).connect(out);
    osc.start(time);
    osc.stop(time + 0.12);
  }

  private hat(time: number, out: GainNode, vol: number): void {
    this.noiseHit(time, out, vol, 0.05, 'highpass', 7000);
  }

  dispose(): void {
    this.stop();
    this.delay.disconnect();
    this.delayGain.disconnect();
  }
}
