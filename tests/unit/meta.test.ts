import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { SaveStore, SAVE_KEY, defaultSave, sanitize, type KeyValueStore } from '../../src/save/save';
import { buySkin, equipSkin, totalSkinCost } from '../../src/shop/shop';
import { SKINS, REWARD } from '../../src/shop/skins';
import { applyRun } from '../../src/sim/scoring';
import { DICTS, LANGS, detectLanguage, setLanguage, t } from '../../src/i18n/i18n';
import { AutoQuality } from '../../src/quality/quality';
import { LEVELS, isUnlocked } from '../../src/levels/index';

class MemStore implements KeyValueStore {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
}

describe('save system', () => {
  it('round-trips data through storage', () => {
    const store = new MemStore();
    const a = new SaveStore(store);
    a.data.crystals = 123;
    a.data.settings.lang = 'de';
    a.data.levels.w1l1 = {
      completed: true,
      bestTime: 61.5,
      bestCrystals: 20,
      cores: [true, false, true],
      stars: [true, false, true],
    };
    a.save();
    const b = new SaveStore(store);
    expect(b.data.crystals).toBe(123);
    expect(b.data.settings.lang).toBe('de');
    expect(b.data.levels.w1l1!.cores).toEqual([true, false, true]);
  });

  it('survives corrupted JSON and missing storage', () => {
    const store = new MemStore();
    store.setItem(SAVE_KEY, '{not json');
    expect(new SaveStore(store).data).toEqual(defaultSave());
    expect(new SaveStore(null).data).toEqual(defaultSave());
  });

  it('sanitises hostile / out-of-range values', () => {
    const d = sanitize({
      crystals: -50,
      settings: { music: 7, sfx: 'loud', quality: 'ultra', lang: 'fr', sensitivity: 99 },
      ownedSkins: ['gold', 42, 'gold'],
      selectedSkin: 'not-owned',
      levels: { w1l1: { completed: 'yes', bestTime: -1, stars: [true] } },
    });
    expect(d.crystals).toBe(0);
    expect(d.settings.music).toBe(1);
    expect(d.settings.sfx).toBe(0.8);
    expect(d.settings.quality).toBe('auto');
    expect(d.settings.lang).toBe('auto');
    expect(d.settings.sensitivity).toBe(3);
    expect(d.ownedSkins).toEqual(['classic', 'gold']);
    expect(d.selectedSkin).toBe('classic');
    expect(d.levels.w1l1!.completed).toBe(false);
    expect(d.levels.w1l1!.bestTime).toBeNull();
    expect(d.levels.w1l1!.stars).toEqual([true, false, false]);
  });

  it('reset keeps settings', () => {
    const s = new SaveStore(new MemStore());
    s.data.crystals = 500;
    s.data.settings.music = 0.1;
    s.reset();
    expect(s.data.crystals).toBe(0);
    expect(s.data.settings.music).toBe(0.1);
  });
});

describe('skin shop', () => {
  it('has at least 10 unique skins and one free default', () => {
    expect(SKINS.length).toBeGreaterThanOrEqual(10);
    expect(new Set(SKINS.map((s) => s.id)).size).toBe(SKINS.length);
    expect(SKINS.filter((s) => s.price === 0)).toHaveLength(1);
  });

  it('buys, equips and refuses correctly', () => {
    const d = defaultSave();
    d.crystals = 150;
    expect(buySkin(d, 'gold')).toBe('insufficient');
    expect(buySkin(d, 'nova')).toBe('ok');
    expect(d.crystals).toBe(50);
    expect(d.selectedSkin).toBe('nova');
    expect(buySkin(d, 'nova')).toBe('owned');
    expect(buySkin(d, 'nope')).toBe('unknown');
    expect(equipSkin(d, 'classic')).toBe(true);
    expect(equipSkin(d, 'gold')).toBe(false);
    expect(d.selectedSkin).toBe('classic');
  });

  it('economy: 100 % completion pays for every skin', async () => {
    let crystals = 0;
    for (const l of LEVELS) crystals += (await l.load()).crystals.length;
    const total = crystals * REWARD.perCrystal + LEVELS.length * 3 * (REWARD.perCore + REWARD.perStar);
    expect(total).toBeGreaterThanOrEqual(totalSkinCost());
    // …but not trivially: the most expensive skins should need a good chunk of the game.
    expect(total).toBeLessThan(totalSkinCost() * 1.6);
  });
});

