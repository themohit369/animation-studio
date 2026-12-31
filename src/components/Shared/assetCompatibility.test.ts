import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyAssetCompatibility } from './AssetLibraryModal.tsx';

test('supported image formats are editable', () => {
  for (const ext of ['PNG', 'JPG', 'JPEG', 'WEBP', 'GIF']) {
    assert.equal(classifyAssetCompatibility(ext), 'editable', ext);
  }
});

test('partially supported formats are partial', () => {
  for (const ext of ['SVG', 'PSD', 'AI', 'TIFF', 'PDF']) {
    assert.equal(classifyAssetCompatibility(ext), 'partial', ext);
  }
});

test('native project and unknown formats are never editable', () => {
  for (const ext of ['KRA', 'KRZ', 'ORA', 'XCF', 'XYZ', '']) {
    assert.equal(classifyAssetCompatibility(ext), 'unsupported', ext);
  }
  assert.equal(classifyAssetCompatibility('.kra'), 'unsupported');
  assert.equal(classifyAssetCompatibility('png'), 'editable');
});
