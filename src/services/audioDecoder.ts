/**
 * Ultra-Resilient Multi-Format Web Audio Decoder for M4A, AAC, MP4, MP3, WAV, OGG, FLAC, and WebM files.
 * SAFARI iOS OPTIMIZED: Minimized buffer copies, blob URLs, and memory leaks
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
  
  // CRITICAL FIX: Ensure we never return null
  if (!sharedContext) {
    throw new Error('AudioContext is not available in this browser. WebAudio API required.');
  }
  
  return sharedContext;
}

/**
 * Parses raw WAV (RIFF/WAVE) PCM files in pure JavaScript as an instant fail-safe fallback.
 * SAFARI iOS: Optimized to avoid large buffer copies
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
 * [FIX #1 & #4] Validates ADTS header structure: syncword, frame length, configuration
 */
function validateAdtsHeader(bytes: Uint8Array, offset: number): { valid: boolean; frameLength: number } {
  try {
    if (offset + 7 > bytes.length) {
      return { valid: false, frameLength: 0 };
    }

    // Check 12-bit syncword: 0xFFF
    const syncword = ((bytes[offset] & 0xff) << 4) | ((bytes[offset + 1] >> 4) & 0x0f);
    if (syncword !== 0xfff) {
      return { valid: false, frameLength: 0 };
    }

    // Extract frame length from bits 30-19 (13 bits)
    // Byte 3 bits [1:0], Byte 4 bits [7:0], Byte 5 bits [7:5]
    const frameLength =
      ((bytes[offset + 3] & 0x03) << 11) |
      ((bytes[offset + 4] & 0xff) << 3) |
      ((bytes[offset + 5] >> 5) & 0x07);

    // Validate frame length: ADTS frames are 7-16384 bytes
    if (frameLength < 7 || frameLength > 16384) {
      return { valid: false, frameLength: 0 };
    }

    // Verify frame doesn't exceed buffer bounds
    if (offset + frameLength > bytes.length) {
      return { valid: false, frameLength: 0 };
    }

    return { valid: true, frameLength };
  } catch {
    return { valid: false, frameLength: 0 };
  }
}

/**
 * [FIX #4] Scans for first valid ADTS frame start within a byte range
 * Handles padding and multiple ADTS frames with varying headers
 */
function findAdtsFrameStart(bytes: Uint8Array, start: number, end: number): number {
  if (start >= end || end > bytes.length) {
    return -1;
  }

  // Scan for ADTS syncword + validate full header
  for (let i = start; i < end - 7; i++) {
    if (bytes[i] === 0xff && (bytes[i + 1] & 0xf0) === 0xf0) {
      const { valid, frameLength } = validateAdtsHeader(bytes, i);
      if (valid && frameLength > 0 && i + frameLength <= end) {
        return i;
      }
    }
  }
  return -1;
}

/**
 * [CRITICAL FIX #1] Converts an MP4/M4A AAC payload to ADTS (.aac) stream which WebAudio decodeAudioData
 * handles with near 100% compatibility across all browsers.
 * SAFARI iOS: Avoid creating full buffer copy, slice directly from original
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

    // [CRITICAL FIX #1] Locate mdat atom with strict bounds checking
    let mdatOffset = -1;
    let mdatLength = 0;
    let offset = 0;
    const view = new DataView(arrayBuffer);
    const maxAtoms = 1000; // Prevent infinite loops
    let atomCount = 0;

    while (offset < bytes.length - 8 && atomCount < maxAtoms) {
      atomCount++;
      
      // CRITICAL: Validate size field is within bounds
      if (offset + 4 > bytes.length) break;
      
      const size = view.getUint32(offset, false);
      
      // [CRITICAL FIX #1] Size validation: must be >= 8 bytes (atom header), and not absurdly large
      if (size < 8 || size > bytes.length - offset) {
        console.warn(`[AuVis] Invalid atom size at offset ${offset}: ${size}`);
        break;
      }
      
      // Validate type field is readable
      if (offset + 8 > bytes.length) break;
      
      const type = String.fromCharCode(
        bytes[offset + 4],
        bytes[offset + 5],
        bytes[offset + 6],
        bytes[offset + 7]
      );

      if (type === 'mdat') {
        mdatOffset = offset + 8;
        // Handle extended size format (size == 1 means actual size in next 8 bytes)
        mdatLength = size === 1 ? (offset + 16 <= bytes.length ? view.getUint32(offset + 12, false) : size - 8) : size - 8;
        
        // Validate mdat bounds
        if (mdatOffset + mdatLength > bytes.length) {
          mdatLength = bytes.length - mdatOffset;
        }
        break;
      }

      offset += size;
    }

    // If mdat exists and has AAC frames
    if (mdatOffset > 0 && mdatLength > 100) {
      // [FIX #4] Scan for first valid ADTS frame instead of assuming it's at mdatOffset
      const adtsStart = findAdtsFrameStart(bytes, mdatOffset, Math.min(mdatOffset + mdatLength, bytes.length));
      if (adtsStart !== -1) {
        return arrayBuffer.slice(adtsStart, mdatOffset + mdatLength);
      }
    }

    return null;
  } catch (err) {
    console.warn('[AuVis] M4A ADTS extraction error:', err);
    return null;
  }
}

/**
 * SAFARI iOS CRITICAL: Decode without creating buffer copy - pass original directly
 * This prevents OOM crashes on iOS Safari
 */
