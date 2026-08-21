import { FFT } from './fft.ts';
import { FREQUENCY_BANDS, BandAnalysisResult, SpawnEvent } from '../types/physics.ts';

/**
 * High-Precision Six-Band Frequency Energy Analyzer
 * Analyzes audio PCM buffer across the exact 6 frequency bands:
 * 1. 30–100 Hz (Sub Bass)
 * 2. 100–200 Hz (Bass)
 * 3. 200–500 Hz (Low Mid)
 * 4. 500 Hz–2 kHz (Mid)
 * 5. 2–5 kHz (High Mid)
 * 6. 5–20 kHz (Treble)
 */
export async function analyzeAudioBuffer(
  audioBuffer: AudioBuffer,
  customThresholds?: number[],
  onProgress?: (percent: number) => void
): Promise<BandAnalysisResult> {
  const sampleRate = audioBuffer.sampleRate || 44100;
  const numChannels = Math.max(1, audioBuffer.numberOfChannels || 1);
  const totalSamples = Math.max(1, audioBuffer.length || 0);

  // 1. Mixdown to high-precision mono float array
  const mono = new Float32Array(totalSamples);
  try {
    if (numChannels === 1) {
      mono.set(audioBuffer.getChannelData(0));
    } else {
      for (let c = 0; c < numChannels; c++) {
        const channelData = audioBuffer.getChannelData(c);
        for (let i = 0; i < totalSamples; i++) {
          mono[i] += (channelData[i] || 0) / numChannels;
        }
      }
    }
  } catch (_) {
    // If channelData access fails (e.g. detached buffer), fill with silence
    mono.fill(0);
  }

  // 2. Adaptive FFT Configuration (Targeting ~60-120 frames per second for ultra-responsive visual detail)
  const fftSize = 2048;
  const hopSize = Math.max(256, Math.floor(totalSamples / 12000) || 512);
  const numFrames = Math.max(1, Math.floor(Math.max(0, totalSamples - fftSize) / hopSize) + 1);

  const fft = new FFT(fftSize);
  const frameBuffer = new Float32Array(fftSize);
  const magnitudes = new Float32Array(fftSize / 2);
  const binResolution = sampleRate / fftSize;

  const times = new Float32Array(numFrames);
  const rawBandEnergies: Float32Array[] = FREQUENCY_BANDS.map(() => new Float32Array(numFrames));
  const bandEnergies: Float32Array[] = FREQUENCY_BANDS.map(() => new Float32Array(numFrames));

  // Precompute exact bin indices for each of the 6 frequency bands
  const bandBinRanges = FREQUENCY_BANDS.map((band) => {
    const minBin = Math.max(1, Math.floor(band.minFreq / binResolution));
    const maxBin = Math.min(fftSize / 2 - 1, Math.ceil(band.maxFreq / binResolution));
    return { minBin, maxBin: Math.max(minBin, maxBin) };
  });

  // Frequency weighting curves to balance natural acoustic power distribution
  const bandWeightMultipliers = [1.2, 1.4, 1.8, 2.4, 3.4, 4.8];

  // 3. Spectral Analysis Loop
  for (let f = 0; f < numFrames; f++) {
    const startSample = f * hopSize;
    times[f] = (startSample + fftSize / 2) / sampleRate;

    frameBuffer.fill(0);
    const sliceEnd = Math.min(totalSamples, startSample + fftSize);
    if (startSample < totalSamples && sliceEnd > startSample) {
      frameBuffer.set(mono.subarray(startSample, sliceEnd));
    }
    fft.calculateMagnitudes(frameBuffer, magnitudes);

    for (let b = 0; b < FREQUENCY_BANDS.length; b++) {
      const { minBin, maxBin } = bandBinRanges[b];
      let sumMag = 0;
      const count = maxBin - minBin + 1;

      for (let bin = minBin; bin <= maxBin; bin++) {
        sumMag += magnitudes[bin];
      }

      const avgMag = (sumMag / count) * bandWeightMultipliers[b];
      rawBandEnergies[b][f] = avgMag;
    }

    if (f % 400 === 0 && numFrames > 400) {
      onProgress?.(Math.round((f / numFrames) * 85));
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  // 4. Per-band dynamic range normalization (Perceptual Percentile Scaling)
  for (let b = 0; b < FREQUENCY_BANDS.length; b++) {
    const raw = rawBandEnergies[b];

    // Find peak magnitude
    let peak = 0.0001;
    for (let i = 0; i < numFrames; i++) {
      if (raw[i] > peak) peak = raw[i];
    }

    const effectivePeak = Math.max(0.001, peak * 0.90);

    for (let f = 0; f < numFrames; f++) {
      // Normalize directly to [0, 1] range
      const normalized = Math.min(1.0, Math.max(0, raw[f] / effectivePeak));

      // Fast responsive attack with smooth visual decay
      if (f > 0) {
        const prev = bandEnergies[b][f - 1];
        if (normalized > prev) {
          bandEnergies[b][f] = prev * 0.15 + normalized * 0.85; // Sharp punchy onset
        } else {
          bandEnergies[b][f] = prev * 0.70 + normalized * 0.30; // Natural visual decay
        }
      } else {
        bandEnergies[b][f] = normalized;
      }
    }
  }

  // 5. Generate deterministic SpawnEvents based on threshold triggers
  const thresholds = customThresholds || FREQUENCY_BANDS.map((b) => b.defaultThreshold);
  const events = detectThresholdEvents(times, bandEnergies, thresholds);

  onProgress?.(100);

  return {
    times,
    bandEnergies,
    rawBandEnergies,
    thresholds,
    events,
  };
}

/**
 * Re-detects spawn events when threshold sliders are modified in real-time
 */
export function detectThresholdEvents(
  times: Float32Array,
  bandEnergies: Float32Array[],
  thresholds: number[]
): SpawnEvent[] {
  const events: SpawnEvent[] = [];
  const numFrames = times.length;
  let eventId = 0;

  for (let b = 0; b < FREQUENCY_BANDS.length; b++) {
    const energies = bandEnergies[b];
    const threshold = thresholds[b] !== undefined ? thresholds[b] : FREQUENCY_BANDS[b].defaultThreshold;
    const bandLifetime = FREQUENCY_BANDS[b].lifetime;
    const minTimeGap = Math.max(0.05, bandLifetime * 0.22);
    let lastSpawnTime = -Infinity;

    for (let f = 1; f < numFrames; f++) {
      const prevEnergy = energies[f - 1];
      const currEnergy = energies[f];
      const nextEnergy = f < numFrames - 1 ? energies[f + 1] : 0;
      const time = times[f];

      // Criteria for triggering expanding circle:
      // 1. Positive threshold crossing
      const isCrossing = prevEnergy < threshold && currEnergy >= threshold;
      // 2. Strong onset / beat transient
      const isTransient = currEnergy >= threshold * 0.85 && (currEnergy - prevEnergy) > 0.08;
      // 3. Local energy peak above threshold
      const isPeak = currEnergy >= threshold && currEnergy >= prevEnergy && currEnergy >= nextEnergy;
      // 4. Sustained note rhythm pulse
      const isSustained = currEnergy >= threshold && (time - lastSpawnTime) >= (bandLifetime * 0.45);

      if ((isCrossing || isTransient || isPeak || isSustained) && (time - lastSpawnTime) >= minTimeGap) {
        events.push({
          id: eventId++,
          time,
          bandIndex: b,
          seed: (eventId * 9301 + 49297) % 233280,
        });
        lastSpawnTime = time;
      }
    }
  }

  // Sort chronologically for strict O(log N) binary search rendering
  events.sort((a, b) => a.time - b.time);
  return events;
}
