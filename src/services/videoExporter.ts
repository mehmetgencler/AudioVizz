import { Muxer, ArrayBufferTarget } from 'webm-muxer';
import { SpawnEvent, SimulationBounds, SymmetryPattern } from '../types/physics.ts';
import { DeterministicRenderer } from './deterministicRenderer.ts';
import { backgroundWakeLock } from './backgroundWakeLock.ts';

export type QualityPreset = 'small' | 'standard' | 'high';
export type ExportEngine = 'auto' | 'webcodecs' | 'recorder';

export interface ExportProgress {
  currentFrame: number;
  totalFrames: number;
  percent: number;
  stage: 'rendering' | 'encoding' | 'muxing' | 'complete';
}

export interface ExportOptions {
  audioBuffer: AudioBuffer;
  events: SpawnEvent[];
  fps?: number;
  width?: number;
  height?: number;
  quality?: QualityPreset;
  engine?: ExportEngine;
  videoBitrate?: number;
  audioBitrate?: number;
  lifetimes?: number[];
  pattern?: SymmetryPattern;
  colors?: string[];
  speeds?: number[];
  times?: Float32Array;
  bandEnergies?: Float32Array[];
  onProgress?: (progress: ExportProgress) => void;
  onLog?: (message: string, type?: 'info' | 'warn' | 'error' | 'success') => void;
}

interface CodecConfig {
  videoCodec: string;
  muxerVideoCodec: 'V_VP9' | 'V_VP8' | 'V_AV1';
  audioCodec: 'A_OPUS';
  audioCodecString: string;
}

/**
 * Resamples planar audio channels to a target sample rate (e.g. 48kHz for Opus)
 */
function resampleChannel(source: Float32Array, srcRate: number, targetRate: number): Float32Array {
  if (srcRate === targetRate) return source;
  const targetLength = Math.round((source.length * targetRate) / srcRate);
  const result = new Float32Array(targetLength);
  const ratio = srcRate / targetRate;
  for (let i = 0; i < targetLength; i++) {
    const srcIndex = i * ratio;
    const i0 = Math.floor(srcIndex);
    const i1 = Math.min(i0 + 1, source.length - 1);
    const frac = srcIndex - i0;
    result[i] = source[i0] * (1 - frac) + source[i1] * frac;
  }
  return result;
}

/**
 * Probes supported VideoEncoder (VP9/VP8/AV1) and AudioEncoder (Opus) codec profiles for WebM
 */
