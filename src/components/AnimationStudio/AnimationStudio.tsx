import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Eraser,
  Eye,
  EyeOff,
  Film,
  KeyRound,
  Library,
  Lock,
  Music,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  SkipBack,
  SkipForward,
  Trash2,
  Undo2,
  Redo2,
  Unlock,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AnimationDocument,
  AudioTrack,
  CharacterProfile,
  DrawStroke,
  ExpressionId,
  RigJoints,
  RigPose,
  StoryboardScene,
  ToastNotice,
  VisemeId,
} from '../../types/studio';
import {
  ANIMATION_GENRES,
  ANIMATION_STYLES,
  BUILTIN_POSES,
  makeNeutralPose,
} from '../../data/presets';
import {
  decodeAudioFilePeaks,
  downloadBlob,
  formatTimecode,
  interpolateCameraAtFrame,
  interpolateRigAtFrame,
  uid,
} from '../../utils/storage';
import { RigCanvas, renderCharacterToCtx } from './RigCanvas';
import {
  clampFrame,
  clampTotalFrames,
  shotRanges,
  totalShotFrames,
  deleteKeyframes,
  keyId,
  moveKeyframes,
  pasteKeyframes,
} from '../../utils/timeline';
import type { CameraKeyframe, RigKeyframe, Transform3DKeyframe } from '../../types/studio';

type KeyLane = 'rig' | '3d' | 'camera';
interface KeyClipboard {
  rig: RigKeyframe[];
  transform3D: Transform3DKeyframe[];
  camera: CameraKeyframe[];
}
import type { ExportRenderer3D } from './Viewport3D';

// Three.js is the largest dependency; load the 3D stage (and the export
// renderer) on demand so rig/2D work starts with a much smaller bundle.
const Viewport3D = lazy(() =>
  import('./Viewport3D').then((m) => ({ default: m.Viewport3D })),
);
import { CharacterLibraryPanel } from '../Shared/CharacterLibraryPanel';

interface AnimationStudioProps {
  doc: AnimationDocument;
  characters: CharacterProfile[];
  theme: 'light' | 'dark';
  onChange: (next: AnimationDocument) => void;
  onUpdateCharacters: (next: CharacterProfile[]) => void;
  onOpenAssetLibrary: () => void;
  onNotify: (n: Omit<ToastNotice, 'id'>) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

const EXPRESSIONS: ExpressionId[] = ['neutral', 'happy', 'angry', 'sad', 'surprised', 'determined'];
const VISEMES: VisemeId[] = ['rest', 'A', 'E', 'O', 'M', 'smile'];

const MODE_LABELS: Record<AnimationDocument['activeMode'], string> = {
  rig: 'Character & Stickman Rig',
  '2d': '2D Frame-by-Frame',
  '3d': '3D & Hybrid Stage',
  storyboard: 'Storyboard & Scenes',
  characters: 'Character Library',
};

export const AnimationStudio: React.FC<AnimationStudioProps> = ({
  doc,
  characters,
  theme,
  onChange,
  onUpdateCharacters,
  onOpenAssetLibrary,
  onNotify,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}) => {
  const [playing, setPlaying] = useState(false);
  const [timelineZoom, setTimelineZoom] = useState(14);
  const [showRigHandles, setShowRigHandles] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [showExport, setShowExport] = useState(false);
  const [exportFormat, setExportFormat] = useState<'webm' | 'mp4' | 'png-seq' | 'krita-png'>('mp4');
  const [exportRes, setExportRes] = useState<'720p' | '1080p'>('720p');
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStatus, setExportStatus] = useState('');
  const [exportError, setExportError] = useState('');
  const exportCancelRef = useRef(false);

  // ---- Timeline keyframe editing ----
  const [selectedKeys, setSelectedKeys] = useState<ReadonlySet<string>>(new Set());
  const keyClipboardRef = useRef<KeyClipboard | null>(null);
  const [hasKeyClipboard, setHasKeyClipboard] = useState(false);
  const keyDragRef = useRef<{
    startX: number;
    lane: KeyLane;
    frame: number;
    objectId?: string;
    moved: boolean;
    selection: ReadonlySet<string>;
  } | null>(null);
  const [dragDelta, setDragDelta] = useState(0);

  const selectedFramesFor = useCallback(
    (lane: KeyLane, selection: ReadonlySet<string> = selectedKeys): Set<number> => {
      const frames = new Set<number>();
      selection.forEach((id) => {
        const parts = id.split(':');
        if (parts[0] === lane) frames.add(Number(parts[parts.length - 1]));
      });
      return frames;
    },
    [selectedKeys],
  );

  const applyKeyMove = useCallback(
    (delta: number, selection: ReadonlySet<string> = selectedKeys) => {
      if (delta === 0 || selection.size === 0) return;
      const current = docRef.current;
      onChangeRef.current({
        ...current,
        rigKeyframes: moveKeyframes(current.rigKeyframes, selectedFramesFor('rig', selection), delta, current.totalFrames),
        transform3DKeyframes: moveKeyframes(
          current.transform3DKeyframes,
          selectedFramesFor('3d', selection),
          delta,
          current.totalFrames,
          (k) => k.objectId,
        ),
        cameraKeyframes: moveKeyframes(current.cameraKeyframes, selectedFramesFor('camera', selection), delta, current.totalFrames),
      });
      // Keep the same keyframes selected at their new frames.
      setSelectedKeys((prev) => {
        const next = new Set<string>();
        prev.forEach((id) => {
          const parts = id.split(':');
          const frame = Number(parts[parts.length - 1]);
          parts[parts.length - 1] = String(clampFrame(frame + delta, current.totalFrames));
          next.add(parts.join(':'));
        });
        return next;
      });
    },
    [selectedKeys, selectedFramesFor],
  );

  const deleteSelectedKeys = useCallback(() => {
    if (selectedKeys.size === 0) return;
    const current = docRef.current;
    onChangeRef.current({
      ...current,
      rigKeyframes: deleteKeyframes(current.rigKeyframes, selectedFramesFor('rig')),
      transform3DKeyframes: deleteKeyframes(current.transform3DKeyframes, selectedFramesFor('3d')),
      cameraKeyframes: deleteKeyframes(current.cameraKeyframes, selectedFramesFor('camera')),
    });
    setSelectedKeys(new Set());
  }, [selectedKeys, selectedFramesFor]);

  const copySelectedKeys = useCallback(() => {
    if (selectedKeys.size === 0) return;
    const current = docRef.current;
    const rigFrames = selectedFramesFor('rig');
    const t3dFrames = selectedFramesFor('3d');
    const camFrames = selectedFramesFor('camera');
    keyClipboardRef.current = {
      rig: current.rigKeyframes.filter((k) => rigFrames.has(k.frame)),
      transform3D: current.transform3DKeyframes.filter((k) => t3dFrames.has(k.frame)),
      camera: current.cameraKeyframes.filter((k) => camFrames.has(k.frame)),
    };
    setHasKeyClipboard(true);
  }, [selectedKeys, selectedFramesFor]);

  const pasteKeys = useCallback(() => {
    const clip = keyClipboardRef.current;
    if (!clip) return;
    const current = docRef.current;
    onChangeRef.current({
      ...current,
      rigKeyframes: pasteKeyframes(current.rigKeyframes, clip.rig, current.currentFrame, current.totalFrames),
      transform3DKeyframes: pasteKeyframes(
        current.transform3DKeyframes,
        clip.transform3D,
        current.currentFrame,
        current.totalFrames,
        (k) => k.objectId,
      ),
      cameraKeyframes: pasteKeyframes(current.cameraKeyframes, clip.camera, current.currentFrame, current.totalFrames),
    });
  }, []);

