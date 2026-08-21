import React, { useRef, useState } from 'react';
import { Upload, Music, Sparkles, AlertCircle, RefreshCw, HelpCircle } from 'lucide-react';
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
  const [lastFailedFile, setLastFailedFile] = useState<File | null>(null);

  const unlockAudioContext = () => {
    try {
      const ctx = getAudioContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    } catch (e) {
      console.warn('AudioContext unlock warning:', e);
    }
  };

  const handleFile = async (file: File) => {
    unlockAudioContext();
    setErrorMsg(null);
    setLastFailedFile(null);
    onSetLoading(true);
    setStatusText(`Decoding ${file.name}...`);

    try {
      const { buffer, audioUrl, name } = await decodeAudioFile(file);
      setStatusText('Analyzing 6 frequency bands...');
      await onAudioLoaded(buffer, audioUrl, name);
    } catch (err) {
      console.error('[AudioUploader] Audio decoding error:', err);
      setLastFailedFile(file);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to decode this audio file. Please verify it is a valid, uncorrupted MP3, WAV, AAC, M4A, OGG, or FLAC track.'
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
    setLastFailedFile(null);
    onSetLoading(true);
    setStatusText('Synthesizing demo track...');
    try {
      const demo = await createDemoAudioBuffer(type, 16);
      setStatusText('Analyzing frequency spectrum...');
      await onAudioLoaded(demo.buffer, demo.audioUrl, demo.name);
    } catch (err) {
      console.error('[AudioUploader] Demo audio generation error:', err);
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
            ? 'border-indigo-500 bg-indigo-500/10 shadow-lg'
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
          Click to upload or drag & drop MP3, WAV, M4A, AAC, or MP4 audio
        </p>
        <p className="text-xs text-slate-400 mt-1">Supports MP3, WAV, M4A, AAC, MP4, OGG, FLAC, and WebM</p>

        {isLoading && (
          <div className="mt-4 flex items-center gap-2 text-xs sm:text-sm text-indigo-400 font-medium bg-slate-950/80 px-3 py-1.5 rounded-lg border border-indigo-500/30">
            <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
            <span>{statusText || 'Decoding audio & analyzing frequency bands...'}</span>
          </div>
        )}
      </div>

      {errorMsg && (
        <div id="audio-error-msg" className="p-3.5 bg-red-950/80 border border-red-800/80 rounded-xl text-xs text-red-200 flex flex-col gap-2 shadow-md">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
            <div className="flex-1">
              <span className="font-semibold text-red-300">Audio Decoding Notice:</span>
              <p className="mt-0.5 text-red-200 whitespace-pre-line leading-relaxed">{errorMsg}</p>
            </div>
          </div>
          {lastFailedFile && (
            <div className="flex items-center gap-2 pt-1 border-t border-red-800/40">
              <button
                type="button"
                id="btn-retry-decode"
                onClick={(e) => {
                  e.stopPropagation();
                  handleFile(lastFailedFile);
                }}
                className="px-2.5 py-1 bg-red-900/60 hover:bg-red-800 text-red-100 rounded-md text-[11px] font-medium border border-red-700/50 flex items-center gap-1 cursor-pointer transition-colors"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Retry Decoding</span>
              </button>
              <span className="text-[11px] text-red-300/80">or try a built-in demo track below</span>
            </div>
          )}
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

