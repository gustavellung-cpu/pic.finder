import {photoFeatures,type PhotoFeatures} from './perspectiveIndex';
import {attachDeviceAnalysis} from './deviceVision';
import {isPhotoDescription, type PhotoDescription} from './photoDescriptions';
import type {ImageAnalysis} from './picfinderEngine';
import {
  DEFAULT_PHOTO_LIBRARIES,
  IndexedAsset,
  PhotoLibrarySpace,
  computeLexicalScores,
} from './picfinderEngine';

const DB_NAME = 'picfinder_library_db';
const DB_VERSION = 5;
const ANDROID_STORES = ['photo_bytes', 'photo_sources', 'photo_queue', 'photo_state', 'photo_features'];
const STORE_USER_ASSETS = 'user_assets';
const STORE_DESCRIPTIONS = 'ai_descriptions';
const STORE_SAMPLE_CACHE = 'sample_cache';
const STORE_LIBRARIES = 'libraries';

export const LEGACY_UPLOADS_KEY = 'picfinder_user_uploads_v1';
export const LEGACY_SAMPLE_CACHE_KEY = 'picfinder_sample_cache_v1';

export interface StorageEstimateInfo {
  backend: 'IndexedDB' | 'Minne';
  libraryPayloadBytes: number;
  usedBytes: number | null;
  quotaBytes: number | null;
}

/**
 * Pure helper: computes target dimensions preserving aspect ratio without upscaling.
 */
export function computeScaledDimensions(
  width: number,
  height: number,
  maxDimension = 1280
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(width || 1));
  const safeH = Math.max(1, Math.round(height || 1));
  const maxSide = Math.max(safeW, safeH);
  if (maxSide <= maxDimension) {
    return { width: safeW, height: safeH };
  }
  const scale = maxDimension / maxSide;
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

/**
 * Pure helper: formats byte sizes cleanly in Swedish locale style.
 */
