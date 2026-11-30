import { h, stars } from './dom';
import { t, LANGS, LANG_NAMES, onLanguageChange } from '../i18n/i18n';
import type { SaveStore, QualitySetting, Lang } from '../save/save';
import type { AudioEngine } from '../audio/AudioEngine';
import { LEVELS, isUnlocked, levelIndex, type LevelMeta } from '../levels/index';
import { SKINS } from '../shop/skins';
import { buySkin, equipSkin } from '../shop/shop';
import { formatTime } from '../core/math';
import type { RunOutcome } from '../sim/scoring';
import type { Device } from '../input/Input';
import { Hud } from './Hud';

export interface UIActions {
  startLevel(id: string): void;
  resume(): void;
  restart(): void;
  quitToMap(): void;
  previewSkin(id: string): void;
  settingsChanged(): void;
  resetProgress(): void;
  setMenuView(view: 'menu' | 'shop' | 'map'): void;
  install: (() => void) | null;
  rendererName(): string;
  device(): Device;
}

export interface VictoryInfo {
  levelId: string;
  outcome: RunOutcome;
  time: number;
  crystals: number;
  crystalTotal: number;
  cores: boolean[];
}

type ScreenId =
  'menu' | 'map' | 'level' | 'settings' | 'shop' | 'credits' | 'story' | 'pause' | 'victory' | 'none';

export const levelName = (id: string): string => t(`level.${id}`);

/** All HTML/CSS screens drawn over the 3D canvas. */
export class UI {
  readonly hud: Hud;
  private current: HTMLElement | null = null;
  private currentId: ScreenId = 'none';
  private rerender: (() => void) | null = null;
  private backAction: (() => void) | null = null;
  private focusIndex = -1;
  private settingsReturn: 'menu' | 'pause' = 'menu';
  private previewSkin: string;
  private readonly layer: HTMLElement;

