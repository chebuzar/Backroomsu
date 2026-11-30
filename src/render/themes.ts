import type { ThemeId } from '../sim/levelTypes';

export interface Theme {
  skyTop: string;
  skyHorizon: string;
  skyBottom: string;
  nebula: string[];
  fog: string;
  fogNear: number;
  fogFar: number;
  hemiSky: string;
  hemiGround: string;
  sun: string;
  sunIntensity: number;
  top: string;
  side: string;
  under: string;
  neon: string;
  accent: string;
  ice: string;
  metal: string;
  metalSide: string;
  rock: string;
  planet: { color: string; ring?: string; size: number; pos: [number, number, number] }[];
  dust: string;
}

export const THEMES: Record<ThemeId, Theme> = {
  moon: {
    skyTop: '#05061a',
    skyHorizon: '#2a1a5e',
    skyBottom: '#0b0a24',
    nebula: ['#5a2ca8', '#1f5fbf', '#c23a9a'],
    fog: '#1b1640',
    fogNear: 60,
    fogFar: 240,
    hemiSky: '#8fa6ff',
    hemiGround: '#2a2048',
    sun: '#fff1dc',
    sunIntensity: 2.4,
    top: '#a7accd',
    side: '#5b5f8a',
    under: '#2c2c52',
    neon: '#3ff0ff',
    accent: '#ff4fd8',
    ice: '#bfefff',
    metal: '#8c93a8',
    metalSide: '#4b5163',
    rock: '#6e6a92',
    planet: [
      { color: '#3e7bd9', size: 38, pos: [-160, 40, 260], ring: '#9fd3ff' },
      { color: '#c4577a', size: 14, pos: [150, 90, 200] },
    ],
    dust: '#b9c8ff',
  },
  ice: {
    skyTop: '#03142b',
    skyHorizon: '#1b5b86',
    skyBottom: '#071a33',
    nebula: ['#1fd6c8', '#3a6cff', '#b04bff'],
    fog: '#12385c',
    fogNear: 50,
    fogFar: 220,
    hemiSky: '#bdf2ff',
    hemiGround: '#20406a',
    sun: '#e8fbff',
    sunIntensity: 2.2,
    top: '#e9f8ff',
    side: '#79aed4',
    under: '#2a4f7a',
    neon: '#7dfcff',
    accent: '#c08bff',
    ice: '#a8ecff',
    metal: '#9ab0c8',
    metalSide: '#506680',
    rock: '#6b8fb3',
    planet: [
      { color: '#7fe3ff', size: 55, pos: [190, 30, 280], ring: '#e6f9ff' },
      { color: '#9b7bff', size: 12, pos: [-140, 110, 180] },
    ],
    dust: '#e8fbff',
  },
  factory: {
    skyTop: '#12040c',
    skyHorizon: '#5c1636',
    skyBottom: '#1a0612',
    nebula: ['#ff3d6e', '#ff8a1f', '#7a2cff'],
    fog: '#2a0a1e',
    fogNear: 45,
    fogFar: 200,
    hemiSky: '#ffb3a1',
    hemiGround: '#2a1020',
    sun: '#ffd9b8',
    sunIntensity: 2.3,
    top: '#6d7384',
    side: '#363a47',
    under: '#1c1d26',
    neon: '#ff8a1f',
    accent: '#ff2d6f',
    ice: '#bfefff',
    metal: '#7b8294',
    metalSide: '#3a3f4d',
    rock: '#4f4a5c',
    planet: [{ color: '#ff6a3d', size: 60, pos: [-200, 60, 300], ring: '#ffb27a' }],
    dust: '#ffb27a',
  },
};
