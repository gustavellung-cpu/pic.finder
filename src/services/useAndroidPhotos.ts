import {useEffect, useMemo, useRef, useState} from 'react';
import type {IndexedAsset, SearchOutcome} from './picfinderEngine';
import {needsPhotoDescription, readPhotoDescriptions, savePhotoDescription} from './libraryStorage';
import {descriptionBody} from './photoCandidates';
import {connectPhotos, PhotoError, requestDescription, requestMatches} from './photoCloud';
import type {PhotoDescription} from './photoDescriptions';

type Progress = {current: number; total: number};
type Scope = {sent: number; indexed: number; total: number};
const message = (e: unknown) => e instanceof PhotoError ? e.message :
  'Kunde inte läsa eller spara bildanalysen. Kontrollera filen och ledigt utrymme.';

export function useAndroidPhotos(items: IndexedAsset[]) {
  const [index, setIndex] = useState(new Map<string, PhotoDescription>());
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [active, setActive] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [outcome, setOutcome] = useState<SearchOutcome | null>(null);
  const [scope, setScope] = useState<Scope | null>(null);
  const [searching, setSearching] = useState(false);
  const code = useRef('');
  const analysis = useRef<AbortController | null>(null);
  const search = useRef<AbortController | null>(null);

  useEffect(() => {
    let open = true;
    readPhotoDescriptions().then(docs => {
      if (open) { setIndex(docs); setReady(true); }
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
    return {...asset, descriptionText: [asset.descriptionText, descriptionBody(doc)].join(' '),
      ocrText: [asset.ocrText, doc.visible_text_ocr].join(' ')};
  }), [index, items]);

  function clearSearch() {
    search.current?.abort();
    search.current = null;
    setSearching(false);
    setOutcome(null);
    setScope(null);
  }
  function stopAnalysis() {
    analysis.current?.abort();
    analysis.current = null;
    setProgress(null);
  }
  function disconnect() {
    stopAnalysis();
    clearSearch();
    code.current = '';
    setActive(false);
    setError('');
  }
  function report(e: unknown) {
    if (e instanceof PhotoError && e.unauthorized) disconnect();
    setError(message(e));
  }
  async function connect(value: string, signal: AbortSignal) {
    await connectPhotos(value, signal);
    if (signal.aborted) return;
    code.current = value;
    setActive(true);
    setError('');
  }

  async function analyze(assets: IndexedAsset[]) {
    if (!code.current || analysis.current || !ready || !assets.length) return;
    const controller = new AbortController();
    analysis.current = controller;
    const {signal} = controller;
    setProgress({current: 1, total: assets.length});
    setError('');
    try {
      // Check disk again before spending any tokens, including after a retry.
      const cached = await readPhotoDescriptions();
      if (signal.aborted) return;
      const pending = assets.filter(a => !cached.has(a.localIdentifier));
      for (const [i, asset] of pending.entries()) {
        if (signal.aborted) break;
        const id = asset.localIdentifier;
        setProgress({current: i + 1, total: pending.length});
        if (!await needsPhotoDescription(id) || signal.aborted) continue;
        const doc = await requestDescription(id, asset.imageUrl, code.current, signal);
        if (signal.aborted) break;
        if (await savePhotoDescription(asset, doc)) setIndex(prev => new Map(prev).set(id, doc));
      }
    } catch (e) {
      // Never retry a potentially billable operation automatically.
      if (!signal.aborted) report(e);
    } finally {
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
      const documents = await readPhotoDescriptions();
      if (signal.aborted) return;
      const docs = scoped.map(a => documents.get(a.localIdentifier)).filter((d): d is PhotoDescription => !!d);
      const {matches, candidates} = await requestMatches(query, docs, code.current, signal);
      if (signal.aborted) return;
      setScope({sent: candidates, indexed: docs.length, total: scoped.length});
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
    clearSearch();
    setIndex(old => {
      const next = new Map(old);
      for (const id of ids) next.delete(id);
      return next;
    });
  }

  return {photos, missing, index, active, ready, error, progress, outcome, scope, searching,
    connect, disconnect, clearSearch, stopAnalysis, analyze, match, removed, dismiss: () => setError('')};
}
export type AndroidPhotos = ReturnType<typeof useAndroidPhotos>;