  constructor(
    root: HTMLElement,
    private readonly save: SaveStore,
    private readonly audio: AudioEngine,
    private readonly actions: UIActions,
  ) {
    this.hud = new Hud(root);
    this.layer = h('div.layer');
    this.layer.style.position = 'absolute';
    this.layer.style.inset = '0';
    this.layer.style.pointerEvents = 'none';
    root.appendChild(this.layer);
    this.previewSkin = save.data.selectedSkin;
    root.appendChild(
      h(
        'div.rotate',
        null,
        h('div.rotate-icon'),
        h('div', { 'data-i18n': 'app.rotate', text: t('app.rotate') }),
      ),
    );
    onLanguageChange(() => {
      this.rerender?.();
      this.hud.refreshTexts();
      for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]'))
        el.textContent = t(el.dataset.i18n!);
    });
  }

  get screenId(): ScreenId {
    return this.currentId;
  }

  private click(fn: () => void): () => void {
    return () => {
      this.audio.play('click');
      fn();
    };
  }

  private show(id: ScreenId, build: () => HTMLElement, back: (() => void) | null): void {
    const old = this.current;
    if (old) {
      old.classList.add('leaving');
      setTimeout(() => old.remove(), 260);
    }
    this.currentId = id;
    this.backAction = back;
    this.rerender = () => {
      const keepFocus = this.focusIndex;
      const el = build();
      el.style.pointerEvents = 'auto';
      this.current?.replaceWith(el);
      this.current = el;
      this.focusIndex = keepFocus;
      this.applyFocus();
    };
    const el = build();
    el.style.pointerEvents = 'auto';
    this.layer.appendChild(el);
    this.current = el;
    this.focusIndex = this.actions.device() === 'gamepad' ? 0 : -1;
    this.applyFocus();
  }

  hide(): void {
    if (this.current) {
      const old = this.current;
      old.classList.add('leaving');
      setTimeout(() => old.remove(), 260);
    }
    this.current = null;
    this.currentId = 'none';
    this.rerender = null;
    this.backAction = null;
  }

  // --- Gamepad / keyboard menu navigation -------------------------------------
  private focusables(): HTMLElement[] {
    if (!this.current) return [];
    return Array.from(this.current.querySelectorAll<HTMLElement>('button:not(:disabled), input[type=range]'));
  }

  private applyFocus(): void {
    const list = this.focusables();
    list.forEach((el, i) => el.classList.toggle('focus', i === this.focusIndex));
    const el = list[this.focusIndex];
    el?.scrollIntoView?.({ block: 'nearest' });
  }

  navigate(action: 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back'): void {
    const list = this.focusables();
    if (action === 'back') {
      if (this.backAction) {
        this.audio.play('click');
        this.backAction();
      }
      return;
    }
    if (!list.length) return;
    const focused = list[this.focusIndex];
    if (focused instanceof HTMLInputElement && (action === 'left' || action === 'right')) {
      const step = Number(focused.step) || 0.05;
      focused.value = String(Number(focused.value) + (action === 'left' ? -step : step));
      focused.dispatchEvent(new Event('input'));
      return;
    }
    if (action === 'confirm') {
      focused?.click();
      return;
    }
    const delta = action === 'up' || action === 'left' ? -1 : 1;
    this.focusIndex = this.focusIndex < 0 ? 0 : (this.focusIndex + delta + list.length) % list.length;
    this.audio.play('click');
    this.applyFocus();
  }

  // --- Screens -------------------------------------------------------------------
  private wallet(): HTMLElement {
    return h('div.wallet', null, h('span.gem'), String(this.save.data.crystals));
  }

  showMenu(): void {
    this.actions.setMenuView('menu');
    this.show(
      'menu',
      () =>
        h(
          'div.screen',
          null,
          h('div.top-bar', null, h('span'), this.wallet()),
          h('h1.title', { text: t('app.title') }),
          h('p.subtitle', { text: t('app.subtitle') }),
          h(
            'div.menu-col',
            null,
            h('button.btn.primary', {
              onclick: this.click(() => this.onPlay()),
              'data-testid': 'play',
              text: t('menu.play'),
            }),
            h('button.btn', {
              onclick: this.click(() => this.showShop()),
              'data-testid': 'shop',
              text: t('menu.shop'),
            }),
            h('button.btn', {
              onclick: this.click(() => this.showSettings('menu')),
              'data-testid': 'settings',
              text: t('menu.settings'),
            }),
            h('button.btn', {
              onclick: this.click(() => this.showCredits()),
              'data-testid': 'credits',
              text: t('menu.credits'),
            }),
            this.actions.install
              ? h('button.btn.small', {
                  onclick: this.click(() => this.actions.install?.()),
                  text: t('menu.install'),
                })
              : null,
          ),
        ),
      null,
    );
  }

  private onPlay(): void {
    if (!this.save.data.tutorialSeen) this.showStory();
    else this.showMap();
  }

  showStory(): void {
    this.show(
      'story',
      () =>
        h(
          'div.screen.dim',
          null,
          h(
            'div.panel.level-card',
            null,
            h('h2.heading', { text: t('app.title') }),
            h('p.note', { style: { fontSize: '18px' }, text: t('story.text') }),
            h('button.btn.primary', {
              'data-testid': 'story-go',
              onclick: this.click(() => {
                this.save.data.tutorialSeen = true;
                this.save.save();
                this.actions.startLevel(LEVELS[0]!.id);
              }),
              text: t('story.go'),
            }),
          ),
        ),
      () => this.showMenu(),
    );
  }

  private totalProgress(): number {
    let got = 0;
    for (const l of LEVELS) got += this.save.progress(l.id).stars.filter(Boolean).length;
    return Math.round((got / (LEVELS.length * 3)) * 100);
  }

  showMap(focusId?: string): void {
    this.actions.setMenuView('map');
    const completed = (id: string) => this.save.progress(id).completed;
    this.show(
      'map',
      () => {
        const worlds = [1, 2, 3].map((w) => {
          const lv = LEVELS.filter((l) => l.world === w);
          const worldOpen = isUnlocked(lv[0]!.id, completed);
          return h(
            `div.panel.world.world-${w}`,
            { class: `panel world world-${w}${worldOpen ? '' : ' locked'}` },
            h(
              'div',
              null,
              h('div.world-name', { text: t(`map.world${w}`) }),
              h('div.world-tag', { text: worldOpen ? '' : t('map.locked') }),
            ),
            h(
              'div.levels',
              null,
              ...lv.map((l, i) => {
                const open = isUnlocked(l.id, completed);
                const pr = this.save.progress(l.id);
                return h(
                  'button.level-node',
                  {
                    class: `level-node${l.boss ? ' boss' : ''}${open ? '' : ' locked'}`,
                    'data-testid': `level-${l.id}`,
                    disabled: !open,
                    onclick: this.click(() => this.showLevelCard(l)),
                  },
                  h('span.num', { text: l.boss ? '☠' : `${w}-${i + 1}` }),
                  h('span.name', { text: open ? levelName(l.id) : t('map.locked') }),
                  stars(pr.stars),
                );
              }),
            ),
          );
        });
        return h(
          'div.screen',
          null,
          h(
            'div.top-bar',
            null,
            h('button.icon-btn', {
              onclick: this.click(() => this.showMenu()),
              'aria-label': t('common.back'),
              text: '‹',
            }),
            h('div.hud-pill', { text: t('map.progress', { pct: this.totalProgress() }) }),
            this.wallet(),
          ),
          h('div.map', null, h('h2.heading', { text: t('map.title') }), ...worlds),
        );
      },
      () => this.showMenu(),
    );
    if (focusId) {
      const idx = this.focusables().findIndex((el) => el.dataset.testid === `level-${focusId}`);
      if (idx >= 0) {
        this.focusIndex = idx;
        this.applyFocus();
      }
    }
  }

  showLevelCard(l: LevelMeta): void {
    const pr = this.save.progress(l.id);
    this.show(
      'level',
      () =>
        h(
          'div.screen.dim',
          null,
          h(
            'div.panel.level-card',
            null,
            h('div.world-tag', {
              text: `${t(`map.world${l.world}`)} · ${l.boss ? t('map.boss') : `${l.world}-${l.index + 1}`}`,
            }),
            h('h2.heading', { text: levelName(l.id) }),
            stars(pr.stars, 'big-stars-static'),
            h(
              'div.row',
              null,
              h('span', {
                text: pr.bestTime ? t('map.best', { time: formatTime(pr.bestTime) }) : t('map.notPlayed'),
              }),
              h('span', { text: t('map.par', { time: formatTime(l.par) }) }),
            ),
            h(
              'div.row',
              null,
              ...pr.cores.map((c) => h('span', { class: c ? 'core-ico' : 'core-ico off' })),
              h('span', { text: t('map.cores', { n: pr.cores.filter(Boolean).length }) }),
            ),
            h(
              'div.btn-row',
              null,
              h('button.btn', { onclick: this.click(() => this.showMap(l.id)), text: t('common.back') }),
              h('button.btn.primary', {
                'data-testid': 'start-level',
                onclick: this.click(() => this.actions.startLevel(l.id)),
                text: t('map.start'),
              }),
            ),
          ),
        ),
      () => this.showMap(l.id),
    );
    this.focusIndex = 1;
    this.applyFocus();
  }

  showSettings(from: 'menu' | 'pause'): void {
    this.settingsReturn = from;
    const s = this.save.data.settings;
    const back = () => (this.settingsReturn === 'pause' ? this.showPause() : this.showMenu());
    const changed = () => {
      this.save.save();
      this.actions.settingsChanged();
    };
    const seg = <T extends string>(
      values: T[],
      cur: T,
      label: (v: T) => string,
      set: (v: T) => void,
      testid: string,
    ) =>
      h(
        'div.seg',
        null,
        ...values.map((v) =>
          h('button.btn', {
            class: v === cur ? 'btn on' : 'btn',
            'data-testid': `${testid}-${v}`,
            onclick: this.click(() => {
              set(v);
              changed();
              this.rerender?.();
            }),
            text: label(v),
          }),
        ),
      );
    const slider = (
      value: number,
      min: number,
      max: number,
      step: number,
      set: (v: number) => void,
      testid: string,
    ) =>
      h('input', {
        type: 'range',
        min,
        max,
        step,
        value,
        'data-testid': testid,
        oninput: (e: Event) => {
          set(Number((e.target as HTMLInputElement).value));
          changed();
        },
      });
    const toggle = (on: boolean, set: (v: boolean) => void, testid: string) =>
      h('button.toggle', {
        class: on ? 'toggle on' : 'toggle',
        'data-testid': testid,
        onclick: this.click(() => {
          set(!on);
          changed();
          this.rerender?.();
        }),
      });
    const row = (labelKey: string, control: HTMLElement) =>
      h('div.setting', null, h('label', { text: t(labelKey) }), control);

    this.show(
      'settings',
      () =>
        h(
          'div.screen.dim',
          null,
          h(
            'div.panel.settings',
            null,
            h('h2.heading', { text: t('settings.title') }),
            row(
              'settings.language',
              seg<Lang | 'auto'>(
                ['auto', ...LANGS],
                s.lang,
                (v) => (v === 'auto' ? t('settings.langAuto') : LANG_NAMES[v]),
                (v) => (s.lang = v),
                'lang',
              ),
            ),
            row(
              'settings.music',
              slider(s.music, 0, 1, 0.05, (v) => (s.music = v), 'music'),
            ),
            row(
              'settings.sfx',
              slider(s.sfx, 0, 1, 0.05, (v) => (s.sfx = v), 'sfx'),
            ),
            row(
              'settings.quality',
              seg<QualitySetting>(
                ['auto', 'low', 'medium', 'high'],
                s.quality,
                (v) => t(`quality.${v}`),
                (v) => (s.quality = v),
                'quality',
              ),
            ),
            row(
              'settings.sensitivity',
              slider(s.sensitivity, 0.2, 3, 0.1, (v) => (s.sensitivity = v), 'sensitivity'),
            ),
            row(
              'settings.invertX',
              toggle(s.invertX, (v) => (s.invertX = v), 'invertX'),
            ),
            row(
              'settings.invertY',
              toggle(s.invertY, (v) => (s.invertY = v), 'invertY'),
            ),
            row(
              'settings.showFps',
              toggle(s.showFps, (v) => (s.showFps = v), 'showFps'),
            ),
            h(
              'div.note',
              null,
              h('b', { text: t('settings.controls') }),
              h('br'),
              t('controls.keyboard'),
              h('br'),
              t('controls.touch'),
              h('br'),
              t('controls.gamepad'),
            ),
            h('div.note', { text: t('settings.renderer', { name: this.actions.rendererName() }) }),
            h(
              'div.btn-row',
              null,
              from === 'menu'
                ? h('button.btn.small.danger', {
                    onclick: this.click(() => this.confirmReset()),
                    text: t('settings.reset'),
                  })
                : null,
              h('button.btn.primary', {
                'data-testid': 'settings-back',
                onclick: this.click(back),
                text: t('common.back'),
              }),
            ),
          ),
        ),
      back,
    );
  }

  private confirmReset(): void {
    this.show(
      'settings',
      () =>
        h(
          'div.screen.dim',
          null,
          h(
            'div.panel.level-card',
            null,
            h('p', { text: t('settings.resetConfirm') }),
            h(
              'div.btn-row',
              null,
              h('button.btn', { onclick: this.click(() => this.showSettings('menu')), text: t('common.no') }),
              h('button.btn.danger', {
                onclick: this.click(() => {
                  this.actions.resetProgress();
                  this.previewSkin = this.save.data.selectedSkin;
                  this.showMenu();
                }),
                text: t('common.yes'),
              }),
            ),
          ),
        ),
      () => this.showSettings('menu'),
    );
  }

  showShop(): void {
    this.actions.setMenuView('shop');
    this.previewSkin = this.save.data.selectedSkin;
    this.actions.previewSkin(this.previewSkin);
    const leave = () => {
      this.actions.previewSkin(this.save.data.selectedSkin);
      this.showMenu();
    };
    this.show(
      'shop',
      () => {
        const d = this.save.data;
        const cards = SKINS.map((sk) => {
          const owned = d.ownedSkins.includes(sk.id);
          const equipped = d.selectedSkin === sk.id;
          let action: HTMLElement;
          if (equipped) action = h('button.btn.small', { disabled: true, text: t('shop.equipped') });
          else if (owned)
            action = h('button.btn.small', {
              'data-testid': `equip-${sk.id}`,
              onclick: this.click(() => {
                equipSkin(d, sk.id);
                this.save.save();
                this.actions.previewSkin(sk.id);
                this.rerender?.();
              }),
              text: t('shop.equip'),
            });
          else
            action = h(
              'button.btn.small.primary',
              {
                'data-testid': `buy-${sk.id}`,
                onclick: () => {
                  const r = buySkin(d, sk.id);
                  if (r === 'ok') {
                    this.audio.play('buy');
                    this.save.save();
                    this.actions.previewSkin(sk.id);
                    this.hud.toast(t('shop.bought'));
                  } else {
                    this.audio.play('error');
                    this.hud.toast(t('shop.notEnough'));
                  }
                  this.rerender?.();
                },
              },
              h('span.gem'),
              String(sk.price),
            );
          return h(
            'div.skin-card',
            {
              class: `skin-card${this.previewSkin === sk.id ? ' selected' : ''}`,
              onclick: () => {
                this.previewSkin = sk.id;
                this.actions.previewSkin(sk.id);
                for (const c of this.current?.querySelectorAll('.skin-card') ?? [])
                  c.classList.remove('selected');
                (cardEls.get(sk.id) as HTMLElement | undefined)?.classList.add('selected');
              },
            },
            h('div.skin-swatch', {
              style: {
                background: sk.rainbow
                  ? 'conic-gradient(#ff0080,#ffcc00,#00ff88,#00c8ff,#a040ff,#ff0080)'
                  : `radial-gradient(circle at 35% 30%, #fff8, ${sk.body} 45%, ${sk.accent})`,
                opacity: sk.ghost ? '0.75' : '1',
              },
            }),
            h('div.skin-name', { text: t(`skin.${sk.id}`) }),
            owned
              ? h('div.price', { text: sk.price === 0 ? t('shop.free') : '✓' })
              : h('div.price', null, h('span.gem'), String(sk.price)),
            action,
          );
        });
        const cardEls = new Map(SKINS.map((s, i) => [s.id, cards[i]]));
        // CSS custom properties via style object need setProperty.
        cards.forEach((c, i) => {
          const sw = c.querySelector<HTMLElement>('.skin-swatch');
          sw?.style.setProperty('--visor', SKINS[i]!.visor);
          sw?.style.setProperty('--glow', SKINS[i]!.glow);
        });
        return h(
          'div.screen',
          null,
          h(
            'div.top-bar',
            null,
            h('button.icon-btn', {
              onclick: this.click(leave),
              'aria-label': t('common.back'),
              'data-testid': 'shop-back',
              text: '‹',
            }),
            h('div.hud-pill', { text: t('shop.title') }),
            this.wallet(),
          ),
          h('div.shop', null, h('div.shop-grid', null, ...cards)),
        );
      },
      leave,
    );
  }

  showCredits(): void {
    this.show(
      'credits',
      () =>
        h(
          'div.screen.dim',
          null,
          h(
            'div.panel.level-card',
            null,
            h('h2.heading', { text: t('credits.title') }),
            ...t('credits.body')
              .split('\n')
              .map((line) => h('p.note', { text: line })),
            h('button.btn.primary', { onclick: this.click(() => this.showMenu()), text: t('common.back') }),
          ),
        ),
      () => this.showMenu(),
    );
  }

  showPause(): void {
    this.show(
      'pause',
      () =>
        h(
          'div.screen.dim',
          null,
          h(
            'div.panel.level-card',
            null,
            h('h2.heading', { text: t('pause.title') }),
            h('button.btn.primary', {
              'data-testid': 'resume',
              onclick: this.click(() => this.actions.resume()),
              text: t('pause.resume'),
            }),
            h('button.btn', { onclick: this.click(() => this.actions.restart()), text: t('pause.restart') }),
            h('button.btn', {
              onclick: this.click(() => this.showSettings('pause')),
              text: t('pause.settings'),
            }),
            h('button.btn', {
              'data-testid': 'quit',
              onclick: this.click(() => this.actions.quitToMap()),
              text: t('pause.quit'),
            }),
          ),
        ),
      () => this.actions.resume(),
    );
  }

  showVictory(v: VictoryInfo): void {
    const meta = LEVELS[levelIndex(v.levelId)]!;
    const next = LEVELS[levelIndex(v.levelId) + 1];
    const last = !next;
    const starsArr = v.outcome.stars;
    this.show(
      'victory',
      () =>
        h(
          'div.screen.dim',
          { 'data-testid': 'victory' },
          h(
            'div.panel.victory',
            null,
            h('h2.heading', { text: meta.boss ? t('victory.bossTitle') : t('victory.title') }),
            h('div.world-tag', { text: levelName(v.levelId) }),
            h(
              'div.big-stars',
              null,
              ...starsArr.map((on, i) =>
                h('span', {
                  class: on ? 'star on' : 'star',
                  style: { animationDelay: `${0.25 + i * 0.3}s` },
                  text: '★',
                }),
              ),
            ),
            h(
              'div.star-list',
              null,
              h('span', { class: starsArr[0] ? 'ok' : '', text: `★ ${t('victory.star1')}` }),
              h('span', { class: starsArr[1] ? 'ok' : '', text: `★ ${t('victory.star2')}` }),
              h('span', {
                class: starsArr[2] ? 'ok' : '',
                text: `★ ${t('victory.star3', { time: formatTime(meta.par) })}`,
              }),
            ),
            h(
              'div.stats',
              null,
              h(
                'div.stat',
                null,
                h('div.v', { text: formatTime(v.time) }),
                h('div.k', { text: t('victory.time') }),
              ),
              h(
                'div.stat',
                null,
                h('div.v', { text: `${v.crystals}/${v.crystalTotal}` }),
                h('div.k', { text: t('victory.crystals') }),
              ),
              h(
                'div.stat',
                null,
                h('div.v', { text: `${v.cores.filter(Boolean).length}/3` }),
                h('div.k', { text: t('victory.cores') }),
              ),
            ),
            v.outcome.newRecord ? h('div.record', { text: t('victory.newRecord') }) : null,
            v.outcome.earned > 0
              ? h('div.earned', null, h('span.gem'), ` ${t('victory.earned', { n: v.outcome.earned })}`)
              : null,
            last ? h('p.note', { text: t('victory.gameComplete') }) : null,
            h(
              'div.btn-row',
              null,
              h('button.btn', {
                onclick: this.click(() => this.actions.quitToMap()),
                'data-testid': 'victory-map',
                text: t('victory.map'),
              }),
              h('button.btn', {
                onclick: this.click(() => this.actions.startLevel(v.levelId)),
                text: t('victory.retry'),
              }),
              next
                ? h('button.btn.primary', {
                    'data-testid': 'victory-next',
                    onclick: this.click(() => this.actions.startLevel(next.id)),
                    text: t('victory.next'),
                  })
                : null,
            ),
          ),
        ),
      () => this.actions.quitToMap(),
    );
    this.focusIndex = this.focusables().length - 1;
    this.applyFocus();
    starsArr.forEach((on, i) => {
      if (on) setTimeout(() => this.audio.play('star', 1 + i * 0.12), 250 + i * 300);
    });
  }
}
