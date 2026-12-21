import {Gallery} from './Gallery';
import {PhotoDetailModal} from './components/PhotoDetailModal';
import {useDeviceIndex} from './services/useDeviceIndex';
import {DEVICE_MODEL,COLOR_MODEL} from './services/deviceVision';
import {aiFetch,setPaidSession,enableCloudAI} from './aiFetch';
import React, { useState, useEffect, useRef } from 'react';
import {
  Smartphone,
  Terminal,
  FileCode,
  Database,
  Sparkles,
  Wifi,
  WifiOff,
  CheckCircle2,
  Sun,
  Moon,
  Palette,
  Crown,
  MessageSquareText,
} from 'lucide-react';
import { INITIAL_SAMPLE_PHOTOS } from './data/samplePhotos';
import {
  DEFAULT_PHOTO_LIBRARIES,
  IndexedAsset,
  PhotoLibrarySpace,
  SearchResult,
  SearchOutcome,
  SearchIntentHints,
  LexicalScoreDetail,
  buildSearchDocument,
  computeLexicalDetails,
  filterAssetsByLibrary,
  rankByReferenceImageVector,
  rankSearchResults,
  normalizeVector,
} from './services/picfinderEngine';
import { AskPicFinderPage } from './components/AskPicFinderPage';
import { PhoneSimulator } from './components/PhoneSimulator';
import { BackendApiTester } from './components/BackendApiTester';
import { AndroidCodeViewer } from './components/AndroidCodeViewer';
import { DatabaseInspector } from './components/DatabaseInspector';
import { IosAppearanceModal } from './components/IosAppearanceModal';
import { PaywallModal } from './components/PaywallModal';
import {
  clearIndexedDBLibrary,
  deleteUserAssetsFromIndexedDB,
  getStorageEstimate,
  isSupportedImageFile,
  loadLibraryFromIndexedDB,
  optimizeImageFileForLibrary,
  parseLibraryBackupJson,
  requestPersistentStorage,
  saveLibrariesToIndexedDB,
  saveSampleCacheToIndexedDB,
  saveUserAssetsToIndexedDB,
  upsertUserAssetsInIndexedDB,
  StorageEstimateInfo,
} from './services/libraryStorage';
import {
  FREE_SEARCH_LIMIT,
  PaymentMethod,
  PRO_PLAN_PRICE_SEK,
  SubscriptionState,
  createInitialSubscriptionState,
  getRemainingFreeSearches,
} from './services/subscription';
import {
  buildGooglePayPaymentDataRequest,
  type PayoutAccountSummary,
  type RevenueSummary,
  type RevenueTransaction,
} from './services/payments';

const LOCAL_STORAGE_THEME_KEY = 'picfinder_ios_theme';
const LOCAL_STORAGE_VECTOR_DIM_KEY = 'picfinder_vector_dim';
const LOCAL_STORAGE_ACTIVE_LIB_KEY = 'picfinder_active_library_id';

