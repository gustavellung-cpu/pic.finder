import {useEffect, useMemo, useRef, useState} from 'react';
import type {IndexedAsset, SearchOutcome} from './picfinderEngine';
import {needsPhotoDescription, readPhotoDescriptions, savePhotoDescription} from './libraryStorage';
import {descriptionBody} from './photoCandidates';
import {connectPhotos, PhotoError, requestDescription, requestMatches} from './photoCloud';
import {describedPeople, summary, type AstraMode, type PhotoDescription} from './photoDescriptions';
import {changeJob, jobs, queuePaused, setPaused, type Job} from './photoStore';

type Progress = {current: number; total: number};
type Scope = {sent: number; indexed: number; total: number};
const message = (e: unknown) => e instanceof PhotoError ? e.message :
  'Kunde inte läsa eller spara bildanalysen. Kontrollera filen och ledigt utrymme.';

export function useAndroidPhotos(items: IndexedAsset[]) {
  const [index, setIndex] = useState(new Map<string, PhotoDescription>());
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [active, setActive] = useState(false);
  const [mode, setMode] = useState<AstraMode>('persistent');
  const [paused, pauseUI] = useState(false);
  const [review, setReview] = useState(0);
  const [waiting, setWaiting] = useState(0);
  const pause = useRef(false);
  const decorated = useRef(new WeakMap<IndexedAsset, {doc: PhotoDescription; photo: IndexedAsset}>());
  const [progress, setProgress] = useState<Progress | null>(null);
  const [outcome, setOutcome] = useState<SearchOutcome | null>(null);
  const [scope, setScope] = useState<Scope | null>(null);
  const [searching, setSearching] = useState(false);
  const code = useRef('');
  const analysis = useRef<AbortController | null>(null);
  const search = useRef<AbortController | null>(null);

  useEffect(() => {
    let open = true;
    Promise.all([readPhotoDescriptions(), jobs(), queuePaused()]).then(([docs, queue, savedPause]) => {
      if (!open) return;
      pause.current = !!savedPause;
      pauseUI(!!savedPause);
      showRecovery(queue);
      setIndex(docs);
      setReady(true);
    }).catch(() => { if (open) setError('Kunde inte läsa sparade beskrivningar. Öppna appen igen.'); });
    return () => {
      open = false;
      code.current = '';
      analysis.current?.abort();
      search.current?.abort();
    };
  }, []);

  const missing = useMemo(() => items.filter(a => !index.has(a.localIdentifier)), [index, items]);
  // Keep the text searchable offline without writing derived fields over the
  // user's own annotations or the local detector's results.
  const photos = useMemo(() => items.map(asset => {
    const doc = index.get(asset.localIdentifier);
    if (!doc) return asset;
    const cached = decorated.current.get(asset);
    if (cached?.doc === doc) return cached.photo;
    const photo = {...asset, describedPeople: describedPeople(doc), descriptionText: [asset.descriptionText, descriptionBody(doc)].join(' '),
      ocrText: [asset.ocrText, summary(doc).visible_text_ocr].join(' ')};
    decorated.current.set(asset, {doc, photo});
    return photo;
  }), [index, items]);

  function clearSearch() {
    search.current?.abort();
    search.current = null;
    setSearching(false);
    setOutcome(null);
    setScope(null);
  }
  function showRecovery(queue: Job[]) {
    setReview(queue.filter(j => j.state === 'sending' || j.state === 'held').length);
    setWaiting(queue.filter(j => j.state === 'waiting').length);
  }
  function stopAnalysis() {
    // Let already accepted requests finish. Cancelling an HTTP request would
    // not undo provider charges and could lose the only retrieval receipt.
    pause.current = true;
    pauseUI(true);
    void setPaused(true).catch(report);
  }
  function disconnect() {
    if (analysis.current) stopAnalysis();
    analysis.current?.abort();
    analysis.current = null;
    setProgress(null);
    clearSearch();
    code.current = '';
    setActive(false);
    setError('');
  }
  function report(e: unknown) {
    if (e instanceof PhotoError && e.unauthorized) disconnect();
    setError(message(e));
  }
  async function connect(value: string, signal: AbortSignal, selected: AstraMode) {
    await connectPhotos(value, signal, selected);
    if (signal.aborted) return;
    code.current = value;
    setMode(selected);
    setActive(true);
    setError('');
  }

  async function analyze(assets: IndexedAsset[], allowRecovery = false) {
    if (!code.current || analysis.current || !ready || !assets.length) return;
    if (!allowRecovery && pause.current) return;
    const controller = new AbortController();
    analysis.current = controller;
    const {signal} = controller;
    setProgress({current: 1, total: assets.length});
    setError('');
    try {
      pause.current = false;
      pauseUI(false);
      await setPaused(false);
      const state = new Map((await jobs()).map(job => [job.id, job]));
      if (signal.aborted) return;
      const pending = assets.filter(a => {
        const job = state.get(a.localIdentifier);
        return !index.has(a.localIdentifier) && (allowRecovery || !job || job.state === 'pending');
      }).sort((a, b) => Number(!!state.get(b.localIdentifier)?.ticket) - Number(!!state.get(a.localIdentifier)?.ticket));
      async function one(asset: IndexedAsset) {
        const id = asset.localIdentifier;
        if (!await needsPhotoDescription(id) || signal.aborted || pause.current) return;
        const old = state.get(id);
        let ticket = old?.ticket;
        if (!ticket && !await changeJob({id, state: 'sending', mode}, [old?.state ?? 'pending'])) return;
        if (signal.aborted || pause.current) {
          if (!ticket) await changeJob({id, state: 'pending'}, ['sending']);
          return;
        }
        try {
          const doc = await requestDescription(id, asset.imageUrl, code.current, signal, mode, async value => {
            if (!await changeJob({id, state: 'waiting', ticket: value, mode}, ['sending', 'waiting'])) {
              throw new Error('Photo removed');
            }
            ticket = value;
          }, ticket);
          if (await savePhotoDescription(asset, doc)) setIndex(prev => new Map(prev).set(id, doc));
        } catch (e) {
          // A lost initial response might already have incurred a charge.
          // Only a new explicit confirmation may resend the image.
          if (!ticket || (e instanceof PhotoError && e.expired)) {
            await changeJob({id, state: 'held', mode}, ['sending', 'waiting']);
          }
          throw e;
        }
      }
      for (let i = 0; i < pending.length && !signal.aborted && !pause.current; i += 2) {
        setProgress({current: i + 1, total: pending.length});
        const batch = await Promise.allSettled(pending.slice(i, i + 2).map(one));
        const error = batch.find(r => r.status === 'rejected');
        if (error?.status === 'rejected') throw error.reason;
        await new Promise(resolve => setTimeout(resolve, 32));
      }
    } catch (e) {
      if (!signal.aborted) { stopAnalysis(); report(e); }
    } finally {
      await jobs().then(showRecovery).catch(() => undefined);
      if (analysis.current === controller) {
        analysis.current = null;
        setProgress(null);
      }
    }
  }

  async function match(query: string, scoped: IndexedAsset[]) {
    if (!code.current || search.current || !query.trim()) return;
    const controller = new AbortController();
    search.current = controller;
    const {signal} = controller;
    setError('');
    setOutcome(null);
    setScope(null);
    setSearching(true);
    try {
      const ids = scoped.map(a => a.localIdentifier);
      const {matches, candidates, indexed} = await requestMatches(query, ids, code.current, signal, mode);
      if (signal.aborted) return;
      setScope({sent: candidates, indexed, total: scoped.length});
      setOutcome({query, textOnly: false, results: matches.map(m => ({
        id: m.image_id, score: m.relevance_score / 100, lexical: 0,
        semantic: m.relevance_score / 100, matchReasons: [m.match_reason_sv],
      }))});
    } catch (e) {
      if (!signal.aborted) report(e);
    } finally {
      if (search.current === controller) { search.current = null; setSearching(false); }
    }
  }
  function removed(ids: string[]) {
    void jobs().then(showRecovery).catch(() => undefined);
    clearSearch();
    setIndex(old => {
      const next = new Map(old);
      for (const id of ids) next.delete(id);
      return next;
    });
  }

  return {photos, missing, index, active, ready, error, progress, outcome, scope, searching, paused, review, waiting, mode,
    connect, disconnect, clearSearch, stopAnalysis, analyze, match, removed, dismiss: () => setError('')};
}
export type AndroidPhotos = ReturnType<typeof useAndroidPhotos>;
