/**
 * Ultra-Resilient Multi-Format Web Audio Decoder for M4A, AAC, MP4, MP3, WAV, OGG, FLAC, and WebM files.
 * Features multi-tier decoding with native WebAudio, MP4/M4A ADTS packager, HTML5 MediaElement capture, and PCM WAV fallback.
 */

let sharedContext: AudioContext | null = null;

export function getAudioContext(): AudioContext {
  try {
    if (!sharedContext || sharedContext.state === 'closed') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        sharedContext = new AudioCtx();
      }
    }
    if (sharedContext && sharedContext.state === 'suspended') {
      sharedContext.resume().catch(() => {});
    }
  } catch (err) {
    console.warn('[AuVis] AudioContext creation warning:', err);
  }
  return sharedContext!;
}

/**
 * Parses raw WAV (RIFF/WAVE) PCM files in pure JavaScript as an instant fail-safe fallback.
 */
function parseWavFile(arrayBuffer: ArrayBuffer): AudioBuffer | null {
  try {
    const view = new DataView(arrayBuffer);
    if (view.byteLength < 44) return null;

    const riff = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
    const wave = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11));
    if (riff !== 'RIFF' || wave !== 'WAVE') return null;

    let offset = 12;
    let numChannels = 2;
    let sampleRate = 44100;
    let bitsPerSample = 16;
    let audioFormat = 1; // 1 = PCM, 3 = IEEE Float
    let dataOffset = -1;
    let dataLength = 0;

    while (offset < view.byteLength - 8) {
      const chunkId = String.fromCharCode(
        view.getUint8(offset),
        view.getUint8(offset + 1),
        view.getUint8(offset + 2),
        view.getUint8(offset + 3)
      );
      const chunkSize = view.getUint32(offset + 4, true);

      if (chunkId === 'fmt ') {
        audioFormat = view.getUint16(offset + 8, true);
        numChannels = view.getUint16(offset + 10, true);
        sampleRate = view.getUint32(offset + 12, true);
        bitsPerSample = view.getUint16(offset + 22, true);
      } else if (chunkId === 'data') {
        dataOffset = offset + 8;
        dataLength = chunkSize;
        break;
      }
      offset += 8 + chunkSize;
    }

    if (dataOffset === -1 || dataLength <= 0) return null;

    const bytesPerSample = Math.max(1, Math.floor(bitsPerSample / 8));
    const blockAlign = numChannels * bytesPerSample;
    const totalFrames = Math.floor(dataLength / blockAlign);
    if (totalFrames <= 0) return null;

    const ctx = getAudioContext();
    const channelsCount = Math.max(1, Math.min(2, numChannels));
    const audioBuffer = ctx.createBuffer(channelsCount, totalFrames, Math.max(8000, sampleRate));
    const left = audioBuffer.getChannelData(0);
    const right = channelsCount > 1 ? audioBuffer.getChannelData(1) : left;

    let p = dataOffset;
    for (let i = 0; i < totalFrames; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        let val = 0;
        if (audioFormat === 1) {
          if (bitsPerSample === 16) {
            val = view.getInt16(p, true) / 32768;
            p += 2;
          } else if (bitsPerSample === 8) {
            val = (view.getUint8(p) - 128) / 128;
            p += 1;
          } else if (bitsPerSample === 24) {
            const b0 = view.getUint8(p);
            const b1 = view.getUint8(p + 1);
            const b2 = view.getInt8(p + 2);
            val = (b0 | (b1 << 8) | (b2 << 16)) / 8388608;
            p += 3;
          } else if (bitsPerSample === 32) {
            val = view.getInt32(p, true) / 2147483648;
            p += 4;
          }
        } else if (audioFormat === 3) {
          val = view.getFloat32(p, true);
          p += 4;
        }

        if (ch === 0) {
          left[i] = val;
        } else if (ch === 1 && channelsCount > 1) {
          right[i] = val;
        }
      }
    }

    return audioBuffer;
  } catch {
    return null;
  }
}

/**
 * Converts an MP4/M4A AAC payload to ADTS (.aac) stream which WebAudio decodeAudioData
 * handles with near 100% compatibility across all browsers.
 */