async function findSupportedWebCodecs(
  width: number,
  height: number,
  fps: number,
  videoBitrate: number,
  audioBitrate: number,
  logger?: (msg: string, type?: 'info' | 'warn' | 'error' | 'success') => void
): Promise<CodecConfig | null> {
  if (typeof window.VideoEncoder === 'undefined' || typeof window.AudioEncoder === 'undefined') {
    logger?.('WebCodecs API (VideoEncoder/AudioEncoder) is not supported in this browser.', 'warn');
    return null;
  }

  // 1. WebM Video codecs: VP9, VP8, AV1
  const videoCandidates = [
    { codec: 'vp09.00.10.08', muxer: 'V_VP9' as const },
    { codec: 'vp09.02.10.10.01.09.16.09.01', muxer: 'V_VP9' as const },
    { codec: 'vp9', muxer: 'V_VP9' as const },
    { codec: 'vp8', muxer: 'V_VP8' as const },
    { codec: 'av01.0.04M.08', muxer: 'V_AV1' as const },
    { codec: 'av1', muxer: 'V_AV1' as const },
  ];

  let selectedVideoCodec: string | null = null;
  let selectedMuxerVideoCodec: 'V_VP9' | 'V_VP8' | 'V_AV1' = 'V_VP9';

  for (const item of videoCandidates) {
    try {
      const res = await VideoEncoder.isConfigSupported({
        codec: item.codec,
        width,
        height,
        bitrate: videoBitrate,
        framerate: fps,
      });
      if (res && res.supported) {
        let testOk = true;
        let testEnc: VideoEncoder | null = null;
        try {
          testEnc = new VideoEncoder({
            output: () => {},
            error: (e) => {
              logger?.(`VideoEncoder test error for ${item.codec}: ${e.message}`, 'warn');
              testOk = false;
            },
          });
          testEnc.configure(res.config || {
            codec: item.codec,
            width,
            height,
            bitrate: videoBitrate,
            framerate: fps,
          });
          if (testOk) {
            logger?.(`✓ VideoEncoder codec ${item.codec} confirmed working`, 'info');
            selectedVideoCodec = res.config?.codec || item.codec;
            selectedMuxerVideoCodec = item.muxer;
            if (testEnc) testEnc.close();
            break;
          }
        } catch (configErr: any) {
          logger?.(`VideoEncoder config failed for ${item.codec}: ${configErr?.message || configErr}`, 'warn');
          testOk = false;
        } finally {
          if (testEnc && testOk) {
            try { testEnc.close(); } catch (e) {}
          }
        }
      }
    } catch (e: any) {
      logger?.(`VideoEncoder probe error for ${item.codec}: ${e?.message || e}`, 'warn');
    }
  }

  if (!selectedVideoCodec) {
    logger?.('No supported WebM VideoEncoder codec (VP9/VP8/AV1) was found.', 'warn');
    return null;
  }

  // 2. AudioEncoder Opus probing for WebM
  let selectedAudioCodec: 'A_OPUS' | null = null;
  let selectedAudioCodecString: string | null = null;

  const opusCandidates = ['opus'];
  for (const op of opusCandidates) {
    try {
      const opusRes = await AudioEncoder.isConfigSupported({
        codec: op,
        numberOfChannels: 2,
        sampleRate: 48000,
        bitrate: audioBitrate,
      });
      if (opusRes && opusRes.supported) {
        const codecCandidate = opusRes.config?.codec || op;
        let testOk = true;
        let testAudioEnc: AudioEncoder | null = null;
        try {
          testAudioEnc = new AudioEncoder({
            output: () => {},
            error: (e) => {
              logger?.(`AudioEncoder test error for ${op}: ${e.message}`, 'warn');
              testOk = false;
            },
          });
          testAudioEnc.configure({
            codec: codecCandidate,
            numberOfChannels: 2,
            sampleRate: 48000,
            bitrate: audioBitrate,
          });
          if (testOk) {
            logger?.(`✓ AudioEncoder codec ${op} confirmed working`, 'info');
            selectedAudioCodec = 'A_OPUS';
            selectedAudioCodecString = codecCandidate;
            if (testAudioEnc) testAudioEnc.close();
            break;
          }
        } catch (configErr: any) {
          logger?.(`AudioEncoder config failed for ${op}: ${configErr?.message || configErr}`, 'warn');
          testOk = false;
        } finally {
          if (testAudioEnc && testOk) {
            try { testAudioEnc.close(); } catch (e) {}
          }
        }
      }
    } catch (e: any) {
      logger?.(`AudioEncoder probe error: ${e?.message || e}`, 'warn');
    }
  }

  if (!selectedAudioCodec || !selectedAudioCodecString) {
    logger?.('Opus AudioEncoder profile is not supported in this environment. Falling back to MediaRecorder.', 'warn');
    return null;
  }

  return {
    videoCodec: selectedVideoCodec,
    muxerVideoCodec: selectedMuxerVideoCodec,
    audioCodec: 'A_OPUS',
    audioCodecString: selectedAudioCodecString,
  };
}

/**
 * Deterministically renders and exports WebM video containing synchronized Opus audio track.
 * Activates Screen Wake Lock & Safari/Mobile Background Keep-Alive channel throughout rendering.
 */