describe('scoring', () => {
  const run = (o: Partial<Parameters<typeof applyRun>[1]> = {}) => ({
    time: 100,
    crystals: 10,
    cores: [false, false, false],
    parTime: 90,
    ...o,
  });

  it('first finish gives one star and pays crystals', () => {
    const r = applyRun(undefined, run());
    expect(r.stars).toEqual([true, false, false]);
    expect(r.earned).toBe(10 * REWARD.perCrystal + REWARD.perStar);
    expect(r.newRecord).toBe(true);
  });

  it('cores accumulate across runs and replaying does not farm crystals', () => {
    const a = applyRun(undefined, run({ cores: [true, false, false] }));
    const b = applyRun(a.progress, run({ cores: [false, true, true], crystals: 8 }));
    expect(b.progress.cores).toEqual([true, true, true]);
    expect(b.stars[1]).toBe(true);
    expect(b.newCores).toBe(2);
    expect(b.earned).toBe(2 * REWARD.perCore + REWARD.perStar);
    const c = applyRun(b.progress, run({ crystals: 10 }));
    expect(c.earned).toBe(0);
  });

  it('par time star and best time', () => {
    const a = applyRun(undefined, run({ time: 80 }));
    expect(a.stars[2]).toBe(true);
    const b = applyRun(a.progress, run({ time: 95 }));
    expect(b.progress.bestTime).toBe(80);
    expect(b.newRecord).toBe(false);
  });
});

describe('level unlocking', () => {
  it('unlocks levels in order', () => {
    const done = new Set<string>();
    expect(isUnlocked('w1l1', (id) => done.has(id))).toBe(true);
    expect(isUnlocked('w1l2', (id) => done.has(id))).toBe(false);
    done.add('w1l1');
    expect(isUnlocked('w1l2', (id) => done.has(id))).toBe(true);
    expect(isUnlocked('w2l1', (id) => done.has(id))).toBe(false);
  });
});

describe('i18n', () => {
  const keys = (l: keyof typeof DICTS) => Object.keys(DICTS[l]).sort();

  it('every language has exactly the same keys', () => {
    for (const l of LANGS) expect(keys(l)).toEqual(keys('en'));
  });

  it('placeholders match between languages and no value is empty', () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
    for (const k of keys('en'))
      for (const l of LANGS) {
        expect(DICTS[l][k]!.trim().length, `${l}:${k}`).toBeGreaterThan(0);
        expect(ph(DICTS[l][k]!), `${l}:${k}`).toBe(ph(DICTS.en[k]!));
      }
  });

  it('every static t("…") key used in the code exists', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.ts')) files.push(p);
      }
    };
    walk(join(__dirname, '../../src'));
    const used = new Set<string>();
    for (const f of files)
      for (const m of readFileSync(f, 'utf8').matchAll(/\bt\('([\w.]+)'/g)) used.add(m[1]!);
    expect(used.size).toBeGreaterThan(40);
    for (const k of used) expect(DICTS.en[k], k).toBeDefined();
    // Dynamic keys built from data.
    for (const l of LEVELS) expect(DICTS.en[`level.${l.id}`]).toBeDefined();
    for (const s of SKINS) expect(DICTS.en[`skin.${s.id}`]).toBeDefined();
    for (const b of ['crawler', 'frost', 'overseer']) expect(DICTS.en[`boss.${b}`]).toBeDefined();
  });

  it('every tutorial hint used by a level has a translation', async () => {
    for (const l of LEVELS)
      for (const h of (await l.load()).hints) expect(DICTS.en[`hint.${h.key}`], h.key).toBeDefined();
  });

  it('detects the browser language with English fallback', () => {
    expect(detectLanguage(['uk-UA', 'en'])).toBe('uk');
    expect(detectLanguage(['de-AT'])).toBe('de');
    expect(detectLanguage(['fr-FR', 'en-GB'])).toBe('en');
    expect(detectLanguage(['ja'])).toBe('en');
  });

  it('translates with parameters and falls back to the key', () => {
    setLanguage('uk');
    expect(t('menu.play')).toBe('Грати');
    expect(t('victory.earned', { n: 5 })).toBe('+5 кристалів');
    setLanguage('de');
    expect(t('menu.play')).toBe('Spielen');
    expect(t('missing.key')).toBe('missing.key');
    setLanguage('en');
  });
});

describe('auto quality', () => {
  it('drops resolution then preset when FPS is low, never oscillates back up', () => {
    const q = new AutoQuality('high');
    for (let i = 0; i < 70; i++) q.frame(1 / 30);
    expect(q.resolutionScale).toBeLessThan(1);
    expect(q.level).toBe('high');
    for (let i = 0; i < 60 * 20; i++) q.frame(1 / 30);
    expect(q.level).not.toBe('high');
    const lvl = q.level;
    for (let i = 0; i < 60 * 60; i++) q.frame(1 / 60);
    expect(['low', 'medium']).toContain(q.level);
    expect(q.level === lvl || q.level === 'medium').toBe(true);
  });

  it('stays put at a healthy frame rate', () => {
    const q = new AutoQuality('medium', 'high');
    for (let i = 0; i < 60 * 30; i++) q.frame(1 / 60);
    expect(q.level).toBe('high');
    expect(q.resolutionScale).toBe(1);
  });
});
