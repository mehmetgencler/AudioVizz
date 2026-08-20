import React, { useRef, useState } from 'react';
import { Upload, Music, Sparkles, AlertCircle, RefreshCw } from 'lucide-react';
import { decodeAudioFile, getAudioContext } from '../services/audioDecoder.ts';
import { createDemoAudioBuffer } from '../services/sampleAudioGenerator.ts';

interface AudioUploaderProps {
  onAudioLoaded: (buffer: AudioBuffer, audioUrl: string, fileName: string) => Promise<void> | void;
  isLoading: boolean;
  onSetLoading: (loading: boolean) => void;
}

export const AudioUploader: React.FC<AudioUploaderProps> = ({
  onAudioLoaded,
  isLoading,
  onSetLoading,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusText, setStatusText] = useState<string>('Reading audio file...');

  const unlockAudioContext = () => {
    try {
      const ctx = getAudioContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    } catch (e) {}
  };

  const handleFile = async (file: File) => {
    unlockAudioContext();
    setErrorMsg(null);
    onSetLoading(true);
    setStatusText('Decoding audio file...');

    try {
      const { buffer, audioUrl, name } = await decodeAudioFile(file);
      setStatusText('Analyzing frequency spectrum...');
      await onAudioLoaded(buffer, audioUrl, name);
    } catch (err) {
      console.error('Audio decoding error:', err);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Failed to decode audio file. Please try another MP4, M4A, AAC, MP3, or WAV audio track.'
      );
    } finally {
      onSetLoading(false);
      setStatusText('');
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    unlockAudioContext();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  const handleLoadDemo = async (type: 'electronic' | 'rhythm') => {
    unlockAudioContext();
    setErrorMsg(null);
    onSetLoading(true);
    setStatusText('Synthesizing demo track...');
    try {
      const demo = await createDemoAudioBuffer(type, 16);
      setStatusText('Analyzing frequency spectrum...');
      await onAudioLoaded(demo.buffer, demo.audioUrl, demo.name);
    } catch (err) {
      console.error('Demo audio generation error:', err);
      setErrorMsg('Failed to generate demo audio.');
    } finally {
      onSetLoading(false);
      setStatusText('');
    }
  };

  return (
    <div id="audio-uploader-container" className="w-full flex flex-col gap-3 sm:gap-4 max-w-2xl mx-auto">
      <div
        id="audio-dropzone"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => {
          if (!isLoading) {
            unlockAudioContext();
            fileInputRef.current?.click();
          }
        }}
        className={`w-full p-6 sm:p-10 border-2 border-dashed rounded-xl flex flex-col items-center justify-center cursor-pointer transition-all ${
          isDragging
            ? 'border-indigo-500 bg-indigo-500/10'
            : 'border-slate-700 hover:border-slate-500 bg-slate-900/60'
        }`}
      >
        <input
          ref={fileInputRef}
          id="audio-file-input"
          type="file"
          accept=".mp4,.m4a,.aac,.mp3,.wav,.ogg,.flac,.webm,audio/*,video/mp4,audio/mp4,audio/x-m4a,audio/aac,audio/mpeg,audio/wav"
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              handleFile(e.target.files[0]);
            }
            e.target.value = '';
          }}
        />

        <div className="w-12 sm:w-14 h-12 sm:h-14 rounded-full bg-slate-800 flex items-center justify-center mb-3 text-indigo-400">
          <Upload className="w-6 sm:w-7 h-6 sm:h-7" />
        </div>

        <p className="text-sm sm:text-base font-medium text-slate-200 text-center">
          Click to upload or drag & drop MP4, M4A, AAC, MP3, or WAV audio
        </p>
        <p className="text-xs text-slate-400 mt-1">Supports MP4, M4A, AAC, MP3, WAV, OGG, FLAC & WebM</p>

        {isLoading && (
          <div className="mt-4 flex items-center gap-2 text-xs sm:text-sm text-indigo-400 font-medium">
            <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
            <span>{statusText || 'Decoding audio & analyzing frequency bands...'}</span>
          </div>
        )}
      </div>

      {errorMsg && (
        <div id="audio-error-msg" className="p-3 bg-red-950/70 border border-red-800 rounded-lg text-xs text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Quick Demo Track option */}
      <div id="demo-track-selector" className="flex flex-col sm:flex-row sm:items-center justify-between p-3 bg-slate-900/80 border border-slate-800 rounded-lg gap-2.5">
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
          <span>No audio file handy? Try a built-in demo track:</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            id="btn-load-demo-electronic"
            onClick={() => handleLoadDemo('electronic')}
            disabled={isLoading}
            className="min-h-[38px] px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-xs font-medium rounded-md border border-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Music className="w-3.5 h-3.5 text-indigo-400" />
            Electronic Synth Beat
          </button>
          <button
            id="btn-load-demo-rhythm"
            onClick={() => handleLoadDemo('rhythm')}
            disabled={isLoading}
            className="min-h-[38px] px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-xs font-medium rounded-md border border-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Music className="w-3.5 h-3.5 text-emerald-400" />
            Drum & Rhythm
          </button>
        </div>
      </div>
    </div>
  );
};