export async function exportPhysicsVideoMP4(options: ExportOptions): Promise<Blob> {
  const {
    audioBuffer,
    events,
    fps = 60,
    width = 1280,
    height = 720,
    quality = 'standard',
    engine = 'auto',
    videoBitrate: customVideoBitrate,
    audioBitrate: customAudioBitrate,
    lifetimes,
    pattern = 'linear',
    colors,
    speeds,
    times,
    bandEnergies,
    onProgress: userOnProgress,
    onLog: userOnLog,
  } = options;

  const log = (msg: string, type: 'info' | 'warn' | 'error' | 'success' = 'info') => {
    console.log(`[VideoExporter] ${msg}`);
    userOnLog?.(msg, type);
  };

  // Activate Wake Lock and Background Keep-Alive
  backgroundWakeLock.activate('Rendering Visualizer WebM...');

  const onProgress = (p: ExportProgress) => {
    backgroundWakeLock.updateProgress(p.percent, p.currentFrame, p.totalFrames);
    userOnProgress?.(p);
  };

  try {
    let targetVideoBitrate = customVideoBitrate;
    let targetAudioBitrate = customAudioBitrate;

    if (!targetVideoBitrate) {
      if (quality === 'small') {
        targetVideoBitrate = 1_500_000;
      } else if (quality === 'high') {
        targetVideoBitrate = 7_500_000;
      } else {
        targetVideoBitrate = 3_800_000;
      }
    }

    if (!targetAudioBitrate) {
      targetAudioBitrate = 192_000;
    }

    const safeWidth = width % 2 === 0 ? width : width - 1;
    const safeHeight = height % 2 === 0 ? height : height - 1;
    const exactDuration = Math.max(0.1, audioBuffer.duration);
    const totalFrames = Math.max(1, Math.round(exactDuration * fps));

    log(
      `Starting WebM video export (${safeWidth}x${safeHeight} @ ${fps}fps, Duration: ${exactDuration.toFixed(2)}s, Audio channels: ${audioBuffer.numberOfChannels}, Audio sampleRate: ${audioBuffer.sampleRate}Hz)`,
      'info'
    );

    const bounds: SimulationBounds = {
      width: safeWidth,
      height: safeHeight,
    };

    const renderer = new DeterministicRenderer({
      bounds,
      events,
      fps,
      lifetimes,
      pattern,
      colors,
      speeds,
      times,
      bandEnergies,
    });

    const canvas = document.createElement('canvas');
    canvas.width = safeWidth;
    canvas.height = safeHeight;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Could not create 2D canvas context');

    if (engine !== 'recorder') {
      let codecConfig: CodecConfig | null = null;
      try {
        codecConfig = await findSupportedWebCodecs(
          safeWidth,
          safeHeight,
          fps,
          targetVideoBitrate,
          targetAudioBitrate,
          log
        );
      } catch (probeErr: any) {
        log(`WebCodecs codec probing failed: ${probeErr?.message || probeErr}`, 'warn');
      }

      if (codecConfig) {
        try {
          const resultBlob = await exportWithWebCodecs({
            canvas,
            ctx,
            renderer,
            audioBuffer,
            fps,
            totalFrames,
            width: safeWidth,
            height: safeHeight,
            videoBitrate: targetVideoBitrate,
            audioBitrate: targetAudioBitrate,
            codecConfig,
            onProgress,
            onLog: log,
          });
          return resultBlob;
        } catch (err: any) {
          log(
            `WebCodecs export failed (${err?.message || err}). Failing over to Direct Web Audio MediaRecorder...`,
            'warn'
          );
        }
      } else {
        log('WebCodecs unavailable or incompatible for this track. Using Direct Web Audio MediaRecorder.', 'info');
      }
    } else {
      log('User selected Direct Web Audio MediaRecorder engine.', 'info');
    }

    // MediaRecorder fallback path
    return await exportWithMediaRecorder({
      canvas,
      ctx,
      renderer,
      audioBuffer,
      fps,
      totalFrames,
      videoBitrate: targetVideoBitrate,
      onProgress,
      onLog: log,
    });
  } finally {
    backgroundWakeLock.release();
  }
}

/**
 * Deterministic WebM export using WebCodecs (VP9 + Opus) with strict A/V sync, queue backpressure, and event loop yielding.
 */
