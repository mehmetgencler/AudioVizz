import { SymmetryPattern } from './physics.ts';

export interface VisualizerPreset {
  id: string;
  name: string;
  timestamp: number;
  pattern: SymmetryPattern;
  thresholds: number[];
  lifetimes: number[];
  colors: string[];
  speeds: number[];
}

export const BUILT_IN_PRESETS: VisualizerPreset[] = [
  {
    id: 'preset-studio-light',
    name: 'Studio Light (Default)',
    timestamp: 1700000000000,
    pattern: 'linear',
    colors: ['#1e3a8a', '#dc2626', '#c2410c', '#16a34a', '#475569', '#000000'],
    speeds: [30, 48, 70, 95, 130, 175],
    lifetimes: [1.2, 0.85, 0.6, 0.45, 0.3, 0.2],
    thresholds: [0.35, 0.35, 0.35, 0.35, 0.35, 0.35],
  },
  {
    id: 'preset-cosmic-indigo',
    name: 'Cosmic Indigo',
    timestamp: 1700000000001,
    pattern: 'infinity',
    colors: ['#312e81', '#1d4ed8', '#0284c7', '#38bdf8', '#e0f2fe', '#ffffff'],
    speeds: [25, 40, 55, 75, 100, 140],
    lifetimes: [1.8, 1.3, 0.9, 0.7, 0.5, 0.35],
    thresholds: [0.3, 0.35, 0.35, 0.4, 0.4, 0.45],
  },
  {
    id: 'preset-cyber-neon',
    name: 'Cyber Neon Pulse',
    timestamp: 1700000000002,
    pattern: 'grid',
    colors: ['#4c1d95', '#7c3aed', '#ec4899', '#f43f5e', '#fb923c', '#fef08a'],
    speeds: [45, 65, 90, 120, 160, 210],
    lifetimes: [0.9, 0.65, 0.45, 0.35, 0.25, 0.18],
    thresholds: [0.4, 0.38, 0.35, 0.35, 0.32, 0.3],
  },
  {
    id: 'preset-solar-flare',
    name: 'Solar Flare',
    timestamp: 1700000000003,
    pattern: 'stereo',
    colors: ['#7c2d12', '#c2410c', '#ea580c', '#f97316', '#fbbf24', '#fef3c7'],
    speeds: [35, 50, 75, 105, 145, 190],
    lifetimes: [1.4, 1.0, 0.75, 0.55, 0.38, 0.25],
    thresholds: [0.32, 0.35, 0.35, 0.38, 0.4, 0.42],
  },
  {
    id: 'preset-rainbow-spectrum',
    name: 'Rainbow Spectrum',
    timestamp: 1700000000004,
    pattern: 'linear',
    colors: ['#7e22ce', '#3b82f6', '#06b6d4', '#10b981', '#eab308', '#ef4444'],
    speeds: [30, 48, 70, 95, 130, 175],
    lifetimes: [1.2, 0.85, 0.6, 0.45, 0.3, 0.2],
    thresholds: [0.35, 0.35, 0.35, 0.35, 0.35, 0.35],
  },
];