  const onKeyframePointerDown = (
    e: React.PointerEvent,
    lane: KeyLane,
    frame: number,
    objectId?: string,
  ) => {
    e.stopPropagation();
    const id = keyId(lane, frame, objectId);
    setPlaying(false);
    if (e.shiftKey) {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    } else if (!selectedKeys.has(id)) {
      setSelectedKeys(new Set([id]));
    }
    const selectionSnapshot = e.shiftKey
      ? new Set(selectedKeys).add(id)
      : selectedKeys.has(id)
        ? selectedKeys
        : new Set([id]);
    onChange({ ...doc, currentFrame: frame });
    keyDragRef.current = { startX: e.clientX, lane, frame, objectId, moved: false, selection: selectionSnapshot };
    const onMove = (ev: PointerEvent) => {
      const drag = keyDragRef.current;
      if (!drag) return;
      const delta = Math.round((ev.clientX - drag.startX) / timelineZoom);
      if (delta !== 0) drag.moved = true;
      setDragDelta(delta);
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const drag = keyDragRef.current;
      keyDragRef.current = null;
      setDragDelta(0);
      if (drag?.moved) {
        applyKeyMove(Math.round((ev.clientX - drag.startX) / timelineZoom), drag.selection);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedKeys.size > 0) {
        e.preventDefault();
        deleteSelectedKeys();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c' && selectedKeys.size > 0) {
        copySelectedKeys();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v' && hasKeyClipboard) {
        pasteKeys();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd' && selectedKeys.size > 0) {
        e.preventDefault();
        copySelectedKeys();
        pasteKeys();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedKeys, hasKeyClipboard, deleteSelectedKeys, copySelectedKeys, pasteKeys]);

  const [manualJoints, setManualJoints] = useState<RigJoints | null>(null);
  const [manualExpr, setManualExpr] = useState<ExpressionId>('neutral');
  const [manualViseme, setManualViseme] = useState<VisemeId>('rest');
  const [manualCamera, setManualCamera] = useState<{ x: number; y: number; zoom: number } | null>(null);

  const stageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const docRef = useRef(doc);
  const onChangeRef = useRef(onChange);
  docRef.current = doc;
  onChangeRef.current = onChange;

  const activeCharacter = useMemo(
    () => characters.find((c) => c.id === doc.activeCharacterId) || characters[0],
    [characters, doc.activeCharacterId]
  );

  const activeStyle = useMemo(
    () => ANIMATION_STYLES.find((s) => s.id === doc.styleId) || ANIMATION_STYLES[0],
    [doc.styleId]
  );

  const activeGenre = useMemo(
    () => ANIMATION_GENRES.find((g) => g.id === doc.genreId) || ANIMATION_GENRES[0],
    [doc.genreId]
  );

  const interpRig = useMemo(
    () => interpolateRigAtFrame(doc.rigKeyframes, doc.currentFrame, makeNeutralPose()),
    [doc.rigKeyframes, doc.currentFrame]
  );
  const activeJoints = manualJoints || interpRig.joints;
  const activeExpr = manualJoints ? manualExpr : interpRig.expression;
  const activeViseme = manualJoints ? manualViseme : interpRig.viseme;

  const keyframedCamera = useMemo(
    () => interpolateCameraAtFrame(doc.cameraKeyframes, doc.currentFrame),
    [doc.cameraKeyframes, doc.currentFrame]
  );
  const cameraTransform = manualCamera || keyframedCamera;
  useEffect(() => { setManualCamera(null); }, [doc.currentFrame]);

  useEffect(() => {
    setManualJoints(null);
    setManualExpr(interpRig.expression);
    setManualViseme(interpRig.viseme);
  }, [doc.currentFrame, interpRig.expression, interpRig.viseme]);

  // Smooth playback loop driven by requestAnimationFrame (avoids per-frame interval resets)
  useEffect(() => {
    if (!playing) {
      audioElsRef.current.forEach((a) => a.pause());
      return;
    }
    let rafId = 0;
    let lastTime = performance.now();
    let accMs = 0;

    const tick = (now: number) => {
      const current = docRef.current;
      const frameMs = 1000 / Math.max(1, current.fps);
      accMs += Math.min(250, now - lastTime);
      lastTime = now;

      if (accMs >= frameMs) {
        const steps = Math.floor(accMs / frameMs);
        accMs -= steps * frameMs;
        let nextFrame = current.currentFrame + steps;
        if (nextFrame >= current.totalFrames) {
          if (current.loop) {
            nextFrame = nextFrame % Math.max(1, current.totalFrames);
          } else {
            nextFrame = Math.max(0, current.totalFrames - 1);
            onChangeRef.current({ ...current, currentFrame: nextFrame });
            setPlaying(false);
            return;
          }
        }
        onChangeRef.current({ ...current, currentFrame: nextFrame });
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [playing]);

  // Sync imported audio tracks when playing
  useEffect(() => {
    if (!playing) return;
    doc.audioTracks.forEach((tr) => {
      if (!tr.dataUrl) return;
      let el = audioElsRef.current.get(tr.id);
      if (!el) {
        el = new Audio(tr.dataUrl);
        audioElsRef.current.set(tr.id, el);
      }
      el.volume = tr.muted ? 0 : tr.volume;
      const offsetSec = (doc.currentFrame - tr.startFrame) / Math.max(1, doc.fps);
      if (offsetSec >= 0 && offsetSec < tr.trimEndSec - tr.trimStartSec) {
        if (Math.abs(el.currentTime - (tr.trimStartSec + offsetSec)) > 0.35) {
          el.currentTime = tr.trimStartSec + offsetSec;
        }
        el.play().catch(() => {});
      } else {
        el.pause();
      }
    });
  }, [doc.audioTracks, doc.currentFrame, doc.fps, playing]);

  const togglePlayback = useCallback(() => {
    setPlaying((wasPlaying) => {
      if (wasPlaying) return false;
      const current = docRef.current;
      if (!current.loop && current.currentFrame >= current.totalFrames - 1) {
        onChangeRef.current({ ...current, currentFrame: 0 });
      }
      return true;
    });
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlayback();
      } else if (e.key === 'ArrowRight') {
        setPlaying(false);
        const current = docRef.current;
        onChangeRef.current({
          ...current,
          currentFrame: Math.min(current.totalFrames - 1, current.currentFrame + 1),
        });
      } else if (e.key === 'ArrowLeft') {
        setPlaying(false);
        const current = docRef.current;
        onChangeRef.current({
          ...current,
          currentFrame: Math.max(0, current.currentFrame - 1),
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlayback]);

  const recordRigKeyframe = useCallback(
    (jointsToSave = activeJoints, expr = activeExpr, vis = activeViseme) => {
      const others = doc.rigKeyframes.filter((k) => k.frame !== doc.currentFrame);
      const next = [
        ...others,
        {
          frame: doc.currentFrame,
          joints: JSON.parse(JSON.stringify(jointsToSave)) as RigJoints,
          expression: expr,
          viseme: vis,
          easing: 'ease-in-out' as const,
        },
      ].sort((a, b) => a.frame - b.frame);
      onChange({ ...doc, rigKeyframes: next });
      setManualJoints(null);
      onNotify({ title: `Keyframed pose at frame ${doc.currentFrame}`, kind: 'success' });
    },
    [activeExpr, activeJoints, activeViseme, doc, onChange, onNotify]
  );

  const handleAddStroke = (stroke: DrawStroke) => {
    const existing = doc.frames2D.find((f) => f.frameIndex === doc.currentFrame);
    const nextFrames = existing
      ? doc.frames2D.map((f) =>
          f.frameIndex === doc.currentFrame ? { ...f, strokes: [...f.strokes, stroke] } : f
        )
      : [...doc.frames2D, { frameIndex: doc.currentFrame, strokes: [stroke] }];
    onChange({ ...doc, frames2D: nextFrames });
  };

  const handleClearCurrent2DFrame = () => {
    onChange({
      ...doc,
      frames2D: doc.frames2D.filter((f) => f.frameIndex !== doc.currentFrame),
    });
  };

  const handleImportAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const decoded = await decodeAudioFilePeaks(file, 88);
      const track: AudioTrack = {
        id: uid('aud'),
        name: file.name,
        kind: 'voiceover',
        volume: 0.9,
        muted: false,
        locked: false,
        startFrame: doc.currentFrame,
        durationSec: decoded.durationSec,
        trimStartSec: 0,
        trimEndSec: decoded.durationSec,
        peaks: decoded.peaks,
        dataUrl: decoded.dataUrl,
      };
      onChange({ ...doc, audioTracks: [...doc.audioTracks, track] });
      onNotify({ title: 'Audio decoded & waveform loaded', message: file.name, kind: 'success' });
    } catch {
      onNotify({ title: 'Could not decode audio', message: 'Try WAV, MP3, or OGG.', kind: 'error' });
    }
    e.target.value = '';
  };

  const runRealExport = async () => {
    exportCancelRef.current = false;
    setExporting(true);
    setExportProgress(0);
    setExportError('');
    setExportStatus('Preparing export…');
    setPlaying(false);

    const fps = Math.max(1, Math.min(60, Math.round(doc.fps) || 24));
    const totalFrames = Math.max(1, Math.floor(doc.totalFrames) || 1);
    const durationSec = totalFrames / fps;
    const outW = exportRes === '1080p' ? 1920 : 1280;
    const outH = exportRes === '1080p' ? 1080 : 720;
    const off = document.createElement('canvas');
    off.width = outW;
    off.height = outH;
    const ctx = off.getContext('2d');
    if (!ctx) {
      setExporting(false);
      setExportError('Canvas 2D is not available in this browser, so export cannot start.');
      return;
    }
    const isLight = theme === 'light';
    const trackVisible = (id: string) => doc.tracks.find((t) => t.id === id)?.visible !== false;
    const show3D = trackVisible('3d') && doc.scene3DObjects.some((o) => o.visible);
    // In 3D mode the stage already contains the character (3D or hybrid card),
    // so the 2D rig overlay would duplicate it. In rig/2D modes both composite.
    const showRig = trackVisible('rig') && doc.activeMode !== '3d';
    const show2D = trackVisible('2d');
    const showCamera = trackVisible('camera');

    let renderer3d: ExportRenderer3D | null = null;
    if (show3D) {
      try {
        const { create3DExportRenderer } = await import('./Viewport3D');
        renderer3d = create3DExportRenderer({
          objects: doc.scene3DObjects,
          keyframes: doc.transform3DKeyframes,
          characters,
          hybrid2DEnabled: doc.hybrid2DEnabled,
          lightingPreset: doc.lightingPreset,
          theme,
          width: outW,
          height: outH,
        });
      } catch {
        renderer3d = null;
        onNotify({
          title: '3D stage could not be rendered for export',
          message: 'WebGL failed, so this export contains the 2D layers only.',
          kind: 'warning',
        });
      }
    }

    const layerImages = new Map<string, HTMLImageElement>();
    await Promise.all(
      (doc.stageLayers || []).map(
        (layer) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            img.onload = () => { layerImages.set(layer.id, img); resolve(); };
            img.onerror = () => resolve();
            img.src = layer.dataUrl;
          })
      )
    );

    const drawFrame = (f: number) => {
      const grad = ctx.createLinearGradient(0, 0, 0, outH);
      grad.addColorStop(0, isLight ? '#F8F9FB' : '#181B22');
      grad.addColorStop(1, isLight ? '#EBF0F6' : '#0F1217');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, outW, outH);

      if (renderer3d) {
        renderer3d.renderFrame(f);
        ctx.drawImage(renderer3d.canvas, 0, 0, outW, outH);
      }

      if (!showRig && !show2D && layerImages.size === 0) return;
      // Fit the 720x440 stage into the output without stretching it.
      const fit = Math.min(outW / 720, outH / 440);
      const offsetX = (outW - 720 * fit) / 2;
      const offsetY = (outH - 440 * fit) / 2;
      const cam = showCamera
        ? interpolateCameraAtFrame(doc.cameraKeyframes, f)
        : { x: 0, y: 0, zoom: 1 };
      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(fit, fit);
      ctx.translate(360 + cam.x, 220 + cam.y);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-360, -220);

      for (const layer of doc.stageLayers || []) {
        if (!layer.visible || f < layer.startFrame || f > layer.endFrame) continue;
        const img = layerImages.get(layer.id);
        if (!img || img.naturalWidth === 0) continue;
        const scale = layer.fit === 'cover'
          ? Math.max(720 / img.naturalWidth, 440 / img.naturalHeight)
          : Math.min(720 / img.naturalWidth, 440 / img.naturalHeight);
        const w = img.naturalWidth * scale;
        const h = img.naturalHeight * scale;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
        ctx.drawImage(img, (720 - w) / 2, (440 - h) / 2, w, h);
        ctx.restore();
      }

      if (showRig) {
        const rig = interpolateRigAtFrame(doc.rigKeyframes, f, makeNeutralPose());
        const sway = doc.physicsSway ? Math.sin(f * 0.22) * 4 : 0;
        renderCharacterToCtx(ctx, rig.joints, activeCharacter, doc.rigMode, rig.expression, rig.viseme, sway, 1, theme);
      }

      if (show2D) {
        const f2d = doc.frames2D.find((fr) => fr.frameIndex === f);
        if (f2d && f2d.strokes.length > 0) {
          const layer = document.createElement('canvas');
          layer.width = 720;
          layer.height = 440;
          const lctx = layer.getContext('2d')!;
          for (const s of f2d.strokes) {
            if (s.points.length === 0) continue;
            lctx.save();
            lctx.globalAlpha = s.tool === 'eraser' ? 1 : s.opacity;
            lctx.globalCompositeOperation = s.tool === 'eraser' ? 'destination-out' : 'source-over';
            lctx.strokeStyle = s.tool === 'eraser' ? 'rgba(0,0,0,1)' : s.color;
            lctx.fillStyle = s.tool === 'eraser' ? 'rgba(0,0,0,1)' : s.color;
            lctx.lineWidth = s.width;
            lctx.lineCap = 'round';
            lctx.lineJoin = 'round';
            if (s.points.length === 1) {
              lctx.beginPath();
              lctx.arc(s.points[0].x, s.points[0].y, Math.max(0.5, s.width / 2), 0, Math.PI * 2);
              lctx.fill();
            } else {
              lctx.beginPath();
              lctx.moveTo(s.points[0].x, s.points[0].y);
              for (let i = 1; i < s.points.length - 1; i++) {
                const mx = (s.points[i].x + s.points[i + 1].x) / 2;
                const my = (s.points[i].y + s.points[i + 1].y) / 2;
                lctx.quadraticCurveTo(s.points[i].x, s.points[i].y, mx, my);
              }
              const last = s.points[s.points.length - 1];
              lctx.lineTo(last.x, last.y);
              lctx.stroke();
            }
            lctx.restore();
          }
          ctx.drawImage(layer, 0, 0);
        }
      }
      ctx.restore();
    };

    const waitUntil = async (targetMs: number) => {
      const delay = targetMs - performance.now();
      if (delay > 0) await new Promise((r) => setTimeout(r, delay));
    };

    try {
      if (exportFormat === 'krita-png') {
        const f = Math.max(0, Math.min(totalFrames - 1, doc.currentFrame));
        drawFrame(f);
        const blob = await new Promise<Blob | null>((resolve) => off.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error('The frame PNG could not be created.');
        downloadBlob(blob, `frame_${String(f).padStart(4, '0')}_for_krita.png`);
        setExportProgress(100);
        setExportStatus(`Frame ${f} exported as PNG for Krita.`);
        onNotify({
          title: 'Frame exported for Krita',
          message: 'Open the PNG in Krita, edit it, export as PNG, then import it back from Assets.',
          kind: 'success',
        });
        return;
      }

      if (exportFormat === 'png-seq') {
        for (let f = 0; f < totalFrames; f++) {
          if (exportCancelRef.current) break;
          drawFrame(f);
          const blob = await new Promise<Blob | null>((resolve) => off.toBlob(resolve, 'image/png'));
          if (!blob) throw new Error(`Frame ${f} PNG could not be created.`);
          downloadBlob(blob, `frame_${String(f).padStart(4, '0')}.png`);
          setExportProgress(Math.round(((f + 1) / totalFrames) * 100));
          setExportStatus(`PNG frame ${f + 1} of ${totalFrames}`);
          await new Promise((r) => setTimeout(r, 30));
        }
        if (exportCancelRef.current) {
          setExportStatus('PNG sequence export cancelled. Frames already downloaded stay downloaded.');
          onNotify({ title: 'Export cancelled', kind: 'info' });
        } else {
          setExportStatus(`All ${totalFrames} PNG frames exported in order.`);
          onNotify({ title: 'PNG sequence exported', message: `${totalFrames} frames @ ${fps} fps`, kind: 'success' });
        }
        return;
      }

      // ---- Video export (MP4 preferred, honest WebM fallback) ----
      if (typeof MediaRecorder === 'undefined') {
        throw new Error('MediaRecorder is not available in this browser. Use PNG Sequence export instead.');
      }
      const mp4Candidates = [
        'video/mp4;codecs=avc1.640028,mp4a.40.2',
        'video/mp4;codecs=avc1,mp4a',
        'video/mp4',
      ];
      const webmCandidates = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ];
      const wanted = exportFormat === 'mp4' ? mp4Candidates : webmCandidates;
      const fallback = exportFormat === 'mp4' ? webmCandidates : mp4Candidates;
      const mime =
        wanted.find((m) => MediaRecorder.isTypeSupported(m)) ||
        fallback.find((m) => MediaRecorder.isTypeSupported(m));
      if (!mime) throw new Error('This browser cannot record MP4 or WebM video. Use PNG Sequence export instead.');
      const ext = mime.includes('mp4') ? 'mp4' : 'webm';
      if (exportFormat === 'mp4' && ext !== 'mp4') {
        onNotify({
          title: 'MP4 recording is not supported in this browser',
          message: 'Exporting WebM instead so the animation is not lost.',
          kind: 'warning',
        });
      }

      // Decode and mix audio tracks that have real audio data.
      const audible = doc.audioTracks.filter((t) => t.dataUrl && !t.muted && t.volume > 0);
      let audioCtx: AudioContext | null = null;
      let audioDest: MediaStreamAudioDestinationNode | null = null;
      const decodedTracks: Array<{ track: AudioTrack; buffer: AudioBuffer }> = [];
      const failedTracks: string[] = [];
      if (audible.length > 0) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          audioCtx = new AudioCtx();
          for (const track of audible) {
            try {
              const res = await fetch(track.dataUrl!);
              if (!res.ok) throw new Error('fetch failed');
              const buf = await audioCtx.decodeAudioData(await res.arrayBuffer());
              decodedTracks.push({ track, buffer: buf });
            } catch {
              failedTracks.push(track.name);
            }
          }
          if (decodedTracks.length > 0) {
            audioDest = audioCtx.createMediaStreamDestination();
          }
        } else {
          failedTracks.push(...audible.map((t) => t.name));
        }
      }
      if (failedTracks.length > 0) {
        onNotify({
          title: 'Some audio could not be included',
          message: `${failedTracks.join(', ')} — re-import the audio file, then export again.`,
          kind: 'warning',
        });
      }

