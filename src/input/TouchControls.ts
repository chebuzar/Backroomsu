export interface TouchFrame {
  moveX: number;
  moveY: number;
  jumpPressed: boolean;
  jumpHeld: boolean;
  dashPressed: boolean;
  lookX: number;
  lookY: number;
}

/**
 * On-screen controls for tablets and phones:
 *  - a floating virtual joystick anywhere on the left side of the screen,
 *  - big semi-transparent Jump and Dash buttons on the right,
 *  - swiping on the rest of the right side rotates the camera.
 * Buttons sit inside the CSS safe area (notch / home indicator).
 */
export class TouchControls {
  readonly el: HTMLElement;
  private readonly stick: HTMLElement;
  private readonly knob: HTMLElement;
  private readonly jumpBtn: HTMLElement;
  private readonly dashBtn: HTMLElement;
  private stickId: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private move = { x: 0, y: 0 };
  private lookId: number | null = null;
  private lookLast = { x: 0, y: 0 };
  private look = { x: 0, y: 0 };
  private jumpIds = new Set<number>();
  private jumpPressed = false;
  private dashPressed = false;
  private readonly radius = 60;
  onUse: (() => void) | null = null;
  private readonly unsubs: (() => void)[] = [];

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'touch-controls';
    this.el.innerHTML = `
      <div class="touch-zone touch-left"></div>
      <div class="touch-zone touch-right"></div>
      <div class="stick"><div class="stick-knob"></div></div>
      <button class="tbtn tbtn-dash" aria-label="dash"><span class="tbtn-icon">»</span></button>
      <button class="tbtn tbtn-jump" aria-label="jump"><span class="tbtn-icon">▲</span></button>`;
    root.appendChild(this.el);
    this.stick = this.el.querySelector('.stick')!;
    this.knob = this.el.querySelector('.stick-knob')!;
    this.jumpBtn = this.el.querySelector('.tbtn-jump')!;
    this.dashBtn = this.el.querySelector('.tbtn-dash')!;
    const left = this.el.querySelector<HTMLElement>('.touch-left')!;
    const right = this.el.querySelector<HTMLElement>('.touch-right')!;

    const listen = (el: HTMLElement, type: string, fn: (e: TouchEvent) => void) => {
      const h = (e: Event) => fn(e as TouchEvent);
      el.addEventListener(type, h, { passive: false });
      this.unsubs.push(() => el.removeEventListener(type, h));
    };

    listen(left, 'touchstart', (e) => {
      e.preventDefault();
      this.onUse?.();
      const t = e.changedTouches[0];
      if (!t || this.stickId !== null) return;
      this.stickId = t.identifier;
      this.stickOrigin = { x: t.clientX, y: t.clientY };
      this.stick.style.left = `${t.clientX}px`;
      this.stick.style.top = `${t.clientY}px`;
      this.stick.classList.add('active');
      this.updateStick(t.clientX, t.clientY);
    });
    listen(right, 'touchstart', (e) => {
      e.preventDefault();
      this.onUse?.();
      const t = e.changedTouches[0];
      if (!t || this.lookId !== null) return;
      this.lookId = t.identifier;
      this.lookLast = { x: t.clientX, y: t.clientY };
    });
    for (const zone of [left, right, this.jumpBtn, this.dashBtn]) {
      listen(zone, 'touchmove', (e) => {
        e.preventDefault();
        for (const t of Array.from(e.changedTouches)) {
          if (t.identifier === this.stickId) this.updateStick(t.clientX, t.clientY);
          else if (t.identifier === this.lookId) {
            this.look.x += t.clientX - this.lookLast.x;
            this.look.y += t.clientY - this.lookLast.y;
            this.lookLast = { x: t.clientX, y: t.clientY };
          }
        }
      });
      const end = (e: TouchEvent) => {
        e.preventDefault();
        for (const t of Array.from(e.changedTouches)) {
          if (t.identifier === this.stickId) {
            this.stickId = null;
            this.move = { x: 0, y: 0 };
            this.stick.classList.remove('active');
            this.knob.style.transform = 'translate(-50%, -50%)';
          }
          if (t.identifier === this.lookId) this.lookId = null;
          if (this.jumpIds.delete(t.identifier) && this.jumpIds.size === 0)
            this.jumpBtn.classList.remove('down');
        }
      };
      listen(zone, 'touchend', end);
      listen(zone, 'touchcancel', end);
    }
    listen(this.jumpBtn, 'touchstart', (e) => {
      e.preventDefault();
      this.onUse?.();
      for (const t of Array.from(e.changedTouches)) this.jumpIds.add(t.identifier);
      this.jumpPressed = true;
      this.jumpBtn.classList.add('down');
    });
    listen(this.dashBtn, 'touchstart', (e) => {
      e.preventDefault();
      this.onUse?.();
      this.dashPressed = true;
      this.dashBtn.classList.add('down');
      setTimeout(() => this.dashBtn.classList.remove('down'), 120);
    });
  }

  private updateStick(x: number, y: number): void {
    let dx = x - this.stickOrigin.x;
    let dy = y - this.stickOrigin.y;
    const l = Math.hypot(dx, dy);
    if (l > this.radius) {
      // Drag the base along so the stick never "runs out" (floating joystick).
      const k = (l - this.radius) / l;
      this.stickOrigin.x += dx * k;
      this.stickOrigin.y += dy * k;
      this.stick.style.left = `${this.stickOrigin.x}px`;
      this.stick.style.top = `${this.stickOrigin.y}px`;
      dx = x - this.stickOrigin.x;
      dy = y - this.stickOrigin.y;
    }
    this.move = { x: dx / this.radius, y: -dy / this.radius };
    const ml = Math.hypot(this.move.x, this.move.y);
    if (ml < 0.12) this.move = { x: 0, y: 0 };
    this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  }

  setVisible(v: boolean): void {
    this.el.classList.toggle('hidden', !v);
    if (!v) this.reset();
  }

  consume(): TouchFrame {
    const f: TouchFrame = {
      moveX: this.move.x,
      moveY: this.move.y,
      jumpPressed: this.jumpPressed,
      jumpHeld: this.jumpIds.size > 0,
      dashPressed: this.dashPressed,
      lookX: this.look.x,
      lookY: this.look.y,
    };
    this.jumpPressed = this.dashPressed = false;
    this.look = { x: 0, y: 0 };
    return f;
  }

  reset(): void {
    this.stickId = this.lookId = null;
    this.jumpIds.clear();
    this.move = { x: 0, y: 0 };
    this.look = { x: 0, y: 0 };
    this.jumpPressed = this.dashPressed = false;
    this.stick.classList.remove('active');
    this.jumpBtn.classList.remove('down');
  }

  dispose(): void {
    for (const u of this.unsubs) u();
    this.el.remove();
  }
}
