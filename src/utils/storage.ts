import {
  CameraKeyframe,
  DesignElement,
  RigJoints,
  RigKeyframe,
  StudioProject,
  StudioSettings,
  Transform3DKeyframe,
  Vec2,
} from '../types/studio';
import { DEFAULT_SETTINGS, createStarterProject } from '../data/presets';

const PROJECTS_KEY = 'creative_studio_projects_v1';
const ACTIVE_PROJECT_KEY = 'creative_studio_active_project_id_v1';
const SETTINGS_KEY = 'animation_studio_settings_v2';
const QUARANTINE_KEY = 'creative_studio_quarantine_v1';

// =====================================
// Corruption quarantine & recovery
// Existing storage keys are never renamed. When stored data cannot be
// parsed or validated, the exact raw string is preserved under the
// quarantine key BEFORE any fallback is shown, and project saving stays
// blocked until the user acknowledges the recovery notice. That makes it
// impossible for a starter-project fallback or autosave to silently
// overwrite the only copy of the user's data.
// =====================================
export interface QuarantineRecord {
  id: string;
  at: string;
  sourceKey: string;
  reason: string;
  raw: string;
}

let recoveryPending = false;
let quarantineWriteFailed = false;

export function getQuarantineRecords(): QuarantineRecord[] {
  try {
    const raw = localStorage.getItem(QUARANTINE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as QuarantineRecord[];
    return Array.isArray(parsed) ? parsed.filter((r) => r && typeof r.raw === 'string') : [];
  } catch {
    return [];
  }
}

export function isRecoveryPending(): boolean {
  return recoveryPending || quarantineWriteFailed;
}

function quarantineRaw(sourceKey: string, raw: string, reason: string): void {
  recoveryPending = true;
  try {
    const existing = getQuarantineRecords();
    // Avoid piling up identical records on every reload.
    if (existing.some((r) => r.sourceKey === sourceKey && r.raw === raw)) return;
    const record: QuarantineRecord = {
      id: `quarantine-${Date.now().toString(36)}`,
      at: new Date().toISOString(),
      sourceKey,
      reason,
      raw,
    };
    localStorage.setItem(QUARANTINE_KEY, JSON.stringify([record, ...existing].slice(0, 5)));
  } catch {
    // Quarantine itself could not be written (e.g. storage full). Saving
    // stays blocked so the original raw data is not overwritten.
    quarantineWriteFailed = true;
  }
}

/** User has seen the recovery notice; saving may resume. Records are kept. */
export function acknowledgeRecovery(): void {
  recoveryPending = false;
  quarantineWriteFailed = false;
}

export function downloadQuarantineBackup(): void {
  const records = getQuarantineRecords();
  const blob = new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' });
  downloadBlob(blob, 'animation-studio-recovery-backup.json');
}

function isValidProject(value: unknown): value is StudioProject {
  if (!value || typeof value !== 'object') return false;
  const p = value as Partial<StudioProject>;
  return (
    typeof p.id === 'string' &&
    typeof p.name === 'string' &&
    Boolean(p.animation) &&
    typeof p.animation === 'object'
  );
}

export function loadProjects(): StudioProject[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(PROJECTS_KEY);
    if (!raw) return [createStarterProject()];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      quarantineRaw(PROJECTS_KEY, raw, 'Stored projects were not a list.');
      return [createStarterProject()];
    }
    const valid = parsed.filter(isValidProject);
    if (valid.length === 0) {
      quarantineRaw(PROJECTS_KEY, raw, 'No valid projects found in stored data.');
      return [createStarterProject()];
    }
    if (valid.length !== parsed.length) {
      quarantineRaw(
        PROJECTS_KEY,
        raw,
        `${parsed.length - valid.length} stored project(s) were invalid and were preserved in quarantine; valid projects were recovered.`,
      );
    }
    return valid.map((p) => ({ ...p, activeWorkspace: 'animation' as const }));
  } catch {
    if (raw) quarantineRaw(PROJECTS_KEY, raw, 'Stored projects could not be parsed.');
    return [createStarterProject()];
  }
}