      // Pre-render every frame first. Rendering 3D frames live while the
      // recorder captures can stall the capture pipeline and drop the whole
      // video track on slower/software-GL machines; playing back finished
      // frames keeps capture light and frame order exact.
      const frameBlobs: Blob[] = [];
      for (let f = 0; f < totalFrames; f++) {
        if (exportCancelRef.current) break;
        drawFrame(f);
        const blob = await new Promise<Blob | null>((resolve) => off.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error(`Frame ${f} could not be rendered.`);
        frameBlobs.push(blob);
        setExportProgress(Math.round(((f + 1) / totalFrames) * 50));
        setExportStatus(`Rendering frame ${f + 1} of ${totalFrames}…`);
        if (f % 4 === 3) await new Promise((r) => setTimeout(r, 0));
      }
      if (exportCancelRef.current) {
        if (audioCtx) await audioCtx.close().catch(() => undefined);
        setExportStatus('Video export cancelled. No file was saved.');
        onNotify({ title: 'Export cancelled', kind: 'info' });
        return;
      }

      const canvasStream = off.captureStream(0);
      const videoTrack = canvasStream.getVideoTracks()[0] as MediaStreamTrack & {
        requestFrame?: () => void;
      };
      const stream = new MediaStream([
        videoTrack,
        ...(audioDest ? audioDest.stream.getAudioTracks() : []),
      ]);
      const recorder = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: exportRes === '1080p' ? 16_000_000 : 8_000_000,
        audioBitsPerSecond: 192_000,
      });
      const chunks: BlobPart[] = [];
      let recorderError = '';
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onerror = () => {
        recorderError = 'The browser video recorder reported an error.';
      };
      const finished = new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
      });

      const frameMs = 1000 / fps;
      const startAt = performance.now() + 120;
      recorder.start(250);

      // Schedule audio on the same clock as the first video frame.
      const sources: AudioBufferSourceNode[] = [];
      if (audioCtx && audioDest && decodedTracks.length > 0) {
        await audioCtx.resume();
        const master = audioCtx.createDynamicsCompressor();
        master.connect(audioDest);
        const audioStart = audioCtx.currentTime + Math.max(0, (startAt - performance.now()) / 1000);
        for (const { track, buffer } of decodedTracks) {
          const offsetSec = Math.max(0, track.startFrame / fps);
          const trimStart = Math.max(0, track.trimStartSec || 0);
          const trimEnd = track.trimEndSec > trimStart ? track.trimEndSec : buffer.duration;
          const playDur = Math.min(trimEnd - trimStart, durationSec - offsetSec, buffer.duration - trimStart);
          if (playDur <= 0) continue;
          const src = audioCtx.createBufferSource();
          src.buffer = buffer;
          const gain = audioCtx.createGain();
          gain.gain.value = Math.max(0, Math.min(1, track.volume));
          src.connect(gain);
          gain.connect(master);
          src.start(audioStart + offsetSec, trimStart, playDur);
          sources.push(src);
        }
      }

      const layerNote = [
        showRig ? 'rig' : null,
        show2D ? '2D' : null,
        renderer3d ? '3D/hybrid' : null,
        decodedTracks.length > 0 ? `${decodedTracks.length} audio track${decodedTracks.length > 1 ? 's' : ''}` : null,
      ]
        .filter(Boolean)
        .join(' + ');

      for (let f = 0; f < totalFrames; f++) {
        if (exportCancelRef.current) break;
        const bitmap = await createImageBitmap(frameBlobs[f]);
        await waitUntil(startAt + f * frameMs);
        if (exportCancelRef.current) { bitmap.close(); break; }
        ctx.drawImage(bitmap, 0, 0, outW, outH);
        bitmap.close();
        videoTrack.requestFrame?.();
        setExportProgress(50 + Math.round(((f + 1) / totalFrames) * 50));
        setExportStatus(
          `Recording frame ${f + 1} of ${totalFrames} · ${fps} fps · ${durationSec.toFixed(2)}s · ${ext.toUpperCase()} · ${layerNote || 'background only'}`,
        );
      }

      if (!exportCancelRef.current) {
        // Hold the final frame for its full frame duration.
        await waitUntil(startAt + totalFrames * frameMs);
      }
      for (const src of sources) {
        try { src.stop(); } catch { /* already ended */ }
      }
      if (recorder.state !== 'inactive') recorder.stop();
      await finished;
      if (audioCtx) await audioCtx.close().catch(() => undefined);

      if (exportCancelRef.current) {
        setExportStatus('Video export cancelled. No file was saved.');
        onNotify({ title: 'Export cancelled', kind: 'info' });
        return;
      }
      if (recorderError) throw new Error(recorderError);
      if (chunks.length === 0) throw new Error('The recorder produced no video data. Try PNG Sequence export.');
      const blob = new Blob(chunks, { type: mime });
      downloadBlob(blob, `animation_${exportRes}_${fps}fps.${ext}`);
      setExportProgress(100);
      setExportStatus(
        `Done: ${totalFrames} frames, ${durationSec.toFixed(2)}s at ${fps} fps, ${ext.toUpperCase()}${decodedTracks.length ? ` with ${decodedTracks.length} audio track${decodedTracks.length > 1 ? 's' : ''}` : ', no audio'}.`,
      );
      onNotify({
        title: `Rendered ${ext.toUpperCase()} video`,
        message: `${totalFrames} frames · ${durationSec.toFixed(2)}s @ ${fps} fps${decodedTracks.length ? ' · audio mixed in' : ''}`,
        kind: 'success',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Export failed for an unknown reason.';
      setExportError(message);
      setExportStatus('');
      onNotify({ title: 'Export failed', message, kind: 'error' });
    } finally {
      renderer3d?.dispose();
      setExporting(false);
    }
  };

  const trackRig = doc.tracks.find((t) => t.id === 'rig')!;
  const track2D = doc.tracks.find((t) => t.id === '2d')!;
  const hasInspector = doc.activeMode === 'rig' || doc.activeMode === '2d';
  const mp4Supported =
    typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/mp4');

  const majorBeats = Math.ceil(doc.totalFrames / 6);

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={handleImportAudio}
      />

      {/* Focused Contextual Stage Toolbar */}
      <div className="h-11 px-4 flex items-center justify-between gap-4 border-b cs-panel-alt cs-border shrink-0 overflow-x-auto">
        <div className="flex items-center gap-3 min-w-0 shrink-0">
          <span className="text-xs font-semibold cs-text whitespace-nowrap">
            {MODE_LABELS[doc.activeMode]}
          </span>
          <span className="cs-text-muted text-xs" aria-hidden="true">·</span>
          <span className="hidden xl:inline text-xs cs-text-muted whitespace-nowrap">
            {activeStyle.renderingProfile}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label className="flex items-center gap-1.5 text-xs">
            <span className="cs-text-muted">Style</span>
            <select
              value={doc.styleId}
              onChange={(e) => {
                const st = ANIMATION_STYLES.find((s) => s.id === e.target.value);
                onChange({
                  ...doc,
                  styleId: e.target.value,
                  fps: st ? st.defaultFps : doc.fps,
                });
              }}
              className="h-7 px-2 rounded-md border cs-border cs-surface text-xs cs-text outline-none"
            >
              <optgroup label="2D & Illustration">
                {ANIMATION_STYLES.filter((s) => s.category === '2d').map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </optgroup>
              <optgroup label="3D Animation">
                {ANIMATION_STYLES.filter((s) => s.category === '3d').map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </optgroup>
              <optgroup label="Motion & Graphic">
                {ANIMATION_STYLES.filter((s) => s.category === 'motion').map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </optgroup>
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-xs">
            <span className="cs-text-muted">Genre</span>
            <select
              value={doc.genreId}
              onChange={(e) => onChange({ ...doc, genreId: e.target.value })}
              className="h-7 px-2 rounded-md border cs-border cs-surface text-xs cs-text outline-none"
            >
              {ANIMATION_GENRES.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </label>

          <div className="w-px h-4 bg-[var(--cs-border)] mx-0.5" />

          {hasInspector && (
            <button
              onClick={() => setInspectorOpen((o) => !o)}
              title={inspectorOpen ? 'Collapse Properties Panel' : 'Expand Properties Panel'}
              className="h-7 w-7 rounded-md border cs-border cs-surface cs-text-muted hover:text-[var(--cs-text)] flex items-center justify-center cursor-pointer cs-control"
            >
              {inspectorOpen ? (
                <PanelRightClose className="w-3.5 h-3.5" />
              ) : (
                <PanelRightOpen className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          <button
            onClick={() => setShowExport(true)}
            className="h-7 px-3 rounded-md cs-accent-bg text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer cs-control"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Render</span>
          </button>
        </div>
      </div>

      {/* Main Production Viewport Area */}
      <div className="flex-1 flex min-h-0 overflow-hidden p-3 gap-3 cs-canvas-bg">
        {hasInspector && (
          <>
            {/* Central Canvas Stage */}
            <div className="flex-1 flex flex-col min-w-0 min-h-0 items-center justify-center relative">
              <div className="w-full h-full flex items-center justify-center min-h-0">
                <RigCanvas
                  mode={doc.activeMode as '2d' | 'rig'}
                  theme={theme}
                  character={activeCharacter}
                  rigMode={doc.rigMode}
                  ikEnabled={doc.ikEnabled}
                  physicsSway={doc.physicsSway}
                  joints={activeJoints}
                  expression={activeExpr}
                  viseme={activeViseme}
                  currentFrame={doc.currentFrame}
                  onionSkin={doc.onionSkin}
                  onionBefore={doc.onionFramesBefore}
                  onionAfter={doc.onionFramesAfter}
                  frames2D={doc.frames2D}
                  cameraTransform={cameraTransform}
                  brushTool={doc.activeBrushTool}
                  brushColor={doc.activeBrushColor}
                  brushSize={doc.activeBrushSize}
                  showRigHandles={showRigHandles}
                  show2DLayer={track2D.visible}
                  showRigLayer={trackRig.visible}
                  stageLayers={doc.stageLayers}
                  canvasRefOut={stageCanvasRef}
                  onUpdateJoints={(next) => setManualJoints(next)}
                  onAddStroke={handleAddStroke}
                />
              </div>

              {/* Quiet Contextual Stage Label */}
              <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-md border cs-border cs-surface text-[11px] cs-text-secondary pointer-events-none flex items-center gap-2 cs-shadow-panel">
                <span className="font-medium cs-text">{activeCharacter.name}</span>
                <span className="cs-text-muted" aria-hidden="true">·</span>
                <span>{activeStyle.name}</span>
                <span className="cs-text-muted" aria-hidden="true">·</span>
                <span>{activeGenre.name}</span>
              </div>
            </div>

            {/* Collapsible Right Properties Inspector */}
            {inspectorOpen && (
              <aside className="w-68 shrink-0 rounded-lg border cs-border cs-panel flex flex-col min-h-0 cs-shadow-panel overflow-hidden">
                <div className="h-9 px-3.5 border-b cs-border-subtle flex items-center justify-between shrink-0">
                  <span className="text-xs font-semibold">
                    {doc.activeMode === 'rig' ? 'Rig & Pose Properties' : '2D Drawing Tools'}
                  </span>
                  <button
                    onClick={onOpenAssetLibrary}
                    title="Open Shared Asset Library"
                    className="text-[11px] cs-accent-text hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Library className="w-3 h-3" />
                    <span>Assets</span>
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
                  {doc.activeMode === 'rig' ? (
                    <>
                      <div className="space-y-2">
                        <label className="text-[11px] font-medium cs-text-muted block">
                          Active Character
                        </label>
                        <select
                          value={activeCharacter.id}
                          onChange={(e) => onChange({ ...doc, activeCharacterId: e.target.value })}
                          className="w-full h-8 px-2.5 rounded-md border cs-border cs-surface text-xs"
                        >
                          {characters.map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                        <div className="grid grid-cols-2 gap-1 p-1 rounded-md cs-panel-alt border cs-border">
                          <button
                            onClick={() => onChange({ ...doc, rigMode: 'puppet' })}
                            className={`h-7 rounded text-xs font-medium cursor-pointer cs-control ${
                              doc.rigMode === 'puppet'
                                ? 'cs-surface cs-text border cs-border cs-shadow-panel'
                                : 'cs-text-muted hover:text-[var(--cs-text)]'
                            }`}
                          >
                            Puppet
                          </button>
                          <button
                            onClick={() => onChange({ ...doc, rigMode: 'stickman' })}
                            className={`h-7 rounded text-xs font-medium cursor-pointer cs-control ${
                              doc.rigMode === 'stickman'
                                ? 'cs-surface cs-text border cs-border cs-shadow-panel'
                                : 'cs-text-muted hover:text-[var(--cs-text)]'
                            }`}
                          >
                            Stickman
                          </button>
                        </div>
                      </div>

                      <div className="pt-3 border-t cs-border-subtle space-y-2.5 text-xs">
                        <div className="text-[11px] font-medium cs-text-muted">Rigging Options</div>
                        <label className="flex items-center justify-between cursor-pointer">
                          <span>2-Bone IK Solver</span>
                          <input
                            type="checkbox"
                            checked={doc.ikEnabled}
                            onChange={(e) => onChange({ ...doc, ikEnabled: e.target.checked })}
                          />
                        </label>
                        <label className="flex items-center justify-between cursor-pointer">
                          <span>Physics Sway</span>
                          <input
                            type="checkbox"
                            checked={doc.physicsSway}
                            onChange={(e) => onChange({ ...doc, physicsSway: e.target.checked })}
                          />
                        </label>
                        <label className="flex items-center justify-between cursor-pointer">
                          <span>Show Bone Handles</span>
                          <input
                            type="checkbox"
                            checked={showRigHandles}
                            onChange={(e) => setShowRigHandles(e.target.checked)}
                          />
                        </label>
                      </div>

                      <div className="pt-3 border-t cs-border-subtle space-y-2">
                        <div className="text-[11px] font-medium cs-text-muted">
                          Expression & Lip-Sync Viseme
                        </div>
                        <select
                          value={activeExpr}
                          onChange={(e) => {
                            setManualJoints(activeJoints);
                            setManualExpr(e.target.value as ExpressionId);
                          }}
                          className="w-full h-8 px-2.5 rounded-md border cs-border cs-surface text-xs capitalize"
                        >
                          {EXPRESSIONS.map((ex) => (
                            <option key={ex} value={ex}>Expression: {ex}</option>
                          ))}
                        </select>
                        <div className="grid grid-cols-3 gap-1.5">
                          {VISEMES.map((v) => (
                            <button
                              key={v}
                              onClick={() => {
                                setManualJoints(activeJoints);
                                setManualViseme(v);
                              }}
                              className={`h-7 rounded-md border text-[11px] font-mono cursor-pointer cs-control ${
                                activeViseme === v
                                  ? 'cs-accent-soft cs-accent-text border-[var(--cs-accent)] font-semibold'
                                  : 'cs-surface cs-border cs-text-muted hover:text-[var(--cs-text)]'
                              }`}
                            >
                              {v}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="pt-3 border-t cs-border-subtle space-y-2">
                        <div className="text-[11px] font-medium cs-text-muted">Reusable Poses</div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {BUILTIN_POSES.map((pose) => (
                            <button
                              key={pose.id}
                              onClick={() => {
                                setManualJoints(pose.joints);
                                setManualExpr(pose.expression);
                                setManualViseme(pose.viseme);
                              }}
                              className="h-7 px-2 rounded-md border cs-border cs-surface hover:border-[var(--cs-accent)] text-[11px] truncate cursor-pointer cs-control"
                            >
                              {pose.name}
                            </button>
                          ))}
                        </div>
                      </div>

                      <button
                        onClick={() => recordRigKeyframe()}
                        className="w-full h-8 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer cs-control"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Keyframe Pose (F{doc.currentFrame})</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="space-y-2.5">
                        <div className="text-[11px] font-medium cs-text-muted">Active Tool</div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {[
                            { id: 'brush' as const, label: 'Brush', icon: <Pencil className="w-3.5 h-3.5" /> },
                            { id: 'ink' as const, label: 'Ink', icon: <Pencil className="w-3.5 h-3.5" /> },
                            { id: 'eraser' as const, label: 'Erase', icon: <Eraser className="w-3.5 h-3.5" /> },
                          ].map((t) => (
                            <button
                              key={t.id}
                              onClick={() => onChange({ ...doc, activeBrushTool: t.id })}
                              className={`h-8 rounded-md border text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer cs-control ${
                                doc.activeBrushTool === t.id
                                  ? 'cs-accent-bg text-white border-transparent'
                                  : 'cs-surface cs-border cs-text-muted hover:text-[var(--cs-text)]'
                              }`}
                            >
                              {t.icon}
                              <span>{t.label}</span>
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <input
                            type="color"
                            value={doc.activeBrushColor}
                            onChange={(e) => onChange({ ...doc, activeBrushColor: e.target.value })}
                            className="w-7 h-7 rounded border cs-border p-0 cursor-pointer bg-transparent"
                          />
                          <span className="text-xs cs-text-muted">Size</span>
                          <input
                            type="range"
                            min={1}
                            max={28}
                            value={doc.activeBrushSize}
                            onChange={(e) =>
                              onChange({ ...doc, activeBrushSize: Number(e.target.value) })
                            }
                            className="flex-1 cs-range"
                          />
                          <span className="font-mono text-[11px] w-5 text-right">
                            {doc.activeBrushSize}
                          </span>
                        </div>
                      </div>

                      <div className="pt-3 border-t cs-border-subtle space-y-2 text-xs">
                        <label className="flex items-center justify-between cursor-pointer font-medium">
                          <span>Onion Skinning</span>
                          <input
                            type="checkbox"
                            checked={doc.onionSkin}
                            onChange={(e) => onChange({ ...doc, onionSkin: e.target.checked })}
                          />
                        </label>
                        <p className="text-[11px] cs-text-muted leading-relaxed">
                          Displays previous frames tinted red and upcoming frames tinted blue for spacing checks.
                        </p>
                      </div>

                      <button
                        onClick={handleClearCurrent2DFrame}
                        className="w-full h-8 rounded-md border border-red-500/35 text-red-600 dark:text-red-400 text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-red-500/10 cursor-pointer cs-control"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Clear Frame {doc.currentFrame} Strokes</span>
                      </button>
                    </>
                  )}

                  {/* Camera Framing Control */}
                  <div className="pt-3 border-t cs-border-subtle space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium cs-text-muted">Camera Keyframe</span>
                      <button
                        onClick={() => {
                          const others = doc.cameraKeyframes.filter((c) => c.frame !== doc.currentFrame);
                          onChange({
                            ...doc,
                            cameraKeyframes: [
                              ...others,
                              {
                                frame: doc.currentFrame,
                                x: cameraTransform.x,
                                y: cameraTransform.y,
                                zoom: cameraTransform.zoom,
                                easing: 'ease-in-out' as const,
                              },
                            ].sort((a, b) => a.frame - b.frame),
                          });
                          onNotify({
                            title: `Keyframed camera at frame ${doc.currentFrame}`,
                            kind: 'info',
                          });
                        }}
                        className="text-[11px] cs-accent-text hover:underline font-medium cursor-pointer"
                      >
                        + Key Cam
                      </button>
                    </div>
                    <div className="px-2.5 py-1.5 rounded-md cs-panel-alt border cs-border-subtle text-[11px] font-mono cs-text-secondary">
                      X {Math.round(cameraTransform.x)} · Y {Math.round(cameraTransform.y)} · Zoom{' '}
                      {cameraTransform.zoom.toFixed(2)}×
                    </div>
                    {([
                      ['Pan X', 'x', -360, 360, 1],
                      ['Pan Y', 'y', -220, 220, 1],
                      ['Zoom', 'zoom', 0.4, 3, 0.01],
                    ] as const).map(([label, key, min, max, step]) => (
                      <label key={key} className="flex items-center gap-2 text-[11px] cs-text-muted">
                        <span className="w-10 shrink-0">{label}</span>
                        <input
                          type="range"
                          aria-label={`Camera ${label}`}
                          min={min}
                          max={max}
                          step={step}
                          value={cameraTransform[key]}
                          onChange={(e) =>
                            setManualCamera({ ...cameraTransform, [key]: Number(e.target.value) })
                          }
                          className="flex-1"
                        />
                      </label>
                    ))}
                    <p className="text-[10px] cs-text-muted">Adjust, then + Key Cam to record at this frame.</p>
                  </div>
                  {(doc.stageLayers || []).length > 0 && (
                    <div className="pt-3 border-t cs-border-subtle space-y-1.5">
                      <span className="text-[11px] font-medium cs-text-muted">Stage Layers</span>
                      {(doc.stageLayers || []).map((layer) => (
                        <div key={layer.id} className="flex items-center gap-2 text-[11px]">
                          <input
                            type="checkbox"
                            aria-label={`Show layer ${layer.name}`}
                            checked={layer.visible}
                            onChange={(e) =>
                              onChange({
                                ...doc,
                                stageLayers: (doc.stageLayers || []).map((l) =>
                                  l.id === layer.id ? { ...l, visible: e.target.checked } : l
                                ),
                              })
                            }
                          />
                          <span className="flex-1 truncate cs-text-secondary">{layer.name}</span>
                          <span className="cs-text-muted">F{layer.startFrame}–{layer.endFrame}</span>
                          <button
                            aria-label={`Remove layer ${layer.name}`}
                            onClick={() =>
                              onChange({
                                ...doc,
                                stageLayers: (doc.stageLayers || []).filter((l) => l.id !== layer.id),
                              })
                            }
                            className="text-red-500 hover:underline cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </aside>
            )}
          </>
        )}

        {doc.activeMode === '3d' && (
          <div className="flex-1 min-w-0 min-h-0">
            <Suspense fallback={<div className="w-full h-full flex items-center justify-center text-xs cs-text-muted">Loading 3D stage…</div>}>
            <Viewport3D
              objects={doc.scene3DObjects}
              keyframes={doc.transform3DKeyframes}
              currentFrame={doc.currentFrame}
              characters={characters}
              hybrid2DEnabled={doc.hybrid2DEnabled}
              lightingPreset={doc.lightingPreset}
              theme={theme}
              onChangeLighting={(lightingPreset) => onChange({ ...doc, lightingPreset })}
              onToggleHybrid={() => onChange({ ...doc, hybrid2DEnabled: !doc.hybrid2DEnabled })}
              onUpdateObjectTransform={(oid, position, rotation, scale) => {
                onChange({
                  ...doc,
                  scene3DObjects: doc.scene3DObjects.map((o) =>
                    o.id === oid ? { ...o, position, rotation, scale } : o
                  ),
                });
              }}
              onRecordKeyframe={(objectId, position, rotation, scale) => {
                const others = doc.transform3DKeyframes.filter(
                  (k) => !(k.objectId === objectId && k.frame === doc.currentFrame)
                );
                onChange({
                  ...doc,
                  transform3DKeyframes: [
                    ...others,
                    {
                      frame: doc.currentFrame,
                      objectId,
                      position,
                      rotation,
                      scale,
                      easing: 'ease-in-out' as const,
                    },
                  ].sort((a, b) => a.frame - b.frame),
                });
                onNotify({ title: `Keyframed 3D transform at F${doc.currentFrame}`, kind: 'success' });
              }}
            />
            </Suspense>
          </div>
        )}

        {doc.activeMode === 'storyboard' && (
          <div className="flex-1 overflow-y-auto rounded-lg border cs-border cs-panel p-5 space-y-5 cs-shadow-panel">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h3 className="font-display text-sm font-semibold">Storyboard & Scene Sequence</h3>
                <p className="text-xs cs-text-muted mt-0.5">
                  Style and genre stay decoupled · Suggested framing for {activeGenre.name}:{' '}
                  {activeGenre.suggestedFraming} ({activeGenre.pacingHint})
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] cs-text-muted">
                  {doc.storyboardScenes.length} shots · {totalShotFrames(doc.storyboardScenes)}f total · timeline {doc.totalFrames}f
                </span>
                <button
                  onClick={() => {
                    const total = totalShotFrames(doc.storyboardScenes);
                    if (total > 0) onChange({ ...doc, totalFrames: clampTotalFrames(total) });
                  }}
                  className="h-8 px-3 rounded-md border cs-border cs-surface text-xs font-medium cursor-pointer cs-control"
                >
                  Fit timeline to shots
                </button>
              <button
                onClick={() => {
                  const sc: StoryboardScene = {
                    id: uid('sc'),
                    order: doc.storyboardScenes.length + 1,
                    title: `Scene ${doc.storyboardScenes.length + 1}`,
                    description: 'Describe camera motion and character beat.',
                    dialogue: '',
                    styleId: doc.styleId,
                    genreId: doc.genreId,
                    framing: activeGenre.suggestedFraming as StoryboardScene['framing'],
                    durationFrames: 48,
                    transition: 'Cut',
                    characterId: activeCharacter.id,
                    backgroundColor: '#253147',
                    backgroundLabel: 'Studio Stage',
                    propNotes: '',
                  };
                  onChange({ ...doc, storyboardScenes: [...doc.storyboardScenes, sc] });
                }}
                className="h-8 px-3 rounded-md cs-accent-bg text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer cs-control"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Shot</span>
              </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {doc.storyboardScenes.map((sc, idx) => {
                const range = shotRanges(doc.storyboardScenes)[idx];
                const isActiveShot = doc.currentFrame >= range.start && doc.currentFrame <= range.end;
                const st = ANIMATION_STYLES.find((s) => s.id === sc.styleId);
                const ch = characters.find((c) => c.id === sc.characterId);
                return (
                  <div
                    key={sc.id}
                    className={`rounded-lg border cs-surface overflow-hidden flex flex-col cs-shadow-panel ${isActiveShot ? 'border-[var(--cs-accent)] ring-1 ring-[var(--cs-accent)]' : 'cs-border'}`}
                  >
                    <div
                      className="h-28 p-3.5 flex flex-col justify-between border-b cs-border-subtle"
                      style={{
                        background: `linear-gradient(135deg, ${sc.backgroundColor}, #11151E)`,
                      }}
                    >
                      <div className="flex items-center justify-between text-[11px] text-white/85 font-mono">
                        <span>
                          Shot {String(idx + 1).padStart(2, '0')} · {sc.framing}
                        </span>
                        <span>F{range.start}–{range.end} · {sc.durationFrames}f</span>
                      </div>
                      <div className="text-[11px] text-white/80 flex items-center justify-between">
                        <span>{st?.name || sc.styleId}</span>
                        <span>{ch?.name || 'Unassigned'}</span>
                      </div>
                    </div>
                    <div className="p-3.5 space-y-2.5 flex-1 flex flex-col">
                      <input
                        value={sc.title}
                        onChange={(e) =>
                          onChange({
                            ...doc,
                            storyboardScenes: doc.storyboardScenes.map((s) =>
                              s.id === sc.id ? { ...s, title: e.target.value } : s
                            ),
                          })
                        }
                        className="text-xs font-semibold bg-transparent outline-none border-b border-transparent focus:border-[var(--cs-accent)] pb-0.5"
                      />
                      <textarea
                        value={sc.description}
                        onChange={(e) =>
                          onChange({
                            ...doc,
                            storyboardScenes: doc.storyboardScenes.map((s) =>
                              s.id === sc.id ? { ...s, description: e.target.value } : s
                            ),
                          })
                        }
                        rows={2}
                        className="w-full text-[11px] cs-text-secondary bg-transparent border cs-border-subtle rounded-md p-2 resize-none"
                      />
                      <input
                        value={sc.dialogue}
                        placeholder="Dialogue or voiceover note..."
                        onChange={(e) =>
                          onChange({
                            ...doc,
                            storyboardScenes: doc.storyboardScenes.map((s) =>
                              s.id === sc.id ? { ...s, dialogue: e.target.value } : s
                            ),
                          })
                        }
                        className="w-full h-7 px-2.5 rounded-md border cs-border cs-panel-alt text-[11px] font-mono"
                      />
                      <div className="flex items-center justify-between gap-2 pt-1 mt-auto">
                        <label className="flex items-center gap-1 text-[11px] cs-text-muted">
                          <input
                            type="number"
                            aria-label={`Shot ${idx + 1} duration in frames`}
                            min={1}
                            max={3600}
                            value={sc.durationFrames}
                            onChange={(e) =>
                              onChange({
                                ...doc,
                                storyboardScenes: doc.storyboardScenes.map((s) =>
                                  s.id === sc.id
                                    ? { ...s, durationFrames: Math.max(1, Math.min(3600, Math.round(Number(e.target.value)) || 1)) }
                                    : s
                                ),
                              })
                            }
                            className="w-14 h-6 px-1.5 rounded border cs-border cs-panel-alt text-[11px]"
                          />
                          frames · {sc.transition}
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() =>
                              onChange({
                                ...doc,
                                currentFrame: range.start,
                                totalFrames: Math.max(doc.totalFrames, range.end + 1),
                                activeMode:
                                  st?.defaultEngine === '3d'
                                    ? '3d'
                                    : st?.defaultEngine === '2d'
                                    ? '2d'
                                    : 'rig',
                                styleId: sc.styleId,
                                genreId: sc.genreId,
                                activeCharacterId: sc.characterId || doc.activeCharacterId,
                              })
                            }
                            className="text-[11px] px-2.5 py-1 rounded-md cs-accent-soft cs-accent-text font-medium cursor-pointer cs-control"
                          >
                            Open Shot
                          </button>
                          <button
                            onClick={() =>
                              onChange({
                                ...doc,
                                storyboardScenes: doc.storyboardScenes.filter((s) => s.id !== sc.id),
                              })
                            }
                            title="Delete Shot"
                            className="p-1 text-red-500 hover:bg-red-500/10 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {doc.activeMode === 'characters' && (
          <div className="flex-1 min-w-0 min-h-0">
            <CharacterLibraryPanel
              characters={characters}
              activeCharacterId={doc.activeCharacterId}
              onSelectCharacter={(id) => onChange({ ...doc, activeCharacterId: id })}
              onUpdateCharacters={onUpdateCharacters}
              onApplyPose={(pose: RigPose) => {
                setManualJoints(pose.joints);
                setManualExpr(pose.expression);
                setManualViseme(pose.viseme);
              }}
              onApplyExpression={(expr) => {
                setManualJoints(activeJoints);
                setManualExpr(expr);
              }}
              onNotify={onNotify}
            />
          </div>
        )}
      </div>

      {/* Professional Production Timeline & Audio Dock */}
      <section
        aria-label="Timeline"
        className="h-56 border-t cs-panel cs-border flex flex-col shrink-0 select-none"
      >
        {/* Transport Controls */}
        <div className="h-10 px-4 border-b cs-border-subtle cs-panel-alt flex items-center justify-between gap-3 shrink-0 overflow-x-auto">
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="hidden md:inline text-[11px] font-semibold cs-text-muted uppercase tracking-wider mr-1.5 whitespace-nowrap">
              Timeline
            </span>
            <button
              onClick={() => {
                setPlaying(false);
                onChange({ ...doc, currentFrame: 0 });
              }}
              title="Jump to Start"
              aria-label="Jump to Start"
              className="h-7 w-7 rounded-md border cs-border cs-surface flex items-center justify-center cs-text-secondary hover:text-[var(--cs-text)] hover:border-[var(--cs-accent)] cursor-pointer cs-control shrink-0"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={togglePlayback}
              title={playing ? 'Pause Playback (Space)' : 'Play Timeline (Space)'}
              aria-label={playing ? 'Pause Playback' : 'Play Timeline'}
              className="h-7 px-3 rounded-md cs-accent-bg text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer cs-control whitespace-nowrap shrink-0"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{playing ? 'Pause' : 'Play'}</span>
            </button>
            <button
              onClick={() => {
                setPlaying(false);
                onChange({ ...doc, currentFrame: Math.min(doc.totalFrames - 1, doc.currentFrame + 1) });
              }}
              title="Step Forward"
              aria-label="Step Forward"
              className="h-7 w-7 rounded-md border cs-border cs-surface flex items-center justify-center cs-text-secondary hover:text-[var(--cs-text)] hover:border-[var(--cs-accent)] cursor-pointer cs-control shrink-0"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onChange({ ...doc, loop: !doc.loop })}
              title={doc.loop ? 'Loop Playback Enabled' : 'Loop Playback Disabled'}
              aria-label="Toggle Loop Playback"
              className={`h-7 w-7 rounded-md border flex items-center justify-center cursor-pointer cs-control shrink-0 ${
                doc.loop
                  ? 'cs-accent-soft border-[var(--cs-accent-border)] cs-accent-text'
                  : 'cs-border cs-surface cs-text-muted hover:text-[var(--cs-text)]'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
            </button>

            <div className="w-px h-4 bg-[var(--cs-border)] mx-1.5 shrink-0" />

            <button
              onClick={onUndo}
              disabled={!canUndo}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="h-7 w-7 rounded-md border cs-border cs-surface flex items-center justify-center cs-text-secondary hover:border-[var(--cs-accent)] cursor-pointer cs-control shrink-0 disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={onRedo}
              disabled={!canRedo}
              title="Redo (Ctrl+Shift+Z)"
              aria-label="Redo"
              className="h-7 w-7 rounded-md border cs-border cs-surface flex items-center justify-center cs-text-secondary hover:border-[var(--cs-accent)] cursor-pointer cs-control shrink-0 disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>

            <div className="font-mono text-xs tabular-nums flex items-center gap-2 whitespace-nowrap shrink-0">
              <span className="font-semibold cs-text">{formatTimecode(doc.currentFrame, doc.fps)}</span>
              <span className="cs-text-muted">
                F{String(doc.currentFrame).padStart(2, '0')} / {doc.totalFrames}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <label className="flex items-center gap-1.5 text-xs whitespace-nowrap">
              <span className="cs-text-muted">FPS</span>
              <select
                value={doc.fps}
                onChange={(e) => onChange({ ...doc, fps: Number(e.target.value) })}
                className="h-7 px-2 rounded-md border cs-border cs-surface font-mono text-xs outline-none"
              >
                {[8, 12, 16, 24, 30, 60].map((fps) => (
                  <option key={fps} value={fps}>{fps}</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-xs whitespace-nowrap" title="Timeline duration in frames. Keyframes beyond the end are kept and reappear if you extend it again.">
              <span className="cs-text-muted">Frames</span>
              <input
                type="number"
                min={1}
                max={3600}
                value={doc.totalFrames}
                onChange={(e) => {
                  const totalFrames = clampTotalFrames(Number(e.target.value));
                  onChange({
                    ...doc,
                    totalFrames,
                    currentFrame: Math.min(doc.currentFrame, totalFrames - 1),
                  });
                }}
                className="h-7 w-16 px-2 rounded-md border cs-border cs-surface font-mono text-xs outline-none"
                aria-label="Timeline duration in frames"
              />
              <span className="cs-text-muted font-mono">
                {(doc.totalFrames / Math.max(1, doc.fps)).toFixed(2)}s
              </span>
            </label>
            {selectedKeys.size > 0 && (
              <span className="flex items-center gap-1 text-xs whitespace-nowrap">
                <span className="cs-text-muted">{selectedKeys.size} key{selectedKeys.size > 1 ? 's' : ''}</span>
                <button onClick={copySelectedKeys} title="Copy selected keyframes (Ctrl+C)" className="h-7 px-2 rounded-md border cs-border cs-surface font-medium cursor-pointer cs-control">Copy</button>
                <button onClick={deleteSelectedKeys} title="Delete selected keyframes (Delete)" className="h-7 px-2 rounded-md border cs-border cs-surface font-medium cursor-pointer cs-control">Delete</button>
              </span>
            )}
            {hasKeyClipboard && (
              <button onClick={pasteKeys} title="Paste keyframes at playhead (Ctrl+V)" className="h-7 px-2 rounded-md border cs-border cs-surface text-xs font-medium cursor-pointer cs-control whitespace-nowrap">
                Paste at F{doc.currentFrame}
              </button>
            )}
            <label className="flex items-center gap-1.5 text-xs whitespace-nowrap">
              <span className="cs-text-muted">Zoom</span>
              <input
                type="range"
                min={8}
                max={26}
                value={timelineZoom}
                onChange={(e) => setTimelineZoom(Number(e.target.value))}
                className="w-20 cs-range"
              />
            </label>
            <button
              onClick={() => audioInputRef.current?.click()}
              className="h-7 px-2.5 rounded-md border cs-border cs-surface text-xs font-medium flex items-center gap-1.5 hover:border-[var(--cs-accent)] cursor-pointer cs-control whitespace-nowrap"
            >
              <Music className="w-3.5 h-3.5 cs-text-muted" />
              <span>Import Audio</span>
            </button>
          </div>
        </div>

        {/* Track Headers + Frame Lanes */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Left Track Headers */}
          <div className="w-52 shrink-0 border-r cs-border cs-panel overflow-y-auto">
            <div className="h-6 px-3 border-b cs-border-subtle cs-panel-alt flex items-center text-[11px] font-medium cs-text-muted">
              Tracks
            </div>
            {doc.tracks.map((tr) => (
              <div
                key={tr.id}
                className={`h-8 px-3 border-b cs-border-subtle flex items-center justify-between text-xs cs-hover ${
                  !tr.visible ? 'opacity-50' : ''
                }`}
              >
                <span className="truncate font-medium cs-text-secondary">{tr.name}</span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() =>
                      onChange({
                        ...doc,
                        tracks: doc.tracks.map((t) =>
                          t.id === tr.id ? { ...t, visible: !t.visible } : t
                        ),
                      })
                    }
                    title={tr.visible ? 'Hide Track' : 'Show Track'}
                    className="p-1 rounded cs-text-muted hover:text-[var(--cs-text)] cursor-pointer"
                  >
                    {tr.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                  </button>
                  <button
                    onClick={() =>
                      onChange({
                        ...doc,
                        tracks: doc.tracks.map((t) =>
                          t.id === tr.id ? { ...t, locked: !t.locked } : t
                        ),
                      })
                    }
                    title={tr.locked ? 'Unlock Track' : 'Lock Track'}
                    className="p-1 rounded cs-text-muted hover:text-[var(--cs-text)] cursor-pointer"
                  >
                    {tr.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  </button>
                </div>
              </div>
            ))}
            {doc.audioTracks.map((aud) => (
              <div
                key={aud.id}
                className={`h-10 px-3 border-b cs-border-subtle flex items-center justify-between gap-2 text-[11px] cs-hover ${
                  aud.muted ? 'opacity-55' : ''
                }`}
              >
                <span className="truncate flex-1 cs-text-secondary" title={aud.name}>
                  {aud.name}
                </span>
                <button
                  onClick={() =>
                    onChange({
                      ...doc,
                      audioTracks: doc.audioTracks.map((a) =>
                        a.id === aud.id ? { ...a, muted: !a.muted } : a
                      ),
                    })
                  }
                  title={aud.muted ? 'Unmute Track' : 'Mute Track'}
                  className="p-1 rounded cs-text-muted hover:text-[var(--cs-text)] cursor-pointer"
                >
                  {aud.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.1}
                  value={aud.volume}
                  onChange={(e) =>
                    onChange({
                      ...doc,
                      audioTracks: doc.audioTracks.map((a) =>
                        a.id === aud.id ? { ...a, volume: Number(e.target.value) } : a
                      ),
                    })
                  }
                  className="w-10 cs-range"
                  aria-label={`${aud.name} volume`}
                />
              </div>
            ))}
          </div>

          {/* Right Scrollable Frame Grid */}
          <div className="flex-1 overflow-x-auto overflow-y-auto relative cs-surface">
            <div style={{ width: doc.totalFrames * timelineZoom + 80 }} className="relative min-h-full">
              {/* Subtle vertical timing beat grid lines */}
              <div className="absolute inset-0 pointer-events-none">
                {Array.from({ length: majorBeats }, (_, i) => {
                  const f = i * 6;
                  const isMajor = f % 12 === 0;
                  return (
                    <div
                      key={f}
                      className="absolute top-6 bottom-0 w-px"
                      style={{
                        left: f * timelineZoom + timelineZoom / 2,
                        backgroundColor: isMajor
                          ? theme === 'light'
                            ? 'rgba(24,28,36,0.09)'
                            : 'rgba(148,163,184,0.14)'
                          : theme === 'light'
                          ? 'rgba(24,28,36,0.045)'
                          : 'rgba(148,163,184,0.06)',
                      }}
                    />
                  );
                })}
              </div>

              {/* Scrub Ruler */}
              <div
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const f = Math.max(
                    0,
                    Math.min(doc.totalFrames - 1, Math.floor((e.clientX - rect.left) / timelineZoom))
                  );
                  setPlaying(false);
                  onChange({ ...doc, currentFrame: f });
                }}
                className="h-6 border-b cs-border-subtle sticky top-0 z-10 cs-panel-alt cursor-pointer flex items-end"
              >
                {Array.from({ length: majorBeats }, (_, i) => {
                  const f = i * 6;
                  return (
                    <span
                      key={f}
                      className="absolute bottom-0.5 text-[10px] font-mono cs-text-muted border-l cs-border pl-1"
                      style={{ left: f * timelineZoom + timelineZoom / 2 }}
                    >
                      {f}
                    </span>
                  );
                })}
              </div>

              {/* Character Rig Lane */}
              <div className="h-8 border-b cs-border-subtle relative">
                {doc.rigKeyframes.map((k) => {
                  const selected = selectedKeys.has(keyId('rig', k.frame));
                  return (
                    <button
                      key={k.frame}
                      title={`Rig Keyframe F${k.frame} (${k.expression}) — drag to move, Shift-click to multi-select`}
                      onPointerDown={(e) => onKeyframePointerDown(e, 'rig', k.frame)}
                      className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rotate-45 bg-blue-600 border shadow-xs cursor-grab active:cursor-grabbing hover:scale-125 transition-transform ${selected ? 'border-red-500 ring-2 ring-red-500/60 scale-125' : 'border-white'}`}
                      style={{ left: (k.frame + (selected ? dragDelta : 0)) * timelineZoom + timelineZoom / 2 }}
                    />
                  );
                })}
              </div>

              {/* 2D Drawing Lane */}
              <div className="h-8 border-b cs-border-subtle relative">
                {doc.frames2D.map((f) => (
                  <button
                    key={f.frameIndex}
                    title={`2D Drawing F${f.frameIndex} (${f.strokes.length} strokes)`}
                    onClick={() => onChange({ ...doc, currentFrame: f.frameIndex })}
                    className="absolute top-1.5 h-5 px-1.5 rounded-sm bg-emerald-600 text-[10px] font-mono text-white cursor-pointer hover:bg-emerald-500"
                    style={{ left: f.frameIndex * timelineZoom + 2 }}
                  >
                    {f.strokes.length}
                  </button>
                ))}
              </div>

              {/* 3D Transform Lane */}
              <div className="h-8 border-b cs-border-subtle relative">
                {doc.transform3DKeyframes.map((k, idx) => {
                  const selected = selectedKeys.has(keyId('3d', k.frame, k.objectId));
                  return (
                    <button
                      key={`${k.objectId}-${k.frame}-${idx}`}
                      title={`3D Keyframe F${k.frame} — drag to move, Shift-click to multi-select`}
                      onPointerDown={(e) => onKeyframePointerDown(e, '3d', k.frame, k.objectId)}
                      className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rotate-45 bg-amber-500 border shadow-xs cursor-grab active:cursor-grabbing hover:scale-125 transition-transform ${selected ? 'border-red-500 ring-2 ring-red-500/60 scale-125' : 'border-white'}`}
                      style={{ left: (k.frame + (selected ? dragDelta : 0)) * timelineZoom + timelineZoom / 2 }}
                    />
                  );
                })}
              </div>

              {/* Camera Lane */}
              <div className="h-8 border-b cs-border-subtle relative">
                {doc.cameraKeyframes.map((k) => {
                  const selected = selectedKeys.has(keyId('camera', k.frame));
                  return (
                    <button
                      key={k.frame}
                      title={`Camera F${k.frame} (${k.zoom.toFixed(2)}×) — drag to move, Shift-click to multi-select`}
                      onPointerDown={(e) => onKeyframePointerDown(e, 'camera', k.frame)}
                      className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-indigo-500 border shadow-xs cursor-grab active:cursor-grabbing hover:scale-125 transition-transform ${selected ? 'border-red-500 ring-2 ring-red-500/60 scale-125' : 'border-white'}`}
                      style={{ left: (k.frame + (selected ? dragDelta : 0)) * timelineZoom + timelineZoom / 2 }}
                    />
                  );
                })}
              </div>

              {/* Audio Waveform Tracks */}
              {doc.audioTracks.map((aud) => {
                const widthPx = Math.max(80, Math.round(aud.durationSec * doc.fps * timelineZoom));
                return (
                  <div key={aud.id} className="h-10 border-b cs-border-subtle relative flex items-center">
                    <div
                      className={`h-7 rounded-sm border px-1.5 flex items-center gap-[2px] overflow-hidden ${
                        aud.muted
                          ? 'opacity-40 border-[var(--cs-border)] cs-panel-alt'
                          : 'border-sky-500/45 bg-sky-500/12 dark:bg-sky-500/18'
                      }`}
                      style={{ marginLeft: aud.startFrame * timelineZoom, width: widthPx }}
                    >
                      {aud.peaks.map((pk, i) => (
                        <div
                          key={i}
                          className="flex-1 bg-sky-600 dark:bg-sky-400 rounded-full min-w-[1px]"
                          style={{ height: `${Math.max(14, Math.round(pk * 100))}%` }}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}

              {/* Playhead Cap & Vertical Guide Line */}
              <div
                className="absolute top-0 bottom-0 w-[2px] bg-red-600 dark:bg-red-500 pointer-events-none z-20"
                style={{ left: doc.currentFrame * timelineZoom + timelineZoom / 2 }}
              >
                <div className="w-2.5 h-3 -ml-[4px] bg-red-600 dark:bg-red-500 rounded-b-sm" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Video / Sequence Render Modal */}
      {showExport && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl cs-panel border cs-border p-5 space-y-4 cs-shadow-modal">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Film className="w-4 h-4 cs-accent-text" />
                <h3 className="font-display text-sm font-semibold">Render Animation</h3>
              </div>
              <button
                onClick={() => !exporting && setShowExport(false)}
                className="p-1 rounded cs-text-muted hover:text-[var(--cs-text)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs cs-text-muted leading-relaxed">
              Exports every frame in order: {doc.totalFrames} frames at {doc.fps} FPS ({(doc.totalFrames / Math.max(1, doc.fps)).toFixed(2)} seconds), compositing the visible rig, 2D, 3D/hybrid layers and mixing unmuted audio tracks in sync.
            </p>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="cs-text-muted font-medium">Output Format</span>
                <select
                  value={exportFormat}
                  onChange={(e) => setExportFormat(e.target.value as 'webm' | 'mp4' | 'png-seq' | 'krita-png')}
                  disabled={exporting}
                  className="w-full h-8 px-2 rounded-md border cs-border cs-surface"
                >
                  <option value="webm">WebM Video</option>
                  <option value="mp4">
                    {mp4Supported ? 'MP4 Video (Recommended)' : 'MP4 (Falls back to WebM in this browser)'}
                  </option>
                  <option value="png-seq">PNG Image Sequence (all frames)</option>
                  <option value="krita-png">Export frame for Krita (PNG)</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="cs-text-muted font-medium">Resolution</span>
                <select
                  value={exportRes}
                  onChange={(e) => setExportRes(e.target.value as '720p' | '1080p')}
                  disabled={exporting}
                  className="w-full h-8 px-2 rounded-md border cs-border cs-surface"
                >
                  <option value="720p">1280 × 720 (HD)</option>
                  <option value="1080p">1920 × 1080 (Full HD)</option>
                </select>
              </label>
            </div>

            {exportFormat === 'krita-png' && (
              <div className="rounded-lg border cs-border cs-surface p-3 text-xs cs-text-muted leading-relaxed">
                <span className="font-medium cs-text">Krita exchange:</span> this exports the current frame as one PNG.
                Open that PNG in Krita and paint. When finished, use Krita Export as PNG, then bring the edited PNG back
                here through Assets, Import Asset. Animation Studio cannot open Krita or read layered .kra files in the browser.
              </div>
            )}

            {exportError && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300 leading-relaxed">
                {exportError}
              </div>
            )}

            {(exporting || exportStatus) && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-mono gap-3">
                  <span className="truncate">{exportStatus || 'Rendering frames...'}</span>
                  <span>{exportProgress}%</span>
                </div>
                <div className="h-2 rounded-full cs-panel-alt border cs-border-subtle overflow-hidden">
                  <div
                    className="h-full cs-accent-bg transition-all duration-100"
                    style={{ width: `${exportProgress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              {exporting ? (
                <button
                  onClick={() => {
                    exportCancelRef.current = true;
                  }}
                  className="h-8 px-3 rounded-md border border-red-500/40 text-red-600 dark:text-red-400 text-xs font-medium cursor-pointer"
                >
                  Cancel Render
                </button>
              ) : (
                <>
                  <button
                    onClick={() => setShowExport(false)}
                    className="h-8 px-3 rounded-md border cs-border cs-surface text-xs cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    onClick={runRealExport}
                    className="h-8 px-4 rounded-md cs-accent-bg text-white text-xs font-medium cursor-pointer"
                  >
                    {exportFormat === 'krita-png' ? 'Export frame for Krita' : 'Start Render'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
