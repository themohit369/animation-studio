/**
 * Pure timeline keyframe editing helpers.
 *
 * Every keyframe lane (rig, 3D transform, camera) stores items with a
 * `frame` number. These helpers move, delete, copy and paste items without
 * mutating the originals, clamp frames into the timeline, and resolve
 * collisions deterministically: a moved/pasted keyframe replaces an
 * existing keyframe at the same frame within the same collision group
 * (for 3D transforms the group is the object, so different objects may
 * share a frame).
 */

export interface Framed {
  frame: number;
}

export function clampFrame(frame: number, totalFrames: number): number {
  return Math.max(0, Math.min(Math.max(1, totalFrames) - 1, Math.round(frame)));
}

/** Identity of a keyframe for selection: lane + frame (+ object for 3D). */
export function keyId(lane: string, frame: number, objectId?: string): string {
  return objectId ? `${lane}:${objectId}:${frame}` : `${lane}:${frame}`;
}

function sortByFrame<T extends Framed>(items: T[]): T[] {
  return [...items].sort((a, b) => a.frame - b.frame);
}

/**
 * Move the items whose frames are in `selectedFrames` by `delta` frames.
 * `groupOf` partitions collision scope (default: whole lane).
 */
export function moveKeyframes<T extends Framed>(
  items: T[],
  selectedFrames: ReadonlySet<number>,
  delta: number,
  totalFrames: number,
  groupOf: (item: T) => string = () => '',
): T[] {
  if (delta === 0 || selectedFrames.size === 0) return sortByFrame(items);
  const moved: T[] = [];
  const kept: T[] = [];
  for (const item of items) {
    if (selectedFrames.has(item.frame)) {
      moved.push({ ...item, frame: clampFrame(item.frame + delta, totalFrames) });
    } else {
      kept.push(item);
    }
  }
  const movedKeys = new Set(moved.map((m) => `${groupOf(m)}@${m.frame}`));
  const survivors = kept.filter((k) => !movedKeys.has(`${groupOf(k)}@${k.frame}`));
  // De-duplicate moved items that landed on the same frame+group (last wins).
  const deduped = new Map<string, T>();
  for (const m of moved) deduped.set(`${groupOf(m)}@${m.frame}`, m);
  return sortByFrame([...survivors, ...deduped.values()]);
}

export function deleteKeyframes<T extends Framed>(
  items: T[],
  selectedFrames: ReadonlySet<number>,
): T[] {
  return items.filter((item) => !selectedFrames.has(item.frame));
}

/**
 * Paste copied items so the earliest copied frame lands on `atFrame`,
 * preserving relative offsets. Pasted items replace collisions.
 */
export function pasteKeyframes<T extends Framed>(
  items: T[],
  copied: T[],
  atFrame: number,
  totalFrames: number,
  groupOf: (item: T) => string = () => '',
): T[] {
  if (copied.length === 0) return sortByFrame(items);
  const earliest = Math.min(...copied.map((c) => c.frame));
  const offset = atFrame - earliest;
  const pasted = copied.map((c) => ({
    ...c,
    frame: clampFrame(c.frame + offset, totalFrames),
  }));
  const pastedKeys = new Set(pasted.map((p) => `${groupOf(p)}@${p.frame}`));
  const survivors = items.filter((k) => !pastedKeys.has(`${groupOf(k)}@${k.frame}`));
  const deduped = new Map<string, T>();
  for (const p of pasted) deduped.set(`${groupOf(p)}@${p.frame}`, p);
  return sortByFrame([...survivors, ...deduped.values()]);
}

/** New total duration, clamped to a sane range. Keyframes are preserved. */
export function clampTotalFrames(frames: number): number {
  if (!Number.isFinite(frames)) return 72;
  return Math.max(1, Math.min(3600, Math.round(frames)));
}

export interface ShotRange { id: string; start: number; end: number }

export function shotRanges(scenes: { id: string; durationFrames: number }[]): ShotRange[] {
  let cursor = 0;
  return scenes.map((sc) => {
    const dur = Math.max(1, Math.round(sc.durationFrames) || 1);
    const range = { id: sc.id, start: cursor, end: cursor + dur - 1 };
    cursor += dur;
    return range;
  });
}

export function totalShotFrames(scenes: { durationFrames: number }[]): number {
  return scenes.reduce((sum, sc) => sum + Math.max(1, Math.round(sc.durationFrames) || 1), 0);
}
