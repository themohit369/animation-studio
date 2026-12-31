/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bone,
  Box,
  FolderOpen,
  HelpCircle,
  LayoutGrid,
  Library,
  Moon,
  Pencil,
  Save,
  Settings,
  Sun,
  Users,
} from 'lucide-react';
import {
  AnimationDocument,
  AnimationMode,
  AssetItem,
  CharacterProfile,
  StudioProject,
  StudioSettings,
  ToastNotice,
} from './types/studio';
import { createStarterProject, DEFAULT_SETTINGS } from './data/presets';
import {
  acknowledgeRecovery,
  clearAllLocalData,
  downloadQuarantineBackup,
  getQuarantineRecords,
  isRecoveryPending,
  loadActiveProjectId,
  loadProjects,
  loadSettings,
  saveActiveProjectId,
  saveProjects,
  saveSettings,
  uid,
} from './utils/storage';
import {
  emptyHistory,
  isMeaningfulChange,
  recordChange,
  redoStep,
  undoStep,
  type HistoryState,
} from './utils/history';
import { AnimationStudio } from './components/AnimationStudio/AnimationStudio';
import { AssetLibraryModal } from './components/Shared/AssetLibraryModal';
import { ProjectsModal } from './components/Shared/ProjectsModal';
import { SettingsModal } from './components/Shared/SettingsModal';
import { DiagnosticsModal } from './components/Shared/DiagnosticsModal';
import { HelpModal } from './components/Shared/HelpModal';

