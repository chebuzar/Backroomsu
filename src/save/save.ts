import { DEFAULT_SKIN } from '../shop/skins';

export type Lang = 'uk' | 'en' | 'de';
export type QualitySetting = 'auto' | 'low' | 'medium' | 'high';

export interface Settings {
  lang: Lang | 'auto';
  music: number;
  sfx: number;
  quality: QualitySetting;
  sensitivity: number;
  invertX: boolean;
  invertY: boolean;
  showFps: boolean;
}

export interface LevelProgress {
  completed: boolean;
  bestTime: number | null;
  bestCrystals: number;
  cores: boolean[];
  /** [finished, all cores found, beat par time] */
  stars: [boolean, boolean, boolean];
}

export interface SaveData {
  version: 1;
  crystals: number;
  levels: Record<string, LevelProgress>;
  ownedSkins: string[];
  selectedSkin: string;
  settings: Settings;
  tutorialSeen: boolean;
}

export const SAVE_KEY = 'star-hopper.save.v1';

export const defaultSettings = (): Settings => ({
  lang: 'auto',
  music: 0.6,
  sfx: 0.8,
  quality: 'auto',
  sensitivity: 1,
  invertX: false,
  invertY: false,
  showFps: false,
});

export const defaultSave = (): SaveData => ({
  version: 1,
  crystals: 0,
  levels: {},
  ownedSkins: [DEFAULT_SKIN],
  selectedSkin: DEFAULT_SKIN,
  settings: defaultSettings(),
  tutorialSeen: false,
});

export const emptyProgress = (coreCount = 3): LevelProgress => ({
  completed: false,
  bestTime: null,
  bestCrystals: 0,
  cores: Array.from({ length: coreCount }, () => false),
  stars: [false, false, false],
});

/** Minimal storage interface so tests can use an in-memory store. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const num = (v: unknown, def: number, min: number, max: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
const bool = (v: unknown, def: boolean): boolean => (typeof v === 'boolean' ? v : def);

/** Validates untrusted JSON and fills in anything missing; never throws. */
export function sanitize(raw: unknown): SaveData {
  const d = defaultSave();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Record<string, unknown>;
  d.crystals = Math.floor(num(r.crystals, 0, 0, 1e9));
  if (r.levels && typeof r.levels === 'object') {
    for (const [id, lv] of Object.entries(r.levels as Record<string, unknown>)) {
      if (!lv || typeof lv !== 'object') continue;
      const l = lv as Record<string, unknown>;
      const cores = Array.isArray(l.cores) ? l.cores.map((c) => c === true) : [false, false, false];
      const stars = Array.isArray(l.stars) ? l.stars.map((s) => s === true) : [];
      d.levels[id] = {
        completed: bool(l.completed, false),
        bestTime: typeof l.bestTime === 'number' && l.bestTime > 0 ? l.bestTime : null,
        bestCrystals: Math.floor(num(l.bestCrystals, 0, 0, 10000)),
        cores,
        stars: [stars[0] ?? false, stars[1] ?? false, stars[2] ?? false],
      };
    }
  }
  if (Array.isArray(r.ownedSkins)) {
    const owned = r.ownedSkins.filter((s): s is string => typeof s === 'string');
    d.ownedSkins = Array.from(new Set([DEFAULT_SKIN, ...owned]));
  }
  if (typeof r.selectedSkin === 'string' && d.ownedSkins.includes(r.selectedSkin))
    d.selectedSkin = r.selectedSkin;
  const s = (r.settings ?? {}) as Record<string, unknown>;
  const ds = d.settings;
  ds.lang = s.lang === 'uk' || s.lang === 'en' || s.lang === 'de' ? s.lang : 'auto';
  ds.music = num(s.music, ds.music, 0, 1);
  ds.sfx = num(s.sfx, ds.sfx, 0, 1);
  ds.quality = s.quality === 'low' || s.quality === 'medium' || s.quality === 'high' ? s.quality : 'auto';
  ds.sensitivity = num(s.sensitivity, ds.sensitivity, 0.2, 3);
  ds.invertX = bool(s.invertX, false);
  ds.invertY = bool(s.invertY, false);
  ds.showFps = bool(s.showFps, false);
  d.tutorialSeen = bool(r.tutorialSeen, false);
  return d;
}

/** Loads and persists the save game. All writes are synchronous and tiny. */
export class SaveStore {
  data: SaveData;

  constructor(private readonly store: KeyValueStore | null) {
    this.data = this.load();
  }

  private load(): SaveData {
    if (!this.store) return defaultSave();
    try {
      const txt = this.store.getItem(SAVE_KEY);
      return txt ? sanitize(JSON.parse(txt)) : defaultSave();
    } catch {
      // Corrupted save or storage disabled (private mode): start fresh rather than crash.
      return defaultSave();
    }
  }

  save(): void {
    if (!this.store) return;
    try {
      this.store.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch {
      /* storage full or unavailable – progress stays in memory */
    }
  }

  progress(levelId: string): LevelProgress {
    return this.data.levels[levelId] ?? emptyProgress();
  }

  reset(): void {
    const settings = this.data.settings;
    this.data = defaultSave();
    this.data.settings = settings;
    this.save();
  }
}

/** Returns window.localStorage when usable. */
export function browserStore(): KeyValueStore | null {
  try {
    const ls = globalThis.localStorage;
    const k = '__sh_test__';
    ls.setItem(k, '1');
    ls.removeItem(k);
    return ls;
  } catch {
    return null;
  }
}