function buildSampleAssetRecords(
  sampleCache: Record<string, Partial<IndexedAsset>> = {}
): IndexedAsset[] {
  return INITIAL_SAMPLE_PHOTOS.map((s) => {
    const cached = sampleCache[s.id];
    const analysis = cached?.analysis || s.analysis;
    const ocrText = typeof cached?.ocrText === 'string' ? cached.ocrText : s.ocrText;
    const doc = cached?.searchDocument || buildSearchDocument(analysis, ocrText, new Date(s.created));
    const hasCachedVector = cached?.embeddingModel === "text-embedding-3-large" && Array.isArray(cached?.embedding) && cached.embedding.length > 0;
    const defaultLib = s.albumCategory === 'Dokument' ? 'work-docs' : 'default';
    return {
      localIdentifier: s.id,
      libraryId: cached?.libraryId || defaultLib,
      imageUrl: s.imageUrl,
      title: cached?.title || s.title,
      creationDate: s.created,
      modificationDate: s.created,
      status: hasCachedVector ? 'indexed' : 'pending',
      isFavorite: typeof cached?.isFavorite === 'boolean' ? cached.isFavorite : s.isFavorite ?? false,
      personOrPet: cached?.personOrPet ?? s.personOrPet,
      duplicateGroup: s.duplicateGroup,
      albumCategory: s.albumCategory,
      isUserUpload: false,
      mediaType: analysis.mediaType,
      descriptionText: analysis.description,
      analysis,
      ocrText,
      searchDocument: doc,
      embedding: hasCachedVector ? cached!.embedding : undefined,
      embeddingModel: hasCachedVector ? cached?.embeddingModel || 'text-embedding-3-large' : undefined,
      analysisModel: cached?.analysisModel || 'gpt-6.3-astra',
      indexedAt: cached?.indexedAt,
    };
  });
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'gallery'|'ask'|'simulator'|'api'|'code'|'db'>('gallery');
  const [detail,show]=useState('');
  const [aiError,unavailable]=useState(false);
  const [libraries, setLibraries] = useState<PhotoLibrarySpace[]>(DEFAULT_PHOTO_LIBRARIES);
  const [activeLibraryId, setActiveLibraryId] = useState<string>(() => {
    try {
      return localStorage.getItem(LOCAL_STORAGE_ACTIVE_LIB_KEY) || 'all';
    } catch {
      return 'all';
    }
  });
  const [vectorDimension, setVectorDimension] = useState<768 | 1536 | 3072>(() => {
    try {
      const saved = Number(localStorage.getItem(LOCAL_STORAGE_VECTOR_DIM_KEY));
      return saved === 768 || saved === 3072 ? saved : 1536;
    } catch {
      return 1536;
    }
  });
  const [assets, setAssets] = useState<IndexedAsset[]>(() => buildSampleAssetRecords());
  const [searchOutcome, setSearchOutcome] = useState<SearchOutcome | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [indexingPhase, setIndexingPhase] = useState<'idle' | 'scanning' | 'indexing' | 'paused' | 'finished'>('idle');
  const [indexingProgress, setIndexingProgress] = useState({ done: 0, total: 0 });
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null);
  const [storageInfo, setStorageInfo] = useState<StorageEstimateInfo | null>(null);
  const [pauseReason, setPauseReason] = useState('');
  const [isOfflineMode, setIsOfflineMode] = useState(true);
  const localIndex=useDeviceIndex(assets,setAssets,isOfflineMode);
  const switchMode=()=>{
    if(isOfflineMode && !confirm('Slå på OpenAI för den här sessionen? Sökningar och valda bilder kan skickas till servern och förbruka API-krediter.'))return;
    enableCloudAI(isOfflineMode);
    setIsOfflineMode(!isOfflineMode);
    setSearchOutcome(null);
  };
  useEffect(()=>{enableCloudAI(!isOfflineMode)},[isOfflineMode]);
  const [serverOnline, setServerOnline] = useState(true);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionState>(() => createInitialSubscriptionState());
  const [payoutStatus, setPayoutStatus] = useState<PayoutAccountSummary | null>(null);
  const [revenueData, setRevenueData] = useState<{
    summary: RevenueSummary;
    transactions: RevenueTransaction[];
  } | null>(null);
  const [ownerToken, setOwnerToken] = useState<string | null>(null);
  const [ownerAuthStatus, setOwnerAuthStatus] = useState<{
    lockEnabled: boolean;
    unlocked: boolean;
    source: 'env' | 'claimed' | 'none';
  }>({ lockEnabled: false, unlocked: true, source: 'none' });
  const [showPaywallModal, setShowPaywallModal] = useState(false);
  const [blockedSearchAction, setBlockedSearchAction] = useState<{
    type: 'search' | 'ask';
    query: string;
  } | null>(null);
  const [resumedAskRequest, setResumedAskRequest] = useState<{ id: number; query: string } | null>(null);
  const isCancelledRef = useRef(false);
  const assetsRef = useRef<IndexedAsset[]>([]);
  assetsRef.current = assets;
  const activeLibraryIdRef = useRef<string>(activeLibraryId);
  activeLibraryIdRef.current = activeLibraryId;
  const vectorDimRef = useRef<768 | 1536 | 3072>(vectorDimension);
  vectorDimRef.current = vectorDimension;
  const subscriptionRef = useRef<SubscriptionState>(subscription);
  subscriptionRef.current = subscription;
  const ownerTokenRef = useRef<string | null>(ownerToken);
  ownerTokenRef.current = ownerToken;

  const activeAssets = React.useMemo(
    () => filterAssetsByLibrary(assets, activeLibraryId),
    [assets, activeLibraryId]
  );

  // iOS Theme selection: Light or Dark mode. Modal pops up on first launch if not yet chosen.
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_THEME_KEY);
    return (saved as 'light' | 'dark') || 'dark';
  });
  const [showAppearanceModal, setShowAppearanceModal] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const handleSelectTheme = (newTheme: 'light' | 'dark') => {
    setTheme(newTheme);
    localStorage.setItem(LOCAL_STORAGE_THEME_KEY, newTheme);
  };

  // Initialize from high-capacity IndexedDB v2 + sample photos
  useEffect(() => {
    let active = true;
    (async () => {
      const { userAssets: savedUploads, sampleCache, libraries: savedLibraries } = await loadLibraryFromIndexedDB();
      if (!active) return;

      if (savedLibraries.length > 0) {
        setLibraries(savedLibraries);
      }
      const initialRecords = buildSampleAssetRecords(sampleCache);
      const combined = [...savedUploads.map(a => (a.embeddingModel === 'text-embedding-3-large' || a.analysisModel===DEVICE_MODEL || a.analysisModel===COLOR_MODEL) && a.analysis ? a :
        {...a, embedding:undefined, embeddingModel:undefined, status:'pending' as const}), ...initialRecords];
      setAssets(combined);
      getStorageEstimate(combined).then((est) => active && setStorageInfo(est));
      if (!isOfflineMode && activeTab!=='gallery' && combined.some(a=>a.isUserUpload && a.status==='pending') && confirm('Analysera väntande bilder med OpenAI? Nedskalade bilder och sökdata skickas till servern.')) runIndexingQueue(combined);
    })();
    return () => {
      active = false;
    };
  }, []);

  const buildOwnerHeaders = (extra?: Record<string, string>, tokenOverride?: string | null) => {
    const token = tokenOverride !== undefined ? tokenOverride : ownerTokenRef.current;
    return {
      ...(extra || {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  const refreshOwnerAuthStatus = async (tokenOverride?: string | null) => {
    try {
      const res = await fetch('/api/payments/owner/status', {
        headers: buildOwnerHeaders(undefined, tokenOverride),
      });
      if (res.ok) {
        const data = await res.json();
        const nextStatus = {
          lockEnabled: Boolean(data.lockEnabled),
          unlocked: Boolean(data.unlocked),
          source: (data.source || 'none') as 'env' | 'claimed' | 'none',
        };
        setOwnerAuthStatus(nextStatus);
        return nextStatus;
      }
    } catch {
      // Ignore transient errors
    }
    return null;
  };

  const refreshPayoutStatus = async (tokenOverride?: string | null) => {
    try {
      const res = await fetch('/api/payments/payout-status', {
        headers: buildOwnerHeaders(undefined, tokenOverride),
      });
      if (res.ok) {
        const data: PayoutAccountSummary = await res.json();
        setPayoutStatus(data);
      }
    } catch {
      // Ignore transient network errors on initial load
    }
  };

  const refreshRevenueSummary = async (tokenOverride?: string | null) => {
    try {
      const res = await fetch('/api/payments/revenue', {
        headers: buildOwnerHeaders(undefined, tokenOverride),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.summary && Array.isArray(data?.transactions)) {
          setRevenueData({ summary: data.summary, transactions: data.transactions });
        }
      } else if (res.status === 401) {
        setRevenueData(null);
      }
    } catch {
      // Ignore transient network errors on initial load
    }
  };

  // Check backend server health, owner lock status, payout status & buyer revenue ledger
  useEffect(() => {
    fetch('/v1/health')
      .then((res) => res.json())
      .then(data => {
        setServerOnline(true);
        const invalid=!data.hasApiKey || Object.values(data.modelAccess||{}).includes('http_401');
        unavailable(invalid);
        if(invalid)setIsOfflineMode(true);
      })
      .catch(() => setServerOnline(false));

    void refreshPayoutStatus();
    void refreshOwnerAuthStatus().then((status) => {
      if (status && (!status.lockEnabled || status.unlocked)) {
        void refreshRevenueSummary();
      }
    });
  }, []);

  const [waitingForStripe,setWaitingForStripe]=useState(false);
  const refreshAccess = async () => {
    const next=createInitialSubscriptionState();
    try {
      const result=await fetch('/api/access',{cache:'no-store'});
      if(result.ok){
        const data=await result.json();
        next.isPro=data.isPro===true;
        next.searchesUsed=Number(data.searchesUsed)||0;
      }
    } catch { /* Offline clients have local search only. */ }
    setPaidSession(next.isPro);
    subscriptionRef.current=next;
    setSubscription(next);
    return next.isPro;
  };
  useEffect(()=>{
    const sync=()=>{void refreshAccess()};
    const denied=()=>{setShowPaywallModal(true);sync()};
    sync();
    const timer=setInterval(sync,60000);
    window.addEventListener('focus',sync);
    window.addEventListener('pf-access',sync);
    window.addEventListener('pf-denied',denied);
    return ()=>{
      clearInterval(timer);
      window.removeEventListener('focus',sync);
      window.removeEventListener('pf-access',sync);
      window.removeEventListener('pf-denied',denied);
    };
  },[]);

  useEffect(()=>{
    if(!waitingForStripe)return;
    if(subscription.isPro){
      setWaitingForStripe(false);
      setShowPaywallModal(false);
      setToastMessage('Betalning bekräftad! PicFinder Pro är aktivt.');
      setTimeout(()=>setToastMessage(null),5000);
      return;
    }
    const timer=setInterval(()=>{if(!document.hidden)void refreshAccess()},4000);
    const stop=setTimeout(()=>setWaitingForStripe(false),180000);
    return ()=>{clearInterval(timer);clearTimeout(stop)};
  },[waitingForStripe,subscription.isPro]);

  // Verify returning Stripe Checkout session server-side before activating Pro
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const checkoutState = params.get('checkout');
    const sessionId = params.get('session_id');

    if (!checkoutState) return;

    const cleanUrl = () => {
      const url = new URL(window.location.href);
      url.searchParams.delete('checkout');
      url.searchParams.delete('session_id');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    };

    if (checkoutState === 'cancelled') {
      cleanUrl();
      setToastMessage('Betalningen avbröts. Ingen debitering gjordes.');
      setTimeout(() => setToastMessage(null), 4000);
      return;
    }

    if (checkoutState === 'success' && sessionId) {
      setToastMessage('Bekräftar betalningen med Stripe…');
      let active = true;
      (async () => {
        try {
          let verified=false;
          for(let retry=0;active&&retry<6;retry++){
            if(retry)await new Promise(resolve=>setTimeout(resolve,1500));
            if(!active)return;
            const res=await fetch('/api/payments/verify-session?session_id='+encodeURIComponent(sessionId),{cache:'no-store'});
            if(!res.ok)break;
            if((await res.json()).verified===true){verified=true;break}
          }
          if(!active)return;
          if(verified && await refreshAccess()){
            setShowPaywallModal(false);
            setToastMessage(`Betalning bekräftad! PicFinder Pro aktiverat (${PRO_PLAN_PRICE_SEK} kr/mån).`);
            void refreshPayoutStatus();
            void refreshRevenueSummary();
          } else {
            setToastMessage('Ingen betalningsbekräftelse ännu. Betala inte igen.');
          }
        } catch {
          if (active) {
            setToastMessage('Nätverksfel vid verifiering av betalning.');
          }
        } finally {
          if(!active)return;
          cleanUrl();
          setTimeout(() => setToastMessage(null), 4500);
        }
      })();
      return () => {
        active = false;
      };
    }

    cleanUrl();
  }, []);

  // Refresh storage usage estimate whenever library size changes
  useEffect(() => {
    if (assets.length > 0) {
      getStorageEstimate(assets).then(setStorageInfo);
    }
  }, [assets.length]);

  // Incremental persistence helpers for multi-thousand-photo IndexedDB performance
  const persistSampleCache = async (allAssets: IndexedAsset[]) => {
    const sampleCache: Record<string, Partial<IndexedAsset>> = {};
    for (const a of allAssets) {
      if (!a.isUserUpload && (a.status === 'indexed' || a.libraryId || a.isFavorite)) {
        sampleCache[a.localIdentifier] = {
          libraryId: a.libraryId,
          personOrPet: a.personOrPet,
          title: a.title,
          isFavorite: a.isFavorite,
          analysis: a.analysis,
          ocrText: a.ocrText,
          searchDocument: a.searchDocument,
          embedding: a.embedding,
          embeddingModel: a.embeddingModel,
          analysisModel: a.analysisModel,
          indexedAt: a.indexedAt,
        };
      }
    }
    if (Object.keys(sampleCache).length > 0) {
      await saveSampleCacheToIndexedDB(sampleCache);
    }
  };

  const persistChangedAssets = async (
    changedAssets: IndexedAsset[],
    allAssets: IndexedAsset[],
    includeSamples = true
  ) => {
    try {
      const changedUserUploads = changedAssets.filter((a) => a.isUserUpload);
      if (changedUserUploads.length > 0) {
        await upsertUserAssetsInIndexedDB(changedUserUploads);
      }
      if (includeSamples && changedAssets.some((a) => !a.isUserUpload)) {
        await persistSampleCache(allAssets);
      }
      const est = await getStorageEstimate(allAssets);
      setStorageInfo(est);
    } catch (e) {
      console.warn('Could not persist incremental library update:', e);
    }
  };

  // Save full user uploads & sample cache (used on backup restore / full sync)
  const saveUserUploadsToStorage = async (allAssets: IndexedAsset[]) => {
    try {
      const userUploads = allAssets.filter((a) => a.isUserUpload);
      await saveUserAssetsToIndexedDB(userUploads);
      await persistSampleCache(allAssets);
      const est = await getStorageEstimate(allAssets);
      setStorageInfo(est);
    } catch (e) {
      console.warn('Could not persist library to IndexedDB:', e);
    }
  };

  const isGenericTitle = (title: string): boolean => {
    const t = title.trim();
    return (
      t.length <= 3 ||
      /^(img|pxl|dsc|photo|image|screenshot|skärmavbild|bild)[\s_-]*\d*$/i.test(t) ||
      /^\d{6,}$/.test(t)
    );
  };

  const mapSuggestedAlbum = (suggested?: string, fallback?: string): string | undefined => {
    if (!suggested) return fallback;
    const lower = suggested.toLowerCase();
    if (/hund|katt|djur|pet|husdjur/.test(lower)) return 'Husdjur';
    if (/kvitto|dokument|kod|skärm|text|kontor/.test(lower)) return 'Dokument';
    if (/mat|fika|kafé|frukost|dryck/.test(lower)) return 'Fika';
    if (/natur|fjäll|skog|berg|hav|strand/.test(lower)) return 'Natur';
    if (/resa|resor|bil|gata|stad|semester/.test(lower)) return 'Resor';
    return fallback;
  };

  // High-throughput indexing engine pipeline (5 concurrent workers + incremental IndexedDB checkpoints)
  const runIndexingQueue = async (
    targetAssets: IndexedAsset[],
    forceSkipCache = false,
    dimensionOverride?: 768 | 1536 | 3072
  ) => {
    isCancelledRef.current = false;
    setIndexingPhase('scanning');

    await new Promise((r) => setTimeout(r, 80));
    if (isCancelledRef.current) return;

    const pending = targetAssets.filter(a => (a.status === 'pending' || a.status === 'failed'));
    if (isOfflineMode) { setIndexingPhase('finished'); return; }
    const indexed = new Map(targetAssets.filter(a=>a.duplicateGroup && a.analysis && a.embedding?.length).map(a=>[a.duplicateGroup!,Promise.resolve(a)]));
    if (pending.length === 0) {
      setIndexingProgress({ done: targetAssets.length, total: targetAssets.length });
      setIndexingPhase('finished');
      return;
    }

    const activeDim = dimensionOverride || vectorDimRef.current || 1536;
    setIndexingProgress({ done: 0, total: pending.length });
    setIndexingPhase('indexing');

    let currentList = [...targetAssets];
    const dirtyBuffer: IndexedAsset[] = [];
    let done = 0;
    let cursor = 0;

    async function indexSingleItem(item: IndexedAsset) {
      try {
        const isLocal=item.analysisModel===DEVICE_MODEL || item.analysisModel===COLOR_MODEL;
        let analysis = isLocal?undefined:item.analysis;
        let documentProof=item.documentProof;
        let ocrText = item.ocrText || '';
        let doc = item.searchDocument;
        let updatedTitle = item.title;
        let updatedAlbum = item.albumCategory;
        let itemError: string | undefined;

        if (!analysis && !isOfflineMode) {
          const analyzeRes = await aiFetch('/v1/analyze', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageBase64: item.thumbnailUrl || item.imageUrl,
              detailLevel: 'fast',
              language: 'sv',
              includeAesthetics: true,
              skipCache: forceSkipCache,
            }),
          });
          const analyzeData = await analyzeRes.json().catch(() => ({}));
          if (!analyzeRes.ok || !analyzeData.analysis) {
            itemError = analyzeData?.message || `Bildanalys misslyckades (HTTP ${analyzeRes.status})`;
          } else {
            analysis = analyzeData.analysis;
            documentProof=analyzeData.proof;
            if (analysis?.visibleText && typeof analysis.visibleText === 'string') {
              ocrText = analysis.visibleText.trim();
            }
            if (analysis?.suggestedTitle && (item.isUserUpload ? isGenericTitle(item.title) : !item.title)) {
              updatedTitle = analysis.suggestedTitle;
            }
            if (item.isUserUpload && analysis?.aesthetics?.suggestedAlbum) {
              updatedAlbum = mapSuggestedAlbum(analysis.aesthetics.suggestedAlbum, updatedAlbum);
            }
          }
        }

        if (analysis && !doc) {
          doc = buildSearchDocument(analysis, ocrText, new Date(item.creationDate));
        }

        // Multimodal vectorization (image + structured search document) at active dimension (768/1536/3072)
        let vector: number[] = [];
        if (!isOfflineMode && analysis) {
          try {
            let embedRes = await aiFetch('/v1/embed', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                texts: [buildSearchDocument(analysis)], proof:documentProof,
                
                taskType: 'RETRIEVAL_DOCUMENT',
                outputDimensionality: activeDim,
              }),
            });
            let embedData = await embedRes.json().catch(() => ({}));

            if (embedRes.ok && embedData.vectors && embedData.vectors[0]) {
              vector = normalizeVector(embedData.vectors[0]);
            }
          } catch (embedErr) {
            console.warn('Vector embedding failed:', embedErr);
          }
        }

        const updatedItem: IndexedAsset = {
          ...item,
          title: updatedTitle,
          albumCategory: updatedAlbum,
          mediaType: analysis?.mediaType || item.mediaType,
          status: !analysis || !vector.length ? 'failed' : 'indexed',
          descriptionText: analysis?.description || item.descriptionText,
          analysis, documentProof,
          ocrText,
          searchDocument: doc,
          embedding: vector.length > 0 ? vector : undefined,
          embeddingModel: vector.length > 0 ? 'text-embedding-3-large' : undefined,
          analysisModel: item.analysis ? item.analysisModel : analysis ? 'gpt-6.3-astra' : undefined,
          lastError: itemError,
          indexedAt: new Date().toISOString(),
        };

        currentList = currentList.map((a) => (a.localIdentifier === item.localIdentifier ? updatedItem : a));
        dirtyBuffer.push(updatedItem);
      } catch (err: any) {
        console.error('Failed to index item:', item.localIdentifier, err);
        const failedItem: IndexedAsset = {
          ...item,
          status: 'failed',
          lastError: err?.message || 'Fel vid indexering',
        };
        currentList = currentList.map((a) => (a.localIdentifier === item.localIdentifier ? failedItem : a));
        dirtyBuffer.push(failedItem);
      } finally {
        done++;
        setIndexingProgress({ done, total: pending.length });
        setAssets([...currentList]);
        if (done % 5 === 0 && dirtyBuffer.length > 0) {
          const flush = dirtyBuffer.splice(0, dirtyBuffer.length);
          void persistChangedAssets(flush, currentList, false);
        }
      }
    }

    const concurrency = Math.min(pending.length, pending.length > 3 ? 5 : 2);
    async function worker() {
      while (cursor < pending.length) {
        if (isCancelledRef.current) return;
        const nextItem = pending[cursor++];
        if (nextItem) {
          const key=nextItem.duplicateGroup;
          const previous=key?.startsWith('sha256-') ? indexed.get(key) : undefined;
          if(previous){
            const copy=await previous;
            if(copy.analysis && copy.embedding?.length){
              const reused={...nextItem,documentProof:copy.documentProof,analysis:copy.analysis,embedding:copy.embedding,embeddingModel:copy.embeddingModel,
                analysisModel:copy.analysisModel,ocrText:copy.ocrText,descriptionText:copy.descriptionText,
                albumCategory:copy.albumCategory,mediaType:copy.mediaType,status:'indexed' as const,
                searchDocument:buildSearchDocument(copy.analysis,copy.ocrText || '',new Date(nextItem.creationDate))};
              currentList=currentList.map(a=>a===nextItem?reused:a);
              dirtyBuffer.push(reused);
              setIndexingProgress({done:++done,total:pending.length});
              setAssets([...currentList]);
              continue;
            }
          }
          const work=indexSingleItem(nextItem).then(()=>currentList.find(a=>a.localIdentifier===nextItem.localIdentifier)!);
          if(key) indexed.set(key,work);
          await work;
          await new Promise((r) => setTimeout(r, 40));
        }
      }
    }

    await Promise.all(Array.from({ length: concurrency }, () => worker()));

    const remainingDirty = dirtyBuffer.splice(0, dirtyBuffer.length);
    if (isCancelledRef.current) {
      setIndexingPhase('paused');
      setPauseReason('Indexeringen är pausad av användaren.');
      await persistChangedAssets(remainingDirty, currentList, true);
      return;
    }

    setIndexingPhase('finished');
    await persistChangedAssets(remainingDirty, currentList, true);
  };

  // Rescan a single photo freshly with OpenAI Vision + Multimodal Embedding
  const handleRescanAsset = async (id: string) => {
    const target = assets.find((a) => a.localIdentifier === id);
    if (!target) return;
    if (isOfflineMode) {
      setToastMessage('Stäng av Offline-läge för att skanna om bilden med OpenAI AI.');
      setTimeout(() => setToastMessage(null), 3500);
      return;
    }

    const clearedList = assets.map((a) =>
      a.localIdentifier === id
        ? {
            ...a,
            status: 'pending' as const,
            analysis: undefined,
            ocrText: '',
            searchDocument: undefined,
            embedding: undefined,
            lastError: undefined,
          }
        : a
    );
    setAssets(clearedList);
    await runIndexingQueue(clearedList, true);
    setToastMessage('Bilden har skannats om med hög precision via OpenAI AI.');
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Batch rescan selected photos
  const handleBatchRescan = async (ids: string[]) => {
    if (ids.length === 0) return;
    if (isOfflineMode) {
      setToastMessage('Stäng av Offline-läge för att skanna om markerade bilder.');
      setTimeout(() => setToastMessage(null), 3500);
      return;
    }
    const idSet = new Set(ids);
    const clearedList = assets.map((a) =>
      idSet.has(a.localIdentifier)
        ? {
            ...a,
            status: 'pending' as const,
            analysis: undefined,
            ocrText: '',
            searchDocument: undefined,
            embedding: undefined,
            lastError: undefined,
          }
        : a
    );
    setAssets(clearedList);
    await runIndexingQueue(clearedList, true);
    setToastMessage(`${ids.length} foton har skannats om med OpenAI AI.`);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Rescan the entire photo library freshly via OpenAI Vision
  const handleRescanAll = async () => {
    if (isOfflineMode) {
      setToastMessage('Stäng av Offline-läge för att skanna om hela biblioteket.');
      setTimeout(() => setToastMessage(null), 3500);
      return;
    }

    await saveSampleCacheToIndexedDB({});

    const clearedList = assets.map((a) => ({
      ...a,
      status: 'pending' as const,
      analysis: undefined,
      ocrText: '',
      searchDocument: undefined,
      embedding: undefined,
      lastError: undefined,
    }));
    setAssets(clearedList);
    await runIndexingQueue(clearedList, true);
    setToastMessage('Hela biblioteket har skannats om med OpenAI AI.');
    setTimeout(() => setToastMessage(null), 3500);
  };

  const tryConsumeSearch = (rawQuery: string, source: 'search' | 'ask' = 'search'): boolean => {
    if (isOfflineMode || !rawQuery.trim() || getRemainingFreeSearches(subscriptionRef.current)>0) return true;
    setBlockedSearchAction({ type: source, query: rawQuery.trim() });
    setShowPaywallModal(true);
    return false;
  };

  const loadGooglePayScript = (): Promise<any> => {
    if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
    const w = window as any;
    if (w.google?.payments?.api?.PaymentsClient) {
      return Promise.resolve(w.google.payments.api);
    }
    return new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-google-pay-js="1"]');
      if (existing) {
        existing.addEventListener('load', () => resolve((window as any).google?.payments?.api));
        existing.addEventListener('error', () => reject(new Error('Kunde inte ladda Google Pay.')));
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://pay.google.com/gp/p/js/pay.js';
      script.async = true;
      script.setAttribute('data-google-pay-js', '1');
      script.onload = () => {
        const api = (window as any).google?.payments?.api;
        if (api) resolve(api);
        else reject(new Error('Google Pay API är inte tillgängligt.'));
      };
      script.onerror = () => reject(new Error('Kunde inte ladda Google Pay.'));
      document.head.appendChild(script);
    });
  };

  const completeProActivation = async (_options: { email?: string; paymentMethod: PaymentMethod }, toast: string) => {
    if(!await refreshAccess()){
      setShowPaywallModal(false);
      setToastMessage('Ingen bekräftad Pro-behörighet ännu. Betala inte igen.');
      return;
    }
    setShowPaywallModal(false);
    setToastMessage(toast);
    setTimeout(() => setToastMessage(null), 5000);

    const pending = blockedSearchAction;
    setBlockedSearchAction(null);
    if (pending) {
      if (pending.type === 'search') {
        void executeSearch(pending.query);
      } else {
        setResumedAskRequest({ id: Date.now(), query: pending.query });
      }
    }
  };

  const handleActivatePro = async (options: { email?: string; paymentMethod: PaymentMethod }) => {
    // Attempt direct Google Pay Web sheet when Merchant ID + Publishable Key + Stripe Secret are all live
    if (
      options.paymentMethod === 'google_pay' &&
      payoutStatus?.stripeConfigured &&
      payoutStatus?.googlePayConfigured &&
      payoutStatus?.googlePayMerchantId &&
      payoutStatus?.stripePublishableKey
    ) {
      try {
        const gpayApi = await loadGooglePayScript();
        const client = new gpayApi.PaymentsClient({
          environment: payoutStatus.googlePayEnvironment || 'TEST',
        });
        const paymentDataRequest = buildGooglePayPaymentDataRequest({
          merchantId: payoutStatus.googlePayMerchantId,
          merchantName: payoutStatus.merchantDisplayName || 'PicFinder Pro',
          stripePublishableKey: payoutStatus.stripePublishableKey,
          priceSek: PRO_PLAN_PRICE_SEK,
        });
        const paymentData = await client.loadPaymentData(paymentDataRequest);
        const token = paymentData?.paymentMethodData?.tokenizationData?.token;
        const chargeRes = await fetch('/api/payments/google-pay-charge', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ token, email: options.email }),
        });
        const chargeData = await chargeRes.json().catch(() => ({}));
        if (!chargeRes.ok || !chargeData?.verified) {
          throw new Error(chargeData?.message || 'Google Pay-betalningen kunde inte slutföras.');
        }
        await completeProActivation(
          options,
          `Betalning godkänd via Google Pay! PicFinder Pro aktiverat (${PRO_PLAN_PRICE_SEK} kr/mån).`
        );
        void refreshPayoutStatus();
        void refreshRevenueSummary();
        return;
      } catch (err: any) {
        if (err?.statusCode === 'CANCELED') {
          throw new Error('Google Pay-betalningen avbröts.');
        }
        throw err;
      }
    }

    const linked=payoutStatus?.stripeRecoveryReady;
    const tab=linked?window.open('about:blank','_blank'):null;
    if(linked&&!tab)throw new Error('POPUP');
    if(tab)tab.opener=null;
    try{
      const res = await fetch('/api/payments/create-checkout-session', {
        method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'XMLHttpRequest'},
        body:JSON.stringify({email:options.email,paymentMethod:options.paymentMethod})
      });
      const data=await res.json();
      if(!res.ok){
        if(res.status===409)await refreshAccess();
        throw new Error(data.code||'CHECKOUT_UNAVAILABLE');
      }
      const url=new URL(data.checkoutUrl);
      if(data.mode==='linked' && url.origin==='https://buy.stripe.com' && tab){
        tab.location.replace(url.href);
        setWaitingForStripe(true);
        return;
      }
      if(data.mode==='live' && url.origin==='https://checkout.stripe.com' && !tab){
        window.location.assign(url.href);
        return;
      }
      throw new Error('CHECKOUT_UNAVAILABLE');
    }catch(error){tab?.close();throw error}
  };

  const handleSavePayoutConfig = async (payload: {
    payoutMode?: 'google_pay' | 'bank';
    googlePayEmail?: string;
    googlePayMerchantId?: string;
    paymentsProfileId?: string;
    merchantDisplayName?: string;
    accountHolderName?: string;
    bankName?: string;
    iban?: string;
    clearingNumber?: string;
    accountNumber?: string;
  }): Promise<PayoutAccountSummary> => {
    const res = await fetch('/api/payments/payout-config', {
      method: 'POST',
      headers: buildOwnerHeaders({
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      }),
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.payout) {
      throw new Error(data?.message || 'Kunde inte spara betalningskontot.');
    }

    setPayoutStatus(data.payout);
    void refreshRevenueSummary();
    setToastMessage(
      payload.payoutMode === 'bank'
        ? 'Utbetalningskonto sparat och maskerat!'
        : 'Google Wallet / Pay-konto kopplat och skyddat!'
    );
    setTimeout(() => setToastMessage(null), 4000);
    return data.payout as PayoutAccountSummary;
  };

  const handleSavePaymentLink = async (paymentLinkUrl: string): Promise<void> => {
    const res = await fetch('/api/payments/payment-link', {
      method: 'POST',
      headers: buildOwnerHeaders({
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      }),
      body: JSON.stringify({ paymentLinkUrl }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.message || 'Kunde inte spara Stripe Betallänken.');
    }
    await refreshPayoutStatus();
    await refreshRevenueSummary();
    setToastMessage(
      paymentLinkUrl.trim()
        ? 'Stripe Betallänk sparad! Köpare skickas nu till riktig betalning.'
        : 'Stripe Betallänk rensad.'
    );
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleOwnerAuth = async (mode: 'claim' | 'login', passcode: string): Promise<void> => {
    const endpoint = mode === 'claim' ? '/api/payments/owner/claim' : '/api/payments/owner/login';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ passcode }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ownerToken) {
      throw new Error(data?.message || 'Kunde inte låsa upp ägarpanelen.');
    }
    ownerTokenRef.current = data.ownerToken;
    setOwnerToken(data.ownerToken);
    setOwnerAuthStatus({
      lockEnabled: Boolean(data.lockEnabled ?? true),
      unlocked: true,
      source: data.source || ownerAuthStatus.source,
    });
    await Promise.all([
      refreshPayoutStatus(data.ownerToken),
      refreshRevenueSummary(data.ownerToken),
    ]);
    setToastMessage(
      mode === 'claim'
        ? 'Ägarpanelen är nu låst med ditt lösenord!'
        : 'Ägarpanelen upplåst!'
    );
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleOwnerLock = () => {
    ownerTokenRef.current = null;
    setOwnerToken(null);
    setRevenueData(null);
    setOwnerAuthStatus((prev) => ({ ...prev, unlocked: false }));
    void refreshPayoutStatus(null);
  };

  const buildLexicalFallbackResults = (details: Record<string, LexicalScoreDetail>): SearchResult[] =>
    Object.entries(details)
      .filter(([, info]) => !info.excludedHit && info.score > 0)
      .sort((a, b) => b[1].score - a[1].score)
      .map(([id, info]) => ({
        id,
        semantic: 0,
        lexical: info.score,
        score: info.score,
        matchReasons: info.reasons,
        confidenceLabel: info.score >= 0.85 ? 'Exakt träff' : 'Hög relevans',
      }));

  // Sharper AI Search Engine: OpenAI semantic intent parsing + blended dual-vector + optional AI reranking + calibrated Swedish lexical FTS5
  const executeSearch = async (rawQuery: string, options?: { rerank?: boolean }) => {
    const query = rawQuery.trim();
    if (!query) {
      setSearchOutcome(null);
      return;
    }

    const initialAssets = filterAssetsByLibrary(assetsRef.current, activeLibraryIdRef.current);
    if (isOfflineMode) {
      const localDetails = computeLexicalDetails(query, initialAssets);
      setSearchOutcome({
        query,
        results: buildLexicalFallbackResults(localDetails),
        textOnly: true,
      });
      return;
    }

    setIsSearching(true);
    let fallbackReason='AI är inte tillgänglig';
    try {
      const sampleDim =
        initialAssets.find((a) => a.embedding && a.embedding.length > 0)?.embedding?.length ||
        vectorDimRef.current ||
        1536;

      let queryVector: number[] | null = null;
      let rerankTicket='';
      let intentMeta: SearchIntentHints | undefined;

      // Primary sharp path: OpenAI semantic query expansion + blended query vector
      try {
        const semRes = await aiFetch('/v1/search/semantic', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            query,
            expandQuery: true,
            returnQueryVector: true,
            outputDimensionality: sampleDim,
          }),
        });

        if(semRes.status===402) return;
        if(!semRes.ok){
          const failure=await semRes.json().catch(()=>({}));
          if(failure.code==='API_KEY_INVALID'){unavailable(true);setIsOfflineMode(true)}
          if(failure.code==='OPENAI_QUOTA')fallbackReason='OpenAI-kvoten är slut';
          else if(semRes.status===429)fallbackReason='AI har nått sin anropsgräns';
          else if(semRes.status===401)fallbackReason='AI-sökning kräver åtkomst';
        }
        rerankTicket=semRes.headers.get('X-PicFinder-Rerank') || '';
        if (semRes.ok) {
          const semData = await semRes.json();
          if (Array.isArray(semData?.queryVector) && semData.queryVector.length > 0) {
            queryVector = semData.queryVector;
          }
          intentMeta = {
            intent: typeof semData?.intent === 'string' && semData.intent ? semData.intent : undefined,
            expandedTerms: Array.isArray(semData?.expandedTerms) ? semData.expandedTerms : undefined,
            requiredMediaTypes: Array.isArray(semData?.requiredMediaTypes) ? semData.requiredMediaTypes : undefined,
            requiredColors: Array.isArray(semData?.requiredColors) ? semData.requiredColors : undefined,
            excludedTerms: Array.isArray(semData?.excludedTerms) ? semData.excludedTerms : undefined,
            ocrFocused: Boolean(semData?.ocrFocused),
          };
        }
      } catch (semErr) {
        console.warn('AI-sökningen kunde inte slutföras:', semErr);
      }

      if (!queryVector) {
        throw new Error('Inget vektorsvar från AI-sökmotorn');
      }

      // Always read the latest assetsRef scoped to the active library after async API calls
      // Build missing demo vectors only after an authorized, successful query.
      const samples=assetsRef.current.filter(a=>!a.isUserUpload && a.analysis && !a.embedding?.length);
      if(samples.length){
        const docs=await Promise.all(samples.map(async a=>{
          try{
            const res=await aiFetch('/v1/embed',{method:'POST',headers:{'Content-Type':'application/json'},
              body:JSON.stringify({texts:[buildSearchDocument(a.analysis!)],taskType:'RETRIEVAL_DOCUMENT',outputDimensionality:sampleDim})});
            if(!res.ok)return;
            const embedding=(await res.json()).vectors?.[0];
            if(embedding?.length===sampleDim)return {id:a.localIdentifier,embedding};
          }catch{}
        }));
        const updated=assetsRef.current.map(a=>{
          const match=docs.find(d=>d?.id===a.localIdentifier);
          return match?{...a,status:'indexed' as const,embedding:match.embedding,embeddingModel:'text-embedding-3-large'}:a;
        });
        assetsRef.current=updated;
        setAssets(updated);
        void persistSampleCache(updated);
      }
      const latestAssets = filterAssetsByLibrary(assetsRef.current, activeLibraryIdRef.current);
      const candidates = latestAssets
        .filter((a) => a.status === 'indexed' && a.embedding && a.embedding.length === queryVector!.length)
        .map((a) => ({ id: a.localIdentifier, vector: a.embedding! }));
      const candidateIds = new Set(candidates.map((c) => c.id));

      const enrichedDetails = computeLexicalDetails(query, latestAssets, intentMeta);
      const vectorResults = rankSearchResults(queryVector, candidates, {}, undefined, enrichedDetails);

      // Include strong lexical hits for assets whose embedding vector is still finishing or mismatched dimension
      const pendingLexicalHits: SearchResult[] = Object.entries(enrichedDetails)
        .filter(([id, info]) => !candidateIds.has(id) && !info.excludedHit && info.score > 0)
        .map(([id, info]) => ({
          id,
          semantic: 0,
          lexical: info.score,
          score: Number((info.score * 0.85).toFixed(4)),
          matchReasons: info.reasons,
          confidenceLabel: info.score >= 0.85 ? ('Exakt träff' as const) : ('Hög relevans' as const),
        }));

      let combinedResults = [...vectorResults, ...pendingLexicalHits].sort((a, b) => b.score - a.score);

      // Optional OpenAI AI precision reranking on top 20 candidates
      if (options?.rerank && combinedResults.length >= 2) {
        try {
          const topIds = combinedResults.slice(0, 20).map((r) => r.id);
          const assetById = new Map(latestAssets.map((a) => [a.localIdentifier, a]));
          const topDocs = topIds
            .map((id) => assetById.get(id))
            .filter((a): a is IndexedAsset => Boolean(a))
            .map((a) => ({
              id: a.localIdentifier,
              title: a.title,
              creationDate: a.creationDate,
              searchDocument: a.searchDocument || a.descriptionText || '',
              ocrText: a.ocrText || '',
              tags: a.analysis?.tags || [],
              vector: a.embedding && a.embedding.length === queryVector!.length ? a.embedding : undefined,
            }));

          const rrRes = await aiFetch('/v1/search/semantic', {
            method: 'POST',
            headers: {
              'X-PicFinder-Rerank':rerankTicket,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              query,
              expandQuery: true,
              rerank: true,
              topK: 20,
              outputDimensionality: sampleDim,
              candidates: topDocs,
            }),
          });
          if (rrRes.ok) {
            const rrData = await rrRes.json();
            if (Array.isArray(rrData?.results) && rrData.results.length > 0 && rrData?.meta?.reranked) {
              const orderRank = new Map<string, number>();
              rrData.results.forEach((item: { id: string }, i: number) => orderRank.set(item.id, i));
              const topSection = combinedResults.slice(0, 20).sort((a, b) => {
                const ra = orderRank.has(a.id) ? orderRank.get(a.id)! : 999;
                const rb = orderRank.has(b.id) ? orderRank.get(b.id)! : 999;
                return ra - rb;
              }).map((r, i) =>
                i === 0 ? { ...r, matchReasons: ['AI-rerankad toppkandidat', ...(r.matchReasons || [])].slice(0, 3) } : r
              );
              combinedResults = [...topSection, ...combinedResults.slice(20)];
            }
          }
        } catch {
          // Non-fatal fallback to standard hybrid ranking
        }
      }

      setSearchOutcome({
        query,
        results: combinedResults,
        textOnly: !candidates.length,
        intentMeta,
      });
    } catch (err: any) {
      console.warn('Search error, falling back to lexical FTS5:', err);
      const latestLocal = computeLexicalDetails(
        query,
        filterAssetsByLibrary(assetsRef.current, activeLibraryIdRef.current)
      );
      setSearchOutcome({
        query,
        results: buildLexicalFallbackResults(latestLocal),
        fallbackReason,
        textOnly: true,
      });
    } finally {
      setIsSearching(false);
    }
  };

  const handleSearch = async (rawQuery: string, options?: { rerank?: boolean }) => {
    const query = rawQuery.trim();
    if (!query) {
      setSearchOutcome(null);
      return;
    }
    if (!tryConsumeSearch(query, 'search')) {
      return;
    }
    await executeSearch(query, options);
  };

  // Reverse Visual Search: embed a reference image with text-embedding-3-large & rank similar photos
  const saveSearchNotes = async (id:string, searchNotes:string) => {
    const next=assetsRef.current.map(a=>a.localIdentifier===id && a.isUserUpload?{...a,searchNotes}:a);
    const changed=next.filter(a=>a.localIdentifier===id && a.isUserUpload);
    if(!changed.length)return;
    try{
      await upsertUserAssetsInIndexedDB(changed,true);
      setAssets(old=>old.map(a=>a.localIdentifier===id?{...a,searchNotes}:a));
      setToastMessage('Beskrivningarna har sparats.');
    }catch{setToastMessage('Kunde inte spara beskrivningarna.')}
    setTimeout(()=>setToastMessage(null),3500);
  };

  const handleVisualSearch = async (imageBase64OrUrl: string, sourceLabel = 'Visuell bildsökning', excludeId?: string) => {
    if (!imageBase64OrUrl) return;
    if (!tryConsumeSearch(sourceLabel, 'search')) {
      return;
    }
    if (isOfflineMode) {
      setToastMessage('Stäng av Offline-läge för att göra visuell bildsökning.');
      setTimeout(() => setToastMessage(null), 3500);
      return;
    }

    setIsSearching(true);
    try {
      const scopedAssets = filterAssetsByLibrary(assetsRef.current, activeLibraryIdRef.current);
      const sampleDim =
        scopedAssets.find((a) => a.embedding && a.embedding.length > 0)?.embedding?.length ||
        vectorDimRef.current ||
        1536;

      const res = await aiFetch('/v1/embed', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          texts: [],
          imageBase64: imageBase64OrUrl,
          taskType: 'RETRIEVAL_QUERY',
          outputDimensionality: sampleDim,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(data?.vectors?.[0])) {
        throw new Error(data?.message || 'Kunde inte vektorisera referensbilden.');
      }

      const queryVector = normalizeVector(data.vectors[0]);
      const ranked = rankByReferenceImageVector(queryVector, scopedAssets, {
        excludeId,
        limit: 250,
        minSimilarity: 0.42,
      });

      setSearchOutcome({
        query: sourceLabel,
        results: ranked,
        textOnly: false,
        intentMeta: {
          intent: `Visuell likhetssökning (${sampleDim}D vektorer)`,
        },
      });
    } catch (err: any) {
      setToastMessage(err?.message || 'Kunde inte köra visuell bildsökning.');
      setTimeout(() => setToastMessage(null), 4000);
    } finally {
      setIsSearching(false);
    }
  };

  // Multi-library space management
  const handleSelectLibrary = (libId: string) => {
    setActiveLibraryId(libId);
    try {
      localStorage.setItem(LOCAL_STORAGE_ACTIVE_LIB_KEY, libId);
    } catch {
      // ignore
    }
    setSearchOutcome(null);
  };

  const handleCreateLibrary = async (name: string, description?: string) => {
    const cleanName = name.trim().slice(0, 48);
    if (cleanName.length < 2) return;
    const newLib: PhotoLibrarySpace = {
      id: `lib-${Date.now().toString(36)}`,
      name: cleanName,
      description: description?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    const nextLibraries = [...libraries, newLib];
    setLibraries(nextLibraries);
    await saveLibrariesToIndexedDB(nextLibraries);
    handleSelectLibrary(newLib.id);
    setToastMessage(`Nytt bibliotek skapat: ${cleanName}`);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleDeleteLibrary = async (id: string) => {
    if (id === 'default' || id === 'all') return;
    const nextLibraries = libraries.filter((l) => l.id !== id);
    setLibraries(nextLibraries);
    await saveLibrariesToIndexedDB(nextLibraries);

    const movedAssets = assetsRef.current.filter((a) => (a.libraryId || 'default') === id);
    const updatedAssets = assetsRef.current.map((a) =>
      (a.libraryId || 'default') === id ? { ...a, libraryId: 'default' } : a
    );
    setAssets(updatedAssets);
    await persistChangedAssets(
      updatedAssets.filter((a) => movedAssets.some((m) => m.localIdentifier === a.localIdentifier)),
      updatedAssets,
      true
    );
    if (activeLibraryId === id) {
      handleSelectLibrary('all');
    }
    setToastMessage('Bibliotek borttaget. Bilder flyttades till Huvudbibliotek.');
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleMoveAssetToLibrary = async (assetId: string, targetLibId: string) => {
    const updatedAssets = assetsRef.current.map((a) =>
      a.localIdentifier === assetId ? { ...a, libraryId: targetLibId } : a
    );
    setAssets(updatedAssets);
    const changed = updatedAssets.find((a) => a.localIdentifier === assetId);
    if (changed) {
      await persistChangedAssets([changed], updatedAssets, true);
    }
    const targetName = libraries.find((l) => l.id === targetLibId)?.name || 'bibliotek';
    setToastMessage(`Bild flyttad till ${targetName}.`);
    setTimeout(() => setToastMessage(null), 2500);
  };

  const handleChangeVectorDimension = (dim: 768 | 1536 | 3072) => {
    setVectorDimension(dim);
    vectorDimRef.current = dim;
    try {
      localStorage.setItem(LOCAL_STORAGE_VECTOR_DIM_KEY, String(dim));
    } catch {
      // ignore
    }
  };

  // Re-vectorize all analyzed assets at chosen precision (768D / 1536D / 3072D) without discarding OCR/Vision analysis
  const handleRevectorizeAll = async (dim: 768 | 1536 | 3072) => {
    handleChangeVectorDimension(dim);
    if (isOfflineMode) {
      setToastMessage('Stäng av Offline-läge för att uppgradera vektorprecisionen.');
      setTimeout(() => setToastMessage(null), 3500);
      return;
    }
    const clearedList = assetsRef.current.map((a) => ({
      ...a,
      status: 'pending' as const,
      embedding: undefined,
      embeddingModel: undefined,
    }));
    setAssets(clearedList);
    setToastMessage(`Uppgraderar alla vektorer till ${dim}D (${clearedList.length} bilder)…`);
    await runIndexingQueue(clearedList, false, dim);
    setToastMessage(`Alla ${clearedList.length} bilder vektoriserade i ${dim}D!`);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Restore / merge full JSON backup into IndexedDB + queue any unindexed items
  const handleImportLibraryBackup = async (rawJson: string): Promise<{ importedCount: number; error?: string }> => {
    const parsed = parseLibraryBackupJson(rawJson);
    if (!parsed.valid) {
      return { importedCount: 0, error: parsed.error };
    }

    const libMap = new Map(libraries.map((l) => [l.id, l]));
    for (const lib of parsed.libraries) {
      if (!libMap.has(lib.id)) {
        libMap.set(lib.id, lib);
      }
    }
    const mergedLibraries = Array.from(libMap.values());
    setLibraries(mergedLibraries);
    await saveLibrariesToIndexedDB(mergedLibraries);

    const existingMap = new Map(assetsRef.current.map((a) => [a.localIdentifier, a]));
    let addedOrUpdated = 0;
    for (const incoming of parsed.assets) {
      existingMap.set(incoming.localIdentifier, {
        ...incoming,
        isUserUpload: incoming.localIdentifier.startsWith('sample_') ? false : true,
      });
      addedOrUpdated++;
    }
    const mergedAssets = Array.from(existingMap.values());
    setAssets(mergedAssets);
    await saveUserUploadsToStorage(mergedAssets);

    setToastMessage(`${addedOrUpdated} bilder och ${mergedLibraries.length} bibliotek importerade från säkerhetskopia.`);
    setTimeout(() => setToastMessage(null), 4500);

    if (!isOfflineMode && mergedAssets.some((a) => a.status === 'pending')) {
      if (confirm('Analysera väntande bilder med OpenAI?')) void runIndexingQueue(mergedAssets);
    }
    return { importedCount: addedOrUpdated };
  };

  // Chunked bulk import supporting folders, drag-and-drop & full camera rolls with dual-tier optimization
  const handleImportFiles = async (rawFiles: FileList | File[]) => {
    const imageFiles = Array.from(rawFiles).filter(isSupportedImageFile);
    if (imageFiles.length === 0) {
      setToastMessage('Inga bildfiler hittades i urvalet.');
      setTimeout(() => setToastMessage(null), 3000);
      return;
    }

    requestPersistentStorage();
    setImportProgress({ done: 0, total: imageFiles.length });

    const targetLibId = activeLibraryIdRef.current === 'all' ? 'default' : activeLibraryIdRef.current;
    const importedAssets: IndexedAsset[] = [];
    const known=new Set(assetsRef.current.filter(a=>a.libraryId===targetLibId).map(a=>a.duplicateGroup));
    let skipped=0, failed=0;
    const batchSize = 2;
    const timestampBase = Date.now();

    for (let i = 0; i < imageFiles.length; i += batchSize) {
      const chunk = imageFiles.slice(i, i + batchSize);
      const processed = await Promise.allSettled(
        chunk.map(async (file, offset) => {
          const idx = i + offset;
          const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
          const duplicateGroup='sha256-'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
          if(known.has(duplicateGroup))return null;
          const { dataUrl, thumbnailUrl, width, height } = await optimizeImageFileForLibrary(file, 1440, 0.84);
          const modified = file.lastModified ? new Date(file.lastModified).toISOString() : new Date().toISOString();
          return {
            localIdentifier: `user-upload-${timestampBase}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            libraryId: targetLibId,
            imageUrl: dataUrl,
            thumbnailUrl, duplicateGroup,
            width,
            height,
            fileSizeBytes: file.size || undefined,
            title: file.name.replace(/\.[^/.]+$/, '') || `Bild ${idx + 1}`,
            creationDate: modified,
            modificationDate: modified,
            status: 'pending' as const,
            isFavorite: false,
            isUserUpload: true,
            albumCategory: targetLibId === 'work-docs' ? 'Dokument' : 'Importerade',
            mediaType: 'foto',
          } satisfies IndexedAsset;
        })
      );

      for(const row of processed){
        if(row.status==='rejected'){failed++;continue}
        const next=row.value;
        if(!next||known.has(next.duplicateGroup)){skipped++;continue}
        known.add(next.duplicateGroup);importedAssets.push(next);
      }
      setImportProgress({ done: Math.min(imageFiles.length, i + chunk.length), total: imageFiles.length });
    }

    try{
      await upsertUserAssetsInIndexedDB(importedAssets,true);
    }catch{
      setImportProgress(null);
      setToastMessage('Importen kunde inte sparas. Kontrollera ledigt utrymme.');
      setTimeout(()=>setToastMessage(null),4500);
      return;
    }
    const updated = [...importedAssets, ...assetsRef.current];
    setAssets(updated);
    setImportProgress(null);
    void getStorageEstimate(updated).then(setStorageInfo);
    setToastMessage([importedAssets.length+' sparade',skipped&&skipped+' redan importerade',failed&&failed+' misslyckades'].filter(Boolean).join(' · '));
    setTimeout(() => setToastMessage(null), 3500);
    if (importedAssets.length && !isOfflineMode && confirm('Analysera bilderna med OpenAI? Nedskalade bilder, beskrivningar och sökdata skickas till servern.')) runIndexingQueue(updated);
  };

  const handleUploadPhotos = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      handleImportFiles(files);
    }
    e.target.value = '';
  };

  // Toggle favorite
  const handleToggleFavorite = (id: string) => {
    const updated = assets.map((a) =>
      a.localIdentifier === id ? { ...a, isFavorite: !a.isFavorite } : a
    );
    setAssets(updated);
    const changed = updated.find((a) => a.localIdentifier === id);
    if (changed) {
      void persistChangedAssets([changed], updated, true);
    }
  };

  // Batch favorite
  const handleBatchFavorite = (ids: string[], favorite: boolean) => {
    const idSet = new Set(ids);
    const updated = assets.map((a) =>
      idSet.has(a.localIdentifier) ? { ...a, isFavorite: favorite } : a
    );
    setAssets(updated);
    void persistChangedAssets(
      updated.filter((a) => idSet.has(a.localIdentifier)),
      updated,
      true
    );
    setToastMessage(`${ids.length} foton ${favorite ? 'tillagda i' : 'borttagna från'} favoriter.`);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Delete an asset
  const handleDeleteAsset = (id: string) => {
    const target = assets.find((a) => a.localIdentifier === id);
    const updated = assets.filter((a) => a.localIdentifier !== id);
    setAssets(updated);
    if (target?.isUserUpload) {
      void deleteUserAssetsFromIndexedDB([id]);
    }
    getStorageEstimate(updated).then(setStorageInfo);
    if (searchOutcome) {
      setSearchOutcome({
        ...searchOutcome,
        results: searchOutcome.results.filter((r) => r.id !== id),
      });
    }
  };

  // Batch delete
  const handleBatchDelete = (ids: string[]) => {
    const idSet = new Set(ids);
    const deletedUserIds = assets
      .filter((a) => idSet.has(a.localIdentifier) && a.isUserUpload)
      .map((a) => a.localIdentifier);
    const updated = assets.filter((a) => !idSet.has(a.localIdentifier));
    setAssets(updated);
    if (deletedUserIds.length > 0) {
      void deleteUserAssetsFromIndexedDB(deletedUserIds);
    }
    getStorageEstimate(updated).then(setStorageInfo);
    if (searchOutcome) {
      setSearchOutcome({
        ...searchOutcome,
        results: searchOutcome.results.filter((r) => !idSet.has(r.id)),
      });
    }
    setToastMessage(`${ids.length} foton har raderats.`);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Merge duplicates action (supports explicit IDs list or duplicateGroup name)
  const handleMergeDuplicates = (groupOrBestId: string, preferredAssetId?: string, clusterAssetIds?: string[]) => {
    let groupAssets: IndexedAsset[];
    if (Array.isArray(clusterAssetIds) && clusterAssetIds.length > 1) {
      const idSet = new Set(clusterAssetIds);
      groupAssets = assetsRef.current.filter((a) => idSet.has(a.localIdentifier));
    } else {
      groupAssets = assetsRef.current.filter((a) => a.duplicateGroup === groupOrBestId);
    }
    if (groupAssets.length <= 1 || !confirm('Behåll en bild och ta bort övriga i gruppen från PicFinder?')) return;

    const preferred = preferredAssetId && groupAssets.some((a) => a.localIdentifier === preferredAssetId);
    const primaryId = preferred ? preferredAssetId! : groupAssets[0].localIdentifier;
    const toRemoveIds = groupAssets
      .filter((a) => a.localIdentifier !== primaryId)
      .map((a) => a.localIdentifier);
    const deletedUserIds = groupAssets
      .filter((a) => a.localIdentifier !== primaryId && a.isUserUpload)
      .map((a) => a.localIdentifier);

    const updated = assetsRef.current
      .filter((a) => !toRemoveIds.includes(a.localIdentifier))
      .map((a) => (a.localIdentifier === primaryId && !a.duplicateGroup?.startsWith('sha256-') ? { ...a, duplicateGroup: undefined } : a));

    setAssets(updated);
    if (deletedUserIds.length > 0) {
      void deleteUserAssetsFromIndexedDB(deletedUserIds);
    }
    const primaryAsset = updated.find((a) => a.localIdentifier === primaryId);
    if (primaryAsset) {
      void persistChangedAssets([primaryAsset], updated, true);
    }
    setToastMessage('Dubletterna har slagits samman! Det bästa fotot behölls i ditt bibliotek.');
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Reset database back to sample photos
  const handleResetDatabase = async () => {
    isCancelledRef.current = true;
    await clearIndexedDBLibrary();
    setLibraries(DEFAULT_PHOTO_LIBRARIES);
    handleSelectLibrary('all');

    const initialRecords = buildSampleAssetRecords();
    setAssets(initialRecords);
    setSearchOutcome(null);
    setTimeout(() => {
      runIndexingQueue(initialRecords);
    }, 200);
  };

  return (
    <div
      className={`min-h-screen flex flex-col font-sans relative overflow-x-hidden transition-colors duration-300 ${
        theme === 'light'
          ? 'bg-gradient-to-br from-[#EEF2FA] via-[#F5F7FC] to-[#ECEEF8] text-slate-900 selection:bg-blue-500 selection:text-white'
          : 'bg-gradient-to-br from-[#05070E] via-[#090D19] to-[#060812] text-slate-100 selection:bg-blue-600 selection:text-white'
      }`}
    >
      {activeTab==='gallery'?<>
        <Gallery pro={subscription.isPro} photos={activeAssets} theme={theme} toggle={()=>handleSelectTheme(theme==='dark'?'light':'dark')}
          offline={isOfflineMode} aiError={aiError} switchMode={switchMode} device={localIndex}
          busy={isSearching} search={handleSearch} outcome={searchOutcome}
          progress={importProgress?'Importerar '+importProgress.done+' av '+importProgress.total:indexingPhase==='indexing'?'Analyserar '+indexingProgress.done+' av '+indexingProgress.total:''}
          removeCopies={async ids=>{
            await deleteUserAssetsFromIndexedDB(ids,true);
            setAssets(old=>old.filter(a=>!ids.includes(a.localIdentifier)));
            setToastMessage('Valda kopior har tagits bort.');
            setTimeout(()=>setToastMessage(null),3500);
          }}
          upload={handleImportFiles} favorite={handleToggleFavorite} open={show} tools={setActiveTab}
          premium={()=>setShowPaywallModal(true)}/>
        <PhotoDetailModal asset={activeAssets.find(a=>a.localIdentifier===detail)||null} allAssets={activeAssets} theme={theme}
          onClose={()=>show('')} onToggleFavorite={handleToggleFavorite} onSelectAsset={a=>show(a.localIdentifier)}
          onDeleteAsset={handleDeleteAsset} onRescanAsset={isOfflineMode?undefined:handleRescanAsset}
          onSaveNotes={saveSearchNotes}
          onNamePerson={(id,name)=>{
            const next=assetsRef.current.map(a=>a.localIdentifier===id?{...a,personOrPet:name}:a);
            setAssets(next);
            void persistChangedAssets(next.filter(a=>a.localIdentifier===id),next,true);
          }}/>
      </>:<>
      {/* Ambient Apple Intelligence Refractive Light Fields */}
      {theme === 'light' ? (
        <>
          <div className="fixed -top-32 left-1/5 w-[680px] h-[680px] bg-gradient-to-tr from-sky-300/40 via-indigo-300/35 to-purple-300/35 rounded-full blur-[130px] pointer-events-none -z-0" />
          <div className="fixed -bottom-24 right-1/5 w-[640px] h-[640px] bg-gradient-to-br from-violet-300/35 via-rose-200/35 to-amber-200/30 rounded-full blur-[130px] pointer-events-none -z-0" />
          <div className="fixed top-1/3 -left-24 w-[420px] h-[420px] bg-cyan-300/30 rounded-full blur-[110px] pointer-events-none -z-0" />
        </>
      ) : (
        <>
          <div className="fixed -top-32 left-1/5 w-[680px] h-[680px] bg-gradient-to-tr from-sky-500/20 via-indigo-600/20 to-purple-600/20 rounded-full blur-[140px] pointer-events-none -z-0" />
          <div className="fixed -bottom-24 right-1/5 w-[640px] h-[640px] bg-gradient-to-br from-purple-600/20 via-pink-500/15 to-amber-500/10 rounded-full blur-[140px] pointer-events-none -z-0" />
          <div className="fixed top-1/3 -left-24 w-[420px] h-[420px] bg-cyan-500/15 rounded-full blur-[120px] pointer-events-none -z-0" />
        </>
      )}

      {/* Crisp Three-Zone Website Top Bar */}
      <header
        className={`sticky top-0 z-40 border-b transition-colors ${
          theme === 'light'
            ? 'bg-white/90 backdrop-blur-xl border-slate-200/80'
            : 'bg-slate-950/85 backdrop-blur-xl border-slate-800/90'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('gallery')} aria-label="Tillbaka till biblioteket"
            className="flex items-center gap-2.5 shrink-0 text-left focus:outline-none"
          >
            <div className="w-8 h-8 rounded-lg bg-slate-950 dark:bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-sky-400" />
            </div>
            <span
              className={`font-bold text-base sm:text-lg tracking-tight whitespace-nowrap ${
                theme === 'light' ? 'text-slate-950' : 'text-white'
              }`}
            >
              PicFinder
            </span>
          </button>

          {/* Zone 2: Clean Single-Line Navigation Links (Desktop) */}
          <nav
            aria-label="Huvudnavigering"
            className="hidden md:flex items-center gap-1 lg:gap-2 h-full"
          >
            {(
              [
                { id: 'ask', label: 'Fråga PicFinder', icon: MessageSquareText },
                { id: 'simulator', label: 'Android-app', icon: Smartphone },
                { id: 'api', label: 'Backend API', icon: Terminal },
                { id: 'code', label: 'PicFinder.kt', icon: FileCode },
                { id: 'db', label: 'Databas', icon: Database },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative h-full px-3 flex items-center gap-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? theme === 'light'
                        ? 'text-blue-700 font-semibold'
                        : 'text-white font-semibold'
                      : theme === 'light'
                      ? 'text-slate-600 hover:text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                  {isActive && (
                    <span
                      className={`absolute inset-x-2 bottom-0 h-0.5 rounded-full ${
                        theme === 'light' ? 'bg-blue-600' : 'bg-sky-400'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action CTA */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => {
                setBlockedSearchAction(null);
                setShowPaywallModal(true);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                subscription.isPro
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 hover:opacity-90'
                  : 'bg-blue-600 hover:bg-blue-700 text-white'
              }`}
              title="Visa sökkvot och PicFinder Pro (69 kr/mån)"
            >
              <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>
                {subscription.isPro
                  ? 'PicFinder Pro'
                  : getRemainingFreeSearches(subscription) === 0
                  ? `Uppgradera · ${PRO_PLAN_PRICE_SEK} kr/mån`
                  : `${getRemainingFreeSearches(subscription)}/${FREE_SEARCH_LIMIT} idag · Pro`}
              </span>
            </button>
          </div>
        </div>

        {/* Mobile Navigation Strip (< md) */}
        <nav
          aria-label="Mobilnavigering"
          className={`flex md:hidden items-center gap-1 px-4 pb-2 overflow-x-auto no-scrollbar border-t ${
            theme === 'light' ? 'border-slate-100' : 'border-slate-900'
          }`}
        >
          {(
            [
              { id: 'ask', label: 'Fråga PicFinder' },
              { id: 'simulator', label: 'Android-app' },
              { id: 'api', label: 'Backend API' },
              { id: 'code', label: 'PicFinder.kt' },
              { id: 'db', label: 'Databas' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                activeTab === item.id
                  ? theme === 'light'
                    ? 'bg-blue-50 text-blue-700 font-semibold'
                    : 'bg-slate-800 text-white font-semibold'
                  : theme === 'light'
                  ? 'text-slate-600'
                  : 'text-slate-400'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Secondary Workspace Utility Bar */}
      <div
        className={`relative z-30 border-b ${
          theme === 'light'
            ? 'bg-slate-50/80 border-slate-200/70 text-slate-600'
            : 'bg-slate-950/50 border-slate-800/70 text-slate-400'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 tabular-nums">
            <span className="font-medium">
              {assets.length} foton i biblioteket
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {assets.filter((a) => a.status === 'indexed').length} indexerade
            </span>
            {!serverOnline && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-600 dark:text-amber-400 font-medium">Backend otillgänglig</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleSelectTheme('light')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  theme === 'light'
                    ? 'bg-white text-slate-900 border border-slate-200'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Sun className="w-3.5 h-3.5 text-amber-500" />
                <span>Ljust</span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectTheme('dark')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  theme === 'dark'
                    ? 'bg-slate-800 text-white border border-slate-700'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Moon className="w-3.5 h-3.5 text-indigo-400" />
                <span>Mörkt</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAppearanceModal(true)}
                aria-label="Öppna utseendeväljare"
                title="Öppna utseendeväljare"
                className={`p-1.5 rounded-md transition-colors ${
                  theme === 'light' ? 'hover:bg-slate-200/70 text-slate-600' : 'hover:bg-slate-800 text-slate-400'
                }`}
              >
                <Palette className="w-3.5 h-3.5" />
              </button>
            </div>

            <span className={theme === 'light' ? 'text-slate-300' : 'text-slate-700'} aria-hidden="true">
              |
            </span>

            <button
              type="button"
              onClick={switchMode}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                isOfflineMode
                  ? 'bg-amber-500/10 border-amber-500/40 text-amber-600 dark:text-amber-300'
                  : theme === 'light'
                  ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
              }`}
              title="Växla mellan lokal AI och OpenAI"
            >
              {isOfflineMode ? (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-amber-500" />
                  <span>Lokal AI</span>
                </>
              ) : (
                <>
                  <Wifi className="w-3.5 h-3.5 text-emerald-500" />
                  <span>OpenAI AI Online</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Main Tab Content */}
      <main className="flex-1 flex flex-col relative z-10">
        {activeTab === 'ask' && (
          <AskPicFinderPage
            theme={theme}
            assets={activeAssets}
            allAssetsCount={assets.length}
            libraries={libraries}
            activeLibraryId={activeLibraryId}
            vectorDimension={vectorDimension}
            searchOutcome={searchOutcome}
            isSearching={isSearching}
            isOfflineMode={isOfflineMode}
            subscription={subscription}
            indexingPhase={indexingPhase}
            indexingProgress={indexingProgress}
            resumedAskRequest={resumedAskRequest}
            onSearch={handleSearch}
            onVisualSearch={handleVisualSearch}
            onSelectLibrary={handleSelectLibrary}
            onCreateLibrary={handleCreateLibrary}
            onDeleteLibrary={handleDeleteLibrary}
            onMoveAssetToLibrary={handleMoveAssetToLibrary}
            onMergeDuplicates={handleMergeDuplicates}
            onConsumeAskQuota={(q) => tryConsumeSearch(q, 'ask')}
            onOpenPaywall={() => {
              setBlockedSearchAction(null);
              setShowPaywallModal(true);
            }}
            onOpenSimulator={() => setActiveTab('simulator')}
            onToggleFavorite={handleToggleFavorite}
            onUploadPhotos={handleUploadPhotos}
            onImportFiles={handleImportFiles}
          />
        )}

        {activeTab === 'simulator' && (
          <PhoneSimulator
            assets={activeAssets}
            searchOutcome={searchOutcome}
            indexingPhase={indexingPhase}
            indexingProgress={indexingProgress}
            pauseReason={pauseReason}
            isOfflineMode={isOfflineMode}
            theme={theme}
            subscription={subscription}
            payoutStatus={payoutStatus}
            revenueData={revenueData}
            ownerAuthStatus={ownerAuthStatus}
            resumedAskRequest={resumedAskRequest}
            onConsumeAskQuota={(q) => tryConsumeSearch(q, 'ask')}
            onOpenPaywall={() => {
              setBlockedSearchAction(null);
              setShowPaywallModal(true);
            }}
            onSavePayoutConfig={handleSavePayoutConfig}
            onSavePaymentLink={handleSavePaymentLink}
            onOwnerAuth={handleOwnerAuth}
            onOwnerLock={handleOwnerLock}
            onRefreshPayoutStatus={() => {
              void refreshOwnerAuthStatus();
              void refreshPayoutStatus();
              void refreshRevenueSummary();
            }}
            onRefreshRevenue={() => refreshRevenueSummary()}
            onToggleTheme={() => handleSelectTheme(theme === 'light' ? 'dark' : 'light')}
            onOpenThemeModal={() => setShowAppearanceModal(true)}
            onSearch={handleSearch}
            onPauseIndexing={() => {
              isCancelledRef.current = true;
              setIndexingPhase('paused');
              setPauseReason('Indexeringen pausad av användaren.');
            }}
            onResumeIndexing={() => {
              runIndexingQueue(assets);
            }}
            onUploadPhotos={handleUploadPhotos}
            onImportFiles={handleImportFiles}
            importProgress={importProgress}
            storageInfo={storageInfo}
            onResetDatabase={handleResetDatabase}
            onToggleFavorite={handleToggleFavorite}
            onSaveNotes={saveSearchNotes}
            onNamePerson={(id,name)=>{
              const next=assetsRef.current.map(a=>a.localIdentifier===id?{...a,personOrPet:name}:a);
              setAssets(next);
              void persistChangedAssets(next.filter(a=>a.localIdentifier===id),next,false);
            }}
            onDeleteAsset={handleDeleteAsset}
            onMergeDuplicates={handleMergeDuplicates}
            onRescanAsset={handleRescanAsset}
            onBatchFavorite={handleBatchFavorite}
            onBatchDelete={handleBatchDelete}
            onBatchRescan={handleBatchRescan}
          />
        )}

        {activeTab === 'api' && <BackendApiTester theme={theme} assets={assets} />}

        {activeTab === 'code' && <AndroidCodeViewer theme={theme} />}

        {activeTab === 'db' && (
          <DatabaseInspector
            assets={assets}
            libraries={libraries}
            vectorDimension={vectorDimension}
            theme={theme}
            storageInfo={storageInfo}
            onReindex={() => runIndexingQueue(assets)}
            onRescanAll={handleRescanAll}
            onRescanAsset={handleRescanAsset}
            onRevectorizeAll={handleRevectorizeAll}
            onChangeVectorDimension={handleChangeVectorDimension}
            onImportBackup={handleImportLibraryBackup}
            onVisualSearch={(img, label, id) => {
              setActiveTab('ask');
              void handleVisualSearch(img, label, id);
            }}
            onQuickSearch={(q) => {
              setActiveTab('ask');
              handleSearch(q);
            }}
          />
        )}
      </main></>}

      {/* iOS Setup Assistant Style Appearance Modal */}
      <IosAppearanceModal
        isOpen={showAppearanceModal}
        currentTheme={theme}
        onSelectTheme={handleSelectTheme}
        onClose={() => setShowAppearanceModal(false)}
      />

      {/* PicFinder Pro Paywall Modal (69 kr/mån) */}
      <PaywallModal
        isOpen={showPaywallModal} waiting={waitingForStripe} onCheck={async()=>{await refreshAccess()}}
        theme={theme}
        subscription={subscription}
        payoutStatus={payoutStatus}
        blockedQuery={blockedSearchAction?.query || null}
        onActivatePro={handleActivatePro}
        onClose={() => setShowPaywallModal(false)}
      />

      {/* Non-blocking Liquid Glass Toast */}
      {toastMessage && (
        <div role="status" data-paid={toastMessage.startsWith("Betalning bekräftad")} className="pf-toast fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl liquid-glass-dark text-white text-xs font-semibold flex items-center gap-2 shadow-2xl">
          {toastMessage.startsWith("Betalning bekräftad")&&<CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
          <span>{toastMessage}</span>
        </div>
      )}

    </div>
  );
}