async function exportWithWebCodecs(params: {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  renderer: DeterministicRenderer;
  audioBuffer: AudioBuffer;
  fps: number;
  totalFrames: number;
  width: number;
  height: number;
  videoBitrate: number;
  audioBitrate: number;
  codecConfig: CodecConfig;
  onProgress?: (progress: ExportProgress) => void;
  onLog?: (msg: string, type?: 'info' | 'warn' | 'error' | 'success') => void;
}): Promise<Blob> {
  const {
    canvas,
    ctx,
    renderer,
    audioBuffer,
    fps,
    totalFrames,
    width,
    height,
    videoBitrate,
    audioBitrate,
    codecConfig,
    onProgress,
    onLog,
  } = params;

  const opusSampleRate = 48000;
  const numChannels = 2;

  const ENCODER_QUEUE_THRESHOLD = 3;

  console.log(`[VideoExporter] Active Engine: WebCodecs (Hardware/High-Performance Pipeline)`);
  console.log(`[VideoExporter:WebCodecs] Selected Configuration:`, {
    engine: 'WebCodecs',
    videoCodec: codecConfig.videoCodec,
    muxerVideoCodec: codecConfig.muxerVideoCodec,
    audioCodec: codecConfig.audioCodecString,
    muxerAudioCodec: 'A_OPUS',
    resolution: `${width}x${height}`,
    fps,
    totalFrames,
    videoBitrate: `${(videoBitrate / 1000).toFixed(0)} kbps`,
    audioBitrate: `${(audioBitrate / 1000).toFixed(0)} kbps`,
    audioSampleRate: `${opusSampleRate} Hz`,
    numberOfChannels: numChannels,
  });

  onLog?.(
    `[WebCodecs Engine] Video: ${codecConfig.videoCodec} (${width}x${height} @ ${fps}fps, ${(videoBitrate / 1000).toFixed(0)}kbps) | Audio: ${codecConfig.audioCodecString} (${(audioBitrate / 1000).toFixed(0)}kbps, ${opusSampleRate}Hz stereo)`,
    'info'
  );

  const dt = 1 / fps;
  let encodingError: Error | null = null;
  let audioChunksEncoded = 0;
  let videoChunksEncoded = 0;
  let videoEncoderConfigured = false;
  let audioEncoderConfigured = false;

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: {
      codec: codecConfig.muxerVideoCodec,
      width,
      height,
      frameRate: fps,
    },
    audio: {
      codec: 'A_OPUS',
      numberOfChannels: numChannels,
      sampleRate: opusSampleRate,
    },
    firstTimestampBehavior: 'strict',
  });

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      try {
        videoChunksEncoded++;
        muxer.addVideoChunk(chunk, meta);
      } catch (e: any) {
        onLog?.(`Muxer addVideoChunk error: ${e?.message || e}`, 'error');
        encodingError = e instanceof Error ? e : new Error(String(e));
      }
    },
    error: (e) => {
      onLog?.(`VideoEncoder hardware error: ${e?.message || e}`, 'error');
      encodingError = e instanceof Error ? e : new Error(String(e));
    },
  });

  try {
    videoEncoder.configure({
      codec: codecConfig.videoCodec,
      width,
      height,
      bitrate: videoBitrate,
      framerate: fps,
    });
    videoEncoderConfigured = true;
    onLog?.(`VideoEncoder configured successfully`, 'info');
  } catch (e: any) {
    onLog?.(`VideoEncoder configuration failed: ${e?.message || e}`, 'error');
    throw new Error(`VideoEncoder configuration failed: ${e?.message || e}`);
  }

  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => {
      try {
        audioChunksEncoded++;
        muxer.addAudioChunk(chunk, meta);
      } catch (e: any) {
        onLog?.(`Muxer addAudioChunk error: ${e?.message || e}`, 'error');
        encodingError = e instanceof Error ? e : new Error(String(e));
      }
    },
    error: (e) => {
      onLog?.(`AudioEncoder error: ${e?.message || e}`, 'error');
      encodingError = e instanceof Error ? e : new Error(String(e));
    },
  });

  try {
    audioEncoder.configure({
      codec: codecConfig.audioCodecString,
      numberOfChannels: numChannels,
      sampleRate: opusSampleRate,
      bitrate: audioBitrate,
    });
    audioEncoderConfigured = true;
    onLog?.(`AudioEncoder configured successfully`, 'info');
  } catch (e: any) {
    onLog?.(`AudioEncoder configuration failed: ${e?.message || e}`, 'error');
    throw new Error(`AudioEncoder configuration failed: ${e?.message || e}`);
  }

  try {
    onProgress?.({ currentFrame: 0, totalFrames, percent: 2, stage: 'rendering' });

    // Resample audio to 48kHz for pristine Opus stream encoding
    const leftChannel = resampleChannel(audioBuffer.getChannelData(0), audioBuffer.sampleRate, opusSampleRate);
    const rightChannel = audioBuffer.numberOfChannels > 1
      ? resampleChannel(audioBuffer.getChannelData(1), audioBuffer.sampleRate, opusSampleRate)
      : leftChannel;
    const totalSamples = leftChannel.length;

    // Check if audio has non-silent samples
    let maxAbsAudioSample = 0;
    const probeLimit = Math.min(totalSamples, 20000);
    for (let i = 0; i < probeLimit; i++) {
      const val = Math.abs(leftChannel[i]);
      if (val > maxAbsAudioSample) maxAbsAudioSample = val;
    }
    onLog?.(
      `Audio track analysis: ${totalSamples} samples @ ${opusSampleRate}Hz, Duration: ${audioBuffer.duration.toFixed(2)}s, Initial Peak amplitude: ${maxAbsAudioSample.toFixed(3)}`,
      'info'
    );

    const audioChunkSize = 960; // 20ms @ 48kHz Opus standard frame
    const totalAudioChunks = Math.ceil(totalSamples / audioChunkSize);
    let nextAudioChunk = 0;
    const expectedAudioChunks = totalAudioChunks;

    const encodeAudioUpTo = (targetSeconds: number) => {
      const targetChunkIndex = Math.min(
        totalAudioChunks,
        Math.ceil((targetSeconds * opusSampleRate) / audioChunkSize)
      );

      while (nextAudioChunk < targetChunkIndex) {
        if (encodingError) throw encodingError;

        const c = nextAudioChunk;
        const startSample = c * audioChunkSize;
        const endSample = Math.min(totalSamples, startSample + audioChunkSize);
        const validFrames = endSample - startSample;
        if (validFrames <= 0) break;

        // Interleaved stereo s16 buffer: L, R, L, R, ...
        const interleavedData = new Int16Array(validFrames * numChannels);
        for (let i = 0; i < validFrames; i++) {
          const l = leftChannel[startSample + i];
          const r = rightChannel[startSample + i];
          // f32 [-1.0, 1.0] -> s16 [-32768, 32767] with clipping
          interleavedData[i * 2] = Math.max(-32768, Math.min(32767, Math.round(l * 32767)));
          interleavedData[i * 2 + 1] = Math.max(-32768, Math.min(32767, Math.round(r * 32767)));
        }

        // Strict microsecond timestamp corresponding to exact sample position
        const audioTimestampUs = Math.round((startSample / opusSampleRate) * 1_000_000);

        let audioData: AudioData | null = null;
        try {
          audioData = new AudioData({
            format: 's16',
            sampleRate: opusSampleRate,
            numberOfFrames: validFrames,
            numberOfChannels: numChannels,
            timestamp: audioTimestampUs,
            data: interleavedData,
          });
        } catch (audioDataErr: any) {
          onLog?.(`AudioData construction failed at chunk ${c}: ${audioDataErr?.message || audioDataErr}`, 'error');
          throw new Error(`AudioData construction failed: ${audioDataErr?.message || audioDataErr}`);
        }

        try {
          audioEncoder.encode(audioData);
        } catch (encodeErr: any) {
          onLog?.(`AudioEncoder.encode failed at chunk ${c}: ${encodeErr?.message || encodeErr}`, 'error');
          throw new Error(`AudioEncoder.encode failed: ${encodeErr?.message || encodeErr}`);
        } finally {
          if (audioData) audioData.close();
        }
        nextAudioChunk++;
      }
    };

    renderer.reset();

    for (let f = 0; f < totalFrames; f++) {
      if (encodingError) throw encodingError;

      // Safe pause if tab/app is sent to background on mobile OS
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        await new Promise((resolve) => {
          const onVisible = () => {
            if (document.visibilityState === 'visible') {
              document.removeEventListener('visibilitychange', onVisible);
              resolve(null);
            }
          };
          document.addEventListener('visibilitychange', onVisible);
          setTimeout(() => {
            document.removeEventListener('visibilitychange', onVisible);
            resolve(null);
          }, 300);
        });
      }

      const currentFrameTime = f * dt;
      encodeAudioUpTo(currentFrameTime + dt);

      // Backpressure management: queue threshold <= 3 with stall detection & warning
      let stallCount = 0;
      while (videoEncoder.encodeQueueSize > ENCODER_QUEUE_THRESHOLD || audioEncoder.encodeQueueSize > ENCODER_QUEUE_THRESHOLD) {
        stallCount++;
        if (stallCount === 1) {
          // Immediate warning when queue length exceeds threshold, signaling a potential stall
          console.warn(
            `[VideoExporter:WebCodecs] Encoder queue length exceeded threshold (${ENCODER_QUEUE_THRESHOLD}) at frame ${f}/${totalFrames} - potential encoder stall detected. VideoQueue=${videoEncoder.encodeQueueSize}, AudioQueue=${audioEncoder.encodeQueueSize}. Throttling loop to relieve encoder buffer.`
          );
        } else if (stallCount === 25) {
          // ~100ms of consecutive backpressure
          console.warn(
            `[VideoExporter:WebCodecs] Persistent encoder backpressure detected at frame ${f}/${totalFrames} (100ms). VideoQueue=${videoEncoder.encodeQueueSize}, AudioQueue=${audioEncoder.encodeQueueSize}.`
          );
          onLog?.(
            `[Backpressure Warning] Encoder queue busy at frame ${f} (Video: ${videoEncoder.encodeQueueSize}, Audio: ${audioEncoder.encodeQueueSize}). Waiting for hardware...`,
            'warn'
          );
        } else if (stallCount === 250) {
          // ~1000ms stall warning
          console.warn(
            `[VideoExporter:WebCodecs] Critical: Encoder queue stall lasting >1s at frame ${f}/${totalFrames}. VideoQueue=${videoEncoder.encodeQueueSize}, AudioQueue=${audioEncoder.encodeQueueSize}.`
          );
          onLog?.(
            `[Warning] Encoder queue latency elevated at frame ${f}. Continuing pipeline drain...`,
            'warn'
          );
        }
        await new Promise((r) => setTimeout(r, 4));
        if (encodingError) throw encodingError;
      }

      renderer.renderNextFrame(ctx);

      let videoFrame: VideoFrame | null = null;
      try {
        const videoTimestampUs = Math.round((f * 1_000_000) / fps);
        videoFrame = new VideoFrame(canvas, {
          timestamp: videoTimestampUs,
          duration: Math.round(dt * 1_000_000),
        });

        const isKeyFrame = f % (fps * 2) === 0;
        videoEncoder.encode(videoFrame, { keyFrame: isKeyFrame });
      } catch (vfErr: any) {
        onLog?.(`Frame encoding retry at frame ${f}: ${vfErr?.message || vfErr}`, 'warn');
        await new Promise((r) => setTimeout(r, 50));
        if (videoEncoder.state !== 'configured') {
          throw vfErr;
        }
      } finally {
        if (videoFrame) {
          try { videoFrame.close(); } catch (e) {}
        }
      }

      // UI progress update
      if (f % 10 === 0 || f === totalFrames - 1) {
        const pct = Math.round(4 + (f / totalFrames) * 91);
        onProgress?.({
          currentFrame: f + 1,
          totalFrames,
          percent: pct,
          stage: 'rendering',
        });
      }

      // Yield control back to browser's event loop on every frame to prevent UI lockups
      await new Promise((resolve) => setTimeout(resolve, 0));

      // Extra GC relief every 500 frames
      if (f % 500 === 0 && f > 0) {
        await new Promise((r) => setTimeout(r, 8));
      }
    }

    // Flush all audio to completion
    encodeAudioUpTo(audioBuffer.duration);

    onProgress?.({ currentFrame: totalFrames, totalFrames, percent: 96, stage: 'muxing' });

    // Flush audio encoder and wait for all chunks
    try {
      if (audioEncoderConfigured && audioEncoder.state === 'configured') {
        onLog?.(`Flushing audio encoder...`, 'info');
        await audioEncoder.flush();
        // Small delay to allow output callbacks to complete
        await new Promise((r) => setTimeout(r, 50));
      }
    } catch (e: any) {
      onLog?.(`Audio encoder flush error: ${e?.message || e}`, 'error');
      throw new Error(`Audio encoder flush failed: ${e?.message || e}`);
    }

    // Flush video encoder and wait for all chunks
    try {
      if (videoEncoderConfigured && videoEncoder.state === 'configured') {
        onLog?.(`Flushing video encoder...`, 'info');
        await videoEncoder.flush();
        // Small delay to allow output callbacks to complete
        await new Promise((r) => setTimeout(r, 50));
      }
    } catch (e: any) {
      onLog?.(`Video encoder flush error: ${e?.message || e}`, 'error');
      throw new Error(`Video encoder flush failed: ${e?.message || e}`);
    }

    if (encodingError) throw encodingError;

    onLog?.(
      `Encoding stream stats: ${videoChunksEncoded} video packets, ${audioChunksEncoded} audio packets encoded.`,
      'info'
    );

    // Validate audio encoding
    if (audioChunksEncoded === 0) {
      throw new Error(`AudioEncoder produced 0 audio chunks (expected ~${expectedAudioChunks}). Audio encoding pipeline failed.`);
    }

    if (videoChunksEncoded === 0) {
      throw new Error('VideoEncoder produced 0 video chunks. Video encoding pipeline failed.');
    }

    const audioChunkRatio = audioChunksEncoded / expectedAudioChunks;
    if (audioChunkRatio < 0.8) {
      onLog?.(
        `⚠️ Warning: Audio chunk loss detected (${audioChunksEncoded}/${expectedAudioChunks} = ${(audioChunkRatio * 100).toFixed(1)}%). Video may have audio desync.`,
        'warn'
      );
    }

    onProgress?.({ currentFrame: totalFrames, totalFrames, percent: 99, stage: 'muxing' });

    // Finalize WebM muxer
    muxer.finalize();

    const buffer = muxer.target.buffer;
    const webmBlob = new Blob([buffer], { type: 'video/webm' });

    onLog?.(
      `WebM successfully generated! Total size: ${(webmBlob.size / (1024 * 1024)).toFixed(2)} MB (${audioChunksEncoded} Opus audio chunks multiplexed)`,
      'success'
    );
    onProgress?.({ currentFrame: totalFrames, totalFrames, percent: 100, stage: 'complete' });
    return webmBlob;
  } finally {
    try {
      if (videoEncoder.state !== 'closed') videoEncoder.close();
    } catch (e) {}
    try {
      if (audioEncoder.state !== 'closed') audioEncoder.close();
    } catch (e) {}
  }
}

