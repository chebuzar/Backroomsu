import '@fontsource/exo-2/400.css';
import '@fontsource/exo-2/800.css';
import './ui/styles.css';
import { GameRenderer } from './render/GameRenderer';
import { SaveStore, browserStore } from './save/save';
import { App } from './app/App';
import { detectLanguage, setLanguage, t } from './i18n/i18n';
import { initPhysics } from './sim/physics';

const boot = document.getElementById('boot')!;
const fill = boot.querySelector<HTMLElement>('.boot-fill')!;
const progress = (p: number) => (fill.style.width = `${Math.round(p * 100)}%`);

function showError(err: unknown): void {
  console.error(err);
  boot.innerHTML = '';
  const box = document.createElement('div');
  box.className = 'boot-text boot-error';
  const h2 = document.createElement('h2');
  h2.textContent = t('app.errorTitle');
  const p = document.createElement('p');
  p.textContent = t('app.errorText');
  box.append(h2, p);
  boot.appendChild(box);
}

async function main(): Promise<void> {
  const save = new SaveStore(browserStore());
  const s = save.data.settings;
  setLanguage(s.lang === 'auto' ? detectLanguage(navigator.languages ?? [navigator.language]) : s.lang);
  progress(0.15);
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  // ?webgl forces the WebGL 2 backend (useful for debugging / old drivers).
  const params = new URLSearchParams(location.search);
  const [renderer] = await Promise.all([GameRenderer.create(canvas, params.has('webgl')), initPhysics()]);
  progress(0.8);
  const app = new App(renderer, save, document.getElementById('ui')!);
  app.start();
  progress(1);

  // Test / debug hooks (enabled with ?e2e or in dev builds).
  if (import.meta.env.DEV || params.has('e2e')) {
    (window as unknown as Record<string, unknown>).__starHopper = {
      state: () => app.debugState(),
      autopilot: (on: boolean) => app.enableAutopilot(on),
      start: (id: string) => app.startLevel(id),
      memory: () => ({ ...renderer.renderer.info.memory }),
      perf: () => app.perf.report(),
      resetPerf: () => app.perf.reset(),
    };
  }
  setTimeout(() => boot.classList.add('done'), 150);
  setTimeout(() => boot.remove(), 800);
}

main().catch(showError);
