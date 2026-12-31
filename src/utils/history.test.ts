import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyHistory,
  isMeaningfulChange,
  recordChange,
  redoStep,
  undoStep,
} from './history.ts';
import { createStarterProject } from '../data/presets.ts';

const base = () => createStarterProject().animation;

test('playhead and mode changes are not meaningful', () => {
  const a = base();
  assert.equal(isMeaningfulChange(a, { ...a, currentFrame: 40 }), false);
  assert.equal(isMeaningfulChange(a, { ...a, activeMode: '3d' }), false);
});

test('duration, keyframe and camera changes are meaningful', () => {
  const a = base();
  assert.equal(isMeaningfulChange(a, { ...a, totalFrames: 120 }), true);
  assert.equal(isMeaningfulChange(a, { ...a, rigKeyframes: [] }), true);
  assert.equal(
    isMeaningfulChange(a, {
      ...a,
      cameraKeyframes: [{ frame: 0, x: 1, y: 0, zoom: 2, easing: 'linear' }],
    }),
    true,
  );
});

test('undo restores previous document but keeps playhead and mode', () => {
  const a = base();
  const b = { ...a, totalFrames: 120, currentFrame: 30, activeMode: '3d' as const };
  const state = recordChange(emptyHistory(), a, 1000);
  const step = undoStep(state, b);
  assert.ok(step.doc);
  assert.equal(step.doc.totalFrames, a.totalFrames);
  assert.equal(step.doc.currentFrame, 30);
  assert.equal(step.doc.activeMode, '3d');
  const redo = redoStep(step.state, step.doc);
  assert.ok(redo.doc);
  assert.equal(redo.doc.totalFrames, 120);
});

test('rapid burst coalesces into one entry, new edit clears future', () => {
  const a = base();
  let state = recordChange(emptyHistory(), a, 1000);
  state = recordChange(state, { ...a, totalFrames: 90 }, 1200);
  state = recordChange(state, { ...a, totalFrames: 100 }, 1400);
  assert.equal(state.past.length, 1);
  state = recordChange(state, { ...a, totalFrames: 110 }, 5000);
  assert.equal(state.past.length, 2);
  const undone = undoStep(state, { ...a, totalFrames: 110 });
  assert.equal(undone.state.future.length, 1);
  const branched = recordChange(undone.state, a, 9000);
  assert.equal(branched.future.length, 0);
});

test('undo/redo on empty history is a no-op', () => {
  const a = base();
  assert.equal(undoStep(emptyHistory(), a).doc, null);
  assert.equal(redoStep(emptyHistory(), a).doc, null);
});

test('snapshots are isolated from later mutation', () => {
  const a = base();
  const state = recordChange(emptyHistory(), a, 1000);
  a.rigKeyframes.length = 0;
  const step = undoStep(state, base());
  assert.ok(step.doc);
  assert.ok(step.doc.rigKeyframes.length > 0);
});
