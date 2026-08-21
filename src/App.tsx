import React, { useState, useEffect, useRef, useCallback } from 'react';
import { PlayfieldCanvas } from './components/PlayfieldCanvas.tsx';
import { PatternSelector } from './components/PatternSelector.tsx';
import { BandThresholds } from './components/BandThresholds.tsx';
import { ControlsPanel } from './components/ControlsPanel.tsx';
import { AudioUploader } from './components/AudioUploader.tsx';
import { ExportModal } from './components/ExportModal.tsx';
import { PresetManager } from './components/PresetManager.tsx';
import { FREQUENCY_BANDS, BandAnalysisResult, SymmetryPattern } from './types/physics.ts';
import { VisualizerPreset } from './types/preset.ts';
import { analyzeAudioBuffer, detectThresholdEvents } from './services/frequencyAnalyzer.ts';
import { loadLastConfig, saveLastConfig } from './services/presetStorage.ts';
import { Activity } from 'lucide-react';

export default function App() {
  // Audio state
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioName, setAudioName] = useState<string>('');
  const [isLoadingAudio, setIsLoadingAudio] = useState<boolean>(false);

  // Symmetry Pattern state (Linear 3-Axis: Upper, Middle, Down)
  const [selectedPattern, setSelectedPattern] = useState<SymmetryPattern>('linear');

  // Analysis, Thresholds, Lifetimes, Colors & Speeds state
  const [analysisResult, setAnalysisResult] = useState<BandAnalysisResult | null>(null);
  const [thresholds, setThresholds] = useState<number[]>(FREQUENCY_BANDS.map((b) => b.defaultThreshold));
  const [lifetimes, setLifetimes] = useState<number[]>(FREQUENCY_BANDS.map((b) => b.lifetime));
  const [bandColors, setBandColors] = useState<string[]>(FREQUENCY_BANDS.map((b) => b.color));
  const [bandSpeeds, setBandSpeeds] = useState<number[]>(FREQUENCY_BANDS.map((b) => b.speed));

  // Try loading previous saved configuration on mount
  useEffect(() => {
    const lastSaved = loadLastConfig();
    if (lastSaved) {
      if (lastSaved.pattern) setSelectedPattern(lastSaved.pattern);
      if (Array.isArray(lastSaved.thresholds) && lastSaved.thresholds.length >= 6) {
        setThresholds(lastSaved.thresholds.slice(0, 6));
      }
      if (Array.isArray(lastSaved.lifetimes) && lastSaved.lifetimes.length >= 6) {
        setLifetimes(lastSaved.lifetimes.slice(0, 6));
      }
      if (Array.isArray(lastSaved.colors) && lastSaved.colors.length >= 6) {
        setBandColors(lastSaved.colors.slice(0, 6));
      }
      if (Array.isArray(lastSaved.speeds) && lastSaved.speeds.length >= 6) {
        setBandSpeeds(lastSaved.speeds.slice(0, 6));
      }
    }
  }, []);

  // Save last config to localStorage whenever parameters change
  useEffect(() => {
    saveLastConfig({
      id: 'last-active-config',
      name: 'Last Active Configuration',
      timestamp: Date.now(),
      pattern: selectedPattern,
      thresholds,
      lifetimes,
      colors: bandColors,
      speeds: bandSpeeds,
    });
  }, [selectedPattern, thresholds, lifetimes, bandColors, bandSpeeds]);

  // Playback state
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [volume] = useState<number>(1.0);

  // Real-time reactive area state
  const [currentEnergies, setCurrentEnergies] = useState<number[]>([0, 0, 0, 0, 0, 0]);
  const [activeTriggers, setActiveTriggers] = useState<boolean[]>([false, false, false, false, false, false]);
  const [triggerDecays, setTriggerDecays] = useState<number[]>([0, 0, 0, 0, 0, 0]);

  // Export Modal
  const [isExportModalOpen, setIsExportModalOpen] = useState<boolean>(false);

  // Audio element ref for live synchronized preview
  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const previousAudioUrlRef = useRef<string | null>(null);

  // Compute trigger decays based on timestamp, events, and lifetimes
  const calculateFrameAudioState = useCallback(
    (time: number, analysis: BandAnalysisResult | null, lts: number[]) => {
      if (!analysis) {
        return {
          energies: [0, 0, 0, 0, 0, 0],
          triggers: [false, false, false, false, false, false],
          decays: [0, 0, 0, 0, 0, 0],
        };
      }

      const numBands = FREQUENCY_BANDS.length;
      const recentWindow = 0.12;

      // 1. Binary search index in times array
      const times = analysis.times;
      let left = 0;
      let right = times.length - 1;
      let frame = 0;
      while (left <= right) {
        const mid = Math.floor((left + right) / 2);
        if (times[mid] <= time) {
          frame = mid;
          left = mid + 1;
        } else {
          right = mid - 1;
        }
      }

      // 2. Current continuous energies
      const energies = FREQUENCY_BANDS.map((_, b) => {
        return analysis.bandEnergies[b]?.[frame] || 0;
      });

      // 3. Instant trigger flash pulses
      const triggers = FREQUENCY_BANDS.map((_, b) => {
        const bandLifetime = lts[b] || FREQUENCY_BANDS[b].lifetime;
        const triggerWindow = Math.min(0.1, Math.max(0.03, bandLifetime * 0.35));
        return analysis.events.some(
          (ev) => ev.bandIndex === b && Math.abs(ev.time - time) < triggerWindow
        );
      });

      // 4. Decays based on band configured lifetime
      const decays = FREQUENCY_BANDS.map((_, b) => {
        const bandLifetime = lts[b] || FREQUENCY_BANDS[b].lifetime;
        let lastEventTime = -Infinity;
        for (let i = 0; i < analysis.events.length; i++) {
          const ev = analysis.events[i];
          if (ev.bandIndex === b && ev.time <= time) {
            if (ev.time > lastEventTime) {
              lastEventTime = ev.time;
            }
          }
        }
        if (lastEventTime === -Infinity) return 0;
        const elapsed = time - lastEventTime;
        if (elapsed >= bandLifetime || elapsed < 0) return 0;
        return Math.max(0, 1.0 - elapsed / bandLifetime);
      });

      return { energies, triggers, decays };
    },
    []
  );

  // Handle audio loaded
  const handleAudioLoaded = useCallback(
    async (buffer: AudioBuffer, url: string, name: string) => {
      // Safely revoke previous object URL to free iOS Safari memory
      if (previousAudioUrlRef.current && previousAudioUrlRef.current.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(previousAudioUrlRef.current);
        } catch (_) {}
      }
      previousAudioUrlRef.current = url;

      setAudioBuffer(buffer);
      setAudioUrl(url);
      setAudioName(name);
      setDuration(buffer.duration);
      setCurrentTime(0);
      setIsPlaying(false);

      // Perform 6-band frequency analysis
      const analysis = await analyzeAudioBuffer(buffer, thresholds);
      setAnalysisResult(analysis);

      const state = calculateFrameAudioState(0, analysis, lifetimes);
      setCurrentEnergies(state.energies);
      setActiveTriggers(state.triggers);
      setTriggerDecays(state.decays);
    },
    [thresholds, lifetimes, calculateFrameAudioState]
  );

  // Re-evaluate threshold events when thresholds change
  const handleThresholdChange = useCallback(
    (bandIndex: number, newThreshold: number) => {
      setThresholds((prev) => {
        const next = [...prev];
        next[bandIndex] = newThreshold;

        if (analysisResult) {
          const newEvents = detectThresholdEvents(
            analysisResult.times,
            analysisResult.bandEnergies,
            next
          );
          const updatedAnalysis: BandAnalysisResult = {
            ...analysisResult,
            thresholds: next,
            events: newEvents,
          };
          setAnalysisResult(updatedAnalysis);

          const state = calculateFrameAudioState(currentTime, updatedAnalysis, lifetimes);
          setCurrentEnergies(state.energies);
          setActiveTriggers(state.triggers);
          setTriggerDecays(state.decays);
        }
        return next;
      });
    },
    [analysisResult, currentTime, lifetimes, calculateFrameAudioState]
  );

  // Handle lifetime change for a band
  const handleLifetimeChange = useCallback(
    (bandIndex: number, newLifetime: number) => {
      setLifetimes((prev) => {
        const next = [...prev];
        next[bandIndex] = newLifetime;

        if (analysisResult) {
          const state = calculateFrameAudioState(currentTime, analysisResult, next);
          setCurrentEnergies(state.energies);
          setActiveTriggers(state.triggers);
          setTriggerDecays(state.decays);
        }
        return next;
      });
    },
    [analysisResult, currentTime, calculateFrameAudioState]
  );

  const handleColorChange = useCallback((bandIndex: number, newColor: string) => {
    setBandColors((prev) => {
      const next = [...prev];
      next[bandIndex] = newColor;
      return next;
    });
  }, []);

  const handleSpeedChange = useCallback((bandIndex: number, newSpeed: number) => {
    setBandSpeeds((prev) => {
      const next = [...prev];
      next[bandIndex] = newSpeed;
      return next;
    });
  }, []);

  const handleApplyPreset = useCallback((presetColors: string[]) => {
    setBandColors([...presetColors]);
  }, []);

  const handleApplyFullPreset = useCallback(
    (preset: VisualizerPreset) => {
      setSelectedPattern(preset.pattern);
      setThresholds([...preset.thresholds]);
      setLifetimes([...preset.lifetimes]);
      setBandColors([...preset.colors]);
      setBandSpeeds([...preset.speeds]);

      if (analysisResult) {
        const newEvents = detectThresholdEvents(
          analysisResult.times,
          analysisResult.bandEnergies,
          preset.thresholds
        );
        const updatedAnalysis: BandAnalysisResult = {
          ...analysisResult,
          thresholds: preset.thresholds,
          events: newEvents,
        };
        setAnalysisResult(updatedAnalysis);

        const state = calculateFrameAudioState(currentTime, updatedAnalysis, preset.lifetimes);
        setCurrentEnergies(state.energies);
        setActiveTriggers(state.triggers);
        setTriggerDecays(state.decays);
      }
    },
    [analysisResult, currentTime, calculateFrameAudioState]
  );

  const handleResetDefaults = useCallback(() => {
    const defaultThresholds = FREQUENCY_BANDS.map((b) => b.defaultThreshold);
    const defaultLifetimes = FREQUENCY_BANDS.map((b) => b.lifetime);
    const defaultColors = FREQUENCY_BANDS.map((b) => b.color);
    const defaultSpeeds = FREQUENCY_BANDS.map((b) => b.speed);

    setThresholds(defaultThresholds);
    setLifetimes(defaultLifetimes);
    setBandColors(defaultColors);
    setBandSpeeds(defaultSpeeds);

    if (analysisResult) {
      const newEvents = detectThresholdEvents(
        analysisResult.times,
        analysisResult.bandEnergies,
        defaultThresholds
      );
      const updatedAnalysis: BandAnalysisResult = {
        ...analysisResult,
        thresholds: defaultThresholds,
        events: newEvents,
      };
      setAnalysisResult(updatedAnalysis);

      const state = calculateFrameAudioState(currentTime, updatedAnalysis, defaultLifetimes);
      setCurrentEnergies(state.energies);
      setActiveTriggers(state.triggers);
      setTriggerDecays(state.decays);
    }
  }, [analysisResult, currentTime, calculateFrameAudioState]);

  // Handle Play/Pause
  const handlePlayPause = useCallback(() => {
    const audio = audioElementRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.play().catch((err) => console.error('Audio play error:', err));
      setIsPlaying(true);
    }
  }, [isPlaying]);

  // Handle Seek
  const handleSeek = useCallback(
    (targetTime: number) => {
      const audio = audioElementRef.current;
      if (audio) {
        audio.currentTime = targetTime;
      }
      setCurrentTime(targetTime);

      if (analysisResult) {
        const state = calculateFrameAudioState(targetTime, analysisResult, lifetimes);
        setCurrentEnergies(state.energies);
        setActiveTriggers(state.triggers);
        setTriggerDecays(state.decays);
      }
    },
    [analysisResult, lifetimes, calculateFrameAudioState]
  );

  // Handle Restart
  const handleRestart = useCallback(() => {
    handleSeek(0);
    const audio = audioElementRef.current;
    if (audio && isPlaying) {
      audio.currentTime = 0;
      audio.play().catch(() => {});
    }
  }, [handleSeek, isPlaying]);

  // Main animation / audio sync loop
  useEffect(() => {
    const updateLoop = () => {
      const audio = audioElementRef.current;

      if (audio && isPlaying) {
        const audioCurrentTime = audio.currentTime;
        setCurrentTime(audioCurrentTime);

        if (analysisResult) {
          const state = calculateFrameAudioState(audioCurrentTime, analysisResult, lifetimes);
          setCurrentEnergies(state.energies);
          setActiveTriggers(state.triggers);
          setTriggerDecays(state.decays);
        }
      }

      animFrameRef.current = requestAnimationFrame(updateLoop);
    };

    animFrameRef.current = requestAnimationFrame(updateLoop);

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [isPlaying, analysisResult, lifetimes, calculateFrameAudioState]);

  // Number of active illuminated regions
  const activeAreasCount = currentEnergies.filter((e, idx) => e > 0.08 || triggerDecays[idx] > 0.05).length;

  return (
    <div className="min-h-screen w-full bg-slate-950 text-slate-100 flex flex-col items-center px-2 sm:px-4 md:px-6 py-3 sm:py-6 overflow-x-hidden">
      {/* Hidden HTML5 Audio Element for Preview */}
      {audioUrl && (
        <audio
          ref={audioElementRef}
          src={audioUrl}
          muted={isMuted}
          onEnded={() => setIsPlaying(false)}
          onPause={() => setIsPlaying(false)}
          onPlay={() => setIsPlaying(true)}
        />
      )}

      {/* Main Container */}
      <div className="w-full max-w-6xl flex flex-col gap-4 sm:gap-5">
        {/* App Header */}
        <header className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-3 sm:pb-4 border-b border-slate-800 gap-2">
          <div className="flex items-center gap-2.5">
            <span className="p-1.5 sm:p-2 rounded-lg bg-indigo-600/30 text-indigo-400 border border-indigo-500/40 shrink-0">
              <Activity className="w-4 sm:w-5 h-4 sm:h-5" />
            </span>
            <div>
              <h1 className="text-base sm:text-lg md:text-xl font-bold tracking-tight text-white leading-tight">
                Expanding Frequency Circles Visualizer
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-400">
                Sub bass big center circle with 2 to 6 symmetrical expanding circles. Intersecting areas mathematically mix colors.
              </p>
            </div>
          </div>

          {audioBuffer && (
            <div className="flex items-center gap-2 self-end sm:self-auto">
              <button
                id="btn-header-export-mp4"
                onClick={() => {
                  if (audioElementRef.current) audioElementRef.current.pause();
                  setIsPlaying(false);
                  setIsExportModalOpen(true);
                }}
                className="min-h-[38px] px-3 sm:px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm"
              >
                Export MP4
              </button>
            </div>
          )}
        </header>

        {/* Content area */}
        {!audioBuffer ? (
          <div className="py-6 sm:py-12">
            <AudioUploader
              onAudioLoaded={handleAudioLoaded}
              isLoading={isLoadingAudio}
              onSetLoading={setIsLoadingAudio}
            />
          </div>
        ) : (
          <main className="flex flex-col gap-3 sm:gap-4">
            {/* 2D Intersected Expanding Circles Canvas */}
            <section aria-label="Intersected Reactive Canvas" className="w-full flex justify-center">
              <PlayfieldCanvas
                currentTime={currentTime}
                events={analysisResult?.events}
                lifetimes={lifetimes}
                pattern={selectedPattern}
                colors={bandColors}
                speeds={bandSpeeds}
                activeTriggers={activeTriggers}
                bandEnergies={currentEnergies}
                triggerDecays={triggerDecays}
              />
            </section>

            {/* Symmetry Pattern Selector */}
            <section aria-label="Symmetric Geometric Pattern Selector">
              <PatternSelector
                selectedPattern={selectedPattern}
                onSelectPattern={setSelectedPattern}
              />
            </section>

            {/* Preset Manager Toolbar (Save All Parameters in 1 Button, Presets & JSON Export/Import) */}
            <section aria-label="Preset Configurations & Quick Save">
              <PresetManager
                currentPattern={selectedPattern}
                thresholds={thresholds}
                lifetimes={lifetimes}
                colors={bandColors}
                speeds={bandSpeeds}
                onApplyPreset={handleApplyFullPreset}
              />
            </section>

            {/* Playback Controls Panel */}
            <section aria-label="Playback Controls">
              <ControlsPanel
                isPlaying={isPlaying}
                currentTime={currentTime}
                duration={duration}
                activeAreasCount={activeAreasCount}
                totalEventsCount={analysisResult?.events.length || 0}
                audioName={audioName}
                volume={volume}
                isMuted={isMuted}
                onPlayPause={handlePlayPause}
                onSeek={handleSeek}
                onRestart={handleRestart}
                onExportClick={() => {
                  if (audioElementRef.current) audioElementRef.current.pause();
                  setIsPlaying(false);
                  setIsExportModalOpen(true);
                }}
                onToggleMute={() => setIsMuted((m) => !m)}
                onChangeAudio={() => {
                  if (audioElementRef.current) audioElementRef.current.pause();
                  setIsPlaying(false);
                  setAudioBuffer(null);
                  setAudioUrl(null);
                }}
              />
            </section>

            {/* 6 Frequency Bands, Thresholds, Lifetimes, Colors & Speeds */}
            <section aria-label="Frequency Bands, Colors, Speeds and Lifetimes">
              <BandThresholds
                thresholds={thresholds}
                lifetimes={lifetimes}
                colors={bandColors}
                speeds={bandSpeeds}
                currentEnergies={currentEnergies}
                activeTriggers={activeTriggers}
                onThresholdChange={handleThresholdChange}
                onLifetimeChange={handleLifetimeChange}
                onColorChange={handleColorChange}
                onSpeedChange={handleSpeedChange}
                onApplyPreset={handleApplyPreset}
                onResetDefaults={handleResetDefaults}
              />
            </section>
          </main>
        )}
      </div>

      {/* MP4 Export Modal */}
      {isExportModalOpen && (
        <ExportModal
          isOpen={isExportModalOpen}
          audioBuffer={audioBuffer}
          events={analysisResult?.events || []}
          lifetimes={lifetimes}
          pattern={selectedPattern}
          colors={bandColors}
          speeds={bandSpeeds}
          times={analysisResult?.times}
          bandEnergies={analysisResult?.bandEnergies}
          audioName={audioName}
          onClose={() => setIsExportModalOpen(false)}
          onStopPlayback={() => {
            if (audioElementRef.current) audioElementRef.current.pause();
            setIsPlaying(false);
          }}
        />
      )}
    </div>
  );
}