export function saveProjects(projects: StudioProject[]): boolean {
  if (isRecoveryPending()) return false;
  try {
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
    return true;
  } catch {
    return false;
  }
}

export function loadActiveProjectId(fallback: string): string {
  try {
    return localStorage.getItem(ACTIVE_PROJECT_KEY) || fallback;
  } catch {
    return fallback;
  }
}

export function saveActiveProjectId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_PROJECT_KEY, id);
  } catch {
    // ignore storage errors
  }
}

export function loadSettings(): StudioSettings {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<StudioSettings> | null;
    if (!parsed || typeof parsed !== 'object') {
      quarantineRaw(SETTINGS_KEY, raw, 'Stored settings were not an object.');
      return DEFAULT_SETTINGS;
    }
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
    };
  } catch {
    if (raw) quarantineRaw(SETTINGS_KEY, raw, 'Stored settings could not be parsed.');
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: StudioSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function clearAllLocalData(): void {
  try {
    localStorage.removeItem(PROJECTS_KEY);
    localStorage.removeItem(ACTIVE_PROJECT_KEY);
    localStorage.removeItem(SETTINGS_KEY);
    // Quarantine records are deliberately kept: an explicit reset must not
    // destroy the only preserved copy of corrupted data. The recovery
    // banner lets the user download or dismiss them.
  } catch {
    // ignore
  }
}

export function uid(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

// =====================================
// Native Project JSON Import / Export
// =====================================
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportProjectJson(project: StudioProject): void {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
  const safeName = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
  downloadBlob(blob, `${safeName}.csproject.json`);
}

export function parseProjectJson(text: string): StudioProject | null {
  try {
    const data = JSON.parse(text) as Partial<StudioProject> | null;
    if (!data || typeof data !== 'object' || !data.animation || typeof data.animation !== 'object') {
      return null;
    }
    const starter = createStarterProject();
    const hasLegacyDesign =
      Boolean(data.design) &&
      typeof data.design === 'object' &&
      Array.isArray(data.design?.pages);

    return {
      ...starter,
      ...data,
      id: data.id || uid('proj'),
      activeWorkspace: 'animation',
      design: hasLegacyDesign ? data.design! : starter.design,
      animation: {
        ...starter.animation,
        ...data.animation,
      },
      characters: Array.isArray(data.characters) ? data.characters : starter.characters,
      assets: Array.isArray(data.assets) ? data.assets : starter.assets,
      updatedAt: new Date().toISOString(),
    } as StudioProject;
  } catch {
    return null;
  }
}

// =====================================
// Design Studio SVG Export & Import
// =====================================
export function elementsToSvgString(elements: DesignElement[], width = 1000, height = 760, viewBoxX = 0, viewBoxY = 0): string {
  const escapeXml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const defs: string[] = [];
  const body = elements
    .filter((el) => el.visible)
    .map((el) => {
      const transform = el.rotation ? ` transform="rotate(${el.rotation} ${el.x + el.width / 2} ${el.y + el.height / 2})"` : '';
      let fillAttr = el.fill || 'none';
      if (el.fillGradient) {
        const gid = `grad-${el.id}`;
        const rad = ((el.fillGradient.angle - 90) * Math.PI) / 180;
        const x2 = Math.round(50 + Math.cos(rad) * 50);
        const y2 = Math.round(50 + Math.sin(rad) * 50);
        defs.push(
          `<linearGradient id="${gid}" x1="0%" y1="0%" x2="${x2}%" y2="${y2}%"><stop offset="0%" stop-color="${el.fillGradient.from}"/><stop offset="100%" stop-color="${el.fillGradient.to}"/></linearGradient>`
        );
        fillAttr = `url(#${gid})`;
      }
      const strokeAttr = el.stroke && el.stroke !== 'transparent' && el.strokeWidth > 0
        ? ` stroke="${el.stroke}" stroke-width="${el.strokeWidth}"${el.strokeDash ? ` stroke-dasharray="${el.strokeDash}"` : ''}`
        : '';
      const opacityAttr = el.opacity < 1 ? ` opacity="${el.opacity}"` : '';

      if (el.type === 'rect' || el.type === 'frame') {
        return `<rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="${el.cornerRadius}" fill="${fillAttr}"${strokeAttr}${opacityAttr}${transform}/>`;
      }
      if (el.type === 'ellipse') {
        return `<ellipse cx="${el.x + el.width / 2}" cy="${el.y + el.height / 2}" rx="${el.width / 2}" ry="${el.height / 2}" fill="${fillAttr}"${strokeAttr}${opacityAttr}${transform}/>`;
      }
      if (el.type === 'line') {
        return `<line x1="${el.x}" y1="${el.y}" x2="${el.x + el.width}" y2="${el.y + el.height}" stroke="${el.stroke || el.fill}" stroke-width="${Math.max(1, el.strokeWidth)}"${opacityAttr}${transform}/>`;
      }
      if (el.type === 'polygon') {
        const sides = el.polygonSides || 6;
        const cx = el.x + el.width / 2;
        const cy = el.y + el.height / 2;
        const pts = Array.from({ length: sides }, (_, i) => {
          const a = (i / sides) * Math.PI * 2 - Math.PI / 2;
          return `${(cx + Math.cos(a) * (el.width / 2)).toFixed(1)},${(cy + Math.sin(a) * (el.height / 2)).toFixed(1)}`;
        }).join(' ');
        return `<polygon points="${pts}" fill="${fillAttr}"${strokeAttr}${opacityAttr}${transform}/>`;
      }
      if (el.type === 'path' && el.points && el.points.length > 1) {
        const d = el.points
          .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${(el.x + p.x).toFixed(1)} ${(el.y + p.y).toFixed(1)}`)
          .join(' ') + (el.closed ? ' Z' : '');
        return `<path d="${d}" fill="${el.closed ? fillAttr : 'none'}"${strokeAttr || ` stroke="${el.fill}" stroke-width="2"`}${opacityAttr}${transform}/>`;
      }
      if (el.type === 'text') {
        const lines = (el.text || '').split('\n');
        const fs = el.fontSize || 16;
        const lh = el.lineHeight || 1.25;
        const anchor = el.textAlign === 'center' ? 'middle' : el.textAlign === 'right' ? 'end' : 'start';
        const tx = el.textAlign === 'center' ? el.x + el.width / 2 : el.textAlign === 'right' ? el.x + el.width : el.x;
        const tspans = lines
          .map((ln, idx) => `<tspan x="${tx}" dy="${idx === 0 ? fs : fs * lh}">${escapeXml(ln)}</tspan>`)
          .join('');
        return `<text x="${tx}" y="${el.y}" font-family="${escapeXml(el.fontFamily || 'DM Sans')}" font-size="${fs}" font-weight="${el.fontWeight || 400}" fill="${fillAttr}" text-anchor="${anchor}"${opacityAttr}${transform}>${tspans}</text>`;
      }
      if (el.type === 'image' && el.imageSrc) {
        return `<image href="${escapeXml(el.imageSrc)}" x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" preserveAspectRatio="xMidYMid slice"${opacityAttr}${transform}/>`;
      }
      return '';
    })
    .join('\n  ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBoxX} ${viewBoxY} ${width} ${height}">
  ${defs.length ? `<defs>${defs.join('')}</defs>` : ''}
  ${body}
</svg>`;
}

export function importSvgToElements(svgText: string): DesignElement[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  const results: DesignElement[] = [];

  const nodes = doc.querySelectorAll('rect, circle, ellipse, line, polygon, text');
  nodes.forEach((node, idx) => {
    const tag = node.tagName.toLowerCase();
    const fill = node.getAttribute('fill') || '#3B82F6';
    const stroke = node.getAttribute('stroke') || 'transparent';
    const strokeWidth = parseFloat(node.getAttribute('stroke-width') || '0') || 0;
    const opacity = parseFloat(node.getAttribute('opacity') || '1') || 1;
    const base = {
      id: uid('svg'),
      parentId: null,
      rotation: 0,
      opacity,
      visible: true,
      locked: false,
      fill: fill === 'none' ? 'transparent' : fill,
      stroke,
      strokeWidth,
      cornerRadius: 0,
      shadow: { enabled: false, x: 0, y: 0, blur: 0, color: 'rgba(0,0,0,0)' },
    };

    if (tag === 'rect') {
      results.push({
        ...base,
        type: 'rect',
        name: node.getAttribute('id') || `SVG Rect ${idx + 1}`,
        x: Math.round(parseFloat(node.getAttribute('x') || '0') + 120),
        y: Math.round(parseFloat(node.getAttribute('y') || '0') + 100),
        width: Math.max(8, Math.round(parseFloat(node.getAttribute('width') || '80'))),
        height: Math.max(8, Math.round(parseFloat(node.getAttribute('height') || '60'))),
        cornerRadius: Math.round(parseFloat(node.getAttribute('rx') || '0')),
      });
    } else if (tag === 'circle') {
      const r = parseFloat(node.getAttribute('r') || '40');
      const cx = parseFloat(node.getAttribute('cx') || '50');
      const cy = parseFloat(node.getAttribute('cy') || '50');
      results.push({
        ...base,
        type: 'ellipse',
        name: node.getAttribute('id') || `SVG Circle ${idx + 1}`,
        x: Math.round(cx - r + 120),
        y: Math.round(cy - r + 100),
        width: Math.max(8, Math.round(r * 2)),
        height: Math.max(8, Math.round(r * 2)),
      });
    } else if (tag === 'ellipse') {
      const rx = parseFloat(node.getAttribute('rx') || '50');
      const ry = parseFloat(node.getAttribute('ry') || '35');
      const cx = parseFloat(node.getAttribute('cx') || '50');
      const cy = parseFloat(node.getAttribute('cy') || '50');
      results.push({
        ...base,
        type: 'ellipse',
        name: node.getAttribute('id') || `SVG Ellipse ${idx + 1}`,
        x: Math.round(cx - rx + 120),
        y: Math.round(cy - ry + 100),
        width: Math.max(8, Math.round(rx * 2)),
        height: Math.max(8, Math.round(ry * 2)),
      });
    } else if (tag === 'line') {
      const x1 = parseFloat(node.getAttribute('x1') || '0');
      const y1 = parseFloat(node.getAttribute('y1') || '0');
      const x2 = parseFloat(node.getAttribute('x2') || '100');
      const y2 = parseFloat(node.getAttribute('y2') || '0');
      results.push({
        ...base,
        type: 'line',
        name: node.getAttribute('id') || `SVG Line ${idx + 1}`,
        x: Math.round(x1 + 120),
        y: Math.round(y1 + 100),
        width: Math.round(x2 - x1),
        height: Math.round(y2 - y1),
        strokeWidth: Math.max(1, strokeWidth || 2),
        stroke: stroke === 'transparent' ? '#3B82F6' : stroke,
      });
    } else if (tag === 'polygon') {
      results.push({
        ...base,
        type: 'polygon',
        name: node.getAttribute('id') || `SVG Polygon ${idx + 1}`,
        x: 160 + idx * 14,
        y: 140 + idx * 14,
        width: 100,
        height: 100,
        polygonSides: 6,
      });
    } else if (tag === 'text') {
      results.push({
        ...base,
        type: 'text',
        name: node.getAttribute('id') || `SVG Text ${idx + 1}`,
        x: Math.round(parseFloat(node.getAttribute('x') || '0') + 120),
        y: Math.round(parseFloat(node.getAttribute('y') || '20') + 100),
        width: 240,
        height: 40,
        text: (node.textContent || 'Text').trim(),
        fontFamily: node.getAttribute('font-family') || 'DM Sans',
        fontSize: parseFloat(node.getAttribute('font-size') || '18') || 18,
        fontWeight: parseFloat(node.getAttribute('font-weight') || '600') || 600,
        lineHeight: 1.25,
        letterSpacing: 0,
        textAlign: 'left',
      });
    }
  });

  return results;
}

export async function exportSvgToRaster(
  svgString: string,
  width: number,
  height: number,
  mime: 'image/png' | 'image/jpeg' | 'image/webp',
  filename: string,
  quality = 0.92
): Promise<void> {
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Raster render failed'));
    img.src = url;
  });
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(img, 0, 0, width, height);
  URL.revokeObjectURL(url);
  await new Promise<void>((resolve) => {
    canvas.toBlob((out) => {
      if (out) downloadBlob(out, filename);
      resolve();
    }, mime, quality);
  });
}

// =====================================
// Animation Math: Easing, IK Solver, Interpolation
// =====================================
export function applyEasing(t: number, easing: 'linear' | 'ease-in-out' | 'step'): number {
  const clamped = Math.max(0, Math.min(1, t));
  if (easing === 'step') return clamped < 1 ? 0 : 1;
  if (easing === 'ease-in-out') return clamped < 0.5 ? 2 * clamped * clamped : 1 - Math.pow(-2 * clamped + 2, 2) / 2;
  return clamped;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// 2-bone analytic Law of Cosines IK solver for natural arm/leg bending
export function solveTwoBoneIK(
  root: Vec2,
  target: Vec2,
  len1: number,
  len2: number,
  bendSign: 1 | -1 = 1
): { mid: Vec2; end: Vec2 } {
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const rawDist = Math.hypot(dx, dy) || 0.0001;
  const maxDist = Math.max(0.01, len1 + len2 - 0.5);
  const minDist = Math.max(0.01, Math.abs(len1 - len2) + 0.5);
  const dist = Math.max(minDist, Math.min(maxDist, rawDist));

  const baseAngle = Math.atan2(dy, dx);
  const cosAngle = Math.max(-1, Math.min(1, (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist)));
  const offset = Math.acos(cosAngle) * bendSign;

  const mid: Vec2 = {
    x: root.x + Math.cos(baseAngle + offset) * len1,
    y: root.y + Math.sin(baseAngle + offset) * len1,
  };
  const end: Vec2 = {
    x: root.x + (dx / rawDist) * dist,
    y: root.y + (dy / rawDist) * dist,
  };
  return { mid, end };
}

export function interpolateRigAtFrame(
  keyframes: RigKeyframe[],
  frame: number,
  fallback: RigJoints
): { joints: RigJoints; expression: RigKeyframe['expression']; viseme: RigKeyframe['viseme'] } {
  if (!keyframes.length) {
    return { joints: fallback, expression: 'neutral', viseme: 'rest' };
  }
  const sorted = [...keyframes].sort((a, b) => a.frame - b.frame);
  if (frame <= sorted[0].frame) {
    return { joints: sorted[0].joints, expression: sorted[0].expression, viseme: sorted[0].viseme };
  }
  const last = sorted[sorted.length - 1];
  if (frame >= last.frame) {
    return { joints: last.joints, expression: last.expression, viseme: last.viseme };
  }
  let a = sorted[0];
  let b = sorted[1];
  for (let i = 0; i < sorted.length - 1; i++) {
    if (frame >= sorted[i].frame && frame <= sorted[i + 1].frame) {
      a = sorted[i];
      b = sorted[i + 1];
      break;
    }
  }
  const span = Math.max(1, b.frame - a.frame);
  const t = applyEasing((frame - a.frame) / span, a.easing);
  const out = {} as RigJoints;
  (Object.keys(a.joints) as Array<keyof RigJoints>).forEach((k) => {
    out[k] = {
      x: lerp(a.joints[k].x, b.joints[k].x, t),
      y: lerp(a.joints[k].y, b.joints[k].y, t),
    };
  });
  return {
    joints: out,
    expression: t < 0.5 ? a.expression : b.expression,
    viseme: t < 0.5 ? a.viseme : b.viseme,
  };
}

export function interpolateCameraAtFrame(
  keyframes: CameraKeyframe[],
  frame: number
): { x: number; y: number; zoom: number } {
  if (!keyframes.length) return { x: 0, y: 0, zoom: 1 };
  const sorted = [...keyframes].sort((a, b) => a.frame - b.frame);
  if (frame <= sorted[0].frame) return { x: sorted[0].x, y: sorted[0].y, zoom: sorted[0].zoom };
  const last = sorted[sorted.length - 1];
  if (frame >= last.frame) return { x: last.x, y: last.y, zoom: last.zoom };
  let a = sorted[0];
  let b = sorted[1];
  for (let i = 0; i < sorted.length - 1; i++) {
    if (frame >= sorted[i].frame && frame <= sorted[i + 1].frame) {
      a = sorted[i];
      b = sorted[i + 1];
      break;
    }
  }
  const t = applyEasing((frame - a.frame) / Math.max(1, b.frame - a.frame), a.easing);
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    zoom: lerp(a.zoom, b.zoom, t),
  };
}

export function interpolate3DTransform(
  keyframes: Transform3DKeyframe[],
  objectId: string,
  frame: number
): { position: [number, number, number]; rotation: [number, number, number]; scale: [number, number, number] } | null {
  const list = keyframes.filter((k) => k.objectId === objectId).sort((a, b) => a.frame - b.frame);
  if (!list.length) return null;
  if (frame <= list[0].frame) return { position: list[0].position, rotation: list[0].rotation, scale: list[0].scale };
  const last = list[list.length - 1];
  if (frame >= last.frame) return { position: last.position, rotation: last.rotation, scale: last.scale };
  let a = list[0];
  let b = list[1];
  for (let i = 0; i < list.length - 1; i++) {
    if (frame >= list[i].frame && frame <= list[i + 1].frame) {
      a = list[i];
      b = list[i + 1];
      break;
    }
  }
  const t = applyEasing((frame - a.frame) / Math.max(1, b.frame - a.frame), a.easing);
  return {
    position: [
      lerp(a.position[0], b.position[0], t),
      lerp(a.position[1], b.position[1], t),
      lerp(a.position[2], b.position[2], t),
    ],
    rotation: [
      lerp(a.rotation[0], b.rotation[0], t),
      lerp(a.rotation[1], b.rotation[1], t),
      lerp(a.rotation[2], b.rotation[2], t),
    ],
    scale: [
      lerp(a.scale[0], b.scale[0], t),
      lerp(a.scale[1], b.scale[1], t),
      lerp(a.scale[2], b.scale[2], t),
    ],
  };
}

// =====================================
// Web Audio Waveform Peak Extractor
// =====================================
export async function decodeAudioFilePeaks(file: File, peakCount = 96): Promise<{
  durationSec: number;
  peaks: number[];
  dataUrl: string;
}> {
  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
  const rawData = audioBuffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(rawData.length / peakCount));
  const peaks: number[] = [];
  for (let i = 0; i < peakCount; i++) {
    let sum = 0;
    const start = i * blockSize;
    for (let j = 0; j < blockSize && start + j < rawData.length; j++) {
      sum = Math.max(sum, Math.abs(rawData[start + j]));
    }
    peaks.push(Math.min(1, sum));
  }
  await ctx.close();
  // Store a real data URL, not a session blob URL, so imported audio survives
  // reloads and can be decoded again during video export.
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  return {
    durationSec: audioBuffer.duration,
    peaks,
    dataUrl,
  };
}

export function formatTimecode(frame: number, fps: number): string {
  const totalSeconds = Math.floor(frame / Math.max(1, fps));
  const remFrame = frame % Math.max(1, fps);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(remFrame).padStart(2, '0')}`;
}
