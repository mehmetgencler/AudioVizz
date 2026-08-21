import { FREQUENCY_BANDS, SimulationBounds, SpawnEvent, SymmetryPattern } from '../types/physics.ts';

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16),
    };
  }
  return {
    r: parseInt(clean.substring(0, 2), 16) || 0,
    g: parseInt(clean.substring(2, 4), 16) || 0,
    b: parseInt(clean.substring(4, 6), 16) || 0,
  };
}

// Precomputed RGB values for all 6 frequency bands
export const BAND_RGBS: RGB[] = FREQUENCY_BANDS.map((b) => hexToRgb(b.color));

/**
 * Circle layout configuration per frequency band:
 * - Band 0 (Sub Bass): 1 big center circle
 * - Band 1 (Bass): 2 separate circles
 * - Band 2 (Low Mid): 3 separate circles
 * - Band 3 (Mid): 4 separate circles
 * - Band 4 (High Mid): 5 separate circles
 * - Band 5 (Treble): 6 separate circles
 */
export interface BandCircleLayout {
  bandIndex: number;
  name: string;
  circleCount: number;
  maxRadiusRatio: number;
  color: string;
  rgb: RGB;
}

export const BAND_CIRCLE_LAYOUTS: BandCircleLayout[] = [
  { bandIndex: 0, name: 'Sub Bass', circleCount: 1, maxRadiusRatio: 0.72, color: '#1e3a8a', rgb: { r: 30, g: 58, b: 138 } }, // Dark Blue
  { bandIndex: 1, name: 'Bass', circleCount: 2, maxRadiusRatio: 0.52, color: '#dc2626', rgb: { r: 220, g: 38, b: 38 } }, // Red
  { bandIndex: 2, name: 'Low Mid', circleCount: 3, maxRadiusRatio: 0.42, color: '#c2410c', rgb: { r: 194, g: 65, b: 12 } }, // Dark Orange
  { bandIndex: 3, name: 'Mid', circleCount: 4, maxRadiusRatio: 0.35, color: '#16a34a', rgb: { r: 22, g: 163, b: 74 } }, // Green
  { bandIndex: 4, name: 'High Mid', circleCount: 5, maxRadiusRatio: 0.28, color: '#475569', rgb: { r: 71, g: 85, b: 105 } }, // Gray
  { bandIndex: 5, name: 'Treble', circleCount: 6, maxRadiusRatio: 0.22, color: '#000000', rgb: { r: 0, g: 0, b: 0 } }, // Black
];

export interface CircleCenter {
  x: number;
  y: number;
}

/**
 * Calculates symmetrical center positions for a given band index across canvas dimensions
 */
export function getBandCenters(
  width: number,
  height: number,
  bandIndex: number,
  pattern: SymmetryPattern = 'linear'
): CircleCenter[] {
  const layout = BAND_CIRCLE_LAYOUTS[bandIndex];
  if (!layout) return [{ x: width * 0.5, y: height * 0.5 }];

  const count = layout.circleCount;
  const cx = width * 0.5;
  const cy = height * 0.5;
  const minDim = Math.min(width, height);
  const centers: CircleCenter[] = [];

  const yTreble = height * 0.14;
  const yMidUpper = height * 0.32;
  const yMiddle = height * 0.50;
  const yMidLower = height * 0.68;
  const yLowMid = height * 0.86;

  switch (pattern) {
    case 'linear':
    default: {
      if (bandIndex === 0) {
        return [{ x: cx, y: yMiddle }];
      } else if (bandIndex === 1) {
        const spread = width * 0.22;
        return [
          { x: cx - spread, y: yMiddle },
          { x: cx + spread, y: yMiddle },
        ];
      } else if (bandIndex === 2) {
        const spacing = width / (count + 1);
        for (let i = 1; i <= count; i++) {
          centers.push({ x: spacing * i, y: yLowMid });
        }
        return centers;
      } else if (bandIndex === 3) {
        const spacing = width / (count + 1);
        for (let i = 1; i <= count; i++) {
          centers.push({ x: spacing * i, y: yMidUpper });
        }
        return centers;
      } else if (bandIndex === 4) {
        const spacing = width / (count + 1);
        for (let i = 1; i <= count; i++) {
          centers.push({ x: spacing * i, y: yMidLower });
        }
        return centers;
      } else if (bandIndex === 5) {
        const spacing = width / (count + 1);
        for (let i = 1; i <= count; i++) {
          centers.push({ x: spacing * i, y: yTreble });
        }
        return centers;
      }
      return [{ x: cx, y: cy }];
    }

    case 'radial': {
      if (count === 1) {
        return [{ x: cx, y: cy }];
      }
      const ringRadius = (0.08 + bandIndex * 0.055) * minDim;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
        centers.push({
          x: cx + Math.cos(angle) * ringRadius,
          y: cy + Math.sin(angle) * ringRadius,
        });
      }
      return centers;
    }

    case 'grid': {
      const cols = Math.min(count, 3);
      const rows = Math.ceil(count / cols);
      const cellW = (width * 0.7) / Math.max(1, cols);
      const cellH = (height * 0.7) / Math.max(1, rows);
      const startX = cx - ((cols - 1) * cellW) / 2;
      const startY = cy - ((rows - 1) * cellH) / 2;

      for (let i = 0; i < count; i++) {
        const r = Math.floor(i / cols);
        const c = i % cols;
        centers.push({
          x: startX + c * cellW,
          y: startY + r * cellH,
        });
      }
      return centers;
    }

    case 'stereo': {
      if (count === 1) return [{ x: cx, y: cy }];
      const halfCount = Math.ceil(count / 2);
      const isLeft = bandIndex % 2 === 0;
      const xBase = isLeft ? cx - width * 0.25 : cx + width * 0.25;
      const yStep = height / (halfCount + 1);
      for (let i = 1; i <= halfCount; i++) {
        centers.push({ x: xBase, y: yStep * i });
      }
      return centers;
    }

    case 'infinity': {
      if (count === 1) return [{ x: cx, y: cy }];
      const a = width * 0.28;
      for (let i = 0; i < count; i++) {
        const t = (i / count) * Math.PI * 2;
        const denom = 1 + Math.sin(t) * Math.sin(t);
        const x = cx + (a * Math.cos(t)) / denom;
        const y = cy + (a * Math.sin(t) * Math.cos(t)) / denom;
        centers.push({ x, y });
      }
      return centers;
    }
  }
}