export function formatBytesSv(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1).replace('.', ',')} GB`;
}

/**
 * Estimates serialized byte size of an asset array in storage.
 */
export function estimateLibraryBytes(assets: IndexedAsset[]): number {
  let total = 0;
  for (const a of assets) {
    total += (a.imageUrl?.length || 0);
    total += (a.searchDocument?.length || 0) * 2;
    total += (a.title?.length || 0) * 2;
    total += (a.ocrText?.length || 0) * 2;
    total += (a.embedding?.length || 0) * 8;
    total += 320;
  }
  return total;
}

/**
 * Selects up to `maxItems` most relevant assets across the entire library for RAG Q&A,
 * ensuring large libraries (hundreds/thousands of photos) never lose matching entries
 * due to a naive slice(0, 40).
 */
export function selectRelevantContextAssets(
  assets: IndexedAsset[],
  question: string,
  maxItems = 500
): IndexedAsset[] {
  if (assets.length <= maxItems) return assets;

  const lexical = computeLexicalScores(question, assets, undefined, 'context');
  const scored = assets.map((asset, index) => ({
    asset,
    index,
    score: lexical[asset.localIdentifier] || 0,
  }));

  const matched = scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxItems)
    .map((item) => item.asset);

  if (matched.length >= maxItems) return matched;

  const pickedIds = new Set(matched.map((a) => a.localIdentifier));
  const remainingSlots = maxItems - matched.length;
  const fallbackPool = assets.filter((a) => !pickedIds.has(a.localIdentifier));
  const step = Math.max(1, Math.floor(fallbackPool.length / remainingSlots));

  for (let i = 0; i < fallbackPool.length && matched.length < maxItems; i += step) {
    matched.push(fallbackPool[i]);
  }
  return matched;
}

/**
 * Samples diverse assets across album categories and timeline when library exceeds `maxItems`.
 */
export function sampleDiverseAssetsForAlbums(
  assets: IndexedAsset[],
  maxItems = 400
): IndexedAsset[] {
  if (assets.length <= maxItems) return assets;

  const buckets = new Map<string, IndexedAsset[]>();
  for (const asset of assets) {
    const key = asset.albumCategory || 'Övrigt';
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(asset);
  }

  const result: IndexedAsset[] = [];
  const cursors = new Map<string, number>();
  const keys = Array.from(buckets.keys());

  while (result.length < maxItems) {
    let addedInRound = false;
    for (const key of keys) {
      const list = buckets.get(key)!;
      const idx = cursors.get(key) || 0;
      if (idx < list.length) {
        result.push(list[idx]);
        cursors.set(key, idx + 1);
        addedInRound = true;
        if (result.length >= maxItems) break;
      }
    }
    if (!addedInRound) break;
  }

  return result;
}

export function openLibraryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_USER_ASSETS)) {
        db.createObjectStore(STORE_USER_ASSETS, { keyPath: 'localIdentifier' });
      }
      const assets = req.transaction!.objectStore(STORE_USER_ASSETS);
      if (!assets.indexNames.contains('by_hash')) assets.createIndex('by_hash', 'duplicateGroup');
      for (const name of ANDROID_STORES) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
      }
      const queue = req.transaction!.objectStore('photo_queue');
      if(!queue.indexNames.contains('by_state'))queue.createIndex('by_state','state');
      const sources = req.transaction!.objectStore('photo_sources');
      if (!sources.indexNames.contains('by_photo')) sources.createIndex('by_photo', 'id');
      if (!db.objectStoreNames.contains(STORE_DESCRIPTIONS)) {
        db.createObjectStore(STORE_DESCRIPTIONS, { keyPath: 'image_id' });
      }
      if (!db.objectStoreNames.contains(STORE_SAMPLE_CACHE)) {
        db.createObjectStore(STORE_SAMPLE_CACHE);
      }
      if (!db.objectStoreNames.contains(STORE_LIBRARIES)) {
        db.createObjectStore(STORE_LIBRARIES, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

// Kept separate from user_assets so a background detector or an edit cannot
// overwrite a paid description. Search never needs to load JPEGs from disk.
export async function readPhotoDescriptions(): Promise<Map<string, PhotoDescription>> {
  const db = await openLibraryDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DESCRIPTIONS, 'readonly');
      const store = tx.objectStore(STORE_DESCRIPTIONS);
      const index = new Map<string, PhotoDescription>();
      // Avoid one large structured clone and a long validation task on launch.
      function page(after?: IDBValidKey) {
        const request = store.getAll(after === undefined ? undefined : IDBKeyRange.lowerBound(after, true), 96);
        request.onsuccess = () => {
          for (const doc of request.result) if (isPhotoDescription(doc)) index.set(doc.image_id, doc);
          if (request.result.length === 96) page(request.result.at(-1).image_id);
        };
      }
      page();
      tx.oncomplete = () => resolve(index);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

// Migrate old descriptions in small transactions on the selector worker.
// A reader that is offline never needs to post an image again for this.
export async function loadSearchFeatures(consume:(row:PhotoFeatures)=>void) {
  const db=await openLibraryDb();
  let after:IDBValidKey|undefined;
  try {
    for(;;){
      const start=after;
      const keys=await new Promise<IDBValidKey[]>((ok,fail)=>{
        const tx=db.transaction([STORE_DESCRIPTIONS,'photo_features'],'readwrite');
        const docs=tx.objectStore(STORE_DESCRIPTIONS), index=tx.objectStore('photo_features');
        const page=docs.getAllKeys(start===undefined?undefined:IDBKeyRange.lowerBound(start,true),96);
        page.onsuccess=()=>{
          for(const key of page.result){
            const entry=index.get(key);
            entry.onsuccess=()=>{
              const row:PhotoFeatures|undefined=entry.result;
              if(row?.image_id===key&&Array.isArray(row.terms)&&row.masks instanceof Uint16Array&&row.masks.length===row.terms.length){
                consume(row);return;
              }
              const record=docs.get(key);
              record.onsuccess=()=>{
                if(typeof key!=='string'||!isPhotoDescription(record.result,key))return;
                const features=photoFeatures(record.result);
                index.put(features,key);consume(features);
              };
            };
          }
        };
        tx.oncomplete=()=>ok(page.result);
        tx.onabort=()=>fail(tx.error);
      });
      if(keys.length<96)return;
      after=keys.at(-1);
    }
  } finally {db.close()}
}

export async function needsPhotoDescription(id: string): Promise<boolean> {
  const db = await openLibraryDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_USER_ASSETS, STORE_DESCRIPTIONS], 'readonly');
      const key = tx.objectStore(STORE_USER_ASSETS).getKey(id);
      const cached = tx.objectStore(STORE_DESCRIPTIONS).get(id);
      tx.oncomplete = () => resolve(key.result === id && !isPhotoDescription(cached.result, id));
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export async function savePhotoDescription(asset: IndexedAsset, doc: PhotoDescription, lease?: string): Promise<boolean> {
  if (!isPhotoDescription(doc, asset.localIdentifier)) throw new Error('Invalid photo description');
  const features=photoFeatures(doc);
  const db = await openLibraryDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_USER_ASSETS, STORE_DESCRIPTIONS, 'photo_queue','photo_features'], 'readwrite');
      const current = tx.objectStore('photo_queue').get(doc.image_id);
      const photo = tx.objectStore(STORE_USER_ASSETS).get(doc.image_id);
      let saved = false;
      photo.onsuccess = () => {
        // A deletion or replacement during the network call wins.
        if (photo.result?.imageUrl !== asset.imageUrl || (asset.duplicateGroup && asset.duplicateGroup!==photo.result?.duplicateGroup)) return;
        if(lease && current.result?.lease!==lease)return;
        tx.objectStore('photo_features').put(features,doc.image_id);
        tx.objectStore(STORE_DESCRIPTIONS).put(doc);
        tx.objectStore('photo_queue').delete(doc.image_id);
        saved = true;
      };
      tx.oncomplete = () => resolve(saved);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

function readAllUserAssetsFromDb(db: IDBDatabase): Promise<IndexedAsset[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_USER_ASSETS, 'readonly');
    const store = tx.objectStore(STORE_USER_ASSETS);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as IndexedAsset[]) || []);
    req.onerror = () => reject(req.error);
  });
}

function readSampleCacheFromDb(db: IDBDatabase): Promise<Record<string, Partial<IndexedAsset>>> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SAMPLE_CACHE, 'readonly');
    const store = tx.objectStore(STORE_SAMPLE_CACHE);
    const req = store.get('cache_v1');
    req.onsuccess = () => resolve((req.result as Record<string, Partial<IndexedAsset>>) || {});
    req.onerror = () => reject(req.error);
  });
}

function readLibrariesFromDb(db: IDBDatabase): Promise<PhotoLibrarySpace[]> {
  return new Promise((resolve, reject) => {
    if (!db.objectStoreNames.contains(STORE_LIBRARIES)) {
      resolve(DEFAULT_PHOTO_LIBRARIES);
      return;
    }
    const tx = db.transaction(STORE_LIBRARIES, 'readonly');
    const store = tx.objectStore(STORE_LIBRARIES);
    const req = store.getAll();
    req.onsuccess = () => {
      const rows = (req.result as PhotoLibrarySpace[]) || [];
      resolve(rows.length > 0 ? rows : DEFAULT_PHOTO_LIBRARIES);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveLibrariesToIndexedDB(libraries: PhotoLibrarySpace[]): Promise<void> {
  try {
    const db = await openLibraryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_LIBRARIES, 'readwrite');
      const store = tx.objectStore(STORE_LIBRARIES);
      store.clear();
      for (const lib of libraries) {
        store.put(lib);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn('IndexedDB library save fallback:', err);
  }
}

export async function upsertUserAssetsInIndexedDB(changedAssets: IndexedAsset[], strict=false): Promise<void> {
  const userAssets = changedAssets.filter((a) => a.isUserUpload);
  if (userAssets.length === 0) return;
  try {
    const db = await openLibraryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_USER_ASSETS, 'readwrite');
      const store = tx.objectStore(STORE_USER_ASSETS);
      for (const asset of userAssets) {
        store.put(asset);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    if(strict) throw err;
    console.warn('IndexedDB incremental upsert fallback:', err);
  }
}

export async function deleteUserAssetsFromIndexedDB(ids: string[], strict=false): Promise<void> {
  if (ids.length === 0) return;
  try {
    const db = await openLibraryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_USER_ASSETS, STORE_DESCRIPTIONS, ...ANDROID_STORES], 'readwrite');
      const store = tx.objectStore(STORE_USER_ASSETS);
      for (const id of ids) {
        store.delete(id);
        tx.objectStore(STORE_DESCRIPTIONS).delete(id);
        tx.objectStore('photo_features').delete(id);
        tx.objectStore('photo_queue').delete(id);
        tx.objectStore('photo_bytes').delete('pf-blob:full:' + id);
        tx.objectStore('photo_bytes').delete('pf-blob:thumb:' + id);
        // Keep only the source revision so the next automatic sync respects a removal.
        const scan = tx.objectStore('photo_sources').index('by_photo').openCursor(id);
        scan.onsuccess = () => {
          const c = scan.result;
          if (c) { c.update({stamp: c.value.stamp, removed: true}); c.continue(); }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    if(strict) throw err;
    console.warn('IndexedDB incremental delete fallback:', err);
  }
}

export async function saveUserAssetsToIndexedDB(userAssets: IndexedAsset[]): Promise<void> {
  try {
    const db = await openLibraryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_USER_ASSETS, STORE_DESCRIPTIONS, ...ANDROID_STORES], 'readwrite');
      const store = tx.objectStore(STORE_USER_ASSETS);
      // Full library replacement (e.g. restoring a backup) may reuse IDs.
      for (const name of ANDROID_STORES) tx.objectStore(name).clear();
      tx.objectStore(STORE_DESCRIPTIONS).clear();
      store.clear();
      for (const asset of userAssets) {
        store.put(asset);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn('IndexedDB user asset save fallback:', err);
  }
}

export async function saveSampleCacheToIndexedDB(
  sampleCache: Record<string, Partial<IndexedAsset>>
): Promise<void> {
  try {
    const db = await openLibraryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SAMPLE_CACHE, 'readwrite');
      const store = tx.objectStore(STORE_SAMPLE_CACHE);
      store.put(sampleCache, 'cache_v1');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn('IndexedDB sample cache save fallback:', err);
  }
}

export async function loadLibraryFromIndexedDB(): Promise<{
  userAssets: IndexedAsset[];
  sampleCache: Record<string, Partial<IndexedAsset>>;
  libraries: PhotoLibrarySpace[];
}> {
  let legacyUploads: IndexedAsset[] = [];
  let legacySamples: Record<string, Partial<IndexedAsset>> = {};

  try {
    const rawUploads = localStorage.getItem(LEGACY_UPLOADS_KEY);
    if (rawUploads) legacyUploads = JSON.parse(rawUploads);
  } catch {
    // ignore
  }
  try {
    const rawSamples = localStorage.getItem(LEGACY_SAMPLE_CACHE_KEY);
    if (rawSamples) legacySamples = JSON.parse(rawSamples);
  } catch {
    // ignore
  }

  try {
    const db = await openLibraryDb();
    let userAssets = await readAllUserAssetsFromDb(db);
    let sampleCache = await readSampleCacheFromDb(db);
    const libraries = await readLibrariesFromDb(db);
    db.close();

    // Migrate legacy localStorage data seamlessly into IndexedDB
    if (legacyUploads.length > 0 && userAssets.length === 0) {
      userAssets = legacyUploads;
      await saveUserAssetsToIndexedDB(userAssets);
      try {
        localStorage.removeItem(LEGACY_UPLOADS_KEY);
      } catch {
        // ignore
      }
    }
    if (Object.keys(legacySamples).length > 0 && Object.keys(sampleCache).length === 0) {
      sampleCache = legacySamples;
      await saveSampleCacheToIndexedDB(sampleCache);
      try {
        localStorage.removeItem(LEGACY_SAMPLE_CACHE_KEY);
      } catch {
        // ignore
      }
    }

    // Preserve newest-first upload order
    userAssets.sort((a, b) => (b.creationDate || '').localeCompare(a.creationDate || ''));
    return { userAssets, sampleCache, libraries };
  } catch {
    return { userAssets: legacyUploads, sampleCache: legacySamples, libraries: DEFAULT_PHOTO_LIBRARIES };
  }
}

export async function clearIndexedDBLibrary(): Promise<void> {
  try {
    localStorage.removeItem(LEGACY_UPLOADS_KEY);
    localStorage.removeItem(LEGACY_SAMPLE_CACHE_KEY);
  } catch {
    // ignore
  }
  try {
    const db = await openLibraryDb();
    await new Promise<void>((resolve, reject) => {
      const stores = [STORE_USER_ASSETS, STORE_SAMPLE_CACHE, STORE_DESCRIPTIONS, ...ANDROID_STORES];
      if (db.objectStoreNames.contains(STORE_LIBRARIES)) stores.push(STORE_LIBRARIES);
      const tx = db.transaction(stores, 'readwrite');
      for (const name of ANDROID_STORES) tx.objectStore(name).clear();
      tx.objectStore(STORE_USER_ASSETS).clear();
      tx.objectStore(STORE_DESCRIPTIONS).clear();
      tx.objectStore(STORE_SAMPLE_CACHE).clear();
      if (stores.includes(STORE_LIBRARIES)) {
        tx.objectStore(STORE_LIBRARIES).clear();
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // ignore
  }
  return false;
}

export async function getStorageEstimate(assets: IndexedAsset[]): Promise<StorageEstimateInfo> {
  const libraryPayloadBytes = estimateLibraryBytes(assets);
  const hasIdb = typeof indexedDB !== 'undefined';

  try {
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      return {
        backend: hasIdb ? 'IndexedDB' : 'Minne',
        libraryPayloadBytes,
        usedBytes: typeof est.usage === 'number' ? est.usage : libraryPayloadBytes,
        quotaBytes: typeof est.quota === 'number' ? est.quota : null,
      };
    }
  } catch {
    // ignore
  }

  return {
    backend: hasIdb ? 'IndexedDB' : 'Minne',
    libraryPayloadBytes,
    usedBytes: libraryPayloadBytes,
    quotaBytes: null,
  };
}

export function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Kunde inte läsa fil'));
    reader.readAsDataURL(file);
  });
}

function loadHtmlImageFromUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = url;
  });
}

function renderCanvasDataUrl(
  source: ImageBitmap | HTMLImageElement,
  width: number,
  height: number,
  quality: number
): string | null {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    return dataUrl.startsWith('data:image/') ? dataUrl : null;
  } finally {
    // Drop the backing store before decoding the next file on WebKit.
    canvas.width = canvas.height = 1;
  }
}

/**
 * Dual-tier optimizer: creates a high-res image (up to 1440px) for AI Vision & lightbox
 * AND a compact 360px grid thumbnail so 5,000+ photos render smoothly at 60fps.
 */
export async function optimizeImageFileForLibrary(
  file: File,
  maxDimension = 1440,
  quality = 0.84
): Promise<{ dataUrl: string; thumbnailUrl?: string; width?: number; height?: number }> {
  if (file.size > 0 && file.size <= 120 * 1024 && /^image\/(jpeg|png|webp)$/i.test(file.type)) {
    const dataUrl = await readFileAsDataUrl(file);
    const image=await loadHtmlImageFromUrl(dataUrl);
    return { dataUrl, thumbnailUrl: dataUrl, width:image.naturalWidth, height:image.naturalHeight };
  }

  try {
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(file);
      try {
        const target = computeScaledDimensions(bitmap.width, bitmap.height, maxDimension);
        const thumbTarget = computeScaledDimensions(bitmap.width, bitmap.height, 360);
        const dataUrl = renderCanvasDataUrl(bitmap, target.width, target.height, quality);
        const thumbnailUrl =
          renderCanvasDataUrl(bitmap, thumbTarget.width, thumbTarget.height, 0.72) || dataUrl || undefined;
        if (dataUrl) {
          return { dataUrl, thumbnailUrl, width: target.width, height: target.height };
        }
      } finally {
        bitmap.close();
      }
    }

    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await loadHtmlImageFromUrl(objectUrl);
      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      const target = computeScaledDimensions(srcW, srcH, maxDimension);
      const thumbTarget = computeScaledDimensions(srcW, srcH, 360);
      const dataUrl = renderCanvasDataUrl(img, target.width, target.height, quality);
      const thumbnailUrl =
        renderCanvasDataUrl(img, thumbTarget.width, thumbTarget.height, 0.72) || dataUrl || undefined;
      if (dataUrl) {
        return { dataUrl, thumbnailUrl, width: target.width, height: target.height };
      }
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    // Fallback to raw DataURL
  }

  const fallbackUrl = await readFileAsDataUrl(file);
  return { dataUrl: fallbackUrl, thumbnailUrl: fallbackUrl };
}

export function isSupportedImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) return true;
  return /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(file.name);
}

export interface LibraryBackupPayload {
  version: 2;
  exportedAt: string;
  libraries: PhotoLibrarySpace[];
  assets: IndexedAsset[];
}

export function serializeLibraryBackup(
  assets: IndexedAsset[],
  libraries: PhotoLibrarySpace[]
): string {
  const payload: LibraryBackupPayload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    libraries,
    assets,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseLibraryBackupJson(rawJson: string): {
  valid: boolean;
  libraries: PhotoLibrarySpace[];
  assets: IndexedAsset[];
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawJson);
    const rawAssets = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.assets)
      ? parsed.assets
      : null;

    if (!rawAssets) {
      return { valid: false, libraries: [], assets: [], error: 'Filen saknar en giltig bildlista.' };
    }

    const validAssets: IndexedAsset[] = [];
    for (const item of rawAssets) {
      if (!item || typeof item !== 'object') continue;
      if (typeof item.localIdentifier !== 'string' || typeof item.imageUrl !== 'string') continue;
      validAssets.push({
        ...item,
        libraryId: typeof item.libraryId === 'string' && item.libraryId ? item.libraryId : 'default',
        title: typeof item.title === 'string' && item.title ? item.title : 'Importerad bild',
        creationDate: typeof item.creationDate === 'string' ? item.creationDate : new Date().toISOString(),
        modificationDate: typeof item.modificationDate === 'string' ? item.modificationDate : new Date().toISOString(),
        status: item.status === 'indexed' || item.status === 'failed' ? item.status : 'pending',
      });
    }

    const rawLibs: PhotoLibrarySpace[] = Array.isArray(parsed?.libraries)
      ? parsed.libraries.filter(
          (l: any): l is PhotoLibrarySpace =>
            Boolean(l && typeof l.id === 'string' && typeof l.name === 'string')
        )
      : [];

    return {
      valid: true,
      libraries: rawLibs.length > 0 ? rawLibs : DEFAULT_PHOTO_LIBRARIES,
      assets: validAssets,
    };
  } catch (err: any) {
    return {
      valid: false,
      libraries: [],
      assets: [],
      error: err?.message || 'Kunde inte läsa JSON-säkerhetskopian.',
    };
  }
}


// Read and change the current row in a single transaction. A late save
// must not recreate a removed photo or discard a concurrent analysis/edit.
async function updateExistingPhoto(source:IndexedAsset, change:(row:IndexedAsset)=>IndexedAsset) {
  const db=await openLibraryDb();
  try{
    return await new Promise<IndexedAsset|undefined>((resolve,reject)=>{
      const tx=db.transaction(STORE_USER_ASSETS,'readwrite');
      const store=tx.objectStore(STORE_USER_ASSETS);
      const request=store.get(source.localIdentifier);
      let saved:IndexedAsset|undefined;
      request.onsuccess=()=>{
        const current:IndexedAsset|undefined=request.result;
        if(!current||current.imageUrl!==source.imageUrl)return;
        saved=change(current);
        if(saved!==current)store.put(saved);
      };
      tx.oncomplete=()=>resolve(saved);
      tx.onabort=()=>reject(tx.error??new Error('Photo update aborted'));
    });
  }finally{db.close()}
}

export function saveDeviceAnalysis(source:IndexedAsset,analysis:ImageAnalysis,colorOnly:boolean,refined=true){
  return updateExistingPhoto(source,current=>attachDeviceAnalysis(current,analysis,colorOnly,refined));
}

export function savePhotoEdits(source:IndexedAsset){
  const {searchNotes,albumCategory,isFavorite,personOrPet}=source;
  return updateExistingPhoto(source,current=>({...current,searchNotes,albumCategory,isFavorite,personOrPet}));
}
