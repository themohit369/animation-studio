import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clampFrame,
  clampTotalFrames,
  deleteKeyframes,
  keyId,
  moveKeyframes,
  pasteKeyframes,
} from './timeline.ts';

const kf = (frame: number, v = frame) => ({ frame, v });

test('move shifts selected keyframes and clamps to timeline', () => {
  const items = [kf(0), kf(10), kf(20)];
  assert.deepEqual(
    moveKeyframes(items, new Set([10]), 5, 72).map((i) => i.frame),
    [0, 15, 20],
  );
  assert.deepEqual(
    moveKeyframes(items, new Set([20]), 100, 72).map((i) => i.frame),
    [0, 10, 71],
  );
  assert.deepEqual(
    moveKeyframes(items, new Set([0]), -5, 72).map((i) => i.frame),
    [0, 10, 20],
  );
});

test('move replaces collision at target frame', () => {
  const items = [kf(0, 1), kf(10, 2)];
  const moved = moveKeyframes(items, new Set([0]), 10, 72);
  assert.equal(moved.length, 1);
  assert.equal(moved[0].v, 1);
});

test('3D move collision is per-object', () => {
  const items = [
    { frame: 0, objectId: 'a' },
    { frame: 10, objectId: 'b' },
  ];
  const moved = moveKeyframes(items, new Set([0]), 10, 72, (i) => i.objectId);
  assert.equal(moved.length, 2);
  assert.deepEqual(moved.map((i) => i.frame), [10, 10]);
});

test('delete removes only selected', () => {
  assert.deepEqual(
    deleteKeyframes([kf(0), kf(10), kf(20)], new Set([10])).map((i) => i.frame),
    [0, 20],
  );
});

test('paste preserves relative offsets at playhead and replaces collisions', () => {
  const items = [kf(30, 9)];
  const copied = [kf(10, 1), kf(16, 2)];
  const pasted = pasteKeyframes(items, copied, 30, 72);
  assert.deepEqual(
    pasted.map((i) => [i.frame, i.v]),
    [
      [30, 1],
      [36, 2],
    ],
  );
});

test('clamps and ids', () => {
  assert.equal(clampFrame(-3, 72), 0);
  assert.equal(clampFrame(999, 72), 71);
  assert.equal(clampTotalFrames(0), 1);
  assert.equal(clampTotalFrames(99999), 3600);
  assert.equal(clampTotalFrames(Number.NaN), 72);
  assert.equal(keyId('rig', 12), 'rig:12');
  assert.equal(keyId('3d', 12, 'lamp'), '3d:lamp:12');
});

import { shotRanges, totalShotFrames } from './timeline';

test('shot ranges are cumulative and contiguous', () => {
  const scenes = [
    { id: 'a', durationFrames: 48 },
    { id: 'b', durationFrames: 36 },
    { id: 'c', durationFrames: 48 },
  ];
  assert.deepEqual(shotRanges(scenes), [
    { id: 'a', start: 0, end: 47 },
    { id: 'b', start: 48, end: 83 },
    { id: 'c', start: 84, end: 131 },
  ]);
  assert.equal(totalShotFrames(scenes), 132);
  assert.equal(totalShotFrames([]), 0);
});
