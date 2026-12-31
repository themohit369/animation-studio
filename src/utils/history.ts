import type { AnimationDocument } from '../types/studio';

/**
 * Document-level undo/redo for the animation document.
 *
 * Architecture note: every animation edit — rig poses, keyframes, 3D
 * transforms, camera, duration, 2D strokes, audio tracks, storyboard —
 * flows through one funnel (App.handleAnimationChange). Playback, scrubbing
 * and mode switches flow through it too, so history records a change only
 * when the document differs beyond `currentFrame` / `activeMode`. Rapid
 * bursts (joint drags, sliders) coalesce into one history entry.
 */

export interface HistoryState {
  past: AnimationDocument[];
  future: AnimationDocument[];
  lastPushAt: number;
}

export const HISTORY_LIMIT = 100;
export const COALESCE_MS = 800;

export function emptyHistory(): HistoryState {
  return { past: [], future: [], lastPushAt: 0 };
}

function snapshot(doc: AnimationDocument): AnimationDocument {
  return JSON.parse(JSON.stringify(doc)) as AnimationDocument;
}

/** True when two documents differ in anything except playhead/mode. */
export function isMeaningfulChange(
  prev: AnimationDocument,
  next: AnimationDocument,
): boolean {
  const strip = (d: AnimationDocument) => {
    const { currentFrame: _cf, activeMode: _am, ...rest } = d;
    return JSON.stringify(rest);
  };
  return strip(prev) !== strip(next);
}

/**
 * Record `prev` before applying a meaningful change. Within the coalesce
 * window the burst keeps its original entry, so one drag = one undo step.
 */
export function recordChange(
  state: HistoryState,
  prev: AnimationDocument,
  now: number,
): HistoryState {
  if (now - state.lastPushAt < COALESCE_MS && state.past.length > 0) {
    return { ...state, future: [], lastPushAt: now };
  }
  return {
    past: [...state.past.slice(-(HISTORY_LIMIT - 1)), snapshot(prev)],
    future: [],
    lastPushAt: now,
  };
}

export interface HistoryStep {
  state: HistoryState;
  doc: AnimationDocument | null;
}

export function undoStep(state: HistoryState, current: AnimationDocument): HistoryStep {
  if (state.past.length === 0) return { state, doc: null };
  const previous = state.past[state.past.length - 1];
  return {
    state: {
      past: state.past.slice(0, -1),
      future: [snapshot(current), ...state.future].slice(0, HISTORY_LIMIT),
      lastPushAt: 0,
    },
    // Keep the user's current playhead and mode; restore everything else.
    doc: { ...snapshot(previous), currentFrame: current.currentFrame, activeMode: current.activeMode },
  };
}

export function redoStep(state: HistoryState, current: AnimationDocument): HistoryStep {
  if (state.future.length === 0) return { state, doc: null };
  const next = state.future[0];
  return {
    state: {
      past: [...state.past.slice(-(HISTORY_LIMIT - 1)), snapshot(current)],
      future: state.future.slice(1),
      lastPushAt: 0,
    },
    doc: { ...snapshot(next), currentFrame: current.currentFrame, activeMode: current.activeMode },
  };
}
