import { MusicPlayer, type TrackId } from './music';

export type SfxId =
  | 'jump'
  | 'doubleJump'
  | 'dash'
  | 'land'
  | 'crystal'
  | 'core'
  | 'checkpoint'
  | 'hurt'
  | 'death'
  | 'respawn'
  | 'stomp'
  | 'shoot'
  | 'explode'
  | 'bounce'
  | 'crumble'
  | 'slam'
  | 'bossHit'
  | 'bossDefeated'
  | 'portal'
  | 'finish'
  | 'click'
  | 'buy'
  | 'error'
  | 'star';

/**
 * Web Audio engine with separate music / effects buses. The context is only resumed
 * after a user gesture (required by Safari on iPad), and suspended while the tab is hidden.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private music: MusicPlayer | null = null;
  private noise: AudioBuffer | null = null;
  private musicVol = 0.6;
  private sfxVol = 0.8;
  private wanted: TrackId | null = null;
  private unlocked = false;
  private hidden = false;
  private voices = 0;
  private lastPlayed = new Map<SfxId, number>();

  get isUnlocked(): boolean {
    return this.unlocked;
  }

  /** Must be called from a user gesture handler (touchend / pointerdown / keydown). */
  unlock(): void {
    if (this.unlocked && this.ctx?.state === 'running') return;
    try {
      if (!this.ctx) {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor({ latencyHint: 'interactive' });
        this.master = this.ctx.createGain();
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.ratio.value = 4;
        this.master.connect(comp).connect(this.ctx.destination);
        this.musicBus = this.ctx.createGain();
        this.sfxBus = this.ctx.createGain();
        this.musicBus.connect(this.master);
        this.sfxBus.connect(this.master);
        this.applyVolumes();
        this.music = new MusicPlayer(this.ctx, this.musicBus);
        const len = Math.floor(this.ctx.sampleRate * 0.6);
        this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      // iOS needs a sound started inside the gesture to fully unlock output.
      const buf = this.ctx.createBuffer(1, 1, 22050);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.ctx.destination);
      src.start(0);
      void this.ctx.resume().then(() => {
        this.unlocked = true;
        if (this.wanted && !this.hidden) this.music?.play(this.wanted);
      });
    } catch {
      /* audio unavailable: the game stays silent */
    }
  }

  setVolumes(music: number, sfx: number): void {
    this.musicVol = music;
    this.sfxVol = sfx;
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.musicBus || !this.sfxBus) return;
    const t = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(this.musicVol * this.musicVol * 0.9, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(this.sfxVol * this.sfxVol, t, 0.05);
  }

  playMusic(id: TrackId): void {
    this.wanted = id;
    if (this.unlocked && !this.hidden) this.music?.play(id);
  }

  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (!this.ctx) return;
    if (hidden) void this.ctx.suspend();
    else if (this.unlocked) {
      void this.ctx.resume();
      if (this.wanted) this.music?.play(this.wanted);
    }
  }

  // --- Synthesised sound effects ----------------------------------------------
  play(id: SfxId, intensity = 1): void {
    const ctx = this.ctx;
    const out = this.sfxBus;
    if (!ctx || !out || ctx.state !== 'running' || this.sfxVol <= 0) return;
    const now = ctx.currentTime;
    // Rate-limit identical sounds and cap polyphony to keep mobile CPUs happy.
    const last = this.lastPlayed.get(id) ?? -1;
    if (now - last < 0.035 || this.voices > 24) return;
    this.lastPlayed.set(id, now);
    const v = intensity;
    switch (id) {
      case 'jump':
        this.sweep('square', 280, 620, 0.12, 0.07 * v, out);
        break;
      case 'doubleJump':
        this.sweep('square', 420, 980, 0.14, 0.06 * v, out);
        this.sweep('triangle', 840, 1500, 0.12, 0.04 * v, out, 0.03);
        break;
      case 'dash':
        this.noiseSweep(3000, 600, 0.22, 0.2 * v, out, 'bandpass');
        this.sweep('sawtooth', 220, 110, 0.18, 0.04 * v, out);
        break;
      case 'land':
        this.sweep('sine', 160, 60, 0.1, 0.18 * v, out);
        this.noiseSweep(800, 200, 0.08, 0.06 * v, out, 'lowpass');
        break;
      case 'crystal':
        this.blip(1568, 0.09, 0.06, out);
        this.blip(2093, 0.12, 0.05, out, 0.06);
        break;
      case 'core':
        [523, 659, 784, 1047, 1319].forEach((f, i) => this.blip(f, 0.25, 0.07, out, i * 0.07));
        break;
      case 'checkpoint':
        [392, 494, 587, 784].forEach((f, i) => this.blip(f, 0.2, 0.06, out, i * 0.06, 'triangle'));
        break;
      case 'hurt':
        this.sweep('sawtooth', 520, 140, 0.25, 0.1, out);
        break;
      case 'death':
        this.sweep('sawtooth', 440, 55, 0.5, 0.12, out);
        this.noiseSweep(2000, 100, 0.5, 0.12, out, 'lowpass');
        break;
      case 'respawn':
        this.sweep('triangle', 300, 900, 0.25, 0.06, out);
        break;
      case 'stomp':
        this.sweep('square', 200, 60, 0.12, 0.12, out);
        this.blip(880, 0.08, 0.05, out, 0.03);
        break;
      case 'shoot':
        this.sweep('square', 1400, 300, 0.14, 0.035, out);
        break;
      case 'explode':
        this.noiseSweep(1500, 80, 0.35, 0.16 * v, out, 'lowpass');
        break;
      case 'bounce':
        this.sweep('sine', 200, 900, 0.3, 0.14, out);
        break;
      case 'crumble':
        this.noiseSweep(900, 300, 0.4, 0.08, out, 'bandpass');
        break;
      case 'slam':
        this.sweep('sine', 120, 35, 0.4, 0.35, out);
        this.noiseSweep(600, 60, 0.4, 0.2, out, 'lowpass');
        break;
      case 'bossHit':
        this.sweep('square', 900, 200, 0.25, 0.12, out);
        this.blip(1200, 0.3, 0.06, out, 0, 'triangle');
        this.noiseSweep(4000, 500, 0.2, 0.1, out, 'highpass');
        break;
      case 'bossDefeated':
        this.noiseSweep(3000, 50, 1.4, 0.25, out, 'lowpass');
        [392, 523, 659, 784, 1047].forEach((f, i) =>
          this.blip(f, 0.4, 0.06, out, 0.4 + i * 0.12, 'triangle'),
        );
        break;
      case 'portal':
        [659, 831, 988, 1319].forEach((f, i) => this.blip(f, 0.5, 0.04, out, i * 0.09, 'sine'));
        break;
      case 'finish':
        [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) =>
          this.blip(f, 0.25, 0.07, out, i * 0.1, 'square'),
        );
        break;
      case 'star':
        this.blip(1319 * v, 0.3, 0.07, out, 0, 'triangle');
        this.blip(1760 * v, 0.3, 0.05, out, 0.05, 'sine');
        break;
      case 'click':
        this.blip(1200, 0.04, 0.05, out, 0, 'square');
        break;
      case 'buy':
        [784, 988, 1319].forEach((f, i) => this.blip(f, 0.18, 0.06, out, i * 0.07, 'triangle'));
        break;
      case 'error':
        this.blip(180, 0.15, 0.08, out, 0, 'square');
        this.blip(140, 0.18, 0.08, out, 0.1, 'square');
        break;
    }
  }

  private voice(dur: number): void {
    this.voices++;
    setTimeout(() => this.voices--, dur * 1000 + 50);
  }

  private sweep(
    type: OscillatorType,
    f0: number,
    f1: number,
    dur: number,
    vol: number,
    out: AudioNode,
    delay = 0,
  ): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.02);
    this.voice(dur + delay);
  }

  private blip(
    f: number,
    dur: number,
    vol: number,
    out: AudioNode,
    delay = 0,
    type: OscillatorType = 'sine',
  ): void {
    this.sweep(type, f, f * 0.995, dur, vol, out, delay);
  }

  private noiseSweep(
    f0: number,
    f1: number,
    dur: number,
    vol: number,
    out: AudioNode,
    type: BiquadFilterType,
  ): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t);
    src.stop(t + dur + 0.02);
    this.voice(dur);
  }
}