const MODE_NAV: Array<{ id: AnimationMode; label: string; icon: React.ReactNode }> = [
  { id: 'rig', label: 'Rigging', icon: <Bone className="w-3.5 h-3.5" /> },
  { id: '2d', label: '2D Canvas', icon: <Pencil className="w-3.5 h-3.5" /> },
  { id: '3d', label: '3D & Hybrid', icon: <Box className="w-3.5 h-3.5" /> },
  { id: 'storyboard', label: 'Storyboard', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
  { id: 'characters', label: 'Characters', icon: <Users className="w-3.5 h-3.5" /> },
];

export default function App() {
  const [projects, setProjects] = useState<StudioProject[]>(() => loadProjects());
  const [activeProjectId, setActiveProjectId] = useState<string>(() => {
    const list = loadProjects();
    const saved = loadActiveProjectId(list[0].id);
    return list.some((p) => p.id === saved) ? saved : list[0].id;
  });
  const [settings, setSettings] = useState<StudioSettings>(() => loadSettings());
  const [saveState, setSaveState] = useState<'saved' | 'unsaved' | 'saving'>('saved');
  const [lastSavedLabel, setLastSavedLabel] = useState<string>('Saved locally');
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  // Shell Modals
  const [showAssets, setShowAssets] = useState(false);
  const [showProjects, setShowProjects] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [recoveryNotice, setRecoveryNotice] = useState(() =>
    isRecoveryPending() ? getQuarantineRecords() : [],
  );

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0],
    [projects, activeProjectId]
  );

  // Sync Tailwind v4 .dark class on <html> and persist user theme preference
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    saveSettings(settings);
  }, [settings]);

  const notify = useCallback((n: Omit<ToastNotice, 'id'>) => {
    const id = uid('toast');
    setToasts((prev) => [...prev.slice(-2), { ...n, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const persistNow = useCallback(
    (nextProjects: StudioProject[]) => {
      setSaveState('saving');
      const ok = saveProjects(nextProjects);
      saveActiveProjectId(activeProjectId);
      setTimeout(() => {
        if (ok) {
          setSaveState('saved');
          setLastSavedLabel(
            `Saved ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
          );
        } else {
          setSaveState('unsaved');
          notify({
            title: 'Local storage full',
            message: 'Export a .csproject.json backup from Projects.',
            kind: 'warning',
          });
        }
      }, 150);
    },
    [activeProjectId, notify]
  );

  // Auto-save when dirty
  useEffect(() => {
    if (saveState !== 'unsaved') return;
    const timer = window.setTimeout(
      () => persistNow(projects),
      Math.max(3, settings.autoSaveIntervalSec) * 1000
    );
    return () => window.clearTimeout(timer);
  }, [persistNow, projects, saveState, settings.autoSaveIntervalSec]);

  // Ctrl+S / Cmd+S manual save
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        persistNow(projects);
        notify({ title: 'Project saved locally', message: activeProject.name, kind: 'success' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeProject.name, notify, persistNow, projects]);

  const updateActiveProject = useCallback(
    (updater: (p: StudioProject) => StudioProject) => {
      setProjects((prev) =>
        prev.map((p) =>
          p.id === activeProject.id
            ? { ...updater(p), activeWorkspace: 'animation', updatedAt: new Date().toISOString() }
            : p
        )
      );
      setSaveState('unsaved');
    },
    [activeProject.id]
  );

  // Undo/redo history for the animation document (rig, keyframes, 3D,
  // camera, duration, 2D, audio, storyboard). Playhead/mode-only changes
  // are filtered out inside the history helpers.
  const [history, setHistory] = useState<HistoryState>(emptyHistory);
  useEffect(() => {
    setHistory(emptyHistory());
  }, [activeProjectId]);

  const handleAnimationChange = useCallback(
    (animation: AnimationDocument) => {
      const prev = activeProject.animation;
      if (isMeaningfulChange(prev, animation)) {
        setHistory((h) => recordChange(h, prev, Date.now()));
      }
      updateActiveProject((p) => ({ ...p, animation }));
    },
    [activeProject.animation, updateActiveProject]
  );

  const applyHistoryDoc = useCallback(
    (doc: AnimationDocument) => {
      updateActiveProject((p) => ({ ...p, animation: doc }));
    },
    [updateActiveProject]
  );

  const handleUndo = useCallback(() => {
    const step = undoStep(history, activeProject.animation);
    if (!step.doc) return;
    setHistory(step.state);
    applyHistoryDoc(step.doc);
  }, [history, activeProject.animation, applyHistoryDoc]);

  const handleRedo = useCallback(() => {
    const step = redoStep(history, activeProject.animation);
    if (!step.doc) return;
    setHistory(step.state);
    applyHistoryDoc(step.doc);
  }, [history, activeProject.animation, applyHistoryDoc]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (!(e.metaKey || e.ctrlKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, handleRedo]);

  const handleCharactersChange = useCallback(
    (characters: CharacterProfile[]) => updateActiveProject((p) => ({ ...p, characters })),
    [updateActiveProject]
  );

  const handleAssetsChange = useCallback(
    (assets: AssetItem[]) => updateActiveProject((p) => ({ ...p, assets })),
    [updateActiveProject]
  );

  const handleUseAsset = async (asset: AssetItem) => {
    const anim = activeProject.animation;
    const isImage = /^image\//.test(asset.format) || /^(png|jpe?g|webp|gif|avif|bmp|svg)$/i.test(asset.format);
    if (isImage && asset.dataUrl) {
      const layer = {
        id: uid('layer'),
        assetId: asset.id,
        name: asset.name,
        dataUrl: asset.dataUrl,
        fit: asset.category === 'backgrounds' ? ('cover' as const) : ('contain' as const),
        opacity: 1,
        visible: true,
        startFrame: anim.currentFrame,
        endFrame: Math.max(anim.currentFrame, anim.totalFrames - 1),
      };
      handleAnimationChange({
        ...anim,
        activeMode: anim.activeMode === '3d' || anim.activeMode === 'storyboard' || anim.activeMode === 'characters' ? 'rig' : anim.activeMode,
        stageLayers: [...(anim.stageLayers || []), layer],
      });
      setShowAssets(false);
      notify({ title: `Added "${asset.name}" to stage`, message: `Frames ${layer.startFrame}–${layer.endFrame}. Remove it from Stage Layers in the inspector.`, kind: 'success' });
      return;
    }
    if (asset.category === 'audio' && asset.dataUrl) {
      try {
        const res = await fetch(asset.dataUrl);
        const buf = await res.arrayBuffer();
        const ctx = new AudioContext();
        const decoded = await ctx.decodeAudioData(buf);
        const peaks: number[] = [];
        const ch = decoded.getChannelData(0);
        const bucket = Math.max(1, Math.floor(ch.length / 120));
        for (let i = 0; i < 120; i++) {
          let peak = 0;
          for (let j = i * bucket; j < Math.min(ch.length, (i + 1) * bucket); j += 64) peak = Math.max(peak, Math.abs(ch[j]));
          peaks.push(Math.min(1, peak));
        }
        await ctx.close();
        handleAnimationChange({
          ...anim,
          audioTracks: [...anim.audioTracks, {
            id: uid('audio'), name: asset.name, kind: 'music' as const, volume: 0.9,
            muted: false, locked: false, startFrame: anim.currentFrame,
            durationSec: decoded.duration, trimStartSec: 0, trimEndSec: decoded.duration,
            peaks, dataUrl: asset.dataUrl,
          }],
        });
        setShowAssets(false);
        notify({ title: `Added "${asset.name}" to timeline`, kind: 'success' });
      } catch {
        notify({ title: `Could not decode "${asset.name}"`, message: 'Use Import Audio on the timeline instead.', kind: 'warning' });
      }
      return;
    }
    if (asset.category === 'palettes' && asset.colors && asset.colors.length > 0) {
      handleAnimationChange({ ...anim, activeBrushColor: asset.colors[0] });
      notify({ title: `Brush colour set from "${asset.name}"`, kind: 'success' });
      return;
    }
    if (asset.category === 'characters' || asset.category === 'references' || asset.category === 'poses') {
      handleAnimationChange({ ...anim, activeMode: 'characters' });
      setShowAssets(false);
      notify({ title: `Opened Characters for "${asset.name}"`, kind: 'info' });
    } else if (asset.category === '3d-models') {
      handleAnimationChange({ ...anim, activeMode: '3d' });
      setShowAssets(false);
      notify({ title: `Switched to 3D Stage for "${asset.name}"`, kind: 'info' });
    } else {
      notify({ title: `"${asset.name}" has no insertable data`, message: 'Import an image or audio file to place it on the stage or timeline.', kind: 'warning' });
    }
  };


  const handleCreateProject = (name: string, description: string) => {
    const starter = createStarterProject();
    const created: StudioProject = {
      ...starter,
      id: uid('proj'),
      name,
      description,
      activeWorkspace: 'animation',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    created.animation.fps = settings.defaultFps;
    const next = [created, ...projects];
    setProjects(next);
    setActiveProjectId(created.id);
    saveProjects(next);
    saveActiveProjectId(created.id);
    notify({ title: 'Created animation project', message: name, kind: 'success' });
  };

  const handleResetAllData = () => {
    clearAllLocalData();
    const fresh = createStarterProject();
    setProjects([fresh]);
    setActiveProjectId(fresh.id);
    setSettings(DEFAULT_SETTINGS);
    setSaveState('saved');
    setLastSavedLabel('Reset to defaults');
    notify({ title: 'Restored Light Theme and starter project', kind: 'info' });
  };

  // Escape closes any open shell modal.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setShowAssets(false);
      setShowProjects(false);
      setShowSettings(false);
      setShowDiagnostics(false);
      setShowHelp(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggleTheme = () => {
    setSettings((prev) => ({ ...prev, theme: prev.theme === 'light' ? 'dark' : 'light' }));
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden cs-canvas-bg cs-text">
      {recoveryNotice.length > 0 && (
        <div className="mx-3 mt-3 rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-xs leading-relaxed flex flex-wrap items-center gap-3">
          <span className="flex-1 min-w-[240px]">
            <strong>Recovered from damaged local data.</strong>{' '}
            {recoveryNotice[0].reason} The original data was preserved untouched and saving is
            paused so nothing is overwritten. Download the recovery backup, then continue.
          </span>
          <button
            onClick={downloadQuarantineBackup}
            className="h-8 px-3 rounded-md border cs-border cs-surface font-medium cursor-pointer cs-control"
          >
            Download recovery backup
          </button>
          <button
            onClick={() => {
              acknowledgeRecovery();
              setRecoveryNotice([]);
              notify({ title: 'Recovery acknowledged', message: 'Saving resumed. Quarantined data is still preserved.', kind: 'info' });
            }}
            className="h-8 px-3 rounded-md cs-accent-bg text-white font-medium cursor-pointer"
          >
            Continue and resume saving
          </button>
        </div>
      )}
      {/* Unified Desktop Application Header */}
      <header className="h-12 px-4 border-b cs-panel cs-border flex items-center justify-between gap-4 shrink-0 select-none cs-shadow-panel z-20">
        {/* Zone 1: Brand Mark & Project Selector */}
        <div className="flex items-center gap-3 min-w-0 shrink-0">
          <div className="flex items-center gap-2 shrink-0">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="2" y="2" width="20" height="20" rx="5" fill="#2563EB" />
              <path d="M8.5 7.5L17 12L8.5 16.5V7.5Z" fill="#FFFFFF" />
            </svg>
            <span className="font-display font-semibold text-sm tracking-tight whitespace-nowrap">
              Animation Studio
            </span>
          </div>

          <div className="w-px h-4 bg-[var(--cs-border)]" />

          <button
            onClick={() => setShowProjects(true)}
            title="Manage Projects"
            className="h-8 px-2.5 rounded-md border cs-border cs-surface hover:border-[var(--cs-accent)] text-xs font-medium flex items-center gap-1.5 max-w-[200px] cursor-pointer cs-control"
          >
            <FolderOpen className="w-3.5 h-3.5 cs-text-muted shrink-0" />
            <span className="truncate">{activeProject.name}</span>
          </button>
        </div>

        {/* Zone 2: Animation Production Mode Switcher */}
        <nav
          aria-label="Production Modes"
          className="flex items-center gap-1 p-1 rounded-lg cs-panel-alt border cs-border shrink-0 overflow-x-auto"
        >
          {MODE_NAV.map((tab) => {
            const active = activeProject.animation.activeMode === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() =>
                  handleAnimationChange({ ...activeProject.animation, activeMode: tab.id })
                }
                className={`h-7 px-2.5 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer cs-control ${
                  active
                    ? 'cs-surface cs-text border cs-border cs-shadow-panel'
                    : 'border border-transparent cs-text-muted hover:text-[var(--cs-text)]'
                }`}
              >
                <span className={active ? 'cs-accent-text' : ''}>{tab.icon}</span>
                <span className="hidden md:inline">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Save, Asset Library, Theme & Utilities */}
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="hidden 2xl:inline text-[11px] font-mono cs-text-muted mr-1 whitespace-nowrap">
            {saveState === 'saving'
              ? 'Saving...'
              : saveState === 'unsaved'
              ? 'Unsaved edits'
              : lastSavedLabel}
          </span>
          <button
            onClick={() => {
              persistNow(projects);
              notify({ title: 'Saved locally', message: activeProject.name, kind: 'success' });
            }}
            title="Save Project (Ctrl+S)"
            className="h-8 px-2.5 rounded-md border cs-border cs-surface hover:border-[var(--cs-accent)] text-xs font-medium flex items-center gap-1.5 cursor-pointer cs-control whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5 cs-text-muted" />
            <span className="hidden lg:inline">Save</span>
          </button>
          <button
            onClick={() => setShowAssets(true)}
            title="Shared Asset Library"
            className="h-8 px-2.5 rounded-md border cs-border cs-surface hover:border-[var(--cs-accent)] text-xs font-medium flex items-center gap-1.5 cursor-pointer cs-control whitespace-nowrap shrink-0"
          >
            <Library className="w-3.5 h-3.5 cs-text-muted" />
            <span className="hidden lg:inline">Assets</span>
          </button>

          <div className="w-px h-4 bg-[var(--cs-border)] mx-0.5" />

          <button
            onClick={toggleTheme}
            title={settings.theme === 'light' ? 'Switch to Dark Theme' : 'Switch to Light Theme'}
            aria-label={settings.theme === 'light' ? 'Switch to Dark Theme' : 'Switch to Light Theme'}
            className="h-8 w-8 rounded-md cs-text-muted hover:text-[var(--cs-text)] cs-hover flex items-center justify-center cursor-pointer cs-control shrink-0"
          >
            {settings.theme === 'light' ? (
              <Moon className="w-4 h-4" />
            ) : (
              <Sun className="w-4 h-4" />
            )}
          </button>
          <button
            onClick={() => setShowDiagnostics(true)}
            title="System Requirements & Diagnostics"
            className="h-8 w-8 rounded-md cs-text-muted hover:text-[var(--cs-text)] cs-hover flex items-center justify-center cursor-pointer cs-control shrink-0"
          >
            <Activity className="w-4 h-4" />
          </button>
          <button
            onClick={() => setShowSettings(true)}
            title="Application Settings"
            className="h-8 w-8 rounded-md cs-text-muted hover:text-[var(--cs-text)] cs-hover flex items-center justify-center cursor-pointer cs-control shrink-0"
          >
            <Settings className="w-4 h-4" />
          </button>
          <button
            onClick={() => setShowHelp(true)}
            title="Help, Compatibility & About"
            className="h-8 w-8 rounded-md cs-text-muted hover:text-[var(--cs-text)] cs-hover flex items-center justify-center cursor-pointer cs-control shrink-0"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Primary Animation Studio Viewport */}
      <main className="flex-1 min-h-0 overflow-hidden">
        <AnimationStudio
          doc={activeProject.animation}
          characters={activeProject.characters}
          theme={settings.theme}
          onChange={handleAnimationChange}
          onUpdateCharacters={handleCharactersChange}
          onOpenAssetLibrary={() => setShowAssets(true)}
          onNotify={notify}
          canUndo={history.past.length > 0}
          canRedo={history.future.length > 0}
          onUndo={handleUndo}
          onRedo={handleRedo}
        />
      </main>

      {/* Persistent Global Modals */}
      <AssetLibraryModal
        open={showAssets}
        onClose={() => setShowAssets(false)}
        assets={activeProject.assets}
        onChangeAssets={handleAssetsChange}
        onInsertAsset={handleUseAsset}
        onNotify={notify}
      />
      <ProjectsModal
        open={showProjects}
        onClose={() => setShowProjects(false)}
        projects={projects}
        activeProjectId={activeProject.id}
        onSelectProject={(id) => {
          setActiveProjectId(id);
          saveActiveProjectId(id);
        }}
        onCreateProject={handleCreateProject}
        onImportProject={(proj) => {
          const normalized: StudioProject = { ...proj, activeWorkspace: 'animation' };
          const next = [normalized, ...projects.filter((p) => p.id !== normalized.id)];
          setProjects(next);
          setActiveProjectId(normalized.id);
          saveProjects(next);
          saveActiveProjectId(normalized.id);
          notify({ title: 'Opened project file', message: normalized.name, kind: 'success' });
        }}
        onDeleteProject={(id) => {
          const remaining = projects.filter((p) => p.id !== id);
          setProjects(remaining);
          if (activeProjectId === id) setActiveProjectId(remaining[0].id);
          saveProjects(remaining);
        }}
        onNotify={notify}
      />
      <SettingsModal
        open={showSettings}
        onClose={() => setShowSettings(false)}
        settings={settings}
        onChange={setSettings}
        onResetAllData={handleResetAllData}
      />
      <DiagnosticsModal open={showDiagnostics} onClose={() => setShowDiagnostics(false)} />
      <HelpModal open={showHelp} onClose={() => setShowHelp(false)} />

      {/* Transient Notifications */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="pointer-events-auto px-3.5 py-2.5 rounded-lg border cs-surface cs-border cs-shadow-modal min-w-[220px] max-w-xs"
            >
              <div className="text-xs font-semibold">
                <span
                  className={
                    t.kind === 'success'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : t.kind === 'warning'
                      ? 'text-amber-600 dark:text-amber-400'
                      : t.kind === 'error'
                      ? 'text-red-600 dark:text-red-400'
                      : 'cs-accent-text'
                  }
                >
                  {t.title}
                </span>
              </div>
              {t.message && (
                <div className="text-[11px] cs-text-muted mt-0.5 truncate">{t.message}</div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
