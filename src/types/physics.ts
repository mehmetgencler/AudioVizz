export interface FrequencyBandConfig {
  id: string;
  name: string;
  minFreq: number;
  maxFreq: number;
  spawnPosition: 'upper-axis' | 'mid-upper-axis' | 'middle-axis' | 'mid-lower-axis' | 'lower-axis' | 'upper-left' | 'upper-right' | 'left-center' | 'right-center' | 'lower-left' | 'lower-right';
  spawnLabel: string;
  color: string;
  borderColor: string;
  // Hierarchy: Lower freq -> larger, slower, longer lifetime
  radius: number; // in pixels (e.g. 28 -> 8)
  speed: number; // initial launch speed in px/s (e.g. 120 -> 420)
  lifetime: number; // in seconds (e.g. 7.0 -> 1.8)
  defaultThreshold: number; // 0.0 to 1.0 (normalized energy threshold)
}

export const FREQUENCY_BANDS: FrequencyBandConfig[] = [
  {
    id: 'sub_bass',
    name: '30–100 Hz',
    minFreq: 30,
    maxFreq: 100,
    spawnPosition: 'middle-axis',
    spawnLabel: 'Middle Axis (Center)',
    color: '#1e3a8a', // Dark Blue (Sub Bass)
    borderColor: '#3b82f6',
    radius: 28,
    speed: 30,
    lifetime: 1.2, // Small, responsive decay
    defaultThreshold: 0.35,
  },
  {
    id: 'bass',
    name: '100–200 Hz',
    minFreq: 100,
    maxFreq: 200,
    spawnPosition: 'middle-axis',
    spawnLabel: 'Middle Axis',
    color: '#dc2626', // Red (Bass)
    borderColor: '#ef4444',
    radius: 23,
    speed: 48,
    lifetime: 0.85,
    defaultThreshold: 0.35,
  },
  {
    id: 'low_mid',
    name: '200–500 Hz',
    minFreq: 200,
    maxFreq: 500,
    spawnPosition: 'lower-axis',
    spawnLabel: 'Lower Axis',
    color: '#c2410c', // Dark Orange (Low Mid)
    borderColor: '#ea580c',
    radius: 19,
    speed: 70,
    lifetime: 0.6,
    defaultThreshold: 0.35,
  },
  {
    id: 'mid',
    name: '500 Hz–2 kHz',
    minFreq: 500,
    maxFreq: 2000,
    spawnPosition: 'mid-upper-axis',
    spawnLabel: 'Mid-Upper Axis',
    color: '#16a34a', // Green (Mid)
    borderColor: '#22c55e',
    radius: 15,
    speed: 95,
    lifetime: 0.45,
    defaultThreshold: 0.35,
  },
  {
    id: 'high_mid',
    name: '2–5 kHz',
    minFreq: 2000,
    maxFreq: 5000,
    spawnPosition: 'mid-lower-axis',
    spawnLabel: 'Mid-Lower Axis',
    color: '#475569', // Gray (High Mid)
    borderColor: '#64748b',
    radius: 11,
    speed: 130,
    lifetime: 0.3,
    defaultThreshold: 0.35,
  },
  {
    id: 'treble',
    name: '5–20 kHz',
    minFreq: 5000,
    maxFreq: 20000,
    spawnPosition: 'upper-axis',
    spawnLabel: 'Upper Axis',
    color: '#000000', // Black (Treble)
    borderColor: '#334155',
    radius: 8,
    speed: 175,
    lifetime: 0.2,
    defaultThreshold: 0.35,
  },
];

export interface SpawnEvent {
  id: number;
  time: number; // in seconds
  bandIndex: number;
  seed: number; // for deterministic angular variation
}

export interface PhysicsBall {
  id: number;
  bandIndex: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  mass: number;
  spawnTime: number;
  lifetime: number;
  color: string;
  borderColor: string;
}

export interface BandAnalysisResult {
  times: Float32Array; // time points in seconds
  bandEnergies: Float32Array[]; // 6 arrays, each normalized 0.0 - 1.0
  rawBandEnergies: Float32Array[];
  thresholds: number[]; // threshold per band (0.0 - 1.0)
  events: SpawnEvent[];
}

export interface SimulationBounds {
  width: number;
  height: number;
}

export type SymmetryPattern = 'radial' | 'grid' | 'stereo' | 'infinity' | 'linear';

export interface PatternInfo {
  id: SymmetryPattern;
  name: string;
  description: string;
}

export const SYMMETRY_PATTERNS: PatternInfo[] = [
  {
    id: 'radial',
    name: 'Radial Rosette',
    description: 'Concentric geometric polygons (Diamond, Pentagon, Hexagon rings)',
  },
  {
    id: 'grid',
    name: 'Biaxial Grid',
    description: '4-quadrant corners, central quincunx & dual vertical columns',
  },
  {
    id: 'stereo',
    name: 'Stereo Clusters',
    description: 'Left and right stereo acoustic pods with center bridges',
  },
  {
    id: 'infinity',
    name: 'Infinity Ribbon',
    description: 'Symmetrical figure-8 / Lissajous harmonic curve',
  },
  {
    id: 'linear',
    name: 'Linear Axis',
    description: 'Horizontal symmetric alignment across center axis',
  },
];
