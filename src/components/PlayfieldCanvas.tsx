import React, { useRef, useEffect, useState, useCallback } from 'react';
import { renderSimulationFrame } from '../services/canvasRenderer.ts';
import { SpawnEvent, SymmetryPattern } from '../types/physics.ts';
import { Maximize2, Minimize2 } from 'lucide-react';

interface PlayfieldCanvasProps {
  currentTime: number;
  events?: SpawnEvent[];
  lifetimes?: number[];
  pattern?: SymmetryPattern;
  colors?: string[];
  speeds?: number[];
  activeTriggers: boolean[];
  bandEnergies?: number[];
  triggerDecays?: number[];
  aspectRatio?: number;
}

export const PlayfieldCanvas: React.FC<PlayfieldCanvasProps> = ({
  currentTime,
  events = [],
  lifetimes,
  pattern = 'linear' as SymmetryPattern,
  colors,
  speeds,
  activeTriggers,
  bandEnergies,
  triggerDecays,
  aspectRatio = 16 / 9,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dimensions, setDimensions] = useState<{ width: number; height: number }>({
    width: 640,
    height: 360,
  });
  const [isFullscreen, setIsFullscreen] = useState(false);

  // ResizeObserver to adaptively measure container size and calculate responsive canvas dimensions
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateDimensions = () => {
      const rect = container.getBoundingClientRect();
      const containerWidth = rect.width || 640;
      let targetWidth = containerWidth;
      let targetHeight = targetWidth / aspectRatio;

      const maxAllowedHeight = isFullscreen
        ? window.innerHeight - 30
        : Math.min(window.innerHeight * 0.65, 720);

      if (targetHeight > maxAllowedHeight) {
        targetHeight = maxAllowedHeight;
        targetWidth = targetHeight * aspectRatio;
      }

      setDimensions({
        width: Math.max(280, Math.floor(targetWidth)),
        height: Math.max(160, Math.floor(targetHeight)),
      });
    };

    updateDimensions();

    const resizeObserver = new ResizeObserver(() => {
      updateDimensions();
    });

    resizeObserver.observe(container);
    window.addEventListener('resize', updateDimensions);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', updateDimensions);
    };
  }, [aspectRatio, isFullscreen]);

  // Adjust canvas buffer resolution strictly when dimensions change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const { width, height } = dimensions;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
  }, [dimensions]);

  // Toggle fullscreen
  const toggleFullscreen = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;

    if (!document.fullscreenElement) {
      container.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  }, []);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  // Draw simulation frame whenever inputs change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = dimensions;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);

    // Call unified deterministic renderer with intersected color mixing
    renderSimulationFrame(
      ctx,
      { width, height },
      currentTime,
      events,
      lifetimes,
      activeTriggers,
      bandEnergies,
      triggerDecays,
      pattern,
      colors,
      speeds
    );

    ctx.restore();
  }, [currentTime, events, lifetimes, pattern, colors, speeds, activeTriggers, bandEnergies, triggerDecays, dimensions]);

  return (
    <div
      ref={containerRef}
      id="playfield-canvas-wrapper"
      className={`relative w-full flex items-center justify-center rounded-xl bg-slate-900/90 border border-slate-800 p-2 sm:p-3 overflow-hidden shadow-2xl transition-all ${
        isFullscreen ? 'fixed inset-0 z-50 rounded-none p-0 bg-black' : ''
      }`}
    >
      <canvas
        ref={canvasRef}
        id="playfield-simulation-canvas"
        className="rounded-lg shadow-inner bg-black cursor-pointer select-none"
        onClick={toggleFullscreen}
      />

      {/* Fullscreen Floating Button */}
      <button
        id="btn-toggle-fullscreen"
        onClick={toggleFullscreen}
        aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
        className="absolute top-4 right-4 p-2 rounded-lg bg-slate-950/80 hover:bg-slate-800/90 text-slate-300 hover:text-white border border-slate-700/60 shadow-md backdrop-blur-sm transition-all focus:outline-none focus:ring-2 focus:ring-indigo-500"
      >
        {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
      </button>

      {/* Real-time Status Overlay Badge */}
      <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-md bg-slate-950/85 border border-slate-800 text-[11px] text-slate-300 backdrop-blur-sm flex items-center gap-2 pointer-events-none">
        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
        <span>6-Band Symmetrical Field</span>
        <span className="text-slate-500">|</span>
        <span className="text-slate-400 capitalize">{pattern}</span>
      </div>
    </div>
  );
};
