import {
  ACESFilmicToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  RenderPipeline,
  Scene,
  WebGPURenderer,
} from 'three/webgpu';
import { pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import type { QualityPreset } from '../quality/quality';

const WEBGL_FLAG = 'star-hopper.forceWebGL';

const sessionStorageGet = (k: string): string | null => {
  try {
    return sessionStorage.getItem(k);
  } catch {
    return null;
  }
};
const sessionStorageSet = (k: string, v: string): void => {
  try {
    sessionStorage.setItem(k, v);
  } catch {
    /* ignore */
  }
};

/**
 * Checks that WebGPU really works (an adapter can exist on hardware that then fails),
 * by submitting a tiny clear pass. Anything unexpected → use the WebGL 2 backend.
 */
async function probeWebGPU(timeoutMs = 2000): Promise<boolean> {
  const gpu = (navigator as Navigator & { gpu?: GPU }).gpu;
  if (!gpu) return false;
  const attempt = async (): Promise<boolean> => {
    const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) return false;
    const device = await adapter.requestDevice();
    let lost = false;
    void device.lost.then(() => (lost = true));
    const tex = device.createTexture({
      size: [4, 4],
      format: 'rgba8unorm',
      usage: 0x10 /* GPUTextureUsage.RENDER_ATTACHMENT */,
    });
    const enc = device.createCommandEncoder();
    const p = enc.beginRenderPass({
      colorAttachments: [
        { view: tex.createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } },
      ],
    });
    p.end();
    device.queue.submit([enc.finish()]);
    await device.queue.onSubmittedWorkDone();
    tex.destroy();
    const ok = !lost;
    device.destroy();
    return ok;
  };
  try {
    return await Promise.race([
      attempt(),
      new Promise<boolean>((r) => setTimeout(() => r(false), timeoutMs)),
    ]);
  } catch {
    return false;
  }
}

/**
 * Owns the WebGPURenderer (falls back to WebGL 2 automatically), the post-processing
 * pipeline (bloom) and the single scene/camera used for menus and levels.
 */
export class GameRenderer {
  readonly renderer: WebGPURenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(60, 16 / 9, 0.1, 2000);
  private pipeline: RenderPipeline | null = null;
  private bloomEnabled = true;
  private preset: QualityPreset | null = null;
  private resolutionScale = 1;
  private width = 1;
  private height = 1;

  private constructor(
    readonly canvas: HTMLCanvasElement,
    forceWebGL: boolean,
  ) {
    this.renderer = new WebGPURenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      forceWebGL,
    });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
  }

  static async create(canvas: HTMLCanvasElement, forceWebGL = false): Promise<GameRenderer> {
    let useWebGL = forceWebGL || sessionStorageGet(WEBGL_FLAG) === '1';
    if (!useWebGL) useWebGL = !(await probeWebGPU());
    const r = new GameRenderer(canvas, useWebGL);
    await r.renderer.init();
    // If the GPU device is lost mid-game (driver reset, browser bug), reload on WebGL 2.
    r.renderer.onDeviceLost = () => {
      sessionStorageSet(WEBGL_FLAG, '1');
      location.reload();
    };
    r.buildPipeline();
    return r;
  }

  get backendName(): 'WebGPU' | 'WebGL2' {
    const backend = this.renderer.backend as { isWebGPUBackend?: boolean };
    return backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
  }

  private buildPipeline(): void {
    const scenePass = pass(this.scene, this.camera);
    const color = scenePass.getTextureNode('output');
    const glow = bloom(color, 0.7, 0.35, 0.85);
    this.pipeline = new RenderPipeline(this.renderer, color.add(glow));
  }

  applyQuality(preset: QualityPreset, resolutionScale = 1): void {
    this.preset = preset;
    this.resolutionScale = resolutionScale;
    this.bloomEnabled = preset.bloom;
    this.resize(this.width, this.height);
  }

  get shadows(): boolean {
    return this.preset?.shadows ?? false;
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const maxPr = this.preset?.maxPixelRatio ?? 1.5;
    this.renderer.setPixelRatio(Math.max(0.5, Math.min(dpr, maxPr) * this.resolutionScale));
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    // Wider vertical FOV on portrait-ish / narrow screens keeps the hero readable.
    this.camera.fov = this.camera.aspect < 1.2 ? 70 : 60;
    this.camera.updateProjectionMatrix();
  }

  render(): void {
    if (this.bloomEnabled && this.pipeline) this.pipeline.render();
    else this.renderer.render(this.scene, this.camera);
  }

  get info(): { drawCalls: number; triangles: number } {
    const r = this.renderer.info.render as { drawCalls?: number; calls?: number; triangles?: number };
    return { drawCalls: r.drawCalls ?? r.calls ?? 0, triangles: r.triangles ?? 0 };
  }

  dispose(): void {
    this.pipeline?.dispose();
    this.renderer.dispose();
  }
}
