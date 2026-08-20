import React from 'react';
import { SymmetryPattern, SYMMETRY_PATTERNS } from '../types/physics.ts';
import { Orbit, LayoutGrid, Radio, Infinity as InfinityIcon, AlignCenter } from 'lucide-react';

interface PatternSelectorProps {
  selectedPattern: SymmetryPattern;
  onSelectPattern: (pattern: SymmetryPattern) => void;
}

export const PatternSelector: React.FC<PatternSelectorProps> = ({
  selectedPattern,
  onSelectPattern,
}) => {
  const getPatternIcon = (pattern: SymmetryPattern) => {
    switch (pattern) {
      case 'radial':
        return <Orbit className="w-3.5 h-3.5" />;
      case 'grid':
        return <LayoutGrid className="w-3.5 h-3.5" />;
      case 'stereo':
        return <Radio className="w-3.5 h-3.5" />;
      case 'infinity':
        return <InfinityIcon className="w-3.5 h-3.5" />;
      case 'linear':
      default:
        return <AlignCenter className="w-3.5 h-3.5" />;
    }
  };

  return (
    <div
      id="pattern-selector-container"
      className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 sm:p-4 flex flex-col gap-2.5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
        <div>
          <h3 className="text-xs sm:text-sm font-semibold text-slate-200 flex items-center gap-1.5">
            <Orbit className="w-4 h-4 text-indigo-400" />
            Symmetric Geometric Pattern
          </h3>
          <p className="text-[11px] sm:text-xs text-slate-400">
            Select how the 1 to 6 band circles are positioned across the 2D plane.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        {SYMMETRY_PATTERNS.map((p) => {
          const isSelected = selectedPattern === p.id;
          return (
            <button
              key={p.id}
              id={`btn-pattern-${p.id}`}
              onClick={() => onSelectPattern(p.id)}
              className={`p-2.5 rounded-lg border text-left flex flex-col gap-1 transition-all min-h-[58px] ${
                isSelected
                  ? 'bg-indigo-950/70 border-indigo-500/80 text-white shadow-md ring-1 ring-indigo-500/40'
                  : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:bg-slate-800/80 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className={`p-1 rounded ${
                    isSelected ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {getPatternIcon(p.id)}
                </span>
                <span className="text-xs font-semibold truncate">{p.name}</span>
              </div>
              <span className="text-[10px] text-slate-400 line-clamp-2 leading-snug">
                {p.description}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
