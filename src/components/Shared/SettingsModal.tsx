import React from 'react';
import { Moon, Sun, X } from 'lucide-react';
import { StudioSettings } from '../../types/studio';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: StudioSettings;
  onChange: (next: StudioSettings) => void;
  onResetAllData: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  settings,
  onChange,
  onResetAllData,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-xl cs-panel border cs-border overflow-hidden cs-shadow-modal">
        <div className="h-12 px-5 border-b cs-border flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold">Application Settings</h2>
          <button
            onClick={onClose}
            aria-label="Close Settings"
            className="cs-control h-8 w-8 rounded-md flex items-center justify-center cs-text-muted cs-hover hover:text-[var(--cs-text)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-5 text-xs">
          {/* Theme */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="font-semibold">Workspace Appearance</div>
              <div className="cs-text-muted mt-0.5">
                Opens in Light Theme by default. Your manual choice is remembered across sessions.
              </div>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-md cs-panel-alt border cs-border shrink-0">
              <button
                onClick={() => onChange({ ...settings, theme: 'light' })}
                className={`cs-control px-2.5 py-1 rounded flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  settings.theme === 'light' ? 'cs-surface cs-text border cs-border font-medium shadow-xs' : 'cs-text-muted'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Light (Default)</span>
              </button>
              <button
                onClick={() => onChange({ ...settings, theme: 'dark' })}
                className={`cs-control px-2.5 py-1 rounded flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  settings.theme === 'dark' ? 'cs-surface cs-text border cs-border font-medium shadow-xs' : 'cs-text-muted'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>Dark</span>
              </button>
            </div>
          </div>

          <div className="border-t cs-border-subtle pt-4 space-y-3">
            <label className="flex items-center justify-between gap-4">
              <span>Auto-Save Interval (seconds)</span>
              <input
                type="number"
                min={3}
                max={120}
                value={settings.autoSaveIntervalSec}
                onChange={(e) => onChange({ ...settings, autoSaveIntervalSec: Math.max(3, Number(e.target.value) || 10) })}
                className="w-20 h-8 px-2.5 rounded-md border cs-border cs-surface font-mono tabular-nums"
              />
            </label>
            <label className="flex items-center justify-between gap-4">
              <span>Default Animation Frame Rate</span>
              <select
                value={settings.defaultFps}
                onChange={(e) => onChange({ ...settings, defaultFps: Number(e.target.value) })}
                className="h-8 px-2.5 rounded-md border cs-border cs-surface font-mono"
              >
                {[12, 16, 24, 30, 60].map((fps) => (
                  <option key={fps} value={fps}>{fps} FPS</option>
                ))}
              </select>
            </label>
          </div>

          <div className="border-t cs-border-subtle pt-4 flex items-center justify-between gap-4">
            <div>
              <div className="font-semibold text-red-600 dark:text-red-400">Reset Local Workspace</div>
              <div className="cs-text-muted mt-0.5">Restores Light Theme, starter animation project, and clears local storage.</div>
            </div>
            <button
              onClick={() => {
                onResetAllData();
                onClose();
              }}
              className="cs-control h-8 px-3 rounded-md border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer shrink-0 whitespace-nowrap"
            >
              Reset Data
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
