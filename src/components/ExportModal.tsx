import React, { useState } from 'react';
import {
  X,
  Film,
  CheckCircle2,
  Download,
  RefreshCw,
  AlertCircle,
  HardDrive,
  Zap,
  Terminal,
  ChevronDown,
  ChevronUp,
  Play,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import { exportPhysicsVideoMP4, ExportProgress } from '../services/videoExporter.ts';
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
  const [isExporting, setIsExporting] = useState(false);
  const [exportMode, setExportMode] = useState<'preview' | 'full'>('preview');
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [videoBlobUrl, setVideoBlobUrl] = useState<string | null>(null);
  const [generatedBlob, setGeneratedBlob] = useState<Blob | null>(null);
  const [generatedFileSize, setGeneratedFileSize] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [showLogs, setShowLogs] = useState(false);

  // Automatically pause live playback when export modal opens
  React.useEffect(() => {
    if (isOpen) {
      onStopPlayback?.();
    }
  }, [isOpen, onStopPlayback]);

  if (!isOpen || !audioBuffer) return null;

  // Ultra-fast compact profile calculations (720p @ 30 FPS, ~1.3 Mbps video, 128 kbps Opus)
  const estVideoBitrate = 1_300_000;
  const estAudioBitrate = 128_000;
  const totalBitrate = estVideoBitrate + estAudioBitrate;
  const estFullMB = ((audioBuffer.duration * totalBitrate) / (8 * 1024 * 1024)).toFixed(1);
  const previewDuration = Math.min(10, audioBuffer.duration);
  const estPreviewMB = ((previewDuration * totalBitrate) / (8 * 1024 * 1024)).toFixed(1);
  const isAudioShort = audioBuffer.duration <= 10;

  const addLog = (text: string, type: 'info' | 'warn' | 'error' | 'success' = 'info') => {
    const now = new Date();
    const timeStr = now.toTimeString().split(' ')[0] + '.' + String(now.getMilliseconds()).padStart(3, '0');
    setLogs((prev) => [...prev, { id: Date.now() + Math.random(), time: timeStr, text, type }]);
  };

  const handleStartExport = async (mode: 'preview' | 'full') => {
    onStopPlayback?.();
    setExportMode(mode);
    setIsExporting(true);
    setErrorMessage(null);
    setVideoBlobUrl(null);
    setGeneratedBlob(null);
    setGeneratedFileSize(null);
    setLogs([]);
    setProgress({ currentFrame: 0, totalFrames: 100, percent: 0, stage: 'rendering' });

    // Locked to fastest 720p @ 30fps for minimal render latency and compact file output
    const width = 1280;
    const height = 720;
    const fps = 30;
    const durationLimit = mode === 'preview' ? 10 : undefined;

    try {
      const blob = await exportPhysicsVideoMP4({
        audioBuffer,
        events,
        fps,
        width,
        height,
        quality: 'small',
        engine: 'auto',
        videoBitrate: estVideoBitrate,
        audioBitrate: estAudioBitrate,
        durationLimit,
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
    const isMp4 = generatedBlob?.type?.includes('mp4') || false;
    const ext = isMp4 ? 'mp4' : 'webm';
    const tag = exportMode === 'preview' ? '_10s_preview' : '_visualizer_fast';
    a.download = `${safeName}${tag}.${ext}`;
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
        className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-4 sm:p-6 shadow-2xl flex flex-col gap-4 sm:gap-5 text-slate-200"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Zap className="w-5 h-5 text-emerald-400" />
            <h2 className="text-base font-semibold text-white">Fast Export (Small File)</h2>
          </div>
          {!isExporting && (
            <button
              id="btn-close-export-modal"
              onClick={onClose}
              className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Configuration screen */}
        {!videoBlobUrl && !isExporting && (
          <div className="flex flex-col gap-4">
            {/* Speed & Compact Specs Callout */}
            <div className="bg-emerald-950/40 border border-emerald-800/60 rounded-xl p-3.5 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                  <Zap className="w-4 h-4 text-emerald-400" />
                  Fastest Output Profile
                </span>
                <span className="text-[11px] font-mono text-emerald-400 bg-emerald-900/60 px-2 py-0.5 rounded border border-emerald-700/50">
                  ~{estFullMB} MB (~75% Smaller)
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1 text-center text-[11px]">
                <div className="bg-slate-900/80 rounded-lg p-2 border border-slate-800">
                  <div className="text-slate-400 text-[10px]">Resolution</div>
                  <div className="font-semibold text-slate-200">720p HD</div>
                </div>
                <div className="bg-slate-900/80 rounded-lg p-2 border border-slate-800">
                  <div className="text-slate-400 text-[10px]">Frame Rate</div>
                  <div className="font-semibold text-slate-200">30 FPS Fast</div>
                </div>
                <div className="bg-slate-900/80 rounded-lg p-2 border border-slate-800">
                  <div className="text-slate-400 text-[10px]">Audio Track</div>
                  <div className="font-semibold text-slate-200">Direct Web Audio</div>
                </div>
              </div>
            </div>

            {/* Audio Info & Size Summary */}
            <div className="bg-slate-950/80 p-3 rounded-lg border border-slate-800 text-xs flex flex-wrap justify-between items-center gap-2 text-slate-400">
              <div className="flex items-center gap-2">
                <HardDrive className="w-3.5 h-3.5 text-emerald-400" />
                <span>
                  Est. Full File: <strong className="text-emerald-300 font-mono">~{estFullMB} MB</strong> (10s test: ~{estPreviewMB} MB)
                </span>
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

            {/* Action Buttons: 10s Preview and Full Render */}
            <div className="flex flex-col gap-2.5 pt-1">
              {!isAudioShort && (
                <button
                  id="btn-start-preview-10s"
                  onClick={() => handleStartExport('preview')}
                  className="w-full py-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-semibold text-sm rounded-xl flex items-center justify-between px-4 transition-all shadow-lg cursor-pointer border border-emerald-400/30 group"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center">
                      <Play className="w-4 h-4 text-emerald-100 fill-emerald-100" />
                    </div>
                    <div className="text-left">
                      <div className="font-semibold text-white flex items-center gap-1.5">
                        <span>Render 10s Fast Preview</span>
                        <span className="bg-emerald-400/30 text-[10px] font-normal px-1.5 py-0.2 rounded text-emerald-100 uppercase tracking-wide">
                          Instant Check
                        </span>
                      </div>
                      <div className="text-[11px] text-emerald-100 font-normal">
                        Ultra-fast ~1-2s render to verify animation & audio sync
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-emerald-100 group-hover:translate-x-1 transition-transform" />
                </button>
              )}

              <button
                id="btn-start-full-render"
                onClick={() => handleStartExport('full')}
                className={`w-full py-3 ${
                  isAudioShort
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                } font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors shadow-md cursor-pointer`}
              >
                <Film className="w-4 h-4 text-emerald-400" />
                <span>
                  {isAudioShort
                    ? `Render Fast Video (${audioBuffer.duration.toFixed(1)}s)`
                    : `Render Full Video (${audioBuffer.duration.toFixed(1)}s)`}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Rendering in progress */}
        {isExporting && progress && (
          <div className="flex flex-col gap-4 py-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 capitalize font-medium flex items-center gap-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                <span>
                  {exportMode === 'preview' ? 'Rendering 10s Fast Preview' : 'Rendering Full Video'} ({progress.stage})...
                </span>
              </span>
              <span className="font-mono text-emerald-400 font-bold">{progress.percent}%</span>
            </div>

            {/* Progress Bar */}
            <div className="w-full h-3 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-150"
                style={{ width: `${progress.percent}%` }}
              />
            </div>

            <div className="flex justify-between text-[11px] text-slate-400 font-mono">
              <span>Frame {progress.currentFrame} / {progress.totalFrames}</span>
              <span>Fast 30 FPS Output</span>
            </div>
          </div>
        )}

        {/* Video completed view */}
        {videoBlobUrl && (
          <div className="flex flex-col gap-4">
            {exportMode === 'preview' ? (
              <div className="bg-gradient-to-r from-emerald-950/80 to-teal-950/80 border border-emerald-700/60 p-3.5 rounded-xl flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-emerald-300">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-400" />
                    <span>10-Second Fast Preview Ready!</span>
                  </div>
                  {generatedFileSize && (
                    <span className="font-mono text-emerald-200 bg-emerald-900/70 px-2 py-0.5 rounded border border-emerald-600/40 text-[11px]">
                      {generatedFileSize}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Playback sample below to check audio sync. Click <strong>Render Full Video</strong> to generate the complete track.
                </p>
              </div>
            ) : (
              <div className="flex items-center justify-between text-xs text-emerald-400 font-medium bg-emerald-950/60 border border-emerald-800/80 p-2.5 rounded-lg">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Video rendered successfully with synchronized audio!</span>
                </div>
                {generatedFileSize && (
                  <span className="font-mono text-emerald-300 font-bold bg-emerald-900/60 px-2 py-0.5 rounded border border-emerald-700/50">
                    {generatedFileSize}
                  </span>
                )}
              </div>
            )}

            <div className="rounded-xl overflow-hidden border border-slate-800 bg-black aspect-video relative group">
              <video
                key={videoBlobUrl}
                src={videoBlobUrl}
                controls
                playsInline
                autoPlay
                className="w-full h-full object-contain"
              />
              {exportMode === 'preview' && (
                <div className="absolute top-2.5 left-2.5 bg-black/70 backdrop-blur-md border border-white/10 px-2 py-1 rounded-md text-[10px] font-mono text-emerald-300 flex items-center gap-1.5 pointer-events-none">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span>10s Fast Sample</span>
                </div>
              )}
            </div>

            {exportMode === 'preview' ? (
              <div className="flex flex-col gap-2">
                <button
                  id="btn-approve-full-render"
                  onClick={() => handleStartExport('full')}
                  className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-all shadow-lg cursor-pointer border border-emerald-400/40"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Render Full Video ({audioBuffer.duration.toFixed(1)}s)</span>
                </button>

                <div className="flex gap-2">
                  <button
                    id="btn-download-preview"
                    onClick={handleDownload}
                    className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors border border-slate-700 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download 10s Clip</span>
                  </button>
                  <button
                    id="btn-render-again"
                    onClick={() => setVideoBlobUrl(null)}
                    className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors border border-slate-700 cursor-pointer"
                  >
                    <span>Back to Export</span>
                  </button>
                </div>
              </div>
            ) : (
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
            )}
          </div>
        )}

        {/* Diagnostics Log Console (Collapsible) */}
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
                <span>Encoding Log ({logs.length} events)</span>
              </div>
              {showLogs ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
            </button>

            {showLogs && (
              <div className="p-3 max-h-36 overflow-y-auto font-mono text-[11px] flex flex-col gap-1 select-text">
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

