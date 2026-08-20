/**
 * Synthetic Sample Audio Generator
 * Generates sample WAV/AudioBuffer with distinct beats across sub-bass (kick), bass, low-mid (snare),
 * mid (synth chords), high-mid (percussion), and treble (hi-hats) to demonstrate the 6 frequency bands.
 */
import { getAudioContext } from './audioDecoder.ts';

export async function createDemoAudioBuffer(type: 'electronic' | 'rhythm' = 'electronic', durationSeconds = 16): Promise<{ buffer: AudioBuffer; audioUrl: string; name: string }> {
  const ctx = getAudioContext();
  const sampleRate = ctx.sampleRate;
  const numSamples = Math.floor(sampleRate * durationSeconds);
  const buffer = ctx.createBuffer(2, numSamples, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  const bpm = 124;
  const beatDuration = 60 / bpm; // ~0.483s
  const sixteenth = beatDuration / 4;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const beatIndex = Math.floor(t / beatDuration);
    const timeInBeat = t % beatDuration;
    const sixteenthIndex = Math.floor((t % beatDuration) / sixteenth);
    const timeIn16th = (t % beatDuration) % sixteenth;

    let sampleL = 0;
    let sampleR = 0;

    // 1. Kick Drum (30-100 Hz sub-bass) on every quarter note (beat)
    if (timeInBeat < 0.22) {
      const kickFreq = Math.max(38, 120 * Math.exp(-timeInBeat * 28));
      const kickEnv = Math.exp(-timeInBeat * 16);
      const kick = Math.sin(2 * Math.PI * kickFreq * timeInBeat) * kickEnv * 0.75;
      sampleL += kick;
      sampleR += kick;
    }

    // 2. Bassline (100-200 Hz) on off-beats
    if (sixteenthIndex === 2 || sixteenthIndex === 3) {
      const bassNote = beatIndex % 4 === 3 ? 110 : (beatIndex % 2 === 0 ? 82.4 : 98.0);
      const bassEnv = Math.exp(-timeIn16th * 12);
      const bass = Math.sin(2 * Math.PI * bassNote * timeIn16th) * bassEnv * 0.45;
      sampleL += bass;
      sampleR += bass;
    }

    // 3. Snare / Claps (200-500 Hz low-mids + noise) on beats 2 and 4 (beatIndex % 2 === 1)
    if (beatIndex % 2 === 1 && timeInBeat < 0.25) {
      const snareEnv = Math.exp(-timeInBeat * 18);
      const snareTone = Math.sin(2 * Math.PI * 220 * timeInBeat) * 0.4;
      const noise = (Math.random() * 2 - 1) * 0.5;
      const snare = (snareTone + noise) * snareEnv * 0.55;
      sampleL += snare;
      sampleR += snare;
    }

    // 4. Synth Chords / Melodic Arp (500 Hz - 2 kHz mids)
    if (type === 'electronic') {
      const chordFreqs = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
      const chordNote = chordFreqs[sixteenthIndex % chordFreqs.length];
      const synthEnv = Math.exp(-timeIn16th * 10);
      const synth = Math.sin(2 * Math.PI * chordNote * timeIn16th) * synthEnv * 0.25;
      sampleL += synth * (sixteenthIndex % 2 === 0 ? 0.8 : 0.4);
      sampleR += synth * (sixteenthIndex % 2 === 1 ? 0.8 : 0.4);
    }

    // 5. Percussion Shakers (2 kHz - 5 kHz high-mid)
    if (sixteenthIndex === 1 || sixteenthIndex === 3) {
      const percEnv = Math.exp(-timeIn16th * 35);
      const percNoise = (Math.random() * 2 - 1) * percEnv * 0.22;
      sampleL += percNoise * 0.3;
      sampleR += percNoise * 0.7;
    }

    // 6. Hi-hats (5 kHz - 20 kHz treble) on every 16th note
    const hihatEnv = Math.exp(-timeIn16th * 45);
    const hihatNoise = (Math.random() * 2 - 1) * hihatEnv * (sixteenthIndex % 2 === 0 ? 0.18 : 0.28);
    sampleL += hihatNoise;
    sampleR += hihatNoise;

    // Master limiting
    left[i] = Math.max(-0.95, Math.min(0.95, sampleL));
    right[i] = Math.max(-0.95, Math.min(0.95, sampleR));
  }

  // Convert buffer to WAV blob url for audio element playback
  const wavBlob = audioBufferToWavBlob(buffer);
  const audioUrl = URL.createObjectURL(wavBlob);

  return {
    buffer,
    audioUrl,
    name: type === 'electronic' ? 'Demo Beat - 6 Frequency Bands.wav' : 'Demo Rhythm.wav',
  };
}

function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numOfChan = buffer.numberOfChannels;
  const length = buffer.length * numOfChan * 2 + 44;
  const out = new DataView(new ArrayBuffer(length));
  const channels: Float32Array[] = [];
  let pos = 0;

  function setUint16(data: number) {
    out.setUint16(pos, data, true);
    pos += 2;
  }
  function setUint32(data: number) {
    out.setUint32(pos, data, true);
    pos += 4;
  }

  // RIFF identifier
  out.setUint8(pos++, 0x52); out.setUint8(pos++, 0x49); out.setUint8(pos++, 0x46); out.setUint8(pos++, 0x46);
  setUint32(length - 8);
  // WAVE identifier
  out.setUint8(pos++, 0x57); out.setUint8(pos++, 0x41); out.setUint8(pos++, 0x56); out.setUint8(pos++, 0x45);
  // fmt sub-chunk
  out.setUint8(pos++, 0x66); out.setUint8(pos++, 0x6d); out.setUint8(pos++, 0x74); out.setUint8(pos++, 0x20);
  setUint32(16); // Subchunk1Size
  setUint16(1); // AudioFormat (1 = PCM)
  setUint16(numOfChan);
  setUint32(buffer.sampleRate);
  setUint32(buffer.sampleRate * 2 * numOfChan); // byte rate
  setUint16(numOfChan * 2); // block align
  setUint16(16); // bits per sample
  // data sub-chunk
  out.setUint8(pos++, 0x64); out.setUint8(pos++, 0x61); out.setUint8(pos++, 0x74); out.setUint8(pos++, 0x61);
  setUint32(length - pos - 4);

  for (let i = 0; i < buffer.numberOfChannels; i++) {
    channels.push(buffer.getChannelData(i));
  }

  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < numOfChan; c++) {
      let sample = Math.max(-1, Math.min(1, channels[c][i]));
      sample = (0.5 + sample < 0 ? sample * 32768 : sample * 32767) | 0;
      out.setInt16(pos, sample, true);
      pos += 2;
    }
  }

  return new Blob([out.buffer], { type: 'audio/wav' });
}
