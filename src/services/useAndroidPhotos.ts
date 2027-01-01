import {useEffect, useMemo, useRef, useState} from 'react';
import type {IndexedAsset, SearchOutcome} from './picfinderEngine';
import {needsPhotoDescription, readPhotoDescriptions, savePhotoDescription} from './libraryStorage';
import {descriptionBody} from './photoCandidates';
import {LibrarySelector} from './photoSelection';
import {connectPhotos, PhotoError, requestDescription, requestMatches, type MatchPhase} from './photoCloud';
import {describedPeople, isBroadDescription, PHOTO_VERSION, summary, type AstraMode, type PhotoDescription} from './photoDescriptions';
import {changeJob, jobs, queuePaused, setPaused, type Job} from './photoStore';

type Progress = {current: number; total: number};
type Scope = {sent: number; indexed: number; total: number};
const message = (e: unknown) => e instanceof PhotoError ? e.message :
  'Kunde inte läsa eller spara bildanalysen. Kontrollera filen och ledigt utrymme.';

function recoveryCounts(queue: Iterable<Job | undefined>) {
  let review = 0, waiting = 0;
  for (const job of queue) {
    if (job?.state === 'sending' || job?.state === 'held') review++;
    if (job?.state === 'waiting' && job.ticket) waiting++;
  }
  return {review, waiting};
}

export function useAndroidPhotos(items: IndexedAsset[]) {
  const [index, setIndex] = useState(new Map<string, PhotoDescription>());
  const [selector]=useState(()=>new LibrarySelector());
  const [phase,setPhase]=useState<MatchPhase>('intent');
  const [recovery, setRecovery] = useState(new Map<string, Job>());
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [active, setActive] = useState(false);
  const [mode, setMode] = useState<AstraMode>('persistent');
  const [paused, pauseUI] = useState(false);
  const {review, waiting} = useMemo(() => recoveryCounts(recovery.values()), [recovery]);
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
      selector.warm(docs.size);
      setIndex(docs);
      setReady(true);
    }).catch(() => { if (open) setError('Kunde inte läsa sparade beskrivningar. Öppna appen igen.'); });
    return () => {
      open = false;
      selector.dispose();
      code.current = '';
      analysis.current?.abort();
      search.current?.abort();
    };
  }, []);

  const missing = useMemo(() => items.filter(a => !index.has(a.localIdentifier)), [index, items]);
  const upgrades=useMemo(()=>items.filter(a=>{
    const d=index.get(a.localIdentifier);
    return !!d&&(!isBroadDescription(d)||recovery.get(a.localIdentifier)?.refresh);
  }),[index,items,recovery]);
  // Keep the text searchable offline without writing derived fields over the
  // user's own annotations or the local detector's results.
  const photos = useMemo(() => items.map(asset => {
    const doc = index.get(asset.localIdentifier);
    if (!doc) return asset;
    const cached = decorated.current.get(asset);
    if (cached?.doc === doc) return cached.photo;
    const photo = {...asset, describedPeople: describedPeople(doc), descriptionText: [asset.descriptionText, descriptionBody(doc)].join(' '),
      everydayPhrases: 'everyday_user_phrasings_sv' in doc ? doc.everyday_user_phrasings_sv : undefined,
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
    setRecovery(new Map(queue.filter(j => j.refresh || j.state !== 'pending').map(j => [j.id, j])));
  }
  function pendingFor(assets: IndexedAsset[]) {
    return recoveryCounts(assets.map(a => recovery.get(a.localIdentifier)));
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

  async function analyze(assets:IndexedAsset[],allowRecovery=false,refresh=false) {
    if (!code.current || analysis.current || !ready || !assets.length) return;
    if (!allowRecovery && pause.current) return;
    clearSearch();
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
        return (refresh||!index.has(a.localIdentifier)) && (allowRecovery || !job || job.state === 'pending');
      }).sort((a, b) => Number(!!state.get(b.localIdentifier)?.ticket) - Number(!!state.get(a.localIdentifier)?.ticket));
      let completed = 0;
      async function one(asset: IndexedAsset) {
        const id = asset.localIdentifier;
        if(signal.aborted||pause.current||(!refresh&&!await needsPhotoDescription(id)))return;
        const old=state.get(id);
        const lease=crypto.randomUUID();
        let ticket=old?.ticket;
        const legacy=!!ticket&&old?.version!==PHOTO_VERSION;
        const selected=ticket&&old?.mode?old.mode:mode;
        const job:Job={id,state:ticket?'waiting':'sending',mode:selected,
          lease,leaseUntil:Date.now()+180000,refresh,version:legacy?2:PHOTO_VERSION,
          attempts:(old?.attempts??0)+Number(!ticket),ticket};
        if(!await changeJob(job,[old?.state??'pending'],old?.lease)){
          if(old?.state==='sending')throw new PhotoError('Analysen kan redan pågå. Vänta några minuter innan du försöker igen.');
          return;
        }
        if(signal.aborted||pause.current){
          if(!ticket)await changeJob({...job,state:'pending',leaseUntil:0},['sending'],lease);
          return;
        }
        try {
          const doc=await requestDescription(id,asset.imageUrl,code.current,signal,selected,async value=>{
            if(!await changeJob({...job,state:'waiting',ticket:value},['sending','waiting'],lease))throw Error('Missing local photo');
            ticket=value;
          },ticket,legacy);
          if(await savePhotoDescription(asset,doc,lease)){
            selector.put(doc);
            if (!signal.aborted) {
              setIndex(prev=>new Map(prev).set(id,doc));
              completed++;
              setProgress({current: Math.min(completed + 1, pending.length), total: pending.length});
            }
          }
        } catch(e) {
          // A lost submission may have incurred a charge. An explicit decision
          // is required to send it again. A receipt can instead be polled safely.
          if(!ticket||(e instanceof PhotoError&&e.expired)){
            await changeJob({...job,state:'held',ticket:undefined,leaseUntil:0},['sending','waiting'],lease);
          }
          throw e;
        }
      }
      for (let i = 0; i < pending.length && !signal.aborted && !pause.current; i += 2) {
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
    setPhase('intent');
    setSearching(true);
    try {
      const ids = scoped.map(a => a.localIdentifier);
      const {matches,candidates,indexed}=await requestMatches(query,ids,code.current,signal,mode,index,selector,
        next=>{if(!signal.aborted)setPhase(next)});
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
    selector.remove(ids);
    void jobs().then(showRecovery).catch(() => undefined);
    clearSearch();
    setIndex(old => {
      const next = new Map(old);
      for (const id of ids) next.delete(id);
      return next;
    });
  }

  return {photos, missing, upgrades, phase, index, active, ready, error, progress, outcome, scope, searching, paused, review, waiting, pendingFor, mode,
    connect, disconnect, clearSearch, stopAnalysis, analyze, match, removed, dismiss: () => setError('')};
}
export type AndroidPhotos = ReturnType<typeof useAndroidPhotos>;
