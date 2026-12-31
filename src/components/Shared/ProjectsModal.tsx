import React, { useRef, useState } from 'react';
import { Download, FolderOpen, Plus, Trash2, Upload, X } from 'lucide-react';
import { StudioProject, ToastNotice } from '../../types/studio';
import { exportProjectJson, parseProjectJson } from '../../utils/storage';

interface ProjectsModalProps {
  open: boolean;
  onClose: () => void;
  projects: StudioProject[];
  activeProjectId: string;
  onSelectProject: (id: string) => void;
  onCreateProject: (name: string, desc: string) => void;
  onImportProject: (proj: StudioProject) => void;
  onDeleteProject: (id: string) => void;
  onNotify: (n: Omit<ToastNotice, 'id'>) => void;
}

export const ProjectsModal: React.FC<ProjectsModalProps> = ({
  open,
  onClose,
  projects,
  activeProjectId,
  onSelectProject,
  onCreateProject,
  onImportProject,
  onDeleteProject,
  onNotify,
}) => {
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleOpenFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseProjectJson(String(reader.result));
      if (!parsed) {
        onNotify({ title: 'Invalid project file', message: 'Expected a valid .csproject.json file.', kind: 'error' });
        return;
      }
      onImportProject(parsed);
      onClose();
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
      <input ref={fileRef} type="file" accept=".json,.csproject" className="hidden" onChange={handleOpenFile} />
      <div className="w-full max-w-3xl max-h-[84vh] rounded-xl cs-panel border cs-border flex flex-col overflow-hidden cs-shadow-modal">
        <div className="h-12 px-5 border-b cs-border flex items-center justify-between shrink-0">
          <h2 className="font-display text-sm font-semibold">Projects</h2>
          <div className="flex items-center gap-2">
            <button
              onClick={() => fileRef.current?.click()}
              className="cs-control h-8 px-3 rounded-md border cs-border cs-surface cs-hover text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Open .csproject</span>
            </button>
            <button
              onClick={onClose}
              aria-label="Close Projects"
              className="cs-control h-8 w-8 rounded-md flex items-center justify-center cs-text-muted cs-hover hover:text-[var(--cs-text)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto space-y-6">
          {/* Create new project */}
          <div className="p-4 rounded-lg cs-surface border cs-border space-y-3">
            <div className="text-xs font-semibold">New Animation Project</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                placeholder="Project name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-8 px-2.5 rounded-md border cs-border cs-panel text-xs"
              />
              <input
                placeholder="Short description (optional)"
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                className="h-8 px-2.5 rounded-md border cs-border cs-panel text-xs"
              />
            </div>
            <button
              onClick={() => {
                onCreateProject(name.trim() || `Untitled Project ${projects.length + 1}`, desc.trim());
                setName('');
                setDesc('');
                onClose();
              }}
              className="cs-control h-8 px-3.5 rounded-md cs-accent-bg text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Project</span>
            </button>
          </div>

          {/* Recent Projects */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold cs-text-muted">Recent Local Projects</h3>
            {projects.map((p) => (
              <div
                key={p.id}
                className={`p-3.5 rounded-lg border flex items-center justify-between gap-4 ${
                  p.id === activeProjectId ? 'cs-accent-soft border-[var(--cs-accent)]' : 'cs-surface cs-border'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{p.name}</div>
                  <div className="text-xs cs-text-muted truncate">{p.description || 'Local Animation Studio project'}</div>
                  <div className="text-[11px] font-mono cs-text-muted mt-1 tabular-nums">
                    Updated {new Date(p.updatedAt).toLocaleDateString()} · {p.animation.storyboardScenes.length} shot(s) · {p.characters.length} character(s) · {p.animation.totalFrames}f @ {p.animation.fps}fps
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => {
                      onSelectProject(p.id);
                      onClose();
                    }}
                    className="cs-control h-8 px-3 rounded-md border cs-border cs-panel cs-hover text-xs font-medium flex items-center gap-1.5 hover:border-[var(--cs-accent)] cursor-pointer whitespace-nowrap"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>{p.id === activeProjectId ? 'Active' : 'Open'}</span>
                  </button>
                  <button
                    onClick={() => exportProjectJson(p)}
                    title="Backup .csproject.json"
                    className="cs-control h-8 px-2.5 rounded-md border cs-border cs-panel cs-hover flex items-center gap-1 text-[11px] font-medium cs-text-muted hover:text-[var(--cs-text)] cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Backup</span>
                  </button>
                  {projects.length > 1 && (
                    <button
                      onClick={() => onDeleteProject(p.id)}
                      title="Delete Project"
                      className="cs-control h-8 w-8 rounded-md border border-red-500/25 text-red-600 dark:text-red-400 flex items-center justify-center hover:bg-red-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
