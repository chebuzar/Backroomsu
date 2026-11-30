import { TouchControls } from './TouchControls';

export type Device = 'keyboard' | 'touch' | 'gamepad';

/** Input gathered for one rendered frame. */
export interface InputFrame {
  /** Stick-style movement: x = right, y = forward. Length ≤ 1. */
  moveX: number;
  moveY: number;
  jumpPressed: boolean;
  jumpHeld: boolean;
  dashPressed: boolean;
  /** Camera rotation for this frame in radians (sensitivity and inversion applied). */
  lookYaw: number;
  lookPitch: number;
  pausePressed: boolean;
}

export interface LookSettings {
  sensitivity: number;
  invertX: boolean;
  invertY: boolean;
}

const KEYMAP = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space'],
  dash: ['ShiftLeft', 'ShiftRight', 'KeyK'],
  pause: ['Escape', 'KeyP'],
  camLeft: ['KeyQ'],
  camRight: ['KeyE'],
};

const DEADZONE = 0.18;
const applyDeadzone = (x: number, y: number): [number, number] => {
  const l = Math.hypot(x, y);
  if (l < DEADZONE) return [0, 0];
  const k = Math.min(1, (l - DEADZONE) / (1 - DEADZONE)) / l;
  return [x * k, y * k];
};

/**
 * Merges keyboard + mouse, touch and gamepad into one action stream and remembers
 * which device was used last (so on-screen touch controls show/hide automatically).
 */
