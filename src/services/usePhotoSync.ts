import {useEffect, useRef, useState, type Dispatch, type SetStateAction} from 'react';
import {readCursor, storePhoto, unchangedSources, writeCursor, type MediaRow, type SyncCursor} from './photoStore';
import {requestPersistentStorage} from './libraryStorage';
import type {IndexedAsset} from './picfinderEngine';

type Access = 'full' | 'partial' | 'denied';
type Message = {
  request: string; error?: string; access?: Access; chunk?: string;
  page?: {rows: MediaRow[]; more: boolean; total?: number};
  photo?: {hash: string; width: number; height: number; thumbnail: string};
};
type Bridge = {postMessage: (json: string) => void; onmessage: (event: MessageEvent<string>) => void};
type GallerySetter = Dispatch<SetStateAction<IndexedAsset[]>>;
function native() { return (window as Window & {PicFinderPhotos?: Bridge}).PicFinderPhotos; }
const callbacks = new Map<string, (message: Message) => void>();

function send(action: 'status' | 'authorize' | 'settings' | 'read' | 'list', params: Record<string, string> = {}) {
  const bridge = native();
  return new Promise<Message & {full: string}>((resolve, reject) => {
    if (!bridge) return reject(new Error('unsupported'));
    bridge.onmessage = event => {
      const msg = JSON.parse(event.data) as Message;
      callbacks.get(msg.request)?.(msg);
    };
    const request = crypto.randomUUID();
    const chunks: string[] = [];
    const timeout = setTimeout(() => {
      callbacks.delete(request);
      reject(new Error('timeout'));
    }, action === 'authorize' ? 300000 : 60000);
    callbacks.set(request, msg => {
      if (msg.chunk) { chunks.push(msg.chunk); return; }
      clearTimeout(timeout);
      callbacks.delete(request);
      if (msg.error) reject(new Error(msg.error));
      else resolve({...msg, full: chunks.join('')});
    });
    try { bridge.postMessage(JSON.stringify({action, request, ...params})); }
    catch (e) { clearTimeout(timeout); callbacks.delete(request); reject(e); }
  });
}
async function loadPhoto(row: MediaRow) {
  const {photo, full} = await send('read', {id: row.id});
  if (!photo || !full) throw new Error('unreadable');
  const date = new Date(row.date || Date.now()).toISOString();
  return storePhoto({
    localIdentifier: 'user-upload-' + crypto.randomUUID(),
    imageUrl: 'data:image/jpeg;base64,' + full, thumbnailUrl: 'data:image/jpeg;base64,' + photo.thumbnail,
    width: photo.width, height: photo.height, duplicateGroup: 'sha256-' + photo.hash,
    title: row.name?.replace(/\.[^.]+$/, '') || 'Foto', libraryId: 'default', creationDate: date,
    modificationDate: date, status: 'pending', isUserUpload: true, mediaType: 'foto',
  }, row);
}

export function usePhotoSync(setItems: GallerySetter, loaded: boolean) {
  const [access, setAccess] = useState<Access>();
  const [cursor, setCursor] = useState<SyncCursor>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);
  const stopped = useRef(false);
  const alive = useRef(false);
  const revisit = useRef(false);
  const authorizing = useRef(false);
  const hidden = () => document.visibilityState === 'hidden';

  async function sync(reason: 'authorize' | 'manual' | 'resume' | 'auto') {
    if (!native() || running.current || !loaded) return;
    running.current = true;
    stopped.current = false;
    setError('');
    setBusy(true);
    let current: SyncCursor | undefined;
    let batch: IndexedAsset[] = [];
    const flush = () => {
      if (!batch.length || !alive.current) return;
      const incoming = batch;
      batch = [];
      setItems(prev => incoming.concat(prev));
    };
    try {
      if (reason === 'authorize') authorizing.current = true;
      const saved = await readCursor();
      const {access: allowed} = await send(reason === 'authorize' ? 'authorize' : 'status');
      if (!allowed || !alive.current) return;
      setAccess(allowed);
      setCursor(saved);
      if (allowed === 'denied') {
        if (reason !== 'auto' || saved) setError('Bildåtkomst saknas. Välj bilder själv eller ändra behörigheten i Android. Lokala kopior finns kvar.');
        return;
      }
      // After a user opens Android Settings to grant access, there may be
      // no previous cursor. A plain launch still never initiates a first sync.
      if (reason === 'auto' && !authorizing.current && (!saved || saved.phase === 'paused')) return;
      authorizing.current = false;
      const resume = saved && saved.access === allowed && saved.phase !== 'complete'
        && (reason === 'resume' || reason === 'auto');
      current = resume ? {...saved, phase: 'running'} : {
        before: '', scanned: 0, imported: 0, total: 0, failed: 0, phase: 'running', access: allowed,
      };
      void requestPersistentStorage();
      await writeCursor(current);
      setCursor({...current});
      while (alive.current && !hidden() && !stopped.current) {
        const {page} = await send('list', {before: current.before});
        if (!page || (page.more && !page.rows.length) || page.rows[0]?.id === current.before) throw new Error('page');
        current.total = page.total ?? current.total;
        const seen = await unchangedSources(page.rows);
        for (const [i, row] of page.rows.entries()) {
          if (!alive.current || stopped.current || hidden()) break;
          if (!seen.has(row.key)) {
            try {
              const asset = await loadPhoto(row);
              if (asset) { batch.push(asset); current.imported++; }
            } catch (e) {
              if (!(e instanceof Error && e.message === 'unreadable')) throw e;
              current.failed++;
            }
          }
          current.scanned++;
          current.before = row.id;
          if (batch.length >= 3 || i === page.rows.length - 1) {
            flush();
            await writeCursor(current);
            setCursor({...current});
            await new Promise(resolve => setTimeout(resolve, 16));
          }
        }
        if (!page.more && !hidden() && !stopped.current && alive.current) {
          current.phase = 'complete';
          current.total = current.scanned;
          break;
        }
      }
      if (stopped.current) current.phase = 'paused';
      await writeCursor(current);
      setCursor({...current});
    } catch (e) {
      if (current) {
        current.phase = 'paused';
        setCursor({...current});
        await writeCursor(current).catch(() => undefined);
      }
      if (e instanceof Error && e.message === 'permission') {
        setAccess('denied');
        setError('Bildåtkomsten ändrades. Kontrollera behörigheten och fortsätt synka.');
      } else setError(e instanceof DOMException && e.name === 'QuotaExceededError'
        ? 'Lagringen är full. Frigör utrymme och fortsätt synka.'
        : 'Synkningen avbröts. Dina sparade bilder finns kvar. Kontrollera ledigt utrymme och försök igen.');
    } finally {
      flush();
      running.current = false;
      setBusy(false);
      if (revisit.current && alive.current && !hidden()) {
        revisit.current = false;
        void sync('auto');
      }
    }
  }

  useEffect(() => {
    if (!loaded || !native()) return;
    alive.current = true;
    const onVisible = () => {
      if (!hidden()) {
        if (running.current) revisit.current = true;
        else void sync('auto');
      }
    };
    const timer = setTimeout(onVisible, 0);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive.current = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loaded]);
  return {available: !!native(), access, cursor, busy, error, loaded,
    authorize: () => sync('authorize'), refresh: () => sync('manual'), resume: () => sync('resume'),
    pause: () => { stopped.current = true; }, settings: () => {
      if (access === 'denied') authorizing.current = true;
      return send('settings').catch(() => setError('Öppna appens behörigheter i Android.'));
    }};
}
