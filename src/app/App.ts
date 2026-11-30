import type { GameRenderer } from '../render/GameRenderer';
import { Library } from '../render/library';
import { Particles } from '../render/particles';
import { MenuScene } from '../render/MenuScene';
import { LevelView } from '../render/LevelView';
import { CameraRig } from '../render/CameraRig';
import { InputManager, type InputFrame } from '../input/Input';
import { AudioEngine, type SfxId } from '../audio/AudioEngine';
import type { TrackId } from '../audio/music';
import { UI } from '../ui/UI';
import type { SaveStore } from '../save/save';
import { getSkin } from '../shop/skins';
import { LEVELS, levelIndex, type LevelMeta } from '../levels/index';
import { LevelSim } from '../sim/LevelSim';
import { initPhysics } from '../sim/physics';
import { SIM_DT } from '../sim/constants';
import { FixedStepper } from '../core/fixedLoop';
import { emptyInput, type MotorInput } from '../sim/motor';
import { applyRun } from '../sim/scoring';
import { AutoQuality, PRESETS, initialAutoLevel, type QualityLevel } from '../quality/quality';
import { detectLanguage, setLanguage, t } from '../i18n/i18n';
import type { SimEvent } from '../sim/simTypes';
import { Autopilot } from '../sim/bot';
import { Vector3 } from 'three/webgpu';
import { PerfRecorder } from '../debug/perf';

type State = 'menu' | 'loading' | 'playing' | 'paused' | 'victory';

const SFX_FOR: Partial<Record<SimEvent['type'], SfxId>> = {
  jump: 'jump',
  doubleJump: 'doubleJump',
  dash: 'dash',
  land: 'land',
  crystal: 'crystal',
  core: 'core',
  checkpoint: 'checkpoint',
  hurt: 'hurt',
  death: 'death',
  respawn: 'respawn',
  stomp: 'stomp',
  shoot: 'shoot',
  explode: 'explode',
  bounce: 'bounce',
  crumble: 'crumble',
  slam: 'slam',
  bossHit: 'bossHit',
  bossDefeated: 'bossDefeated',
  goalOpen: 'portal',
  finish: 'finish',
};

/** Glues rendering, simulation, input, audio, UI and persistence together. */
export class App {
  private state: State = 'menu';
  private readonly lib = new Library();
  private readonly particles = new Particles(700);
  private readonly menuScene: MenuScene;
  private readonly rig: CameraRig;
  private readonly input: InputManager;
  readonly audio = new AudioEngine();
  private readonly ui: UI;
  private readonly stepper = new FixedStepper(SIM_DT, 8);
  private readonly quality: AutoQuality;
  private sim: LevelSim | null = null;
  private view: LevelView | null = null;
  private meta: LevelMeta | null = null;
  private savedCores: boolean[] = [];
  private pendingJump = false;
  private pendingDash = false;
  private lastTime = 0;
  private finishTimer = 0;
  private shake = 0;
  private fpsSmooth = 60;
  private hintTimer = 0;
  private readonly fade: HTMLElement;
  private wakeLock: { release(): Promise<void> } | null = null;
  autopilot: Autopilot | null = null;
  private installPrompt: { prompt(): Promise<void> } | null = null;
  /** Count of frames rendered (exposed for e2e smoke tests). */
  frames = 0;
  private menuView: 'menu' | 'shop' | 'map' = 'menu';
  /** Frame-time recorder (read by performance tests through the test API). */
  readonly perf = new PerfRecorder();
  private readonly lastHero = new Vector3();
  /** Debug A/B switches (?nointerp, ?noprewarm) used to prove the P0 fixes with numbers. */
  private readonly flags = new URLSearchParams(location.search);

