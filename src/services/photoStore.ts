import type {IndexedAsset} from './picfinderEngine';
import type {AstraMode} from './photoDescriptions';
import {openLibraryDb, readFileAsDataUrl} from './libraryStorage';

export type MediaRow = {id: string; key: string; stamp: string; name: string; date: number};
export type SyncCursor = {before: string; total: number; scanned: number; imported: number; failed: number;
  phase: 'running' | 'paused' | 'complete'; access: 'full' | 'partial'};
export type Job = {id: string; state: 'pending' | 'sending' | 'waiting' | 'held'; mode?: AstraMode; ticket?: string};
const QUEUE = 'photo_queue';
const STATE = 'photo_state';
const BYTES = 'photo_bytes';
const SOURCES = 'photo_sources';
const ASSETS = 'user_assets';
const DOCS = 'ai_descriptions';

async function transaction<T>(names: string[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => () => T) {
  const db = await openLibraryDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(names, mode);
      tx.onabort = () => reject(tx.error ?? new Error('Storage unavailable'));
      try {
        const finish = work(tx);
        tx.oncomplete = () => resolve(finish());
      } catch (e) { tx.abort(); reject(e); }
    });
  } finally { db.close(); }
}

function lookup<T>(name: string, key: string) {
  return transaction<T | undefined>([name], 'readonly', tx => {
    const req = tx.objectStore(name).get(key);
    return () => req.result;
  });
}
export function readCursor() { return lookup<SyncCursor>(STATE, 'scan'); }
export function writeCursor(cursor: SyncCursor) {
  return transaction([STATE], 'readwrite', tx => {
    tx.objectStore(STATE).put(cursor, 'scan');
    return () => undefined;
  });
}

export function unchangedSources(rows: MediaRow[]) {
  return transaction([SOURCES], 'readonly', tx => {
    const seen = new Set<string>();
    const store = tx.objectStore(SOURCES);
    for (const row of rows) {
      const req = store.get(row.key);
      req.onsuccess = () => { if (req.result?.stamp === row.stamp) seen.add(row.key); };
    }
    return () => seen;
  });
}

export function asBlob(dataUrl: string) {
  const comma = dataUrl.indexOf(',');
  const type = dataUrl.slice(5, dataUrl.indexOf(';'));
  if (!/^image\/[a-z0-9.+-]+$/i.test(type) || !dataUrl.slice(0, comma).endsWith(';base64')) throw new Error('Invalid image');
  const raw = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new Blob([bytes], {type});
}
export const isStored = (source: string) => source.startsWith('pf-blob:');
export async function storedBlob(source: string) {
  const bytes = await lookup<Blob>(BYTES, source);
  if (!(bytes instanceof Blob)) throw new Error('Missing local photo');
  return bytes;
}
export async function photoData(source: string) {
  return isStored(source) ? readFileAsDataUrl(await storedBlob(source)) : source;
}

// No image data in the gallery array. One transaction covers the file, preview,
// content hash, source revision and job. A failed quota check rolls all of them back.
export function storePhoto(asset: IndexedAsset, source?: MediaRow) {
  const id = asset.localIdentifier;
  const full = asBlob(asset.imageUrl);
  const thumb = asset.thumbnailUrl && asset.thumbnailUrl !== asset.imageUrl ? asBlob(asset.thumbnailUrl) : full;
  const photo = {...asset, imageUrl: 'pf-blob:full:' + id, thumbnailUrl: 'pf-blob:thumb:' + id};
  if (!/^sha256-[a-f0-9]{64}$/.test(asset.duplicateGroup || '')) throw new Error('Invalid content hash');
  return transaction<IndexedAsset | undefined>([ASSETS, BYTES, SOURCES, QUEUE], 'readwrite', tx => {
    const store = tx.objectStore(ASSETS);
    const known = store.index('by_hash').getKey(asset.duplicateGroup!);
    let imported = false;
    known.onsuccess = () => {
      if (source) tx.objectStore(SOURCES).put({id: known.result ?? id, stamp: source.stamp}, source.key);
      if (known.result !== undefined) return;
      store.add(photo);
      tx.objectStore(BYTES).add(full, photo.imageUrl);
      tx.objectStore(BYTES).add(thumb, photo.thumbnailUrl);
      tx.objectStore(QUEUE).add({id, state: 'pending'}, id);
      imported = true;
    };
    return () => imported ? photo : undefined;
  });
}

export function jobs() {
  return transaction<Job[]>([QUEUE], 'readonly', tx => {
    const request = tx.objectStore(QUEUE).getAll();
    return () => request.result;
  });
}
export function queuePaused() { return lookup<boolean>(STATE, 'paused'); }
export function setPaused(paused: boolean) {
  return transaction([STATE], 'readwrite', tx => {
    tx.objectStore(STATE).put(paused, 'paused');
    return () => undefined;
  });
}

// Compare-and-set before sending. Even a second view cannot submit an already
// claimed item or recreate a job after the user permanently deleted the photo.
export function changeJob(job: Job, from: Job['state'][]) {
  return transaction([ASSETS, DOCS, QUEUE], 'readwrite', tx => {
    const queue = tx.objectStore(QUEUE);
    const exists = tx.objectStore(ASSETS).getKey(job.id);
    const cached = tx.objectStore(DOCS).getKey(job.id);
    const prev = queue.get(job.id);
    let changed = false;
    prev.onsuccess = () => {
      if (!exists.result || cached.result || !from.includes(prev.result?.state ?? 'pending')) return;
      queue.put(job, job.id);
      changed = true;
    };
    return () => changed;
  });
}
