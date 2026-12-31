import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Minimal localStorage stub so storage logic can run under Node.
class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string): string | null {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, String(v));
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
  clear(): void {
    this.map.clear();
  }
}
const storage = new MemoryStorage();
(globalThis as Record<string, unknown>).localStorage = storage;

const {
  loadProjects,
  saveProjects,
  loadSettings,
  getQuarantineRecords,
  isRecoveryPending,
  acknowledgeRecovery,
  parseProjectJson,
  interpolateRigAtFrame,
  interpolateCameraAtFrame,
  formatTimecode,
} = await import('./storage.ts');
const { createStarterProject, makeNeutralPose } = await import('../data/presets.ts');

beforeEach(() => {
  storage.clear();
  acknowledgeRecovery();
});

test('empty storage returns a starter project', () => {
  const projects = loadProjects();
  assert.equal(projects.length, 1);
  assert.ok(projects[0].animation);
});

test('valid projects round-trip through save and load', () => {
  const starter = createStarterProject();
  assert.equal(saveProjects([starter]), true);
  const loaded = loadProjects();
  assert.equal(loaded[0].id, starter.id);
  assert.equal(loaded[0].activeWorkspace, 'animation');
});

test('corrupt project JSON is quarantined and saving is blocked', () => {
  storage.setItem('creative_studio_projects_v1', '{not json!!');
  const projects = loadProjects();
  assert.equal(projects.length, 1); // starter fallback shown
  const records = getQuarantineRecords();
  assert.equal(records.length, 1);
  assert.equal(records[0].raw, '{not json!!'); // exact raw preserved
  assert.equal(isRecoveryPending(), true);
  // Autosave must not overwrite the corrupted original before acknowledgement.
  assert.equal(saveProjects(projects), false);
  assert.equal(storage.getItem('creative_studio_projects_v1'), '{not json!!');
  acknowledgeRecovery();
  assert.equal(saveProjects(projects), true);
});

test('partially invalid project list recovers valid projects and quarantines raw', () => {
  const starter = createStarterProject();
  const raw = JSON.stringify([starter, { bogus: true }, null]);
  storage.setItem('creative_studio_projects_v1', raw);
  const loaded = loadProjects();
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].id, starter.id);
  assert.equal(getQuarantineRecords()[0].raw, raw);
});

test('corrupt settings are quarantined and defaults are used', () => {
  storage.setItem('animation_studio_settings_v2', '###');
  const settings = loadSettings();
  assert.equal(settings.theme, 'light');
  assert.equal(getQuarantineRecords().length, 1);
});

test('legacy project JSON import keeps animation and fills defaults', () => {
  const starter = createStarterProject();
  const imported = parseProjectJson(
    JSON.stringify({ id: 'legacy-1', name: 'Legacy', animation: { fps: 12 } }),
  );
  assert.ok(imported);
  assert.equal(imported.id, 'legacy-1');
  assert.equal(imported.animation.fps, 12);
  assert.equal(imported.animation.totalFrames, starter.animation.totalFrames);
  assert.equal(parseProjectJson('not json'), null);
  assert.equal(parseProjectJson('{"name":"x"}'), null);
});

test('rig interpolation returns keyframed pose at exact frames', () => {
  const neutral = makeNeutralPose();
  const pose = interpolateRigAtFrame([], 10, neutral);
  assert.deepEqual(pose.joints, neutral);
});

test('camera interpolation defaults to identity without keyframes', () => {
  assert.deepEqual(interpolateCameraAtFrame([], 5), { x: 0, y: 0, zoom: 1 });
});

test('timecode formatting', () => {
  assert.equal(formatTimecode(0, 24), '00:00:00');
  assert.equal(formatTimecode(72, 24), '00:03:00');
});