/**
 * Pure Deterministic Canvas Rendering Engine with O(log N) Binary Search Event Window
 */
export function renderSimulationFrame(
  ctx: CanvasRenderingContext2D,
  bounds: SimulationBounds,
  currentTime: number,
  events: SpawnEvent[],
  lifetimes?: number[],
  activeBandTriggers?: boolean[],
  bandEnergies?: number[],
  triggerDecays?: number[],
  pattern: SymmetryPattern = 'linear',
  colors?: string[],
  speeds?: number[]
): void {
  const { width, height } = bounds;
  const scaleX = width / 1280;
  const scaleY = height / 720;
  const scaleFactor = Math.min(scaleX, scaleY);
  const numBands = FREQUENCY_BANDS.length;

  // 1. Deep solid black background
  ctx.save();
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  // 2. Compute activations per band
  const activations: number[] = [];
  for (let b = 0; b < numBands; b++) {
    const energy = bandEnergies ? Math.min(1.0, Math.max(0, bandEnergies[b] || 0)) : 0;
    const isTriggered = activeBandTriggers ? !!activeBandTriggers[b] : false;
    const decay = triggerDecays ? Math.min(1.0, Math.max(0, triggerDecays[b] || 0)) : isTriggered ? 1.0 : 0;
    const act = Math.min(1.0, energy * 0.55 + decay * 0.75);
    activations.push(act);
  }

  // 3. Screen composite mode for additive RGB color mixing
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  // Baseline ambient glows at symmetrical centers
  for (let b = 0; b < numBands; b++) {
    const layout = BAND_CIRCLE_LAYOUTS[b] || BAND_CIRCLE_LAYOUTS[0];
    const rgb = (colors && colors[b]) ? hexToRgb(colors[b]) : (layout ? layout.rgb : { r: 120, g: 120, b: 120 });
    const act = Math.min(1.0, Math.max(0, activations[b] || 0));
    const centers = getBandCenters(width, height, b, pattern);
    const baseRadius = Math.max(2, (14 + 32 * act) * scaleFactor);

    for (let c = 0; c < centers.length; c++) {
      const center = centers[c];
      const cx = Number.isFinite(center.x) ? center.x : width * 0.5;
      const cy = Number.isFinite(center.y) ? center.y : height * 0.5;
      const glowR = Math.max(1, baseRadius * 1.5);

      try {
        ctx.beginPath();
        ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
        const bgGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowR);
        const alpha = Math.min(1.0, Math.max(0, 0.08 + act * 0.25));
        bgGrad.addColorStop(0, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`);
        bgGrad.addColorStop(1, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0)`);
        ctx.fillStyle = bgGrad;
        ctx.fill();
      } catch (_) {
        // Fallback solid fill if gradient creation fails on extreme canvas dimensions
        ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.1)`;
        ctx.fill();
      }
    }
  }

  // Render active expanding circles using binary search event window
  if (events && events.length > 0) {
    // Find maximum configured lifetime across all bands
    let maxLifetime = 2.0;
    if (lifetimes) {
      for (let b = 0; b < lifetimes.length; b++) {
        if (lifetimes[b] && lifetimes[b] > maxLifetime) maxLifetime = lifetimes[b];
      }
    }

    const minActiveTime = currentTime - maxLifetime;

    // Binary search for first event whose time >= minActiveTime
    let left = 0;
    let right = events.length - 1;
    let startIdx = 0;

    while (left <= right) {
      const mid = (left + right) >> 1;
      if (events[mid].time >= minActiveTime) {
        startIdx = mid;
        right = mid - 1;
      } else {
        left = mid + 1;
      }
    }

    // Only iterate active events within the current temporal window
    for (let i = startIdx; i < events.length; i++) {
      const ev = events[i];
      if (ev.time > currentTime) break; // Break early since events are sorted

      const bandIdx = Math.max(0, Math.min(numBands - 1, ev.bandIndex));
      const bandLifetime = (lifetimes && lifetimes[bandIdx] != null && lifetimes[bandIdx] > 0)
        ? lifetimes[bandIdx]
        : (FREQUENCY_BANDS[bandIdx]?.lifetime || 1.0);
      const age = currentTime - ev.time;

      if (age < 0 || age >= bandLifetime) continue;

      const u = Math.min(1.0, Math.max(0, age / bandLifetime));
      const bandSpeed = (speeds && speeds[bandIdx] != null) ? speeds[bandIdx] : (FREQUENCY_BANDS[bandIdx]?.speed || 150);

      const layout = BAND_CIRCLE_LAYOUTS[bandIdx] || BAND_CIRCLE_LAYOUTS[0];
      const rgb = (colors && colors[bandIdx]) ? hexToRgb(colors[bandIdx]) : (layout ? layout.rgb : BAND_RGBS[bandIdx]);
      const energy = (bandEnergies && bandEnergies[bandIdx] != null) ? Math.min(1, Math.max(0, bandEnergies[bandIdx])) : 0.5;

      const startRadius = (bandIdx === 0 ? 25 : 10) * scaleFactor;
      const currentRadius = Math.max(1, startRadius + (age * bandSpeed * scaleFactor));

      const fadeFactor = Math.pow(Math.max(0, 1 - u), 0.7);
      const fillAlpha = Math.min(0.85, Math.max(0, (0.35 + 0.45 * energy) * fadeFactor));
      const strokeAlpha = Math.min(1.0, Math.max(0, (0.55 + 0.45 * energy) * fadeFactor));

      const centers = getBandCenters(width, height, bandIdx, pattern);

      for (let c = 0; c < centers.length; c++) {
        const center = centers[c];
        const cx = Number.isFinite(center.x) ? center.x : width * 0.5;
        const cy = Number.isFinite(center.y) ? center.y : height * 0.5;
        const safeR = Math.max(0.5, currentRadius);

        try {
          ctx.beginPath();
          ctx.arc(cx, cy, safeR, 0, Math.PI * 2);
          const fillGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, safeR);
          fillGrad.addColorStop(0, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${fillAlpha * 0.85})`);
          fillGrad.addColorStop(0.7, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${fillAlpha * 0.45})`);
          fillGrad.addColorStop(1, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0)`);
          ctx.fillStyle = fillGrad;
          ctx.fill();
        } catch (_) {
          ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${fillAlpha * 0.3})`;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(cx, cy, safeR, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${strokeAlpha})`;
        ctx.lineWidth = Math.max(1.0, (3.2 * (1 - u * 0.5)) * scaleFactor);
        ctx.stroke();
      }
    }
  }

  // Draw crisp center anchor nodes
  for (let b = 0; b < numBands; b++) {
    const layout = BAND_CIRCLE_LAYOUTS[b] || BAND_CIRCLE_LAYOUTS[0];
    const rgb = (colors && colors[b]) ? hexToRgb(colors[b]) : (layout ? layout.rgb : { r: 120, g: 120, b: 120 });
    const act = Math.min(1.0, Math.max(0, activations[b] || 0));
    const centers = getBandCenters(width, height, b, pattern);
    const nodeRadius = Math.max(2, (4.5 + 4.5 * act) * scaleFactor);

    for (let c = 0; c < centers.length; c++) {
      const center = centers[c];
      const cx = Number.isFinite(center.x) ? center.x : width * 0.5;
      const cy = Number.isFinite(center.y) ? center.y : height * 0.5;

      ctx.beginPath();
      ctx.arc(cx, cy, nodeRadius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Math.min(1, 0.8 + act * 0.2)})`;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx, cy, nodeRadius + 2 * scaleFactor, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 255, 255, ${Math.min(1, 0.4 + act * 0.6)})`;
      ctx.lineWidth = Math.max(0.5, 1.2 * scaleFactor);
      ctx.stroke();
    }
  }

  ctx.restore();
}
