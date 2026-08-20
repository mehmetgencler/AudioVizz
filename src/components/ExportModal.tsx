import React, { useState } from 'react';
import { X, Film, CheckCircle2, Download, RefreshCw, AlertCircle, HardDrive, Smartphone, Zap, Volume2, Terminal, ChevronDown, ChevronUp } from 'lucide-react';
import { exportPhysicsVideoMP4, ExportProgress, QualityPreset, ExportEngine } from '../services/videoExporter.ts';
import { SpawnEvent, SymmetryPattern } from '../types/physics.ts';

interface ExportModalProps {
  isOpen: boolean;
  audioBuffer: AudioBuffer | null;
  events: SpawnEvent[];
  lifetimes?: number[];
  pattern?: SymmetryPattern;
  colors?: string[];
  speeds?: number[];
  times?: Float32Array;
  bandEnergies?: Float32Array[];
  audioName: string;
  onClose: () => void;
  onStopPlayback?: () => void;
}

interface LogEntry {
  id: number;
  time: string;
  text: string;
  type: 'info' | 'warn' | 'error' | 'success';
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  audioBuffer,
  events,
  lifetimes,
  pattern = 'linear' as SymmetryPattern,
  colors,
  speeds,
  times,
  bandEnergies,
  audioName,
  onClose,
  onStopPlayback,
}) => {
  const [quality, setQuality] = useState<QualityPreset>('standard');
  const [resolution, setResolution] = useState<'1080p' | '720p' | '480p'>('720p');
  const [fps, setFps] = useState<number>(60);
  const [engine, setEngine] = useState<ExportEngine>('auto');
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [videoBlobUrl, setVideoBlobUrl] = useState<string | null>(null);
  const [generatedBlob, setGeneratedBlob] = useState<Blob | null>(null);
  const [generatedFileSize, setGeneratedFileSize] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [showLogs, setShowLogs] = useState(true);

  // Automatically pause live playback when export modal opens
  React.useEffect(() => {
    if (isOpen) {
      onStopPlayback?.();
    }
  }, [isOpen, onStopPlayback]);

  if (!isOpen || !audioBuffer) return null;

  // Calculate live estimated file size
  const estVideoBitrate = quality === 'small' ? 1_500_000 : quality === 'high' ? 7_500_000 : 3_800_000;
  const estAudioBitrate = 192_000;
  const estTotalBytes = (audioBuffer.duration * (estVideoBitrate + estAudioBitrate)) / 8;
  const estMB = (estTotalBytes / (1024 * 1024)).toFixed(1);

  const handleQualityChange = (q: QualityPreset) => {
    setQuality(q);
    if (q === 'small') {
      setFps(30);
      if (resolution === '1080p') setResolution('720p');
    } else if (q === 'high') {
      setFps(60);
    }
  };

  const addLog = (text: string, type: 'info' | 'warn' | 'error' | 'success' = 'info') => {
    const now = new Date();
    const timeStr = now.toTimeString().split(' ')[0] + '.' + String(now.getMilliseconds()).padStart(3, '0');
    setLogs((prev) => [...prev, { id: Date.now() + Math.random(), time: timeStr, text, type }]);
  };

  const handleStartExport = async () => {
    onStopPlayback?.();
    setIsExporting(true);
    setErrorMessage(null);
    setVideoBlobUrl(null);
    setGeneratedBlob(null);
    setGeneratedFileSize(null);
    setLogs([]);
    setProgress({ currentFrame: 0, totalFrames: 100, percent: 0, stage: 'rendering' });

    let width = 1280;
    let height = 720;
    if (resolution === '1080p') {
      width = 1920;
      height = 1080;
    } else if (resolution === '480p') {
      width = 852;
      height = 480;
    }

    try {
      const blob = await exportPhysicsVideoMP4({
        audioBuffer,
        events,
        fps,
        width,
        height,
        quality,
        engine,
        lifetimes,
        pattern,
        colors,
        speeds,
        times,
        bandEnergies,
        onProgress: (p) => setProgress(p),
        onLog: (msg, type) => addLog(msg, type),
      });

      const sizeMB = (blob.size / (1024 * 1024)).toFixed(2);
      setGeneratedFileSize(`${sizeMB} MB`);
      setGeneratedBlob(blob);
      const url = URL.createObjectURL(blob);
      setVideoBlobUrl(url);
    } catch (err) {
      console.error('Export failed:', err);
      const errMsg = err instanceof Error ? err.message : 'An error occurred during video export.';
      setErrorMessage(errMsg);
      addLog(`Export failed: ${errMsg}`, 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownload = () => {
    if (!videoBlobUrl) return;
    const a = document.createElement('a');
    a.href = videoBlobUrl;
    const safeName = audioName.replace(/\.[^/.]+$/, '');
    const qualitySuffix = quality === 'small' ? '_compact' : quality === 'high' ? '_hd' : '';
    const isMp4 = generatedBlob?.type?.includes('mp4') || false;
    const ext = isMp4 ? 'mp4' : 'webm';
    a.download = `${safeName}${qualitySuffix}_visualizer.${ext}`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
    }, 100);
  };

  return (
    <div
      id="export-modal-backdrop"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        id="export-modal-dialog"
        className="bg-slate-900 border border-slate-800 rounded-2xl max-w-xl w-full max-h-[92vh] overflow-y-auto p-4 sm:p-6 shadow-2xl flex flex-col gap-4 sm:gap-5 text-slate-200"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Film className="w-5 h-5 text-emerald-400" />
            <h2 className="text-base font-semibold text-white">Export Video with Audio Track</h2>
          </div>
          {!isExporting && (
            <button
              id="btn-close-export-modal"
              onClick={onClose}
              className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Configuration screen */}
        {!videoBlobUrl && !isExporting && (
          <div className="flex flex-col gap-4">
            <p className="text-xs text-slate-400">
              Renders a standalone video of the visualizer synchronized with your full audio track.
            </p>

            {/* Quality & File Size Profiles */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-slate-300 flex items-center justify-between">
                <span>File Size / Compression Profile</span>
                <span className="text-[11px] text-emerald-400 font-mono font-normal">Est. ~{estMB} MB</span>
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  id="btn-quality-small"
                  onClick={() => handleQualityChange('small')}
                  className={`py-2 px-2.5 rounded-lg border text-xs font-medium flex flex-col items-center gap-1 transition-all ${
                    quality === 'small'
                      ? 'bg-emerald-600 border-emerald-500 text-white shadow-sm ring-1 ring-emerald-400/30'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-1 font-semibold">
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Small File</span>
                  </div>
                  <span className="text-[10px] opacity-80">~75% Smaller</span>
                </button>

                <button
                  type="button"
                  id="btn-quality-standard"
                  onClick={() => handleQualityChange('standard')}
                  className={`py-2 px-2.5 rounded-lg border text-xs font-medium flex flex-col items-center gap-1 transition-all ${
                    quality === 'standard'
                      ? 'bg-indigo-600 border-indigo-500 text-white shadow-sm ring-1 ring-indigo-400/30'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <span className="font-semibold">Standard</span>
                  <span className="text-[10px] opacity-80">Balanced</span>
                </button>

                <button
                  type="button"
                  id="btn-quality-high"
                  onClick={() => handleQualityChange('high')}
                  className={`py-2 px-2.5 rounded-lg border text-xs font-medium flex flex-col items-center gap-1 transition-all ${
                    quality === 'high'
                      ? 'bg-indigo-600 border-indigo-500 text-white shadow-sm ring-1 ring-indigo-400/30'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <span className="font-semibold">High Quality</span>
                  <span className="text-[10px] opacity-80">Max Bitrate</span>
                </button>
              </div>
            </div>

            {/* Video Resolution */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-slate-300">Resolution</label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  id="btn-res-480p"
                  onClick={() => setResolution('480p')}
                  className={`py-2 px-2 rounded-lg border text-xs font-medium transition-all ${
                    resolution === '480p'
                      ? 'bg-indigo-600 border-indigo-500 text-white'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  480p SD
                </button>
                <button
                  type="button"
                  id="btn-res-720p"
                  onClick={() => setResolution('720p')}
                  className={`py-2 px-2 rounded-lg border text-xs font-medium transition-all ${
                    resolution === '720p'
                      ? 'bg-indigo-600 border-indigo-500 text-white'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  720p HD (Default)
                </button>
                <button
                  type="button"
                  id="btn-res-1080p"
                  onClick={() => setResolution('1080p')}
                  className={`py-2 px-2 rounded-lg border text-xs font-medium transition-all ${
                    resolution === '1080p'
                      ? 'bg-indigo-600 border-indigo-500 text-white'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  1080p Full HD
                </button>
              </div>
            </div>

            {/* Frame Rate */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-slate-300">Frame Rate</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  id="btn-fps-30"
                  onClick={() => setFps(30)}
                  className={`py-2 px-3 rounded-lg border text-xs font-medium transition-all ${
                    fps === 30
                      ? 'bg-indigo-600 border-indigo-500 text-white'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  30 FPS (Small Size & Fast)
                </button>
                <button
                  type="button"
                  id="btn-fps-60"
                  onClick={() => setFps(60)}
                  className={`py-2 px-3 rounded-lg border text-xs font-medium transition-all ${
                    fps === 60
                      ? 'bg-indigo-600 border-indigo-500 text-white'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  60 FPS (Ultra Smooth)
                </button>
              </div>
            </div>

            {/* Render Engine Selector */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-slate-300 flex items-center justify-between">
                <span>Audio/Video Pipeline Engine</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  id="btn-engine-auto"
                  onClick={() => setEngine('auto')}
                  className={`py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-all ${
                    engine === 'auto'
                      ? 'bg-emerald-600 border-emerald-500 text-white shadow-sm'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>High-Speed WebM (VP9 + Opus)</span>
                </button>
                <button
                  type="button"
                  id="btn-engine-recorder"
                  onClick={() => setEngine('recorder')}
                  className={`py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-all ${
                    engine === 'recorder'
                      ? 'bg-emerald-600 border-emerald-500 text-white shadow-sm'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Direct Web Audio Master</span>
                </button>
              </div>
            </div>

            {/* Audio Info & Size Summary */}
            <div className="bg-slate-950/80 p-3 rounded-lg border border-slate-800 text-xs flex flex-wrap justify-between items-center gap-2 text-slate-400">
              <div className="flex items-center gap-2">
                <HardDrive className="w-3.5 h-3.5 text-emerald-400" />
                <span>Estimated Size: <strong className="text-emerald-300 font-mono">~{estMB} MB</strong></span>
              </div>
              <div className="text-right">
                <span>Duration: <strong className="text-slate-200">{audioBuffer.duration.toFixed(1)}s</strong></span>
              </div>
            </div>

            {errorMessage && (
              <div className="p-3 bg-red-950/80 border border-red-800 rounded-lg text-xs text-red-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <button
              id="btn-start-render"
              onClick={handleStartExport}
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors shadow-lg cursor-pointer"
            >
              <Film className="w-4 h-4" />
              <span>Start Rendering Video</span>
            </button>
          </div>
        )}

        {/* Rendering in progress */}
        {isExporting && progress && (
          <div className="flex flex-col gap-4 py-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 capitalize font-medium flex items-center gap-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                Stage: {progress.stage}...
              </span>
              <span className="font-mono text-emerald-400 font-bold">{progress.percent}%</span>
            </div>

            {/* Progress Bar */}
            <div className="w-full h-3 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
              <div
                className="h-full bg-emerald-500 transition-all duration-150"
                style={{ width: `${progress.percent}%` }}
              />
            </div>

            <div className="flex justify-between text-[11px] text-slate-400 font-mono">
              <span>Frame {progress.currentFrame} / {progress.totalFrames}</span>
              <span>Deterministic audio-visual rendering</span>
            </div>

            {/* Background & Screen Lock Protection Badge */}
            <div className="bg-slate-950/70 border border-emerald-900/40 rounded-lg p-2.5 flex items-center gap-2 text-[11px] text-emerald-400/90">
              <div className="w-2 h-2 rounded-full bg-emerald-400 animate-ping shrink-0" />
              <span>Screen Wake Lock & Background Audio Channel Active</span>
            </div>
          </div>
        )}

        {/* Video completed view */}
        {videoBlobUrl && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between text-xs text-emerald-400 font-medium bg-emerald-950/60 border border-emerald-800/80 p-2.5 rounded-lg">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Video generated with synchronized audio!</span>
              </div>
              {generatedFileSize && (
                <span className="font-mono text-emerald-300 font-bold bg-emerald-900/60 px-2 py-0.5 rounded border border-emerald-700/50">
                  {generatedFileSize}
                </span>
              )}
            </div>

            <div className="rounded-xl overflow-hidden border border-slate-800 bg-black aspect-video">
              <video
                src={videoBlobUrl}
                controls
                autoPlay
                className="w-full h-full object-contain"
              />
            </div>

            <div className="flex gap-2">
              <button
                id="btn-download-video"
                onClick={handleDownload}
                className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-sm rounded-xl flex items-center justify-center gap-2 transition-colors shadow-lg cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download Video ({generatedFileSize || 'Video'})</span>
              </button>
              <button
                id="btn-export-again"
                onClick={() => setVideoBlobUrl(null)}
                className="px-4 py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-sm rounded-xl transition-colors border border-slate-700 cursor-pointer"
              >
                Render Again
              </button>
            </div>
          </div>
        )}

        {/* Live Encoding & Audio Diagnostics Log Console */}
        {logs.length > 0 && (
          <div className="border border-slate-800 rounded-xl bg-slate-950 overflow-hidden flex flex-col">
            <button
              type="button"
              id="btn-toggle-export-logs"
              onClick={() => setShowLogs(!showLogs)}
              className="px-3 py-2 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-xs font-mono text-slate-300 hover:bg-slate-800/80 transition-colors"
            >
              <div className="flex items-center gap-2">
                <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                <span>Live Encoding & Audio Pipeline Log ({logs.length} events)</span>
              </div>
              {showLogs ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
            </button>

            {showLogs && (
              <div className="p-3 max-h-44 overflow-y-auto font-mono text-[11px] flex flex-col gap-1 select-text">
                {logs.map((log) => (
                  <div
                    key={log.id}
                    className={`flex items-start gap-2 leading-relaxed ${
                      log.type === 'error'
                        ? 'text-red-400'
                        : log.type === 'warn'
                        ? 'text-amber-400'
                        : log.type === 'success'
                        ? 'text-emerald-300'
                        : 'text-slate-300'
                    }`}
                  >
                    <span className="text-slate-600 shrink-0 select-none">[{log.time}]</span>
                    <span className="break-all">{log.text}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
