import React, { useRef, useState } from 'react';
import {
  Camera,
  Check,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import {
  CharacterProfile,
  ExpressionId,
  ReferenceSlotType,
  RigPose,
  ToastNotice,
} from '../../types/studio';
import { BUILTIN_POSES } from '../../data/presets';
import { uid } from '../../utils/storage';

interface CharacterLibraryPanelProps {
  characters: CharacterProfile[];
  activeCharacterId: string;
  onSelectCharacter: (id: string) => void;
  onUpdateCharacters: (next: CharacterProfile[]) => void;
  onApplyPose: (pose: RigPose) => void;
  onApplyExpression: (expr: ExpressionId) => void;
  onNotify: (n: Omit<ToastNotice, 'id'>) => void;
}

const REFERENCE_SLOTS: Array<{ slot: ReferenceSlotType; label: string }> = [
  { slot: 'front', label: 'Front View' },
  { slot: 'side', label: 'Side View' },
  { slot: 'back', label: 'Back View' },
  { slot: 'three-quarter', label: '3/4 View' },
  { slot: 'face-closeup', label: 'Face Close-Up' },
  { slot: 'full-body', label: 'Full Body' },
  { slot: 'clothing', label: 'Clothing Ref' },
  { slot: 'expression', label: 'Expression Sheet' },
  { slot: 'pose', label: 'Pose Reference' },
];

export const CharacterLibraryPanel: React.FC<CharacterLibraryPanelProps> = ({
  characters,
  activeCharacterId,
  onSelectCharacter,
  onUpdateCharacters,
  onApplyPose,
  onApplyExpression,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'identity' | 'references' | 'parts' | 'poses'>('identity');
  const fileRef = useRef<HTMLInputElement | null>(null);
  const uploadSlotRef = useRef<ReferenceSlotType>('front');

  const active = characters.find((c) => c.id === activeCharacterId) || characters[0];

  const updateActive = (patch: Partial<CharacterProfile>) => {
    onUpdateCharacters(
      characters.map((c) => (c.id === active.id ? { ...c, ...patch } : c))
    );
  };

  const addNewCharacter = () => {
    const newChar: CharacterProfile = {
      id: uid('char'),
      name: `Character ${characters.length + 1}`,
      role: 'Cast Member',
      description: 'Reusable character identity profile across scenes and styles.',
      proportions: '6.5 heads tall',
      faceStructure: 'Balanced oval',
      eyeShape: 'Medium expressive eyes',
      eyebrowShape: 'Clean arched brows',
      noseAndMouth: 'Stylized cartoon line',
      hairStyle: 'Short layered',
      clothing: 'Studio vest and trousers',
      accessories: 'None yet',
      heightRatio: '1.70 m',
      definingTraits: 'Define key silhouette and color markers for scene consistency.',
      palette: {
        skin: '#E8BFA0',
        hair: '#222630',
        primaryOutfit: '#0EA5E9',
        secondaryOutfit: '#1F2937',
        accent: '#F59E0B',
        line: '#111827',
      },
      parts: [
        { name: 'Head', rigged: true, visible: true },
        { name: 'Torso', rigged: true, visible: true },
        { name: 'Arms & Hands', rigged: true, visible: true },
        { name: 'Legs & Feet', rigged: true, visible: true },
      ],
      references: [],
      savedPoses: [BUILTIN_POSES[0]],
      defaultExpression: 'neutral',
    };
    onUpdateCharacters([...characters, newChar]);
    onSelectCharacter(newChar.id);
    onNotify({ title: 'Created character profile', message: newChar.name, kind: 'success' });
  };

  const handleUploadRef = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const slot = uploadSlotRef.current;
    const reader = new FileReader();
    reader.onload = () => {
      const existing = active.references.filter((r) => r.slot !== slot);
      const label = REFERENCE_SLOTS.find((s) => s.slot === slot)?.label || slot;
      updateActive({
        references: [
          ...existing,
          { id: uid('ref'), slot, label, imageSrc: String(reader.result), notes: file.name },
        ],
      });
      onNotify({ title: `Saved ${label} reference`, message: active.name, kind: 'success' });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="h-full flex min-h-0 overflow-hidden rounded-lg border cs-border cs-panel cs-shadow-panel">
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleUploadRef} />

      {/* Character Roster Sidebar */}
      <div className="w-60 shrink-0 border-r cs-border cs-panel-alt flex flex-col">
        <div className="p-3 border-b cs-border-subtle flex items-center justify-between">
          <span className="text-xs font-semibold">Character Roster</span>
          <button
            onClick={addNewCharacter}
            title="New Character Profile"
            className="cs-control h-7 px-2.5 rounded-md cs-accent-bg text-white text-xs font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {characters.map((ch) => {
            const isSel = ch.id === active.id;
            return (
              <button
                key={ch.id}
                onClick={() => onSelectCharacter(ch.id)}
                className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                  isSel
                    ? 'cs-accent-soft border-[var(--cs-accent)]'
                    : 'cs-surface cs-border hover:border-[var(--cs-accent)]'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-8 h-8 rounded-full shrink-0 border border-black/15 dark:border-white/20 flex items-center justify-center text-xs font-semibold text-white"
                    style={{ backgroundColor: ch.palette.primaryOutfit }}
                  >
                    {ch.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{ch.name}</div>
                    <div className="text-[11px] cs-text-muted truncate">{ch.role}</div>
                  </div>
                </div>
                <div className="flex gap-1 mt-2">
                  {Object.values(ch.palette).slice(0, 5).map((col, idx) => (
                    <span
                      key={idx}
                      className="w-4 h-2.5 rounded-xs border border-black/15 dark:border-white/15"
                      style={{ backgroundColor: col }}
                    />
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Character Identity Detail View */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <div className="p-3 border-b cs-border-subtle flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h3 className="font-display text-sm font-semibold">{active.name}</h3>
            <p className="text-[11px] cs-text-muted">
              {active.references.length} reference sheet(s) · {active.parts.length} parts · {active.savedPoses.length} poses
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-md cs-panel-alt border cs-border">
            {[
              { id: 'identity' as const, label: 'Identity Profile' },
              { id: 'references' as const, label: 'Reference Sheets' },
              { id: 'parts' as const, label: 'Parts & Rig' },
              { id: 'poses' as const, label: 'Expressions & Poses' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setSubTab(t.id)}
                className={`cs-control px-2.5 py-1 rounded text-xs font-medium cursor-pointer whitespace-nowrap ${
                  subTab === t.id ? 'cs-surface cs-text border cs-border shadow-xs' : 'cs-text-muted hover:text-[var(--cs-text)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {subTab === 'identity' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 max-w-4xl">
              <label className="space-y-1">
                <span className="text-xs font-medium cs-text-muted">Character Name</span>
                <input
                  value={active.name}
                  onChange={(e) => updateActive({ name: e.target.value })}
                  className="w-full h-8 px-2.5 rounded-md border cs-border cs-surface text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-medium cs-text-muted">Role / Archetype</span>
                <input
                  value={active.role}
                  onChange={(e) => updateActive({ role: e.target.value })}
                  className="w-full h-8 px-2.5 rounded-md border cs-border cs-surface text-xs"
                />
              </label>
              <label className="space-y-1 lg:col-span-2">
                <span className="text-xs font-medium cs-text-muted">Description</span>
                <textarea
                  value={active.description}
                  onChange={(e) => updateActive({ description: e.target.value })}
                  rows={2}
                  className="w-full p-2.5 rounded-md border cs-border cs-surface text-xs"
                />
              </label>
              {[
                { label: 'Body Proportions', key: 'proportions' as const },
                { label: 'Height & Scale Ratio', key: 'heightRatio' as const },
                { label: 'Face Structure', key: 'faceStructure' as const },
                { label: 'Eye Shape', key: 'eyeShape' as const },
                { label: 'Eyebrow Shape', key: 'eyebrowShape' as const },
                { label: 'Nose & Mouth', key: 'noseAndMouth' as const },
                { label: 'Hair Style', key: 'hairStyle' as const },
                { label: 'Clothing', key: 'clothing' as const },
                { label: 'Accessories', key: 'accessories' as const },
                { label: 'Defining Visual Traits', key: 'definingTraits' as const },
              ].map((f) => (
                <label key={f.key} className="space-y-1">
                  <span className="text-xs font-medium cs-text-muted">{f.label}</span>
                    <input
                    value={active[f.key]}
                    onChange={(e) => updateActive({ [f.key]: e.target.value })}
                    className="w-full h-8 px-2.5 rounded-md border cs-border cs-surface text-xs"
                  />
                </label>
              ))}

              {/* Palette Editor (Live synced with 2D Puppet, Stickman, and 3D Character!) */}
              <div className="lg:col-span-2 pt-3 border-t cs-border-subtle">
                <h4 className="text-xs font-semibold mb-2.5">
                  Character Color Palette (syncs live to 2D Rig & 3D Cartoon model)
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  {(
                    [
                      ['skin', 'Skin'],
                      ['hair', 'Hair'],
                      ['primaryOutfit', 'Primary'],
                      ['secondaryOutfit', 'Secondary'],
                      ['accent', 'Accent'],
                      ['line', 'Linework'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="p-2 rounded-md border cs-border cs-surface flex flex-col gap-1.5 cursor-pointer">
                      <span className="text-[11px] cs-text-muted">{label}</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={active.palette[key]}
                          onChange={(e) =>
                            updateActive({ palette: { ...active.palette, [key]: e.target.value } })
                          }
                          className="w-6 h-6 rounded border border-black/15 dark:border-white/15 p-0 cursor-pointer"
                        />
                        <span className="font-mono text-[10px]">{active.palette[key].toUpperCase()}</span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {subTab === 'references' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {REFERENCE_SLOTS.map(({ slot, label }) => {
                const refItem = active.references.find((r) => r.slot === slot);
                return (
                  <div key={slot} className="rounded-lg border cs-border cs-surface overflow-hidden flex flex-col">
                    <div className="h-32 cs-canvas-bg relative flex items-center justify-center border-b cs-border-subtle">
                      {refItem?.imageSrc ? (
                        <img
                          src={refItem.imageSrc}
                          alt={label}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain p-1"
                        />
                      ) : (
                        <div className="text-center p-2">
                          <Camera className="w-5 h-5 mx-auto cs-text-muted mb-1" />
                          <span className="text-[11px] cs-text-muted">{refItem ? 'Reference note logged' : 'No image imported'}</span>
                        </div>
                      )}
                    </div>
                    <div className="p-2.5 flex-1 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">{label}</span>
                        <button
                          onClick={() => {
                            uploadSlotRef.current = slot;
                            fileRef.current?.click();
                          }}
                          className="text-[11px] cs-accent-text flex items-center gap-1 hover:underline cursor-pointer"
                        >
                          <Upload className="w-3 h-3" />
                          <span>{refItem?.imageSrc ? 'Replace' : 'Import'}</span>
                        </button>
                      </div>
                      <input
                        placeholder="Continuity notes..."
                        value={refItem?.notes || ''}
                        onChange={(e) => {
                          const others = active.references.filter((r) => r.slot !== slot);
                          updateActive({
                            references: [
                              ...others,
                              { id: refItem?.id || uid('ref'), slot, label, imageSrc: refItem?.imageSrc, notes: e.target.value },
                            ],
                          });
                        }}
                        className="w-full h-7 px-2 rounded border cs-border cs-panel text-[11px]"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {subTab === 'parts' && (
            <div className="max-w-2xl space-y-2">
              <div className="flex items-center justify-between pb-2">
                <p className="text-xs cs-text-muted">Manage separable body parts and rigging availability for {active.name}.</p>
                <button
                  onClick={() =>
                    updateActive({
                      parts: [...active.parts, { name: `Custom Part ${active.parts.length + 1}`, rigged: false, visible: true }],
                    })
                  }
                  className="cs-control h-7 px-2.5 rounded-md border cs-border cs-surface cs-hover text-xs flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Part</span>
                </button>
              </div>
              {active.parts.map((part, idx) => (
                <div key={idx} className="p-2.5 rounded-md border cs-border cs-surface flex items-center gap-3 text-xs">
                  <input
                    value={part.name}
                    onChange={(e) => {
                      const next = [...active.parts];
                      next[idx] = { ...part, name: e.target.value };
                      updateActive({ parts: next });
                    }}
                    className="flex-1 bg-transparent font-medium outline-none"
                  />
                  <label className="flex items-center gap-1.5 cs-text-muted cursor-pointer">
                    <input
                      type="checkbox"
                      checked={part.rigged}
                      onChange={(e) => {
                        const next = [...active.parts];
                        next[idx] = { ...part, rigged: e.target.checked };
                        updateActive({ parts: next });
                      }}
                    />
                    <span>Rigged</span>
                  </label>
                  <button
                    onClick={() => updateActive({ parts: active.parts.filter((_, i) => i !== idx) })}
                    className="p-1 text-red-600 dark:text-red-400 hover:bg-red-500/10 rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {subTab === 'poses' && (
            <div className="space-y-5">
              <div>
                <h4 className="text-xs font-semibold mb-2">Facial Expressions</h4>
                <div className="flex flex-wrap gap-2">
                  {(['neutral', 'happy', 'angry', 'sad', 'surprised', 'determined'] as ExpressionId[]).map((expr) => (
                    <button
                      key={expr}
                      onClick={() => {
                        onApplyExpression(expr);
                        onNotify({ title: `Applied "${expr}" expression`, kind: 'info' });
                      }}
                      className="cs-control px-3 py-1.5 rounded-md border cs-border cs-surface cs-hover text-xs capitalize hover:border-[var(--cs-accent)] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-3 h-3 cs-accent-text" />
                      <span>{expr}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold mb-2">Reusable Pose Library (Click to Apply to Rig)</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {BUILTIN_POSES.map((pose) => (
                    <button
                      key={pose.id}
                      onClick={() => {
                        onApplyPose(pose);
                        onNotify({ title: `Applied pose: ${pose.name}`, message: 'Switch to Rigging to keyframe it.', kind: 'success' });
                      }}
                      className="cs-control p-3 rounded-lg border cs-border cs-surface cs-hover hover:border-[var(--cs-accent)] text-left cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold">{pose.name}</span>
                        <Sparkles className="w-3.5 h-3.5 cs-accent-text" />
                      </div>
                      <div className="text-[11px] cs-text-muted mt-1 capitalize">
                        {pose.category} · {pose.expression} · Mouth: {pose.viseme}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
