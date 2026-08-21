import { SpawnEvent, SimulationBounds, FREQUENCY_BANDS, SymmetryPattern } from '../types/physics.ts';
import { renderSimulationFrame } from './canvasRenderer.ts';

export interface DeterministicRendererOptions {
  bounds: SimulationBounds;
  events: SpawnEvent[];
  fps: number;
  lifetimes?: number[];
  pattern?: SymmetryPattern;
  colors?: string[];
  speeds?: number[];
  times?: Float32Array;
  bandEnergies?: Float32Array[];
}

export interface RenderedFrameInfo {
  frameIndex: number;
  time: number;
  activeTriggers: boolean[];
  bandEnergies: number[];
}

/**
 * Deterministic Renderer for Intersected Reactive Frequency Areas.
 * Advances the animation in lockstep with the exact discrete time grid of the
 * audio timeline (t_k = k * dt), ensuring frame-for-frame synchronization
 * with high-performance O(log N) binary search event indexing.
 */
export class DeterministicRenderer {
  private bounds: SimulationBounds;
  private events: SpawnEvent[];
  private bandEvents: SpawnEvent[][];
  private fps: number;
  private dt: number;
  private lifetimes: number[];
  private pattern: SymmetryPattern;
  private colors?: string[];
  private speeds?: number[];
  private times?: Float32Array;
  private bandEnergies?: Float32Array[];
  private currentFrameIndex: number = 0;

  constructor(options: DeterministicRendererOptions) {
    this.bounds = options.bounds;
    this.events = options.events;
    this.fps = options.fps;
    this.dt = 1 / options.fps;
    this.lifetimes = options.lifetimes || FREQUENCY_BANDS.map((b) => b.lifetime);
    this.pattern = options.pattern || 'linear';
    this.colors = options.colors;
    this.speeds = options.speeds;
    this.times = options.times;
    this.bandEnergies = options.bandEnergies;
    this.currentFrameIndex = 0;

    this.bandEvents = this.indexEventsByBand(options.events);
  }

