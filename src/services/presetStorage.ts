import { VisualizerPreset, BUILT_IN_PRESETS } from '../types/preset.ts';

const STORAGE_KEY_CUSTOM_PRESETS = 'expanding_circles_custom_presets_v1';
const STORAGE_KEY_LAST_CONFIG = 'expanding_circles_last_config_v1';

export function getCustomPresets(): VisualizerPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CUSTOM_PRESETS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error('Error loading custom presets from localStorage:', err);
    return [];
  }
}

export function getAllPresets(): VisualizerPreset[] {
  const custom = getCustomPresets();
  return [...BUILT_IN_PRESETS, ...custom];
}

export function saveCustomPreset(preset: Omit<VisualizerPreset, 'id' | 'timestamp'> & { id?: string; name?: string }): VisualizerPreset {
  const existing = getCustomPresets();
  const id = preset.id || `custom-${Date.now()}`;
  const name = preset.name || `My Preset ${existing.length + 1}`;
  
  const newPreset: VisualizerPreset = {
    ...preset,
    id,
    name,
    timestamp: Date.now(),
  };

  // Replace if existing id, else prepend
  const filtered = existing.filter((p) => p.id !== id);
  const updated = [newPreset, ...filtered];

  try {
    localStorage.setItem(STORAGE_KEY_CUSTOM_PRESETS, JSON.stringify(updated));
  } catch (err) {
    console.error('Error saving preset to localStorage:', err);
  }

  return newPreset;
}

export function deleteCustomPreset(id: string): VisualizerPreset[] {
  const existing = getCustomPresets();
  const updated = existing.filter((p) => p.id !== id);
  try {
    localStorage.setItem(STORAGE_KEY_CUSTOM_PRESETS, JSON.stringify(updated));
  } catch (err) {
    console.error('Error deleting preset from localStorage:', err);
  }
  return updated;
}

export function saveLastConfig(config: VisualizerPreset): void {
  try {
    localStorage.setItem(STORAGE_KEY_LAST_CONFIG, JSON.stringify(config));
  } catch (err) {
    console.error('Error saving last config:', err);
  }
}

export function loadLastConfig(): VisualizerPreset | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_LAST_CONFIG);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (err) {
    console.error('Error reading last config:', err);
    return null;
  }
}

export async function exportPresetAsJson(preset: VisualizerPreset): Promise<void> {
  const payload = {
    version: '1.0',
    appName: 'Expanding Circles Music Visualizer',
    exportedAt: new Date().toISOString(),
    ...preset,
  };
  const content = JSON.stringify(payload, null, 2);
  const cleanName = `${(preset.name || 'visualizer_parameters').toLowerCase().replace(/[^a-z0-9]/g, '_')}_config.json`;

  // If modern File System Access API is supported (e.g. Chrome / Android Chrome / Edge), try direct save dialog
  if (typeof window !== 'undefined' && 'showSaveFilePicker' in window) {
    try {
      const handle = await (window as any).showSaveFilePicker({
        suggestedName: cleanName,
        types: [
          {
            description: 'JSON Configuration File',
            accept: { 'application/json': ['.json'] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(content);
      await writable.close();
      return;
    } catch (err: any) {
      if (err?.name === 'AbortError') return; // User pressed cancel
    }
  }

  // Universal Mobile & Desktop Blob Download (Triggers native phone Files/Downloads save)
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const downloadAnchor = document.createElement('a');
  downloadAnchor.setAttribute('href', url);
  downloadAnchor.setAttribute('download', cleanName);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  setTimeout(() => {
    document.body.removeChild(downloadAnchor);
    URL.revokeObjectURL(url);
  }, 150);
}

export function parsePresetFromJson(jsonString: string): VisualizerPreset | null {
  try {
    const obj = JSON.parse(jsonString);
    if (
      obj &&
      Array.isArray(obj.colors) &&
      obj.colors.length >= 6 &&
      Array.isArray(obj.speeds) &&
      Array.isArray(obj.lifetimes) &&
      Array.isArray(obj.thresholds)
    ) {
      return {
        id: obj.id || `imported-${Date.now()}`,
        name: obj.name || 'Imported Preset',
        timestamp: Date.now(),
        pattern: obj.pattern || 'linear',
        thresholds: obj.thresholds.slice(0, 6),
        lifetimes: obj.lifetimes.slice(0, 6),
        colors: obj.colors.slice(0, 6),
        speeds: obj.speeds.slice(0, 6),
      };
    }
    return null;
  } catch (err) {
    console.error('Failed to parse preset JSON:', err);
    return null;
  }
}