/**
 * Master fallback export method using real-time Web Audio MediaRecorder (WebM container)
 */
async function exportWithMediaRecorder(params: {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  renderer: DeterministicRenderer;
  audioBuffer: AudioBuffer;
  fps: number;
  totalFrames: number;
  videoBitrate?: number;
  onProgress?: (progress: ExportProgress) => void;
  onLog?: (msg: string, type?: 'info' | 'warn' | 'error' | 'success') => void;
}): Promise<Blob> {
  const {
    canvas,
    ctx,
    renderer,
    audioBuffer,
    fps,
    totalFrames,
    videoBitrate = 3_800_000,
    onProgress,
    onLog,
  } = params;

  console.log(
    `[VideoExporter:MediaRecorder] Starting export pipeline with Engine=MediaRecorder (Web Audio Stream Destination)`,
    {
      engine: 'MediaRecorder',
      resolution: `${canvas.width}x${canvas.height}`,
      fps,
      totalFrames,
      videoBitrate: `${(videoBitrate / 1000).toFixed(0)} kbps`,
      audioBitrate: '192 kbps',
      sourceAudioChannels: audioBuffer.numberOfChannels,
      sourceSampleRate: `${audioBuffer.sampleRate} Hz`,
      duration: `${audioBuffer.duration.toFixed(2)}s`,
    }
  );

  onLog?.(
    `[MediaRecorder Engine] Direct Web Audio Pipeline started (${canvas.width}x${canvas.height} @ ${fps}fps, ${(videoBitrate / 1000).toFixed(0)}kbps, Source: ${audioBuffer.sampleRate}Hz)`,
    'info'
  );

  const dt = 1 / fps;

  // Resample buffer to standard 48000Hz for native browser MediaStream stability
  let targetAudioBuffer = audioBuffer;
  const standardSampleRate = 48000;
  if (audioBuffer.sampleRate !== standardSampleRate) {
    try {
      const numChannels = audioBuffer.numberOfChannels;
      const offlineCtx = new OfflineAudioContext(
        numChannels,
        Math.ceil(audioBuffer.duration * standardSampleRate),
        standardSampleRate
      );
      const bufferSource = offlineCtx.createBufferSource();
      bufferSource.buffer = audioBuffer;
      bufferSource.connect(offlineCtx.destination);
      bufferSource.start(0);
      targetAudioBuffer = await offlineCtx.startRendering();
      onLog?.(`Audio buffer resampled to ${standardSampleRate}Hz for MediaRecorder stream harmony.`, 'info');
    } catch (resampleErr) {
      targetAudioBuffer = audioBuffer;
      onLog?.(`Audio resampling skipped, using native sample rate: ${audioBuffer.sampleRate}Hz`, 'warn');
    }
  }

  const audioCtx = new AudioContext({ sampleRate: targetAudioBuffer.sampleRate });

  if (audioCtx.state === 'suspended') {
    await audioCtx.resume().catch(() => {});
  }

  const dest = audioCtx.createMediaStreamDestination();
  const source = audioCtx.createBufferSource();
  source.buffer = targetAudioBuffer;
  source.connect(dest);

  const canvasStream = canvas.captureStream(fps);
  const audioTracks = dest.stream.getAudioTracks();

  onLog?.(
    `MediaStream combined: ${canvasStream.getVideoTracks().length} video track(s), ${audioTracks.length} audio track(s) (Audio state: ${audioCtx.state}, Source connected: true)`,
    'info'
  );

  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...audioTracks,
  ]);

  const candidateTypes = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=opus',
    'video/webm',
    'video/mp4',
  ];

  let mimeType = '';
  for (const t of candidateTypes) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) {
      mimeType = t;
      break;
    }
  }

  console.log(`[VideoExporter] Active Engine: MediaRecorder (Direct Real-time Web Audio Destination)`);
  console.log(`[VideoExporter:MediaRecorder] Selected Configuration:`, {
    engine: 'MediaRecorder',
    mimeType: mimeType || 'default (browser-selected)',
    resolution: `${canvas.width}x${canvas.height}`,
    fps,
    totalFrames,
    videoBitsPerSecond: videoBitrate,
    audioBitsPerSecond: 192_000,
    audioSampleRate: targetAudioBuffer.sampleRate,
    audioChannels: targetAudioBuffer.numberOfChannels,
  });

  onLog?.(`MediaRecorder selected container MIME type: "${mimeType || 'default'}"`, 'info');

  const recorderOptions: MediaRecorderOptions = {
    videoBitsPerSecond: videoBitrate,
    audioBitsPerSecond: 192_000,
  };
  if (mimeType) {
    recorderOptions.mimeType = mimeType;
  }

  const recorder = new MediaRecorder(combinedStream, recorderOptions);
  const chunks: Blob[] = [];

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      chunks.push(e.data);
    }
  };

  const recordingPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      try {
        const finalType = mimeType || recorder.mimeType || 'video/webm';
        const blob = new Blob(chunks, { type: finalType });
        onLog?.(
          `MediaRecorder finished. Produced ${chunks.length} chunks, total size: ${(blob.size / (1024 * 1024)).toFixed(2)} MB (${finalType})`,
          'success'
        );
        resolve(blob);
      } catch (err) {
        reject(err);
      }
    };
    recorder.onerror = (e: any) => {
      onLog?.(`MediaRecorder error: ${e?.error || e?.message || e}`, 'error');
      reject(e?.error || new Error('MediaRecorder recording error'));
    };
  });

  renderer.reset();
  recorder.start(100);
  source.start(0);

  const startTime = performance.now();

  for (let f = 0; f < totalFrames; f++) {
    renderer.renderNextFrame(ctx);

    if (f % 10 === 0 || f === totalFrames - 1) {
      onProgress?.({
        currentFrame: f + 1,
        totalFrames,
        percent: Math.round((f / totalFrames) * 95),
        stage: 'rendering',
      });
    }

    const targetElapsed = (f + 1) * (dt * 1000);
    const currentElapsed = performance.now() - startTime;
    const wait = Math.max(0, targetElapsed - currentElapsed);
    await new Promise((r) => setTimeout(r, wait));
  }

  recorder.stop();
  try {
    source.stop();
  } catch (e) {}
  try {
    audioCtx.close();
  } catch (e) {}

  const finalBlob = await recordingPromise;
  onProgress?.({ currentFrame: totalFrames, totalFrames, percent: 100, stage: 'complete' });
  return finalBlob;
}