  private indexEventsByBand(events: SpawnEvent[]): SpawnEvent[][] {
    const numBands = FREQUENCY_BANDS.length;
    const indexed: SpawnEvent[][] = Array.from({ length: numBands }, () => []);
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.bandIndex >= 0 && ev.bandIndex < numBands) {
        indexed[ev.bandIndex].push(ev);
      }
    }
    return indexed;
  }

  public reset(
    events?: SpawnEvent[],
    lifetimes?: number[],
    pattern?: SymmetryPattern,
    colors?: string[],
    speeds?: number[]
  ): void {
    this.currentFrameIndex = 0;
    if (events) {
      this.events = events;
      this.bandEvents = this.indexEventsByBand(events);
    }
    if (lifetimes) {
      this.lifetimes = lifetimes;
    }
    if (pattern) {
      this.pattern = pattern;
    }
    if (colors) {
      this.colors = colors;
    }
    if (speeds) {
      this.speeds = speeds;
    }
  }

  public setPattern(pattern: SymmetryPattern): void {
    this.pattern = pattern;
  }

  public getPattern(): SymmetryPattern {
    return this.pattern;
  }

  public setColors(colors: string[]): void {
    this.colors = colors;
  }

  public setSpeeds(speeds: number[]): void {
    this.speeds = speeds;
  }

  public getFps(): number {
    return this.fps;
  }

  public getDt(): number {
    return this.dt;
  }

  public getCurrentTime(): number {
    return this.currentFrameIndex * this.dt;
  }

  public getCurrentFrameIndex(): number {
    return this.currentFrameIndex;
  }

  /**
   * High-speed O(log N) calculation of active trigger states, real-time energy levels,
   * and lifetime decay values.
   */
  private getFrameAudioState(frameTime: number): {
    activeTriggers: boolean[];
    energies: number[];
    triggerDecays: number[];
  } {
    const numBands = FREQUENCY_BANDS.length;

    const activeTriggers: boolean[] = new Array(numBands);
    const triggerDecays: number[] = new Array(numBands);

    for (let b = 0; b < numBands; b++) {
      const bandLifetime = this.lifetimes[b] || FREQUENCY_BANDS[b].lifetime;
      const flashWindow = Math.min(0.1, Math.max(0.03, bandLifetime * 0.35));
      const bEvents = this.bandEvents[b];

      if (!bEvents || bEvents.length === 0) {
        activeTriggers[b] = false;
        triggerDecays[b] = 0;
        continue;
      }

      // Binary search for the latest event at or before frameTime
      let left = 0;
      let right = bEvents.length - 1;
      let latestIdx = -1;

      while (left <= right) {
        const mid = (left + right) >> 1;
        if (bEvents[mid].time <= frameTime) {
          latestIdx = mid;
          left = mid + 1;
        } else {
          right = mid - 1;
        }
      }

      // Compute trigger decay
      if (latestIdx >= 0) {
        const lastEventTime = bEvents[latestIdx].time;
        const elapsed = frameTime - lastEventTime;
        if (elapsed >= 0 && elapsed < bandLifetime) {
          triggerDecays[b] = Math.max(0, 1.0 - elapsed / bandLifetime);
        } else {
          triggerDecays[b] = 0;
        }

        // Check if recent event falls inside flashWindow
        activeTriggers[b] = elapsed <= flashWindow;
      } else {
        triggerDecays[b] = 0;
        activeTriggers[b] = false;
      }

      // Also check if the next upcoming event is within flash window
      if (!activeTriggers[b] && latestIdx + 1 < bEvents.length) {
        const nextTime = bEvents[latestIdx + 1].time;
        if (Math.abs(nextTime - frameTime) <= flashWindow) {
          activeTriggers[b] = true;
        }
      }
    }

    // Interpolate continuous frequency band energies
    const energies: number[] = [];
    if (this.times && this.bandEnergies && this.times.length > 0) {
      let left = 0;
      let right = this.times.length - 1;
      let frame = 0;
      while (left <= right) {
        const mid = (left + right) >> 1;
        if (this.times[mid] <= frameTime) {
          frame = mid;
          left = mid + 1;
        } else {
          right = mid - 1;
        }
      }
      frame = Math.max(0, Math.min(this.times.length - 1, frame));
      for (let b = 0; b < numBands; b++) {
        const bEnergyArray = this.bandEnergies[b];
        const val = (bEnergyArray && frame < bEnergyArray.length) ? (bEnergyArray[frame] || 0) : 0;
        energies.push(val);
      }
    } else {
      for (let b = 0; b < numBands; b++) {
        energies.push((triggerDecays[b] || 0) * 0.75);
      }
    }

    return { activeTriggers, energies, triggerDecays };
  }

  /**
   * Advances the animation deterministically by exactly 1 frame (dt = 1 / fps)
   * and renders the state onto the target 2D canvas context.
   */
  public renderNextFrame(ctx: CanvasRenderingContext2D): RenderedFrameInfo {
    const frameTime = this.currentFrameIndex * this.dt;
    const { activeTriggers, energies, triggerDecays } = this.getFrameAudioState(frameTime);

    renderSimulationFrame(
      ctx,
      this.bounds,
      frameTime,
      this.events,
      this.lifetimes,
      activeTriggers,
      energies,
      triggerDecays,
      this.pattern,
      this.colors,
      this.speeds
    );

    const info: RenderedFrameInfo = {
      frameIndex: this.currentFrameIndex,
      time: frameTime,
      activeTriggers,
      bandEnergies: energies,
    };

    this.currentFrameIndex++;
    return info;
  }

  /**
   * Deterministically jumps to any target time T on the timeline.
   */
  public seekToTime(targetTime: number, ctx?: CanvasRenderingContext2D): RenderedFrameInfo {
    this.currentFrameIndex = Math.max(0, Math.floor(targetTime / this.dt));
    const frameTime = this.currentFrameIndex * this.dt;
    const { activeTriggers, energies, triggerDecays } = this.getFrameAudioState(frameTime);

    if (ctx) {
      renderSimulationFrame(
        ctx,
        this.bounds,
        frameTime,
        this.events,
        this.lifetimes,
        activeTriggers,
        energies,
        triggerDecays,
        this.pattern,
        this.colors,
        this.speeds
      );
    }

    return {
      frameIndex: this.currentFrameIndex,
      time: frameTime,
      activeTriggers,
      bandEnergies: energies,
    };
  }
}
