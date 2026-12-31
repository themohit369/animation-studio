import React, { useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  Heart,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AssetCategory, AssetItem, ToastNotice } from '../../types/studio';
import { ASSET_CATEGORIES } from '../../data/presets';
import { downloadBlob, uid } from '../../utils/storage';


// Honest browser compatibility: only formats the browser can actually render/use
// are editable. Native project files from other apps are stored as-is but cannot
// be opened here, so they must never be labelled editable.
const SUPPORTED_EDITABLE_FORMATS = new Set([
  'PNG', 'JPG', 'JPEG', 'WEBP', 'GIF', 'AVIF', 'BMP',
  'MP3', 'WAV', 'OGG', 'M4A', 'AAC', 'MP4', 'WEBM',
]);
const PARTIALLY_SUPPORTED_FORMATS = new Set([
  'SVG', 'PSD', 'AI', 'TIF', 'TIFF', 'PDF', 'MOV', 'JSON',
]);
const UNSUPPORTED_NATIVE_FORMATS = new Set([
  'KRA', 'KRZ', 'ORA', 'XCF', 'SKETCH', 'CLIP', 'SAI', 'SAI2', 'PROCREATE',
]);

export const classifyAssetCompatibility = (
  format: string,
): AssetItem['compatibility'] => {
  const ext = format.trim().toUpperCase().replace(/^\./, '');
  if (SUPPORTED_EDITABLE_FORMATS.has(ext)) return 'editable';
  if (PARTIALLY_SUPPORTED_FORMATS.has(ext)) return 'partial';
  if (UNSUPPORTED_NATIVE_FORMATS.has(ext)) return 'unsupported';
  return 'unsupported';
};

export const compatibilityLabel = (asset: AssetItem): string => {
  // Re-derive from format so assets imported before this fix are never shown
  // with a false editable label. Stored asset data itself is left untouched.
  const derived = classifyAssetCompatibility(asset.format);
  if (derived === 'unsupported') return 'Unsupported here';
  if (derived === 'partial') return 'Partially supported';
  return 'Supported';
};

interface AssetLibraryModalProps {
  open: boolean;
  onClose: () => void;
  assets: AssetItem[];
  onChangeAssets: (next: AssetItem[]) => void;
  onInsertAsset?: (asset: AssetItem) => void;
  onNotify: (n: Omit<ToastNotice, 'id'>) => void;
}

