import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeScaledDimensions,
  formatBytesSv,
  estimateLibraryBytes,
  selectRelevantContextAssets,
  sampleDiverseAssetsForAlbums,
  serializeLibraryBackup,
  parseLibraryBackupJson,
} from './libraryStorage';
import { DEFAULT_PHOTO_LIBRARIES, IndexedAsset } from './picfinderEngine';

function makeAsset(id: string, title: string, albumCategory = 'Resor', ocrText = ''): IndexedAsset {
  return {
    localIdentifier: id,
    libraryId: 'default',
    imageUrl: `https://example.com/${id}.jpg`,
    title,
    creationDate: '2026-06-01T12:00:00Z',
    modificationDate: '2026-06-01T12:00:00Z',
    status: 'indexed',
    isFavorite: false,
    isUserUpload: true,
    albumCategory,
    mediaType: 'foto',
    descriptionText: title,
    ocrText,
    searchDocument: `${title} ${ocrText}`,
    embedding: new Array(768).fill(0.01),
  };
}

test('computeScaledDimensions scales down preserving aspect ratio and never upscales', () => {
  assert.deepEqual(computeScaledDimensions(4000, 3000, 1280), { width: 1280, height: 960 });
  assert.deepEqual(computeScaledDimensions(2000, 4000, 1280), { width: 640, height: 1280 });
  assert.deepEqual(computeScaledDimensions(800, 600, 1280), { width: 800, height: 600 });
});

test('formatBytesSv formats bytes, KB, MB and GB in Swedish style', () => {
  assert.equal(formatBytesSv(0), '0 B');
  assert.equal(formatBytesSv(512), '512 B');
  assert.equal(formatBytesSv(2048), '2 KB');
  assert.equal(formatBytesSv(1024 * 1024 * 2.5), '2,5 MB');
  assert.equal(formatBytesSv(1024 * 1024 * 1024 * 3.2), '3,2 GB');
});

test('selectRelevantContextAssets finds deep matches across a 1000-photo library with 500 default context cap', () => {
  const many: IndexedAsset[] = [];
  for (let i = 0; i < 1000; i++) {
    many.push(makeAsset(`p-${i}`, `Semesterbild nummer ${i}`, 'Resor'));
  }
  many[875] = makeAsset('target-receipt', 'Kvitto från Espresso House', 'Dokument', 'Summa 149 SEK');

  const selectedDefault = selectRelevantContextAssets(many, 'Vad kostade kvittot från Espresso House?');
  assert.equal(selectedDefault.length, 500);
  assert.equal(selectedDefault[0].localIdentifier, 'target-receipt');
});

test('sampleDiverseAssetsForAlbums distributes samples across categories cleanly up to 400 items', () => {
  const mixed: IndexedAsset[] = [
    ...Array.from({ length: 200 }, (_, i) => makeAsset(`a-${i}`, `Hund ${i}`, 'Husdjur')),
    ...Array.from({ length: 200 }, (_, i) => makeAsset(`b-${i}`, `Berg ${i}`, 'Natur')),
    ...Array.from({ length: 200 }, (_, i) => makeAsset(`c-${i}`, `Kvitto ${i}`, 'Dokument')),
  ];

  const sampled = sampleDiverseAssetsForAlbums(mixed);
  assert.equal(sampled.length, 400);
  const categories = new Set(sampled.map((a) => a.albumCategory));
  assert.equal(categories.size, 3);
});

test('estimateLibraryBytes computes positive byte size for assets', () => {
  const bytes = estimateLibraryBytes([makeAsset('1', 'Testbild')]);
  assert.ok(bytes > 6000);
});

test('serializeLibraryBackup and parseLibraryBackupJson round-trip libraries and assets cleanly', () => {
  const assets = [makeAsset('bak-1', 'Säkerhetskopierad bild')];
  const json = serializeLibraryBackup(assets, DEFAULT_PHOTO_LIBRARIES);
  const parsed = parseLibraryBackupJson(json);

  assert.equal(parsed.valid, true);
  assert.equal(parsed.assets.length, 1);
  assert.equal(parsed.assets[0].localIdentifier, 'bak-1');
  assert.equal(parsed.libraries.length, DEFAULT_PHOTO_LIBRARIES.length);

  assert.equal(parseLibraryBackupJson('not json').valid, false);
});