export class InputManager {
  device: Device;
  readonly touch: TouchControls;
  private readonly keys = new Set<string>();
  private readonly pressedThisFrame = new Set<string>();
  private mouseDX = 0;
  private mouseDY = 0;
  private dragging = false;
  private gpPrev: boolean[] = [];
  private gpLastSeen = false;
  /** Playing state: enables pointer lock and suppresses page gestures. */
  playing = false;
  look: LookSettings = { sensitivity: 1, invertX: false, invertY: false };
  onDeviceChange: ((d: Device) => void) | null = null;
  /** Fires for gamepad menu navigation (only when not playing). */
  onMenuNav: ((action: 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back') => void) | null = null;
  private navCooldown = 0;
  private readonly unsubs: (() => void)[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    touchRoot: HTMLElement,
  ) {
    const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
    this.device = coarse ? 'touch' : 'keyboard';
    this.touch = new TouchControls(touchRoot);
    this.touch.onUse = () => this.setDevice('touch');

    const on = <K extends keyof WindowEventMap>(
      t: K,
      fn: (e: WindowEventMap[K]) => void,
      opts?: AddEventListenerOptions,
    ) => {
      window.addEventListener(t, fn as EventListener, opts);
      this.unsubs.push(() => window.removeEventListener(t, fn as EventListener, opts));
    };
    on('keydown', (e) => {
      if (e.repeat) return;
      if (this.playing && (e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault();
      this.keys.add(e.code);
      this.pressedThisFrame.add(e.code);
      this.setDevice('keyboard');
    });
    on('keyup', (e) => this.keys.delete(e.code));
    on('blur', () => this.keys.clear());
    on('mousemove', (e) => {
      if (document.pointerLockElement === this.canvas || this.dragging) {
        this.mouseDX += e.movementX;
        this.mouseDY += e.movementY;
      }
    });
    on('mouseup', () => (this.dragging = false));
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      this.setDevice('keyboard');
      if (!this.playing) return;
      this.dragging = true;
      if (document.pointerLockElement !== this.canvas && this.canvas.requestPointerLock) {
        try {
          const r = this.canvas.requestPointerLock() as unknown;
          if (r instanceof Promise) r.catch(() => undefined);
        } catch {
          /* pointer lock not available: drag-to-look still works */
        }
      }
    };
    this.canvas.addEventListener('pointerdown', down);
    this.unsubs.push(() => this.canvas.removeEventListener('pointerdown', down));
  }

  private setDevice(d: Device): void {
    if (this.device === d) return;
    this.device = d;
    this.onDeviceChange?.(d);
  }

  private anyKey(codes: string[]): boolean {
    return codes.some((c) => this.keys.has(c));
  }

  private anyPressed(codes: string[]): boolean {
    return codes.some((c) => this.pressedThisFrame.has(c));
  }

  releasePointer(): void {
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.dragging = false;
  }

  /** Builds the frame snapshot and clears per-frame edges. */
  poll(dt: number): InputFrame {
    const k = KEYMAP;
    let mx = (this.anyKey(k.right) ? 1 : 0) - (this.anyKey(k.left) ? 1 : 0);
    let my = (this.anyKey(k.up) ? 1 : 0) - (this.anyKey(k.down) ? 1 : 0);
    const kl = Math.hypot(mx, my);
    if (kl > 1) {
      mx /= kl;
      my /= kl;
    }
    let jumpPressed = this.anyPressed(k.jump);
    let jumpHeld = this.anyKey(k.jump);
    let dashPressed = this.anyPressed(k.dash);
    let pausePressed = this.anyPressed(k.pause);

    const s = this.look.sensitivity;
    let yaw = -this.mouseDX * 0.0028 * s;
    let pitch = this.mouseDY * 0.0022 * s;
    yaw += ((this.anyKey(k.camLeft) ? 1 : 0) - (this.anyKey(k.camRight) ? 1 : 0)) * 2.2 * s * dt;
    this.mouseDX = this.mouseDY = 0;

    // Touch.
    const t = this.touch.consume();
    if (Math.hypot(t.moveX, t.moveY) > Math.hypot(mx, my)) {
      mx = t.moveX;
      my = t.moveY;
    }
    jumpPressed ||= t.jumpPressed;
    jumpHeld ||= t.jumpHeld;
    dashPressed ||= t.dashPressed;
    yaw += -t.lookX * 0.0065 * s;
    pitch += t.lookY * 0.005 * s;

    // Gamepad.
    const gp = this.readGamepad();
    if (gp) {
      const [gx, gy] = applyDeadzone(gp.axes[0] ?? 0, gp.axes[1] ?? 0);
      const [rx, ry] = applyDeadzone(gp.axes[2] ?? 0, gp.axes[3] ?? 0);
      const btn = (i: number) => !!gp.buttons[i]?.pressed;
      const edge = (i: number) => btn(i) && !this.gpPrev[i];
      const dpadX = (btn(15) ? 1 : 0) - (btn(14) ? 1 : 0);
      const dpadY = (btn(12) ? 1 : 0) - (btn(13) ? 1 : 0);
      const used = Math.hypot(gx, gy) > 0 || Math.hypot(rx, ry) > 0 || gp.buttons.some((b) => b.pressed);
      if (used) this.setDevice('gamepad');
      if (Math.hypot(gx, gy) > Math.hypot(mx, my)) {
        mx = gx;
        my = -gy;
      }
      if (dpadX || dpadY) {
        mx = dpadX;
        my = dpadY;
      }
      jumpPressed ||= edge(0);
      jumpHeld ||= btn(0);
      dashPressed ||= edge(1) || edge(2) || edge(5) || edge(7);
      pausePressed ||= edge(9);
      yaw += -rx * 2.6 * s * dt;
      pitch += ry * 1.8 * s * dt;

      if (!this.playing && this.onMenuNav) {
        this.navCooldown -= dt;
        if (edge(0)) this.onMenuNav('confirm');
        else if (edge(1) || edge(9)) this.onMenuNav('back');
        else if (this.navCooldown <= 0) {
          const ny = btn(12) || gy < -0.6 ? 'up' : btn(13) || gy > 0.6 ? 'down' : null;
          const nx = btn(14) || gx < -0.6 ? 'left' : btn(15) || gx > 0.6 ? 'right' : null;
          const nav = ny ?? nx;
          if (nav) {
            this.onMenuNav(nav);
            this.navCooldown = 0.22;
          }
        }
        if (Math.abs(gy) < 0.3 && Math.abs(gx) < 0.3 && !btn(12) && !btn(13) && !btn(14) && !btn(15))
          this.navCooldown = 0;
      }
      this.gpPrev = gp.buttons.map((b) => b.pressed);
    }

    if (this.look.invertX) yaw = -yaw;
    if (this.look.invertY) pitch = -pitch;
    this.pressedThisFrame.clear();
    return {
      moveX: mx,
      moveY: my,
      jumpPressed,
      jumpHeld,
      dashPressed,
      lookYaw: yaw,
      lookPitch: pitch,
      pausePressed,
    };
  }

  private readGamepad(): Gamepad | null {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    for (const p of pads)
      if (p && p.connected) {
        this.gpLastSeen = true;
        return p;
      }
    if (this.gpLastSeen) {
      this.gpLastSeen = false;
      this.gpPrev = [];
    }
    return null;
  }

  /** Clears held state (e.g. when pausing) so no key stays "stuck". */
  reset(): void {
    this.keys.clear();
    this.pressedThisFrame.clear();
    this.mouseDX = this.mouseDY = 0;
    this.touch.reset();
  }

  dispose(): void {
    for (const u of this.unsubs) u();
    this.touch.dispose();
  }
}
