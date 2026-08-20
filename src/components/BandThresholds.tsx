import React from 'react';
import { FREQUENCY_BANDS, FrequencyBandConfig } from '../types/physics.ts';
import { Sliders, Palette, Zap, Clock, Gauge } from 'lucide-react';

export interface ColorPreset {
  id: string;
  name: string;
  colors: string[];
}

export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  let clean = hex.replace('#', '');
  if (clean.length === 3) {
    clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
  }
  const r = (parseInt(clean.substring(0, 2), 16) || 0) / 255;
  const g = (parseInt(clean.substring(2, 4), 16) || 0) / 255;
  const b = (parseInt(clean.substring(4, 6), 16) || 0) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function hslToHex(h: number, s: number, l: number): string {
  const normH = ((h % 360) + 360) % 360;
  const normS = Math.max(0, Math.min(100, s)) / 100;
  const normL = Math.max(0, Math.min(100, l)) / 100;

  const c = (1 - Math.abs(2 * normL - 1)) * normS;
  const x = c * (1 - Math.abs(((normH / 60) % 2) - 1));
  const m = normL - c / 2;

  let rPrime = 0;
  let gPrime = 0;
  let bPrime = 0;

  if (0 <= normH && normH < 60) {
    rPrime = c;
    gPrime = x;
    bPrime = 0;
  } else if (60 <= normH && normH < 120) {
    rPrime = x;
    gPrime = c;
    bPrime = 0;
  } else if (120 <= normH && normH < 180) {
    rPrime = 0;
    gPrime = c;
    bPrime = x;
  } else if (180 <= normH && normH < 240) {
    rPrime = 0;
    gPrime = x;
    bPrime = c;
  } else if (240 <= normH && normH < 300) {
    rPrime = x;
    gPrime = 0;
    bPrime = c;
  } else if (300 <= normH && normH < 360) {
    rPrime = c;
    gPrime = 0;
    bPrime = x;
  }

  const r = Math.round((rPrime + m) * 255);
  const g = Math.round((gPrime + m) * 255);
  const b = Math.round((bPrime + m) * 255);

  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export const COLOR_PRESETS: ColorPreset[] = [
  {
    id: 'studio_light',
    name: 'Studio Light (Default)',
    colors: ['#1e3a8a', '#dc2626', '#c2410c', '#16a34a', '#475569', '#000000'],
  },
  {
    id: 'spectral',
    name: 'Rainbow Spectrum',
    colors: ['#7e22ce', '#3b82f6', '#06b6d4', '#10b981', '#eab308', '#ef4444'],
  },
  {
    id: 'neon',
    name: 'Cyber Neon',
    colors: ['#4c1d95', '#7c3aed', '#ec4899', '#f43f5e', '#fb923c', '#fef08a'],
  },
  {
    id: 'emerald',
    name: 'Aurora Emerald',
    colors: ['#064e3b', '#047857', '#10b981', '#34d399', '#6ee7b7', '#ecfdf5'],
  },
  {
    id: 'sunset',
    name: 'Solar Flare',
    colors: ['#7c2d12', '#c2410c', '#ea580c', '#f97316', '#fbbf24', '#fef3c7'],
  },
  {
    id: 'cosmic',
    name: 'Cosmic Indigo',
    colors: ['#312e81', '#1d4ed8', '#0284c7', '#38bdf8', '#e0f2fe', '#ffffff'],
  },
];

interface BandThresholdsProps {
  thresholds: number[];
  lifetimes: number[];
  colors: string[];
  speeds: number[];
  currentEnergies: number[];
  activeTriggers: boolean[];
  onThresholdChange: (bandIndex: number, newThreshold: number) => void;
  onLifetimeChange: (bandIndex: number, newLifetime: number) => void;
  onColorChange: (bandIndex: number, newColor: string) => void;
  onSpeedChange: (bandIndex: number, newSpeed: number) => void;
  onApplyPreset: (colors: string[]) => void;
  onResetDefaults: () => void;
}

const REGION_SCALE_PERCENT = [
  'Middle Axis (Center)',
  'Middle Axis (2 Circles)',
  'Lower Axis (3 Circles)',
  'Mid-Upper Axis (4 Circles)',
  'Mid-Lower Axis (5 Circles)',
  'Upper Axis (6 Circles)',
];

export const BandThresholds: React.FC<BandThresholdsProps> = ({
  thresholds,
  lifetimes,
  colors,
  speeds,
  currentEnergies,
  activeTriggers,
  onThresholdChange,
  onLifetimeChange,
  onColorChange,
  onSpeedChange,
  onApplyPreset,
  onResetDefaults,
}) => {
  return (
    <div id="band-thresholds-panel" className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 sm:p-4 flex flex-col gap-3.5">
      {/* Header & Quick Palette Presets */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-2 border-b border-slate-800/80">
        <div>
          <h3 className="text-xs sm:text-sm font-semibold text-slate-200 flex items-center gap-1.5">
            <Sliders className="w-4 h-4 text-indigo-400" />
            Per-Band Controls (Color, Expansion Speed, Threshold & Decay)
          </h3>
          <p className="text-[11px] sm:text-xs text-slate-400">
            Infinite expansion with no area cap. Customize colors and expansion speed for each of the 6 frequency bands.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Color Presets */}
          <div className="flex items-center gap-1.5 bg-slate-950/70 border border-slate-800 rounded-lg px-2 py-1">
            <Palette className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="text-[10px] text-slate-400 font-medium">Palettes:</span>
            <div className="flex items-center gap-1">
              {COLOR_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  id={`btn-preset-${preset.id}`}
                  onClick={() => onApplyPreset(preset.colors)}
                  title={preset.name}
                  className="group flex items-center p-1 rounded hover:bg-slate-800 transition-colors"
                >
                  <div className="flex h-3 w-5 rounded overflow-hidden border border-slate-700">
                    {preset.colors.slice(0, 4).map((c, i) => (
                      <span key={i} className="flex-1 h-full" style={{ backgroundColor: c }} />
                    ))}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <button
            id="btn-reset-thresholds"
            onClick={onResetDefaults}
            className="text-xs text-slate-400 hover:text-slate-200 hover:underline px-2.5 py-1 rounded bg-slate-800 border border-slate-700 min-h-[30px] flex items-center transition-colors"
          >
            Reset Defaults
          </button>
        </div>
      </div>

      {/* 6 Band Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {FREQUENCY_BANDS.map((band: FrequencyBandConfig, idx: number) => {
          const threshold = thresholds[idx] ?? band.defaultThreshold;
          const lifetime = lifetimes[idx] ?? band.lifetime;
          const color = colors[idx] ?? band.color;
          const speed = speeds[idx] ?? band.speed;
          const energy = currentEnergies[idx] ?? 0;
          const isTriggered = activeTriggers[idx];
          const hsl = hexToHsl(color);

          return (
            <div
              key={band.id}
              id={`band-card-${band.id}`}
              className={`p-3 rounded-lg border transition-all flex flex-col justify-between gap-2.5 ${
                isTriggered
                  ? 'bg-slate-800/90 border-slate-600 shadow-md ring-1 ring-slate-500/40'
                  : 'bg-slate-950/70 border-slate-800'
              }`}
            >
              {/* Header: Title & Circle Layout */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-3 h-3 rounded-full border border-slate-600 shadow-xs shrink-0"
                    style={{ backgroundColor: color }}
                  />
                  <span className="text-xs font-semibold text-slate-200 truncate">{band.name}</span>
                </div>
                <span className="text-[10px] font-mono text-slate-400 shrink-0">
                  {idx === 0 ? 'Center' : `Band ${idx + 1}`}
                </span>
              </div>

              {/* Layout description */}
              <div className="flex items-center justify-between text-[10px] text-slate-400 bg-slate-900/90 px-2 py-0.5 rounded border border-slate-800/80">
                <span>Layout:</span>
                <span className="text-slate-200 font-mono font-medium">{REGION_SCALE_PERCENT[idx]}</span>
              </div>

              {/* Live Energy Meter Bar with Threshold marker */}
              <div className="relative w-full h-2 bg-slate-900 rounded overflow-hidden border border-slate-800">
                <div
                  className="h-full transition-all duration-75"
                  style={{
                    width: `${Math.min(100, Math.round(energy * 100))}%`,
                    backgroundColor: energy >= threshold ? color : `${color}66`,
                  }}
                />
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-amber-400 z-10 shadow-[0_0_2px_rgba(0,0,0,0.8)] pointer-events-none"
                  style={{ left: `${Math.round(threshold * 100)}%` }}
                />
              </div>

              {/* Color Control Section with Rainbow Hue Spectrum Slider & Tone */}
              <div className="flex flex-col gap-1.5 pt-1 border-t border-slate-800/80">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Palette className="w-3 h-3 text-slate-400" /> Color:
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-slate-200 font-semibold">{color.toUpperCase()}</span>
                    {/* Native Picker Swatch */}
                    <label
                      htmlFor={`color-input-${band.id}`}
                      className="relative cursor-pointer w-3.5 h-3.5 rounded-full border border-slate-600 shadow-xs shrink-0 overflow-hidden flex items-center justify-center hover:scale-110 transition-transform"
                      title={`Open color picker for ${band.name}`}
                    >
                      <span
                        className="w-full h-full block"
                        style={{ backgroundColor: color }}
                      />
                      <input
                        id={`color-input-${band.id}`}
                        type="color"
                        value={color}
                        onChange={(e) => onColorChange(idx, e.target.value)}
                        className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                      />
                    </label>
                  </div>
                </div>

                {/* Hue Rainbow Spectrum Slider */}
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center justify-between text-[9px] text-slate-400">
                    <span>Hue Slider</span>
                    <span className="font-mono text-slate-300">{hsl.h}°</span>
                  </div>
                  <input
                    id={`hue-slider-${band.id}`}
                    type="range"
                    min="0"
                    max="360"
                    step="1"
                    value={hsl.h}
                    onChange={(e) => {
                      const newHue = parseInt(e.target.value, 10);
                      const s = hsl.s > 10 ? hsl.s : 85;
                      const l = (hsl.l > 8 && hsl.l < 92) ? hsl.l : 45;
                      onColorChange(idx, hslToHex(newHue, s, l));
                    }}
                    className="w-full h-2 rounded-lg appearance-none cursor-pointer min-h-[22px]"
                    style={{
                      background: 'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
                    }}
                  />
                </div>

                {/* Tone / Lightness Slider (Allows getting black, darks, and bright tones) */}
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center justify-between text-[9px] text-slate-400">
                    <span>Tone / Brightness</span>
                    <span className="font-mono text-slate-300">{hsl.l}%</span>
                  </div>
                  <input
                    id={`lightness-slider-${band.id}`}
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    value={hsl.l}
                    onChange={(e) => {
                      const newL = parseInt(e.target.value, 10);
                      onColorChange(idx, hslToHex(hsl.h, hsl.s || 85, newL));
                    }}
                    className="w-full h-1.5 rounded-lg appearance-none cursor-pointer min-h-[20px]"
                    style={{
                      background: `linear-gradient(to right, #000000 0%, ${hslToHex(hsl.h, hsl.s || 85, 50)} 50%, #ffffff 100%)`,
                    }}
                  />
                </div>
              </div>

              {/* Speed Slider */}
              <div className="flex flex-col gap-0.5 pt-1 border-t border-slate-800/80">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Gauge className="w-3 h-3 text-cyan-400" /> Speed:
                  </span>
                  <span className="font-mono text-cyan-400 font-medium">
                    {Math.round(speed)} px/s
                  </span>
                </div>
                <input
                  id={`speed-slider-${band.id}`}
                  type="range"
                  min="5"
                  max="400"
                  step="1"
                  value={speed}
                  onChange={(e) => onSpeedChange(idx, parseFloat(e.target.value))}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500 min-h-[22px]"
                />
              </div>

              {/* Lifetime / Decay Slider */}
              <div className="flex flex-col gap-0.5 pt-1 border-t border-slate-800/80">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-amber-400" /> Decay:
                  </span>
                  <span className="font-mono text-amber-400 font-medium">
                    {lifetime < 1 ? `${lifetime.toFixed(2)}s` : `${lifetime.toFixed(1)}s`}
                  </span>
                </div>
                <input
                  id={`lifetime-slider-${band.id}`}
                  type="range"
                  min="0.05"
                  max="6.0"
                  step="0.01"
                  value={lifetime}
                  onChange={(e) => onLifetimeChange(idx, parseFloat(e.target.value))}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-amber-500 min-h-[22px]"
                />
              </div>

              {/* Threshold Slider */}
              <div className="flex flex-col gap-0.5 pt-1 border-t border-slate-800/80">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Zap className="w-3 h-3 text-indigo-400" /> Threshold:
                  </span>
                  <span className="font-mono text-indigo-300 font-medium">
                    {Math.round(threshold * 100)}%
                  </span>
                </div>
                <input
                  id={`threshold-slider-${band.id}`}
                  type="range"
                  min="0.05"
                  max="0.95"
                  step="0.01"
                  value={threshold}
                  onChange={(e) => onThresholdChange(idx, parseFloat(e.target.value))}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500 min-h-[22px]"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