  constructor(
    private readonly renderer: GameRenderer,
    private readonly save: SaveStore,
    uiRoot: HTMLElement,
  ) {
    const s = save.data.settings;
    setLanguage(s.lang === 'auto' ? detectLanguage(navigator.languages ?? [navigator.language]) : s.lang);

    const coarse = matchMedia('(pointer: coarse)').matches;
    const autoLevel = initialAutoLevel({ coarsePointer: coarse, cores: navigator.hardwareConcurrency ?? 4 });
    this.quality = new AutoQuality(s.quality === 'auto' ? autoLevel : s.quality);
    this.quality.enabled = s.quality === 'auto';
    this.renderer.applyQuality(PRESETS[this.quality.level], this.quality.resolutionScale);
    this.particles.density = PRESETS[this.quality.level].particles;

    this.rig = new CameraRig(renderer.camera);
    this.renderer.scene.add(this.particles.mesh);
    this.menuScene = new MenuScene(this.lib, getSkin(save.data.selectedSkin));
    this.menuScene.attach(renderer.scene);

    this.input = new InputManager(renderer.canvas, uiRoot);
    this.input.look = { sensitivity: s.sensitivity, invertX: s.invertX, invertY: s.invertY };
    this.input.onDeviceChange = () => this.updateTouchVisibility();
    this.input.onMenuNav = (a) => this.ui.navigate(a);

    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    this.ui = new UI(uiRoot, save, this.audio, {
      startLevel: (id) => void this.startLevel(id),
      resume: () => this.resume(),
      restart: () => this.meta && void this.startLevel(this.meta.id),
      quitToMap: () => this.quitToMap(),
      previewSkin: (id) => {
        const skin = getSkin(id);
        this.menuScene.setSkin(skin);
        this.view?.setSkin(skin);
      },
      settingsChanged: () => this.applySettings(),
      resetProgress: () => {
        save.reset();
        this.menuScene.setSkin(getSkin(save.data.selectedSkin));
      },
      setMenuView: (v) => {
        this.menuView = v;
        this.menuScene.setView(v);
      },
      get install() {
        return self.installPrompt ? () => void self.installPrompt?.prompt() : null;
      },
      rendererName: () => this.renderer.backendName,
      device: () => this.input.device,
    });
    this.ui.hud.pauseBtn.addEventListener('click', () => this.pause());
    this.audio.setVolumes(s.music, s.sfx);

    this.fade = document.createElement('div');
    this.fade.className = 'fade';
    document.body.appendChild(this.fade);

    // PWA install prompt (Chromium). iPad uses "Add to Home Screen" instead.
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.installPrompt = e as unknown as { prompt(): Promise<void> };
    });

    document.addEventListener('visibilitychange', () => {
      const hidden = document.visibilityState === 'hidden';
      this.audio.setHidden(hidden);
      if (hidden && this.state === 'playing') this.pause();
      this.lastTime = performance.now();
    });
    // Leaving pointer lock (Esc on desktop) pauses the game, like most PC games.
    let wasLocked = false;
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.renderer.canvas;
      if (wasLocked && !locked && this.state === 'playing') this.pause();
      wasLocked = locked;
    });
    window.addEventListener('resize', () => this.resize());
    window.visualViewport?.addEventListener('resize', () => this.resize());
    // Unlock audio on the first gesture (Safari requirement); retried on later gestures if needed.
    const unlock = () => {
      this.audio.unlock();
      if (this.audio.isUnlocked) {
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('touchend', unlock);
        window.removeEventListener('keydown', unlock);
      }
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('touchend', unlock);
    window.addEventListener('keydown', unlock);
    // Block pinch-zoom / double-tap zoom gestures on iOS.
    for (const ev of ['gesturestart', 'gesturechange', 'gestureend'])
      document.addEventListener(ev, (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault());
    document.addEventListener('contextmenu', (e) => e.preventDefault());

    this.resize();
    this.updateTouchVisibility();
  }

  start(): void {
    this.audio.playMusic('menu');
    this.ui.showMenu();
    this.lastTime = performance.now();
    void this.renderer.renderer.setAnimationLoop((time) => this.frame(time));
  }

  private resize(): void {
    const w = window.innerWidth;
    const hgt = window.innerHeight;
    this.renderer.resize(w, hgt);
  }

  private updateTouchVisibility(): void {
    this.input.touch.setVisible(this.state === 'playing' && this.input.device === 'touch');
  }

  get installAvailable(): boolean {
    return !!this.installPrompt;
  }

  private applySettings(): void {
    const s = this.save.data.settings;
    setLanguage(s.lang === 'auto' ? detectLanguage(navigator.languages ?? [navigator.language]) : s.lang);
    this.audio.setVolumes(s.music, s.sfx);
    this.input.look = { sensitivity: s.sensitivity, invertX: s.invertX, invertY: s.invertY };
    this.quality.enabled = s.quality === 'auto';
    if (s.quality !== 'auto') this.setQuality(s.quality, 1);
    else {
      this.quality.reset();
      this.setQuality(this.quality.level, this.quality.resolutionScale);
    }
    if (!s.showFps) this.ui.hud.setFps(null);
  }

  private setQuality(level: QualityLevel, scale: number): void {
    const preset = PRESETS[level];
    this.renderer.applyQuality(preset, scale);
    this.particles.density = preset.particles;
    this.view?.setShadows(preset.shadows);
  }

  // ---------------------------------------------------------------------------
  async startLevel(id: string): Promise<void> {
    const meta = LEVELS[levelIndex(id)];
    if (!meta || this.state === 'loading') return;
    this.state = 'loading';
    this.ui.hide();
    this.input.reset();
    this.fade.classList.add('on');
    await new Promise((r) => setTimeout(r, 300));
    this.unloadLevel();
    this.ui.hud.setVisible(false);

    try {
      const [def] = await Promise.all([meta.load(), initPhysics()]);
      this.meta = meta;
      this.sim = new LevelSim(def);
      const progress = this.save.progress(id);
      this.savedCores = [...progress.cores];
      const preset = PRESETS[this.quality.level];
      this.view = new LevelView(
        def,
        this.sim,
        this.lib,
        getSkin(this.save.data.selectedSkin),
        this.particles,
        this.savedCores,
        {
          shadows: preset.shadows,
          dust: preset.dust,
        },
      );
      this.menuScene.root.visible = false;
      this.view.attach(this.renderer.scene);
      this.rig.snap(def.spawn, def.spawnYaw);
      if (!this.flags.has('noprewarm')) await this.prewarm(this.view);
      this.particles.clear();
      this.stepper.reset();
      this.finishTimer = 0;
      this.hintTimer = 0;
      this.autopilot?.reset();
      const track: TrackId = meta.boss ? 'boss' : (`world${meta.world}` as TrackId);
      this.audio.playMusic(track);
      this.state = 'playing';
      this.input.playing = true;
      this.ui.hud.setVisible(true);
      this.ui.hud.setBoss(null, 0);
      this.ui.hud.toast(t(`level.${meta.id}`));
      this.updateTouchVisibility();
      void this.requestWakeLock();
    } catch (err) {
      console.error(err);
      this.state = 'menu';
      this.ui.showMap();
    } finally {
      this.lastTime = performance.now();
      setTimeout(() => this.fade.classList.remove('on'), 50);
    }
  }

  /** Compiles every shader / pipeline the level can need while the fade covers the screen. */
  private async prewarm(view: LevelView): Promise<void> {
    const group = view.buildPrewarm();
    const cam = this.renderer.camera;
    group.position.copy(cam.position).add(cam.getWorldDirection(new Vector3()).multiplyScalar(2));
    this.renderer.scene.add(group);
    try {
      await this.renderer.renderer.compileAsync(this.renderer.scene, cam);
      // One real frame also builds the post-processing pipeline for this scene.
      this.renderer.render();
    } catch (err) {
      console.warn('Shader prewarm failed', err);
    } finally {
      group.removeFromParent();
    }
  }

  private unloadLevel(): void {
    if (this.view) {
      this.view.dispose(this.renderer.scene);
      this.view = null;
    }
    if (this.sim) {
      this.sim.dispose();
      this.sim = null;
    }
    this.particles.clear();
  }

  pause(): void {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input.playing = false;
    this.input.releasePointer();
    this.input.reset();
    this.updateTouchVisibility();
    this.ui.showPause();
  }

  resume(): void {
    if (this.state !== 'paused') return;
    this.ui.hide();
    this.state = 'playing';
    this.input.playing = true;
    this.input.reset();
    this.lastTime = performance.now();
    this.updateTouchVisibility();
  }

  quitToMap(): void {
    this.fade.classList.add('on');
    setTimeout(() => {
      const id = this.meta?.id;
      this.unloadLevel();
      this.meta = null;
      this.state = 'menu';
      this.input.playing = false;
      this.input.releasePointer();
      this.ui.hud.setVisible(false);
      this.updateTouchVisibility();
      this.menuScene.root.visible = true;
      this.audio.playMusic('menu');
      this.ui.showMap(id);
      void this.wakeLock?.release().catch(() => undefined);
      this.wakeLock = null;
      this.fade.classList.remove('on');
    }, 300);
  }

  private async requestWakeLock(): Promise<void> {
    try {
      const wl = (
        navigator as unknown as { wakeLock?: { request(t: string): Promise<{ release(): Promise<void> }> } }
      ).wakeLock;
      if (wl && !this.wakeLock) this.wakeLock = await wl.request('screen');
    } catch {
      /* not supported */
    }
  }

  private finishLevel(): void {
    const sim = this.sim!;
    const meta = this.meta!;
    this.state = 'victory';
    this.input.playing = false;
    this.input.releasePointer();
    this.updateTouchVisibility();
    this.ui.hud.setVisible(false);
    const prev = this.save.data.levels[meta.id];
    const outcome = applyRun(prev, {
      time: sim.playTime,
      crystals: sim.crystalCount,
      cores: [...sim.cores],
      parTime: meta.par,
    });
    this.save.data.levels[meta.id] = outcome.progress;
    this.save.data.crystals += outcome.earned;
    this.save.save();
    this.ui.showVictory({
      levelId: meta.id,
      outcome,
      time: sim.playTime,
      crystals: sim.crystalCount,
      crystalTotal: sim.def.crystals.length,
      cores: [...sim.cores],
    });
  }

  // ---------------------------------------------------------------------------
  private frame(now: number): void {
    const cpuStart = performance.now();
    const rawDt = now - this.lastTime;
    const dt = Math.min(0.1, Math.max(0, rawDt / 1000));
    this.lastTime = now;
    this.frames++;
    const input = this.input.poll(dt);

    const state = this.state;
    if (state === 'playing' && this.sim && this.view) {
      if (input.pausePressed) this.pause();
      else this.updateGame(dt, input);
    } else if (state === 'menu') {
      this.menuScene.update(dt, this.renderer.camera);
    } else if ((state === 'paused' || state === 'victory') && this.view) {
      this.view.update(0, this.renderer.camera.position);
      // Esc / Start toggles back – but only from the pause menu itself (not its settings page).
      if (state === 'paused' && input.pausePressed && this.ui.screenId === 'pause') this.resume();
    }

    this.particles.update(this.state === 'paused' ? 0 : dt);
    this.renderer.render();

    if (this.state === 'playing' && this.view) {
      const r = this.view.robot.root.position;
      const step = this.lastHero.distanceTo(r);
      this.lastHero.copy(r);
      this.perf.push(rawDt, performance.now() - cpuStart, step);
    }

    // Adaptive quality & FPS counter.
    if (dt > 0) this.fpsSmooth += (1 / dt - this.fpsSmooth) * 0.05;
    if (this.state === 'playing' && this.quality.frame(dt))
      this.setQuality(this.quality.level, this.quality.resolutionScale);
    this.ui.hud.setFps(this.save.data.settings.showFps && this.state === 'playing' ? this.fpsSmooth : null);
  }

  private cameraRelative(input: InputFrame): MotorInput {
    const b = this.rig.basis;
    const mx = b.fx * input.moveY + b.rx * input.moveX;
    const mz = b.fz * input.moveY + b.rz * input.moveX;
    return { moveX: mx, moveZ: mz, jumpPressed: false, jumpHeld: input.jumpHeld, dashPressed: false };
  }

  private updateGame(dt: number, input: InputFrame): void {
    const sim = this.sim!;
    const view = this.view!;
    this.pendingJump ||= input.jumpPressed;
    this.pendingDash ||= input.dashPressed;

    const steps = this.stepper.advance(dt);
    for (let i = 0; i < steps; i++) {
      let mi: MotorInput;
      if (this.autopilot?.enabled) mi = this.autopilot.next(sim);
      else {
        mi = this.cameraRelative(input);
        mi.jumpPressed = this.pendingJump;
        mi.dashPressed = this.pendingDash;
        this.pendingJump = this.pendingDash = false;
      }
      sim.step(mi);
    }
    if (steps === 0 && this.autopilot?.enabled) sim.step(emptyInput());

    for (const e of sim.drainEvents()) this.onSimEvent(e);

    const boss = sim.boss;
    const camTarget = {
      pos: this.interpPlayer(sim),
      vel: sim.motor.vel,
      grounded: sim.motor.grounded,
      wide: !!boss && boss.active,
      focus: boss && boss.active ? { x: boss.pos.x, z: boss.pos.z } : null,
    };
    this.rig.update(dt, camTarget, { yaw: input.lookYaw, pitch: input.lookPitch }, (o, d, r, m) =>
      sim.physics.sphereCast(o, d, r, m),
    );
    if (this.shake > 0) {
      const c = this.renderer.camera;
      c.position.x += (Math.random() - 0.5) * this.shake;
      c.position.y += (Math.random() - 0.5) * this.shake;
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    view.update(dt, this.renderer.camera.position, this.flags.has('nointerp') ? 1 : this.stepper.alpha);

    // HUD.
    const hud = this.ui.hud;
    hud.update({
      crystals: sim.crystalCount,
      crystalTotal: sim.def.crystals.length,
      cores: sim.cores,
      savedCores: this.savedCores,
      hp: sim.player.hp,
      time: sim.playTime,
    });
    if (boss && boss.mode !== 'intro' && (boss.mode !== 'dead' || boss.modeTimer < 2))
      hud.setBoss(`boss.${boss.def.type}`, boss.hp / boss.maxHp);
    else hud.setBoss(null, 0);
    this.updateHint(dt);

    if (sim.finished) {
      this.finishTimer += dt;
      if (this.finishTimer > 1.1) this.finishLevel();
    }
  }

  private readonly heroInterp = { x: 0, y: 0, z: 0 };

  /** Hero position interpolated between the last two simulation steps. */
  private interpPlayer(sim: LevelSim): { x: number; y: number; z: number } {
    const a = this.flags.has('nointerp') ? 1 : this.stepper.alpha;
    const { prev, pos } = sim.player;
    this.heroInterp.x = prev.x + (pos.x - prev.x) * a;
    this.heroInterp.y = prev.y + (pos.y - prev.y) * a;
    this.heroInterp.z = prev.z + (pos.z - prev.z) * a;
    return this.heroInterp;
  }

  private updateHint(dt: number): void {
    const sim = this.sim!;
    const boss = sim.boss;
    if (boss?.exposed) {
      this.ui.hud.setHint('hud.bossWeak');
      return;
    }
    this.hintTimer += dt;
    const key = sim.activeHint;
    if (key && this.hintTimer < 9) {
      const d = this.input.device;
      const k = (n: string) => t(`key.${d}.${n}`);
      this.ui.hud.setHint(`hint.${key}`, {
        move: k('move'),
        camera: k('camera'),
        jump: k('jump'),
        dash: k('dash'),
      });
    } else this.ui.hud.setHint(null);
  }

  private onSimEvent(e: SimEvent): void {
    this.view?.handleEvent(e);
    const sfx = SFX_FOR[e.type];
    if (sfx) this.audio.play(sfx);
    switch (e.type) {
      case 'hint':
        this.hintTimer = 0;
        break;
      case 'hurt':
        this.ui.hud.hurt();
        this.shake = Math.max(this.shake, 0.25);
        break;
      case 'death':
        this.ui.hud.hurt();
        this.shake = 0.4;
        break;
      case 'slam':
        this.shake = Math.max(this.shake, 0.35);
        break;
      case 'bossDefeated':
        this.shake = 0.8;
        break;
      case 'core':
        this.ui.hud.toast(t('hud.coreFound'));
        break;
      case 'checkpoint':
        this.ui.hud.toast(t('hud.checkpoint'));
        break;
      case 'goalOpen':
        this.ui.hud.toast(t('hud.portalOpen'));
        break;
      default:
        break;
    }
  }

  // --- Test hooks -----------------------------------------------------------------
  debugState(): Record<string, unknown> {
    const sim = this.sim;
    return {
      state: this.state,
      level: this.meta?.id ?? null,
      frames: this.frames,
      renderer: this.renderer.backendName,
      quality: this.quality.level,
      menuView: this.menuView,
      player: sim ? { ...sim.player.pos, hp: sim.player.hp, dead: sim.player.dead } : null,
      finished: sim?.finished ?? false,
      crystals: sim?.crystalCount ?? 0,
      draw: this.renderer.info,
    };
  }

  enableAutopilot(on: boolean): void {
    this.autopilot ??= new Autopilot();
    this.autopilot.enabled = on;
  }

  get camPos(): Vector3 {
    return this.renderer.camera.position;
  }
}