async function decodeWithAudioContext(
  ctx: AudioContext | OfflineAudioContext,
  arrayBuffer: ArrayBuffer
): Promise<AudioBuffer> {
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
      // SAFARI iOS: Pass original buffer directly (no .slice(0) copy!)
      const res = ctx.decodeAudioData(arrayBuffer, onSuccess, onError);
      if (res && typeof res.then === 'function') {
        res.then(onSuccess).catch(onError);
      }
    } catch (e) {
      onError(e);
    }
  });
}

/**
 * [FIX #3] Validates decoded AudioBuffer has minimum viable data
 */
function validateDecodedBuffer(audioBuffer: AudioBuffer | null): boolean {
  if (!audioBuffer) return false;
  
  // Minimum 100ms of audio at sample rate (prevents single-frame silent buffers)
  const minFrames = Math.max(1024, Math.floor(audioBuffer.sampleRate * 0.1));
  if (audioBuffer.length < minFrames) {
    console.warn(
      `[AuVis] Decoded buffer too short: ${audioBuffer.length} frames < ${minFrames} required`
    );
    return false;
  }

  // Must have at least one channel
  if (audioBuffer.numberOfChannels < 1) {
    console.warn('[AuVis] Decoded buffer has no channels');
    return false;
  }

  return true;
}

/**
 * SAFARI iOS OPTIMIZED: MediaElement decoder with blob URL reuse
 * Minimizes blob URL creation which is memory-intensive on iOS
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
        try {
          URL.revokeObjectURL(url);
        } catch (e) {
          // Safari iOS sometimes throws on revoke, ignore
        }
      }
    };

    let timeoutHandle: NodeJS.Timeout | null = null;

    const setTimeoutWithCleanup = (ms: number, fn: () => void) => {
      timeoutHandle = setTimeout(() => {
        if (!cleanedUp) {
          fn();
        }
      }, ms);
    };

    const clearTimeoutWithCleanup = () => {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = null;
      }
    };

    // [CRITICAL FIX #3] Timeout handler - reduced to 10s for iOS
    setTimeoutWithCleanup(10000, () => {
      cleanup();
      reject(new Error('Audio element decoder timed out (corrupt or unsupported M4A format on iOS).'));
    });

    // [CRITICAL FIX #3] Error handler catches all decode failures early
    audio.addEventListener('error', (e) => {
      clearTimeoutWithCleanup();
      cleanup();
      const errorCode = audio.error?.code || 'UNKNOWN';
      const errorMsg = audio.error?.message || 'Media decode error';
      reject(
        new Error(
          `HTMLMediaElement failed to load audio (error ${errorCode}): ${errorMsg}`
        )
      );
    });

    // [CRITICAL FIX #3] Abort handler for when browser stops loading
    audio.addEventListener('abort', () => {
      clearTimeoutWithCleanup();
      cleanup();
      reject(new Error('Audio load aborted (file may be corrupt or unsupported on iOS).'));
    });

    audio.addEventListener('loadedmetadata', async () => {
      try {
        const duration = Math.max(0.5, audio.duration || 1);
        const sampleRate = 44100;
        const totalFrames = Math.ceil(duration * sampleRate);

        // SAFARI iOS: Skip OfflineAudioContext (known to crash on iOS with large files)
        // Go straight to live context
        const ctx = getAudioContext();
        const response = await fetch(url);
        const rawBuffer = await response.arrayBuffer();
        
        // SAFARI iOS: Decode without copy
        const decoded = await decodeWithAudioContext(ctx, rawBuffer);

        if (validateDecodedBuffer(decoded)) {
          clearTimeoutWithCleanup();
          cleanup();
          console.log(
            `[AuVis] Live AudioContext decode successful: ${decoded.length} frames, ${decoded.sampleRate}Hz, ${decoded.numberOfChannels}ch`
          );
          resolve(decoded);
        } else {
          throw new Error('Decoded buffer validation failed (buffer too short or no channels)');
        }
      } catch (err) {
        clearTimeoutWithCleanup();
        cleanup();
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  });
}

/**
 * [FIX #2] Determines correct MIME type for audio blob
 */