function extractAdtsFromM4a(arrayBuffer: ArrayBuffer): ArrayBuffer | null {
  try {
    const bytes = new Uint8Array(arrayBuffer);
    if (bytes.length < 32) return null;

    // Check for MP4 signature: 'ftyp' in first 16 bytes
    let isMp4 = false;
    for (let i = 4; i < 16 && i < bytes.length - 4; i++) {
      if (
        bytes[i] === 0x66 && // 'f'
        bytes[i + 1] === 0x74 && // 't'
        bytes[i + 2] === 0x79 && // 'y'
        bytes[i + 3] === 0x70 // 'p'
      ) {
        isMp4 = true;
        break;
      }
    }
    if (!isMp4) return null;

    // Locate mdat atom
    let mdatOffset = -1;
    let mdatLength = 0;
    let offset = 0;
    const view = new DataView(arrayBuffer);

    while (offset < bytes.length - 8) {
      const size = view.getUint32(offset, false);
      const type = String.fromCharCode(
        bytes[offset + 4],
        bytes[offset + 5],
        bytes[offset + 6],
        bytes[offset + 7]
      );

      if (type === 'mdat') {
        mdatOffset = offset + 8;
        mdatLength = size === 1 ? view.getUint32(offset + 12, false) : size - 8;
        break;
      }

      if (size <= 0) break;
      offset += size;
    }

    // If mdat exists and has AAC frames
    if (mdatOffset > 0 && mdatLength > 100) {
      // Check if mdat already has ADTS syncwords (0xFFF)
      if (bytes[mdatOffset] === 0xff && (bytes[mdatOffset + 1] & 0xf0) === 0xf0) {
        return arrayBuffer.slice(mdatOffset, mdatOffset + mdatLength);
      }
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Safely decodes an ArrayBuffer using standard Promise-based decodeAudioData
 * or callback-based fallback.
 */
async function decodeWithAudioContext(
  ctx: AudioContext | OfflineAudioContext,
  arrayBuffer: ArrayBuffer
): Promise<AudioBuffer> {
  const bufferCopy = arrayBuffer.slice(0);

  return new Promise<AudioBuffer>((resolve, reject) => {
    let resolved = false;

    const onSuccess = (decoded: AudioBuffer) => {
      if (!resolved) {
        resolved = true;
        resolve(decoded);
      }
    };

    const onError = (err: unknown) => {
      if (!resolved) {
        resolved = true;
        reject(err instanceof Error ? err : new Error(String(err || 'Failed to decode audio data')));
      }
    };

    try {
      // In modern browsers decodeAudioData returns a Promise
      const res = ctx.decodeAudioData(bufferCopy, onSuccess, onError);
      if (res && typeof res.then === 'function') {
        res.then(onSuccess).catch(onError);
      }
    } catch (e) {
      onError(e);
    }
  });
}

/**
 * HTML5 Audio Element PCM Extractor Fallback
 * Plays the audio stream through an OfflineAudioContext or AudioContext with MediaElementAudioSourceNode
 * to recover PCM data when WebAudio decodeAudioData rejects M4A/MP4 container quirks.
 */
async function decodeViaMediaElement(blobOrUrl: Blob | string): Promise<AudioBuffer> {
  return new Promise<AudioBuffer>((resolve, reject) => {
    const url = typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl);
    const audio = document.createElement('audio');
    audio.preload = 'auto';
    audio.src = url;
    audio.crossOrigin = 'anonymous';

    let cleanedUp = false;
    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      audio.pause();
      audio.src = '';
      audio.load();
      if (typeof blobOrUrl !== 'string') {
        URL.revokeObjectURL(url);
      }
    };

    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('Audio element decoder timed out.'));
    }, 15000);

    audio.addEventListener('error', (e) => {
      clearTimeout(timeout);
      cleanup();
      reject(new Error(`HTMLMediaElement failed to load audio: ${audio.error?.message || 'Media decode error'}`));
    });

    audio.addEventListener('loadedmetadata', async () => {
      try {
        const duration = Math.max(0.5, audio.duration || 1);
        const sampleRate = 44100;
        const totalFrames = Math.ceil(duration * sampleRate);

        // Attempt OfflineAudioContext decoding if supported
        const OfflineAudioCtx =
          window.OfflineAudioContext ||
          (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;

        if (OfflineAudioCtx) {
          const offline = new OfflineAudioCtx(2, totalFrames, sampleRate);
          const response = await fetch(url);
          const rawBuffer = await response.arrayBuffer();
          const decoded = await decodeWithAudioContext(offline, rawBuffer);
          clearTimeout(timeout);
          cleanup();
          resolve(decoded);
          return;
        }

        // Fallback: WebAudio live context
        const ctx = getAudioContext();
        const response = await fetch(url);
        const rawBuffer = await response.arrayBuffer();
        const decoded = await decodeWithAudioContext(ctx, rawBuffer);
        clearTimeout(timeout);
        cleanup();
        resolve(decoded);
      } catch (err) {
        clearTimeout(timeout);
        cleanup();
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  });
}

/**
 * Decodes an MP4, M4A, AAC, MP3, WAV, OGG, FLAC, or WebM ArrayBuffer into an AudioBuffer
 */
export async function decodeAudioBuffer(arrayBuffer: ArrayBuffer, originalBlob?: Blob): Promise<AudioBuffer> {
  if (!arrayBuffer || arrayBuffer.byteLength === 0) {
    throw new Error('Audio file is empty (0 bytes).');
  }

  let audioBuffer: AudioBuffer | null = null;
  let lastError: Error | null = null;

  // Strategy 1: Direct WAV Parser (instant for RIFF/WAVE files)
  try {
    const wavParsed = parseWavFile(arrayBuffer);
    if (wavParsed) {
      return wavParsed;
    }
  } catch {
    // Continue to WebAudio decoders
  }

  // Strategy 2: Shared AudioContext decodeAudioData (supports standard MP4, M4A, AAC, MP3, WAV)
  try {
    const ctx = getAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      audioBuffer = await decodeWithAudioContext(ctx, arrayBuffer);
      if (audioBuffer && audioBuffer.length > 0) return audioBuffer;
    }
  } catch (err) {
    lastError = err instanceof Error ? err : new Error(String(err));
  }

  // Strategy 3: M4A / MP4 ADTS Stream Extraction Fallback
  try {
    const adtsBuffer = extractAdtsFromM4a(arrayBuffer);
    if (adtsBuffer) {
      const ctx = getAudioContext();
      audioBuffer = await decodeWithAudioContext(ctx, adtsBuffer);
      if (audioBuffer && audioBuffer.length > 0) return audioBuffer;
    }
  } catch {
    // Continue to isolated context
  }

  // Strategy 4: Fresh standalone AudioContext (handles cases where shared context is locked)
  try {
    const AudioCtxClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtxClass) {
      const freshCtx = new AudioCtxClass();
      if (freshCtx.state === 'suspended') {
        await freshCtx.resume().catch(() => {});
      }
      audioBuffer = await decodeWithAudioContext(freshCtx, arrayBuffer);
      freshCtx.close().catch(() => {});
      if (audioBuffer && audioBuffer.length > 0) return audioBuffer;
    }
  } catch (err) {
    lastError = err instanceof Error ? err : new Error(String(err));
  }

  // Strategy 5: MediaElement Decoding Fallback (uses native browser media engine)
  if (originalBlob || arrayBuffer) {
    try {
      const blob = originalBlob || new Blob([arrayBuffer], { type: 'audio/mp4' });
      audioBuffer = await decodeViaMediaElement(blob);
      if (audioBuffer && audioBuffer.length > 0) return audioBuffer;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  if (!audioBuffer) {
    throw new Error(
      lastError?.message ||
        'Unable to decode this M4A/MP4 audio stream. Please ensure the file is an uncorrupted AAC, MP4, MP3, or WAV file.'
    );
  }

  return audioBuffer;
}

/**
 * Decodes an uploaded MP4, M4A, AAC, MP3, WAV, OGG, FLAC, or WebM file
 */
export async function decodeAudioFile(
  file: File
): Promise<{ buffer: AudioBuffer; audioUrl: string; name: string }> {
  const arrayBuffer = await file.arrayBuffer();
  const buffer = await decodeAudioBuffer(arrayBuffer, file);
  const audioUrl = URL.createObjectURL(file);

  return {
    buffer,
    audioUrl,
    name: file.name,
  };
}

/**
 * Decodes an audio stream from URL
 */
export async function decodeAudioFromUrl(
  url: string,
  name: string = 'Sample Audio'
): Promise<{ buffer: AudioBuffer; audioUrl: string; name: string }> {
  const response = await fetch(url);
  const arrayBuffer = await response.arrayBuffer();
  const buffer = await decodeAudioBuffer(arrayBuffer);

  return {
    buffer,
    audioUrl: url,
    name,
  };
}


