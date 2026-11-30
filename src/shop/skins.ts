export type HelmetStyle = 'antenna' | 'horns' | 'crown' | 'ears' | 'fin' | 'halo';

export interface Skin {
  id: string;
  /** Price in crystals (0 = owned from the start). */
  price: number;
  body: string;
  accent: string;
  visor: string;
  /** Neon glow colour (visor line, thrusters, chest light). */
  glow: string;
  /** Dash trail / particle colour. */
  trail: string;
  helmet: HelmetStyle;
  metalness?: number;
  /** Glow cycles through the rainbow. */
  rainbow?: boolean;
  /** Semi-transparent body. */
  ghost?: boolean;
}

export const SKINS: Skin[] = [
  {
    id: 'classic',
    price: 0,
    body: '#eef1ff',
    accent: '#3a7bff',
    visor: '#0d1238',
    glow: '#3ff0ff',
    trail: '#3ff0ff',
    helmet: 'antenna',
  },
  {
    id: 'nova',
    price: 100,
    body: '#ff8a3d',
    accent: '#3a2a55',
    visor: '#1a0f24',
    glow: '#ffd23f',
    trail: '#ffb13f',
    helmet: 'antenna',
  },
  {
    id: 'mint',
    price: 120,
    body: '#5cf2b0',
    accent: '#146b5a',
    visor: '#08221c',
    glow: '#b6ffe2',
    trail: '#5cf2b0',
    helmet: 'ears',
  },
  {
    id: 'crimson',
    price: 150,
    body: '#e0304e',
    accent: '#22222e',
    visor: '#14060c',
    glow: '#ff6b81',
    trail: '#ff3b5c',
    helmet: 'horns',
  },
  {
    id: 'midnight',
    price: 150,
    body: '#2a2f55',
    accent: '#8a7dff',
    visor: '#06061a',
    glow: '#a99bff',
    trail: '#8a7dff',
    helmet: 'fin',
  },
  {
    id: 'sakura',
    price: 180,
    body: '#ffc0dc',
    accent: '#ff4fa8',
    visor: '#2b0c1d',
    glow: '#ff86c4',
    trail: '#ff9ccd',
    helmet: 'ears',
  },
  {
    id: 'gold',
    price: 220,
    body: '#ffcf4a',
    accent: '#8a5a12',
    visor: '#1f1405',
    glow: '#fff1a6',
    trail: '#ffd84a',
    helmet: 'crown',
    metalness: 0.85,
  },
  {
    id: 'frost',
    price: 220,
    body: '#d3f6ff',
    accent: '#3fb3ff',
    visor: '#06223a',
    glow: '#8ff3ff',
    trail: '#bff6ff',
    helmet: 'fin',
  },
  {
    id: 'lava',
    price: 260,
    body: '#2e1d1d',
    accent: '#ff5a1f',
    visor: '#120606',
    glow: '#ff7a2a',
    trail: '#ff5a1f',
    helmet: 'horns',
  },
  {
    id: 'ghost',
    price: 300,
    body: '#cfeeff',
    accent: '#ffffff',
    visor: '#0c1a2a',
    glow: '#ffffff',
    trail: '#e6f7ff',
    helmet: 'halo',
    ghost: true,
  },
  {
    id: 'galaxy',
    price: 340,
    body: '#3b1d78',
    accent: '#ff4fd8',
    visor: '#0a0420',
    glow: '#ff7ae6',
    trail: '#c37bff',
    helmet: 'antenna',
  },
  {
    id: 'prism',
    price: 400,
    body: '#16161f',
    accent: '#ffffff',
    visor: '#050508',
    glow: '#ff00aa',
    trail: '#ffffff',
    helmet: 'halo',
    rainbow: true,
  },
];

export const DEFAULT_SKIN = 'classic';

export const getSkin = (id: string): Skin => SKINS.find((s) => s.id === id) ?? SKINS[0]!;

/** Crystal rewards (see economy test: everything is affordable at 100 %). */
export const REWARD = {
  perCrystal: 1,
  perCore: 30,
  perStar: 20,
} as const;