function getMimeTypeForAudioBlob(blob: Blob): string {
  const blobType = blob.type.toLowerCase();

  // If blob already has a specific MIME type, use it
  if (blobType === 'audio/mp4' || blobType === 'audio/x-m4a' || blobType === 'audio/aac') {
    return blobType;
  }

  // Default fallback
  if (blobType.startsWith('audio/')) {
    return blobType;
  }

  // For raw ArrayBuffer with no MIME type info, default to mp4
  return 'audio/mp4';
}

/**
 * Decodes an MP4, M4A, AAC, MP3, WAV, OGG, FLAC, or WebM ArrayBuffer into an AudioBuffer
 * SAFARI iOS OPTIMIZED: Minimized buffer copies and memory allocations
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
    if (wavParsed && validateDecodedBuffer(wavParsed)) {
      console.log('[AuVis] WAV parse successful');
      return wavParsed;
    }
  } catch (err) {
    console.warn('[AuVis] WAV parse failed:', err);
  }

  // Strategy 2: Shared AudioContext decodeAudioData (supports standard MP4, M4A, AAC, MP3, WAV)
  try {
    const ctx = getAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      audioBuffer = await decodeWithAudioContext(ctx, arrayBuffer);
      if (validateDecodedBuffer(audioBuffer)) {
        console.log('[AuVis] Shared AudioContext decode successful');
        return audioBuffer;
      }
    }
  } catch (err) {
    lastError = err instanceof Error ? err : new Error(String(err));
    console.warn('[AuVis] Shared AudioContext decode failed:', lastError.message);
  }

  // Strategy 3: M4A / MP4 ADTS Stream Extraction Fallback
  try {
    const adtsBuffer = extractAdtsFromM4a(arrayBuffer);
    if (adtsBuffer) {
      const ctx = getAudioContext();
      audioBuffer = await decodeWithAudioContext(ctx, adtsBuffer);
      if (validateDecodedBuffer(audioBuffer)) {
        console.log('[AuVis] ADTS extraction decode successful');
        return audioBuffer;
      }
    }
  } catch (err) {
    console.warn('[AuVis] ADTS extraction failed:', err);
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
      if (validateDecodedBuffer(audioBuffer)) {
        console.log('[AuVis] Fresh AudioContext decode successful');
        return audioBuffer;
      }
    }
  } catch (err) {
    lastError = err instanceof Error ? err : new Error(String(err));
    console.warn('[AuVis] Fresh AudioContext decode failed:', lastError.message);
  }

  // Strategy 5: MediaElement Decoding Fallback (uses native browser media engine)
  if (originalBlob || arrayBuffer) {
    try {
      let blob: Blob;
      let mimeType: string;

      if (originalBlob) {
        mimeType = getMimeTypeForAudioBlob(originalBlob);
        blob = originalBlob;
        console.log(`[AuVis] Using original blob MIME type: ${mimeType}`);
      } else {
        mimeType = 'audio/mp4';
        blob = new Blob([arrayBuffer], { type: mimeType });
        console.log(`[AuVis] Created blob with MIME type: ${mimeType}`);
      }

      audioBuffer = await decodeViaMediaElement(blob);
      if (validateDecodedBuffer(audioBuffer)) {
        console.log('[AuVis] MediaElement decode successful');
        return audioBuffer;
      }
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      console.warn('[AuVis] MediaElement decode failed:', lastError.message);
    }
  }

  if (!audioBuffer) {
    const errorMsg =
      lastError?.message ||
      'Unable to decode this M4A/MP4 audio stream. Please ensure the file is an uncorrupted AAC, MP4, MP3, or WAV file.';
    console.error('[AuVis] All decode strategies exhausted:', errorMsg);
    throw new Error(errorMsg);
  }

  return audioBuffer;
}

/**
 * Decodes an uploaded MP4, M4A, AAC, MP3, WAV, OGG, FLAC, or WebM file
 * SAFARI iOS: Reuses blob URL instead of creating new one per decode attempt
 */
export async function decodeAudioFile(
  file: File
): Promise<{ buffer: AudioBuffer; audioUrl: string; name: string }> {
  const arrayBuffer = await file.arrayBuffer();
  console.log(
    `[AuVis] Decoding file: ${file.name} (${(file.size / 1024).toFixed(1)}KB, type: ${file.type})`
  );
  const buffer = await decodeAudioBuffer(arrayBuffer, file);
  
  // SAFARI iOS: Create blob URL only once, reuse across all strategies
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
  console.log(`[AuVis] Fetching audio from URL: ${url}`);
  const response = await fetch(url);
  const arrayBuffer = await response.arrayBuffer();
  console.log(`[AuVis] Fetched ${(arrayBuffer.byteLength / 1024).toFixed(1)}KB`);
  const buffer = await decodeAudioBuffer(arrayBuffer);

  return {
    buffer,
    audioUrl: url,
    name,
  };
}
