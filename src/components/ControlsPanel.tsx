import React from 'react';
import { Play, Pause, RotateCcw, Download, Volume2, VolumeX, FileAudio } from 'lucide-react';

interface ControlsPanelProps {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  activeAreasCount: number;
  totalEventsCount: number;
  audioName: string;
  volume: number;
  isMuted: boolean;
  onPlayPause: () => void;
  onSeek: (time: number) => void;
  onRestart: () => void;
  onExportClick: () => void;
  onToggleMute: () => void;
  onChangeAudio: () => void;
}

export const ControlsPanel: React.FC<ControlsPanelProps> = ({
  isPlaying,
  currentTime,
  duration,
  activeAreasCount,
  totalEventsCount,
  audioName,
  isMuted,
  onPlayPause,
  onSeek,
  onRestart,
  onExportClick,
  onToggleMute,
  onChangeAudio,
}) => {
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 10);
    return `${mins}:${secs.toString().padStart(2, '0')}.${ms}`;
  };

  return (
    <div id="playback-controls-panel" className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 sm:p-4 flex flex-col gap-3 shadow-lg">
      {/* Top track info bar */}
      <div className="flex flex-wrap items-center justify-between text-xs text-slate-400 gap-2">
        <div className="flex items-center gap-1.5 min-w-0 max-w-full sm:max-w-[60%]">
          <FileAudio className="w-4 h-4 text-indigo-400 shrink-0" />
          <span className="font-medium text-slate-200 truncate">{audioName}</span>
        </div>
        <div className="flex items-center gap-3 sm:gap-4 shrink-0 text-[11px] sm:text-xs">
          <span>Active Regions: <strong className="text-slate-200 font-mono">{activeAreasCount}/6</strong></span>
          <span>Triggers: <strong className="text-slate-200 font-mono">{totalEventsCount}</strong></span>
          <button
            id="btn-change-audio"
            onClick={onChangeAudio}
            className="text-xs text-indigo-400 hover:text-indigo-300 hover:underline min-h-[36px] flex items-center"
          >
            Change Audio
          </button>
        </div>
      </div>

      {/* Timeline Scrubber */}
      <div className="flex items-center gap-2 sm:gap-3">
        <span className="text-[11px] sm:text-xs font-mono text-slate-400 min-w-[44px]">{formatTime(currentTime)}</span>
        <input
          id="timeline-scrubber"
          type="range"
          min="0"
          max={duration || 1}
          step="0.05"
          value={currentTime}
          onChange={(e) => onSeek(parseFloat(e.target.value))}
          className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500 hover:bg-slate-700 transition-colors min-h-[32px]"
        />
        <span className="text-[11px] sm:text-xs font-mono text-slate-400 min-w-[44px] text-right">{formatTime(duration)}</span>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          {/* Restart */}
          <button
            id="btn-restart-playback"
            onClick={onRestart}
            title="Restart from beginning"
            className="min-h-[44px] min-w-[44px] p-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors border border-slate-700 flex items-center justify-center"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          {/* Play/Pause */}
          <button
            id="btn-play-pause"
            onClick={onPlayPause}
            className="min-h-[44px] px-4 sm:px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs sm:text-sm flex items-center gap-2 transition-colors shadow-md"
          >
            {isPlaying ? (
              <>
                <Pause className="w-4 h-4" /> Pause
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" /> Play Preview
              </>
            )}
          </button>

          {/* Mute toggle */}
          <button
            id="btn-toggle-mute"
            onClick={onToggleMute}
            className="min-h-[44px] min-w-[44px] p-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors border border-slate-700 flex items-center justify-center"
            title={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>

        {/* Export MP4 Button */}
        <button
          id="btn-open-export"
          onClick={onExportClick}
          className="min-h-[44px] px-4 sm:px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs sm:text-sm flex items-center gap-2 transition-colors shadow-md ml-auto"
        >
          <Download className="w-4 h-4" />
          Export MP4 Video
        </button>
      </div>
    </div>
  );
};