export const AssetLibraryModal: React.FC<AssetLibraryModalProps> = ({
  open,
  onClose,
  assets,
  onChangeAssets,
  onInsertAsset,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<AssetCategory | 'all' | 'favorites'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      if (category === 'favorites' && !a.favorite) return false;
      if (category !== 'all' && category !== 'favorites' && a.category !== category) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.tags.some((t) => t.toLowerCase().includes(q)) ||
        a.folder.toLowerCase().includes(q) ||
        a.format.toLowerCase().includes(q)
      );
    });
  }, [assets, category, search]);

  const selected = assets.find((a) => a.id === selectedId) || filtered[0] || null;

  if (!open) return null;

  const handleImportFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const ext = file.name.split('.').pop()?.toUpperCase() || 'FILE';
        let cat: AssetCategory = 'images';
        if (file.type.startsWith('audio/')) cat = 'audio';
        else if (file.type.startsWith('video/')) cat = 'video';
        else if (ext === 'SVG') cat = 'illustrations';
        else if (ext === 'JSON') cat = 'templates';

        const item: AssetItem = {
          id: uid('asset'),
          name: file.name.replace(/\.[^.]+$/, ''),
          category: cat,
          folder: 'Imported',
          tags: [ext.toLowerCase(), 'local'],
          favorite: false,
          format: ext,
          sizeLabel: `${Math.max(1, Math.round(file.size / 1024))} KB`,
          compatibility: classifyAssetCompatibility(ext),
          dataUrl: String(reader.result),
          description: `Imported locally from ${file.name}`,
          createdAt: new Date().toISOString().slice(0, 10),
        };
        onChangeAssets([item, ...assets]);
        onNotify(
            item.compatibility === 'unsupported'
              ? {
                  title: 'Stored, but unsupported here',
                  message: `${item.name} (${ext}) cannot be opened in Animation Studio. Export it as PNG from its original app, then import the PNG.`,
                  kind: 'info',
                }
              : { title: 'Added to Shared Library', message: item.name, kind: 'success' },
          );
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
      <input ref={fileRef} type="file" multiple className="hidden" onChange={handleImportFiles} />
      <div className="w-full max-w-5xl h-[82vh] rounded-xl cs-panel border cs-border flex flex-col overflow-hidden cs-shadow-modal">
        {/* Header */}
        <div className="h-12 px-4 border-b cs-border flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <h2 className="font-display text-sm font-semibold whitespace-nowrap">Shared Asset Library</h2>
            <span className="text-xs cs-text-muted tabular-nums truncate">{assets.length} assets · characters, scenes & timeline</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => fileRef.current?.click()}
              className="cs-control h-8 px-3 rounded-md cs-accent-bg text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import Asset</span>
            </button>
            <button
              onClick={onClose}
              aria-label="Close Asset Library"
              className="cs-control h-8 w-8 rounded-md flex items-center justify-center cs-text-muted cs-hover hover:text-[var(--cs-text)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-4 py-2 border-b cs-border text-[11px] cs-text-muted leading-relaxed shrink-0">
          Krita exchange: export a frame PNG for Krita from Render, paint in Krita, export as PNG there, then import that PNG here.
          Supported here: PNG, JPG, WebP, GIF. Partially supported: SVG, PSD, AI, TIFF, PDF. Unsupported native project files: .kra, .ora, .xcf and unknown formats are stored only and cannot be opened in Animation Studio.
        </div>

        {/* Body */}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* Categories */}
          <aside className="w-48 shrink-0 border-r cs-border cs-panel-alt overflow-y-auto p-2 space-y-0.5">
            <button
              onClick={() => setCategory('all')}
              className={`cs-control w-full text-left px-2.5 py-1.5 rounded-md text-xs cursor-pointer ${
                category === 'all' ? 'cs-accent-soft cs-accent-text font-medium' : 'cs-text-muted cs-hover'
              }`}
            >
              All Assets
            </button>
            <button
              onClick={() => setCategory('favorites')}
              className={`cs-control w-full text-left px-2.5 py-1.5 rounded-md text-xs cursor-pointer flex items-center justify-between ${
                category === 'favorites' ? 'cs-accent-soft cs-accent-text font-medium' : 'cs-text-muted cs-hover'
              }`}
            >
              <span>Favorites</span>
              <span className="font-mono text-[10px] tabular-nums">{assets.filter((a) => a.favorite).length}</span>
            </button>
            <div className="my-2 border-t cs-border-subtle" />
            {ASSET_CATEGORIES.map((c) => {
              const count = assets.filter((a) => a.category === c.id).length;
              return (
                <button
                  key={c.id}
                  onClick={() => setCategory(c.id)}
                  className={`cs-control w-full text-left px-2.5 py-1.5 rounded-md text-xs cursor-pointer flex items-center justify-between ${
                    category === c.id ? 'cs-accent-soft cs-accent-text font-medium' : 'cs-text-muted cs-hover'
                  }`}
                >
                  <span className="truncate">{c.label}</span>
                  {count > 0 && <span className="font-mono text-[10px] tabular-nums opacity-70">{count}</span>}
                </button>
              );
            })}
          </aside>

          {/* Grid */}
          <div className="flex-1 flex flex-col min-w-0">
            <div className="p-3 border-b cs-border-subtle">
              <div className="relative">
                <Search className="w-3.5 h-3.5 cs-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search assets by name, tag, folder, or format..."
                  className="w-full h-8 pl-8 pr-3 rounded-md border cs-border cs-surface text-xs outline-none focus:border-[var(--cs-accent)]"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              {filtered.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 gap-2">
                  <div className="text-sm font-medium">No matching assets</div>
                  <p className="text-xs cs-text-muted max-w-xs">
                    Import images, SVG props, audio clips, or JSON templates to reuse across Animation Studio scenes and characters.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {filtered.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => setSelectedId(item.id)}
                      className={`rounded-lg border overflow-hidden cursor-pointer transition-colors ${
                        selected?.id === item.id
                          ? 'border-[var(--cs-accent)] cs-accent-soft'
                          : 'cs-border cs-surface hover:border-[var(--cs-accent)]'
                      }`}
                    >
                      <div className="h-24 cs-canvas-bg flex items-center justify-center border-b cs-border-subtle overflow-hidden">
                        {item.dataUrl && item.category !== 'audio' && item.category !== 'video' ? (
                          <img src={item.dataUrl} alt={item.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                        ) : item.colors ? (
                          <div className="flex w-full h-full">
                            {item.colors.map((c) => (
                              <div key={c} className="flex-1 h-full" style={{ backgroundColor: c }} />
                            ))}
                          </div>
                        ) : (
                          <span className="font-mono text-xs cs-text-muted">{item.format}</span>
                        )}
                      </div>
                      <div className="p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium truncate">{item.name}</span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onChangeAssets(assets.map((a) => (a.id === item.id ? { ...a, favorite: !a.favorite } : a)));
                            }}
                            aria-label={item.favorite ? 'Remove favorite' : 'Add favorite'}
                            className="p-0.5 cursor-pointer"
                          >
                            <Heart className={`w-3.5 h-3.5 ${item.favorite ? 'fill-amber-500 text-amber-500' : 'cs-text-muted'}`} />
                          </button>
                        </div>
                        <div className="text-[11px] cs-text-muted mt-0.5 truncate">
                          {item.format} · {item.sizeLabel} · {item.folder}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Detail Inspector */}
          {selected && (
            <aside className="w-64 shrink-0 border-l cs-border cs-panel-alt p-3.5 flex flex-col gap-3 overflow-y-auto">
              <div>
                <label className="text-[11px] font-medium cs-text-muted">Asset Name</label>
                <input
                  value={selected.name}
                  onChange={(e) =>
                    onChangeAssets(assets.map((a) => (a.id === selected.id ? { ...a, name: e.target.value } : a)))
                  }
                  className="w-full h-8 px-2.5 mt-1 rounded-md border cs-border cs-surface text-xs"
                />
              </div>
              <div className="text-xs space-y-1.5">
                <div className="flex justify-between"><span className="cs-text-muted">Category</span><span className="capitalize">{selected.category}</span></div>
                <div className="flex justify-between"><span className="cs-text-muted">Format</span><span className="font-mono">{selected.format}</span></div>
                <div className="flex justify-between"><span className="cs-text-muted">Size</span><span className="font-mono tabular-nums">{selected.sizeLabel}</span></div>
                <div className="flex justify-between"><span className="cs-text-muted">Compatibility</span><span>{compatibilityLabel(selected)}</span></div>
              </div>
              <p className="text-xs cs-text-muted leading-relaxed">{selected.description}</p>
              <div className="space-y-1.5 pt-3 border-t cs-border-subtle mt-auto">
                {onInsertAsset && (
                  <button
                    onClick={() => {
                      onInsertAsset(selected);
                      onClose();
                    }}
                    className="cs-control w-full h-8 rounded-md cs-accent-bg text-white text-xs font-medium cursor-pointer"
                  >
                    Use in Project
                  </button>
                )}
                <button
                  onClick={() => {
                    const dup: AssetItem = { ...selected, id: uid('asset'), name: `${selected.name} Copy` };
                    onChangeAssets([dup, ...assets]);
                  }}
                  className="cs-control w-full h-8 rounded-md border cs-border cs-surface text-xs flex items-center justify-center gap-1.5 cs-hover cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Duplicate</span>
                </button>
                <button
                  onClick={() => {
                    downloadBlob(new Blob([JSON.stringify(selected, null, 2)], { type: 'application/json' }), `${selected.name.toLowerCase().replace(/\s+/g, '-')}.asset.json`);
                  }}
                  className="cs-control w-full h-8 rounded-md border cs-border cs-surface text-xs flex items-center justify-center gap-1.5 cs-hover cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Metadata</span>
                </button>
                <button
                  onClick={() => {
                    onChangeAssets(assets.filter((a) => a.id !== selected.id));
                    setSelectedId(null);
                  }}
                  className="cs-control w-full h-8 rounded-md border border-red-500/30 text-red-600 dark:text-red-400 text-xs flex items-center justify-center gap-1.5 hover:bg-red-500/10 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Asset</span>
                </button>
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
};
