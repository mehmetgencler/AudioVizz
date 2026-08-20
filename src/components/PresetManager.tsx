import React, { useState, useEffect, useRef } from 'react';
import { SymmetryPattern } from '../types/physics.ts';
import { VisualizerPreset } from '../types/preset.ts';
import {
  getAllPresets,
  getCustomPresets,
  saveCustomPreset,
  deleteCustomPreset,
  exportPresetAsJson,
  parsePresetFromJson,
} from '../services/presetStorage.ts';
import {
  Save,
  Download,
  FolderDown,
  FolderOpen,
  Check,
  Trash2,
  Bookmark,
  FileJson,
  Smartphone,
} from 'lucide-react';

interface PresetManagerProps {
  currentPattern: SymmetryPattern;
  thresholds: number[];
  lifetimes: number[];
  colors: string[];
  speeds: number[];
  onApplyPreset: (preset: VisualizerPreset) => void;
}

export const PresetManager: React.FC<PresetManagerProps> = ({
  currentPattern,
  thresholds,
  lifetimes,
  colors,
  speeds,
  onApplyPreset,
}) => {
  const [presets, setPresets] = useState<VisualizerPreset[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState<string>('preset-studio-light');
  const [showSaveModal, setShowSaveModal] = useState<boolean>(false);
  const [presetNameInput, setPresetNameInput] = useState<string>('');
  const [notification, setNotification] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Load presets list on mount
  useEffect(() => {
    setPresets(getAllPresets());
  }, []);

  const showToast = (message: string) => {
    setNotification(message);
    setTimeout(() => {
      setNotification(null);
    }, 3500);
  };

  // Direct Save Dialog
  const handleOpenSaveModal = () => {
    const customCount = getCustomPresets().length;
    const defaultName = `Visualizer_Config_${customCount + 1}`;
    setPresetNameInput(defaultName);
    setShowSaveModal(true);
  };

  // 1. Save to Phone/Device Local Folder as JSON File
  const handleSaveToPhoneFolder = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const finalName = presetNameInput.trim() || `Visualizer_Config_${Date.now()}`;
    const currentConfig: VisualizerPreset = {
      id: `phone-config-${Date.now()}`,
      name: finalName,
      timestamp: Date.now(),
      pattern: currentPattern,
      thresholds,
      lifetimes,
      colors,
      speeds,
    };

    try {
      await exportPresetAsJson(currentConfig);
      // Also cache in local presets for quick access
      const saved = saveCustomPreset(currentConfig);
      setPresets(getAllPresets());
      setSelectedPresetId(saved.id);
      setShowSaveModal(false);
      showToast(`Saved "${finalName}.json" to phone/device folder!`);
    } catch (err) {
      console.error('Error saving config to file:', err);
      showToast('Error saving file.');
    }
  };

  // 2. Save only to In-App Local Presets
  const handleSaveInAppPreset = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const finalName = presetNameInput.trim() || `Preset ${Date.now()}`;
    const saved = saveCustomPreset({
      name: finalName,
      pattern: currentPattern,
      thresholds,
      lifetimes,
      colors,
      speeds,
    });

    const updatedList = getAllPresets();
    setPresets(updatedList);
    setSelectedPresetId(saved.id);
    setShowSaveModal(false);
    showToast(`Saved "${saved.name}" to App Presets!`);
  };

  const handleSelectPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    const target = presets.find((p) => p.id === presetId);
    if (target) {
      onApplyPreset(target);
      showToast(`Loaded "${target.name}"`);
    }
  };

  const handleDeletePreset = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    deleteCustomPreset(id);
    const updated = getAllPresets();
    setPresets(updated);
    if (selectedPresetId === id) {
      setSelectedPresetId(updated[0]?.id || '');
    }
    showToast('Preset removed');
  };

  // 3. Read/Import JSON file from phone folder
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const content = event.target?.result as string;
        const parsed = parsePresetFromJson(content);
        if (parsed) {
          const saved = saveCustomPreset(parsed);
          const updated = getAllPresets();
          setPresets(updated);
          setSelectedPresetId(saved.id);
          onApplyPreset(saved);
          showToast(`Read & Applied parameters from "${file.name}"!`);
        } else {
          alert('Invalid configuration file. Please select a valid visualizer .json file.');
        }
      } catch (err) {
        console.error('Error reading file:', err);
        alert('Could not read the configuration file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      id="preset-manager-container"
      className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 sm:p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 shadow-md"
    >
      {/* Left: Section Label & Select Dropdown */}
      <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 shrink-0">
          <Bookmark className="w-4 h-4 text-emerald-400" />
          <span>Preset Configurations:</span>
        </div>

        {/* Preset Selector Dropdown */}
        <div className="relative flex-1 sm:flex-initial min-w-[200px] max-w-full">
          <select
            id="preset-selector"
            value={selectedPresetId}
            onChange={(e) => handleSelectPreset(e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 text-slate-100 text-xs rounded-lg px-3 py-1.5 focus:outline-none focus:border-emerald-500 min-h-[34px] cursor-pointer"
          >
            <optgroup label="✨ Built-in Presets">
              {presets
                .filter((p) => p.id.startsWith('preset-'))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </optgroup>
            {presets.some((p) => !p.id.startsWith('preset-')) && (
              <optgroup label="💾 Saved Custom Presets">
                {presets
                  .filter((p) => !p.id.startsWith('preset-'))
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </optgroup>
            )}
          </select>
        </div>

        {/* Delete button if selected preset is custom */}
        {!selectedPresetId.startsWith('preset-') && (
          <button
            id="btn-delete-custom-preset"
            onClick={(e) => handleDeletePreset(selectedPresetId, e)}
            title="Delete this custom preset"
            className="p-1.5 text-rose-400 hover:text-rose-300 hover:bg-rose-950/40 rounded border border-rose-900/60 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Right: Action Buttons (Save to Phone Folder, Read from Folder, Save Preset) */}
      <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-end">
        {/* Toast feedback */}
        {notification && (
          <span className="text-xs text-emerald-400 bg-emerald-950/90 border border-emerald-800/80 px-2.5 py-1 rounded-md flex items-center gap-1.5 animate-fade-in font-medium shadow-sm">
            <Check className="w-3.5 h-3.5 text-emerald-400" />
            {notification}
          </span>
        )}

        {/* Save to Phone / Local Folder Button */}
        <button
          id="btn-save-to-phone-folder"
          onClick={handleOpenSaveModal}
          title="Save all parameters (Pattern, 6 Colors, Speeds, Decay Lifetimes & Thresholds) directly to your phone folder"
          className="min-h-[34px] px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
        >
          <FolderDown className="w-4 h-4" />
          <span>Save to Phone Folder</span>
        </button>

        {/* Read / Load from Phone Local Folder Button */}
        <button
          id="btn-read-from-phone-folder"
          onClick={() => fileInputRef.current?.click()}
          title="Read / Load all parameters from a JSON configuration file on your phone folder"
          className="min-h-[34px] px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer"
        >
          <FolderOpen className="w-4 h-4" />
          <span>Read from Folder</span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleFileChange}
          className="hidden"
          id="phone-folder-json-input"
        />
      </div>

      {/* Save Parameters Dialog Modal */}
      {showSaveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-5 max-w-md w-full shadow-2xl flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <span className="p-2.5 rounded-lg bg-emerald-600/20 text-emerald-400 border border-emerald-500/30">
                <FolderDown className="w-5 h-5" />
              </span>
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                  Save All Parameters to Phone Folder
                </h4>
                <p className="text-[11px] text-slate-400">
                  Exports a full .json configuration with pattern, 6 band colors, speeds, decay lifetimes & thresholds.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveToPhoneFolder} className="flex flex-col gap-3.5">
              <div>
                <label htmlFor="preset-name-input" className="block text-xs text-slate-300 font-medium mb-1">
                  Configuration File Name:
                </label>
                <div className="flex items-center gap-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 focus-within:border-emerald-500">
                  <FileJson className="w-4 h-4 text-emerald-400 shrink-0" />
                  <input
                    id="preset-name-input"
                    type="text"
                    autoFocus
                    value={presetNameInput}
                    onChange={(e) => setPresetNameInput(e.target.value)}
                    placeholder="e.g. My_Visualizer_Setup"
                    className="w-full bg-transparent text-xs text-white focus:outline-none"
                  />
                  <span className="text-xs text-slate-500 font-mono">.json</span>
                </div>
              </div>

              <div className="bg-slate-950/80 p-3 rounded-lg border border-slate-800 text-[11px] text-slate-400 flex items-start gap-2">
                <Smartphone className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <span>
                  This file will be saved directly into your phone’s <strong>Downloads / Files</strong> folder. You can read it back anytime using <strong>Read from Folder</strong>.
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowSaveModal(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition-colors"
                >
                  Cancel
                </button>

                {/* Save In-App Cache Only */}
                <button
                  type="button"
                  onClick={handleSaveInAppPreset}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition-colors"
                >
                  Save In-App Only
                </button>

                {/* Save to Phone Folder (Primary) */}
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-md"
                >
                  <Download className="w-3.5 h-3.5" />
                  Save to Phone Folder
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
