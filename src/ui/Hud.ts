import { h } from './dom';
import { t } from '../i18n/i18n';
import { formatTime } from '../core/math';

/** In-game overlay: crystals, cores, health, timer, boss bar, tutorial hints and toasts. */
export class Hud {
  readonly el: HTMLElement;
  private readonly crystals: HTMLElement;
  private readonly cores: HTMLElement[];
  private readonly hearts: HTMLElement[];
  private readonly timer: HTMLElement;
  private readonly boss: HTMLElement;
  private readonly bossName: HTMLElement;
  private readonly bossFill: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly fps: HTMLElement;
  private readonly flash: HTMLElement;
  readonly pauseBtn: HTMLButtonElement;
  private last = { crystals: '', cores: '', hp: -1, time: '', boss: -2, hint: '', fps: -1 };
  private bossKey: string | null = null;
  private hintKey: string | null = null;
  private hintParams: Record<string, string> = {};

  constructor(private readonly root: HTMLElement) {
    this.crystals = h('span', { text: '0' });
    this.cores = [0, 1, 2].map(() => h('span.core-ico.off'));
    this.hearts = [0, 1, 2].map(() => h('span.heart'));
    this.timer = h('span.timer', { text: '0:00.00' });
    this.pauseBtn = h('button.icon-btn', {
      'aria-label': t('hud.pause'),
      'data-testid': 'pause',
      text: 'II',
    });
    this.bossName = h('div');
    this.bossFill = h('div.fill');
    this.boss = h(
      'div.boss-bar',
      { style: { display: 'none' } },
      this.bossName,
      h('div.bar', null, this.bossFill),
    );
    this.hint = h('div.hint.hidden');
    this.fps = h('div.fps');
    this.flash = h('div.hurt-flash');
    this.el = h(
      'div.hud',
      { style: { display: 'none' } },
      this.flash,
      h(
        'div.top-bar',
        null,
        h(
          'div.hud-left',
          null,
          h('div.hud-pill', { 'data-testid': 'hud-crystals' }, h('span.gem'), this.crystals),
          h('div.hud-pill', null, ...this.cores),
          h('div.hud-pill', null, h('span.hearts', null, ...this.hearts)),
        ),
        h('div.hud-pill', null, this.timer),
        this.pauseBtn,
      ),
      this.boss,
      this.hint,
      this.fps,
    );
    root.appendChild(this.el);
  }

  setVisible(v: boolean): void {
    this.el.style.display = v ? '' : 'none';
    if (!v) this.setHint(null);
  }

  update(s: {
    crystals: number;
    crystalTotal: number;
    cores: boolean[];
    savedCores: boolean[];
    hp: number;
    time: number;
  }): void {
    const c = `${s.crystals}/${s.crystalTotal}`;
    if (c !== this.last.crystals) {
      this.crystals.textContent = c;
      this.last.crystals = c;
    }
    const coreKey = s.cores.map((x, i) => (x ? 2 : s.savedCores[i] ? 1 : 0)).join('');
    if (coreKey !== this.last.cores) {
      this.cores.forEach((el, i) => {
        el.className = s.cores[i] ? 'core-ico' : 'core-ico off';
        el.style.opacity = !s.cores[i] && s.savedCores[i] ? '0.6' : '';
      });
      this.last.cores = coreKey;
    }
    if (s.hp !== this.last.hp) {
      this.hearts.forEach((el, i) => el.classList.toggle('off', i >= s.hp));
      this.last.hp = s.hp;
    }
    const tm = formatTime(s.time);
    if (tm !== this.last.time) {
      this.timer.textContent = tm;
      this.last.time = tm;
    }
  }

  setBoss(nameKey: string | null, frac: number): void {
    this.bossKey = nameKey;
    if (!nameKey) {
      this.boss.style.display = 'none';
      this.last.boss = -2;
      return;
    }
    this.boss.style.display = '';
    this.bossName.textContent = t(nameKey);
    if (frac !== this.last.boss) {
      this.bossFill.style.width = `${Math.max(0, frac) * 100}%`;
      this.last.boss = frac;
    }
  }

  setHint(key: string | null, params: Record<string, string> = {}): void {
    const id = key ? key + JSON.stringify(params) : '';
    if (id === this.last.hint) return;
    this.last.hint = id;
    this.hintKey = key;
    this.hintParams = params;
    if (key) {
      this.hint.textContent = t(key, params);
      this.hint.classList.remove('hidden');
    } else this.hint.classList.add('hidden');
  }

  setFps(fps: number | null): void {
    if (fps === null) {
      if (this.last.fps !== -1) this.fps.textContent = '';
      this.last.fps = -1;
      return;
    }
    if (Math.round(fps) !== this.last.fps) {
      this.last.fps = Math.round(fps);
      this.fps.textContent = t('hud.fps', { fps: this.last.fps });
    }
  }

  hurt(): void {
    this.flash.classList.add('on');
    requestAnimationFrame(() => requestAnimationFrame(() => this.flash.classList.remove('on')));
  }

  toast(text: string): void {
    const el = h('div.toast', { text });
    this.root.appendChild(el);
    setTimeout(() => el.remove(), 1900);
  }

  refreshTexts(): void {
    if (this.bossKey) this.bossName.textContent = t(this.bossKey);
    if (this.hintKey) this.hint.textContent = t(this.hintKey, this.hintParams);
    this.pauseBtn.setAttribute('aria-label', t('hud.pause'));
  }
}
