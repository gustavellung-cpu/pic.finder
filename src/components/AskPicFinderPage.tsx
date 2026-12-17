import {aiFetch} from '../aiFetch';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  MessageSquareText,
  Upload,
  Heart,
  X,
  Copy,
  Check,
  Sparkles,
  FileText,
  Crown,
  ArrowUpRight,
  SlidersHorizontal,
  Image as ImageIcon,
  FolderOpen,
  RotateCcw,
  Calendar,
  Layers,
  Plus,
  Trash2,
  Camera,
  FolderUp,
  CheckCircle2,
  Wand2,
} from 'lucide-react';
import {
  IndexedAsset,
  PhotoLibrarySpace,
  SearchOutcome,
  computeLibraryInsights,
  findPotentialDuplicateClusters,
  findSimilarAssets,
} from '../services/picfinderEngine';
import {
  SubscriptionState,
  FREE_SEARCH_LIMIT,
  PRO_PLAN_PRICE_SEK,
  getRemainingFreeSearches,
} from '../services/subscription';
import {
  optimizeImageFileForLibrary,
  sampleDiverseAssetsForAlbums,
  selectRelevantContextAssets,
} from '../services/libraryStorage';

export interface AskHistoryItem {
  id: string;
  question: string;
  answer: string;
  citations: Array<{ id: string; title: string }>;
  followUps?: string[];
  latencyMs?: number;
  createdAt: string;
}

interface SmartAlbumCollection {
  title: string;
  subtitle: string;
  themeSummary: string;
  assetIds: string[];
}

interface DuplicateCompareResult {
  bestAssetId: string;
  similarityPercent: number;
  reason: string;
  comparisons: Array<{
    id: string;
    sharpnessScore: number;
    compositionScore: number;
    note: string;
  }>;
}

interface AskPicFinderPageProps {
  theme: 'light' | 'dark';
  assets: IndexedAsset[];
  allAssetsCount?: number;
  libraries?: PhotoLibrarySpace[];
  activeLibraryId?: string;
  vectorDimension?: 768 | 1536 | 3072;
  searchOutcome: SearchOutcome | null;
  isSearching: boolean;
  isOfflineMode: boolean;
  subscription: SubscriptionState;
  indexingPhase: 'idle' | 'scanning' | 'indexing' | 'paused' | 'finished' | 'done';
  indexingProgress: { done: number; total: number };
  resumedAskRequest?: { id: number; query: string } | null;
  onSearch: (query: string, options?: { rerank?: boolean }) => Promise<void> | void;
  onVisualSearch?: (imageBase64OrUrl: string, sourceLabel?: string, excludeId?: string) => Promise<void> | void;
  onSelectLibrary?: (libId: string) => void;
  onCreateLibrary?: (name: string, description?: string) => Promise<void> | void;
  onDeleteLibrary?: (id: string) => Promise<void> | void;
  onMoveAssetToLibrary?: (assetId: string, targetLibId: string) => Promise<void> | void;
  onMergeDuplicates?: (groupOrBestId: string, preferredAssetId?: string, clusterAssetIds?: string[]) => void;
  onConsumeAskQuota: (question: string) => boolean;
  onOpenPaywall: () => void;
  onOpenSimulator: () => void;
  onResetQuota?: () => void;
  onSimulateNextDay?: () => void;
  onTestPro?: () => void;
  onToggleFavorite: (id: string) => void;
  onUploadPhotos: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onImportFiles: (files: FileList | File[]) => void;
}

type StudioMode = 'search' | 'ask' | 'albums';
type MediaFilter = 'all' | 'foto' | 'dokument' | 'skärmdump' | 'favorites';
type SortMode = 'relevance' | 'newest';

const GRID_PAGE_SIZE = 60;

const QUICK_SEARCH_EXAMPLES = [
  'registreringsskylt',
  'kvitto eller belopp',
  'golden retriever',
  'kod på datorskärm',
  'gul blomma utan snö',
];

const QUICK_ASK_EXAMPLES = [
  'Vad står det på registreringsskylten?',
  'Vilka belopp finns på kvitton?',
  'Vilken kod syns på laptopen?',
  'Vilka husdjur och platser finns?',
];

function renderFormattedProse(text: string, isLight: boolean) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className={`font-semibold ${isLight ? 'text-slate-950' : 'text-white'}`}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className={`px-1.5 py-0.5 rounded font-mono text-[12px] ${
            isLight ? 'bg-slate-100 text-slate-900 border border-slate-200' : 'bg-slate-800 text-sky-200 border border-slate-700'
          }`}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export const AskPicFinderPage: React.FC<AskPicFinderPageProps> = ({
  theme,
  assets,
  allAssetsCount,
  libraries = [],
  activeLibraryId = 'all',
  vectorDimension = 1536,
  searchOutcome,
  isSearching,
  isOfflineMode,
  subscription,
  indexingPhase,
  indexingProgress,
  resumedAskRequest,
  onSearch,
  onVisualSearch,
  onSelectLibrary,
  onCreateLibrary,
  onDeleteLibrary,
  onMoveAssetToLibrary,
  onMergeDuplicates,
  onConsumeAskQuota,
  onOpenPaywall,
  onOpenSimulator,
  onResetQuota,
  onSimulateNextDay,
  onTestPro,
  onToggleFavorite,
  onUploadPhotos,
  onImportFiles,
}) => {
  const isLight = theme === 'light';
  const [studioMode, setStudioMode] = useState<StudioMode>('search');
  const [searchInput, setSearchInput] = useState(searchOutcome?.query || '');
  const [useAiRerank, setUseAiRerank] = useState(false);
  const [askInput, setAskInput] = useState('');
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('relevance');
  const [visibleCount, setVisibleCount] = useState<number>(GRID_PAGE_SIZE);
  const [isDragging, setIsDragging] = useState(false);

  // Multi-library creation inline drawer
  const [showNewLibForm, setShowNewLibForm] = useState(false);
  const [newLibName, setNewLibName] = useState('');

  // Multi-turn Streaming SSE RAG state
  const [isAsking, setIsAsking] = useState(false);
  const [liveQuestion, setLiveQuestion] = useState('');
  const [liveAnswer, setLiveAnswer] = useState('');
  const [liveCitations, setLiveCitations] = useState<Array<{ id: string; title: string }>>([]);
  const [liveFollowUps, setLiveFollowUps] = useState<string[]>([]);
  const [askError, setAskError] = useState<string | null>(null);
  const [askHistory, setAskHistory] = useState<AskHistoryItem[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // AI Smart Albums & Duplicate Studio state
  const [smartAlbums, setSmartAlbums] = useState<SmartAlbumCollection[]>([]);
  const [activeAlbumFilter, setActiveAlbumFilter] = useState<SmartAlbumCollection | null>(null);
  const [isGeneratingAlbums, setIsGeneratingAlbums] = useState(false);
  const [albumsError, setAlbumsError] = useState<string | null>(null);
  const [comparingClusterId, setComparingClusterId] = useState<string | null>(null);
  const [compareResults, setCompareResults] = useState<Record<string, DuplicateCompareResult>>({});

  // Selected photo lightbox
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [brokenImageIds, setBrokenImageIds] = useState<Record<string, boolean>>({});
  const askAbortRef = useRef<AbortController | null>(null);
  const lastResumedIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof searchOutcome?.query === 'string' && searchOutcome.query !== searchInput) {
      setSearchInput(searchOutcome.query);
    }
  }, [searchOutcome?.query]);

  useEffect(() => {
    setVisibleCount(GRID_PAGE_SIZE);
  }, [activeLibraryId, mediaFilter, sortMode, searchOutcome?.query, activeAlbumFilter?.title]);

  useEffect(() => {
    if (resumedAskRequest && resumedAskRequest.id !== lastResumedIdRef.current) {
      lastResumedIdRef.current = resumedAskRequest.id;
      void handleSubmitAsk(resumedAskRequest.query);
    }
  }, [resumedAskRequest]);

  useEffect(() => {
    if (!selectedAssetId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedAssetId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedAssetId]);

  const remainingFree = getRemainingFreeSearches(subscription);
  const insights = useMemo(() => computeLibraryInsights(assets), [assets]);
  const duplicateClusters = useMemo(() => findPotentialDuplicateClusters(assets, 0.91), [assets]);

  const resultMap = useMemo(() => {
    const map = new Map<string, SearchOutcome['results'][number]>();
    for (const r of searchOutcome?.results || []) {
      map.set(r.id, r);
    }
    return map;
  }, [searchOutcome]);

  const displayedAssets = useMemo(() => {
    const hasActiveSearch = Boolean(searchOutcome && searchInput.trim());
    let baseList: IndexedAsset[];

    if (activeAlbumFilter) {
      const idSet = new Set(activeAlbumFilter.assetIds);
      baseList = assets.filter((a) => idSet.has(a.localIdentifier));
    } else if (hasActiveSearch && searchOutcome) {
      baseList = searchOutcome.results
        .map((r) => assets.find((a) => a.localIdentifier === r.id))
        .filter((a): a is IndexedAsset => Boolean(a));
    } else {
      baseList = [...assets];
    }

    if (mediaFilter === 'favorites') {
      baseList = baseList.filter((a) => a.isFavorite);
    } else if (mediaFilter === 'dokument') {
      baseList = baseList.filter((a) => {
        const mt = (a.analysis?.mediaType || a.mediaType || '').toLowerCase();
        return mt === 'kvitto' || mt === 'dokument';
      });
    } else if (mediaFilter === 'skärmdump') {
      baseList = baseList.filter((a) => {
        const mt = (a.analysis?.mediaType || a.mediaType || '').toLowerCase();
        return mt === 'skärmdump';
      });
    } else if (mediaFilter === 'foto') {
      baseList = baseList.filter((a) => {
        const mt = (a.analysis?.mediaType || a.mediaType || 'foto').toLowerCase();
        return mt === 'foto';
      });
    }

    if (sortMode === 'newest') {
      baseList = [...baseList].sort(
        (a, b) => new Date(b.creationDate).getTime() - new Date(a.creationDate).getTime()
      );
    }

    return baseList;
  }, [assets, searchOutcome, searchInput, mediaFilter, sortMode, activeAlbumFilter]);

  const selectedAsset = useMemo(
    () => (selectedAssetId ? assets.find((a) => a.localIdentifier === selectedAssetId) || null : null),
    [assets, selectedAssetId]
  );

  const similarAssets = useMemo(
    () => (selectedAsset ? findSimilarAssets(selectedAsset.localIdentifier, assets, 4) : []),
    [selectedAsset, assets]
  );

  const handleSubmitSearch = async (rawQuery: string) => {
    const clean = rawQuery.trim();
    setActiveAlbumFilter(null);
    setSearchInput(rawQuery);
    setStudioMode('search');
    await onSearch(clean, { rerank: useAiRerank });
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setActiveAlbumFilter(null);
    void onSearch('');
  };

  const handleVisualFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onVisualSearch) return;
    const { dataUrl } = await optimizeImageFileForLibrary(file, 896, 0.84);
    setActiveAlbumFilter(null);
    setStudioMode('search');
    setSearchInput(`Visuell sökning: ${file.name}`);
    await onVisualSearch(dataUrl, `Visuell sökning: ${file.name}`);
  };

  const handleSubmitAsk = async (rawQuestion: string) => {
    const q = rawQuestion.trim();
    if (!q || isAsking) return;

    setStudioMode('ask');
    setAskInput(q);
    if (!onConsumeAskQuota(q)) {
      return;
    }

    if (isOfflineMode) {
      setAskError('Offline-läge är aktivt. Slå på Online-läge för att strömma svar från OpenAI AI.');
      return;
    }

    askAbortRef.current?.abort();
    const controller = new AbortController();
    askAbortRef.current = controller;

    setIsAsking(true);
    setAskError(null);
    setLiveQuestion(q);
    setLiveAnswer('');
    setLiveCitations([]);
    setLiveFollowUps([]);

    const startTime = Date.now();
    let accumulatedAnswer = '';
    let resolvedCitations: Array<{ id: string; title: string }> = [];
    let resolvedFollowUps: string[] = [];

    try {
      const relevantAssets = selectRelevantContextAssets(assets, q, 500);
      const contextPayload = relevantAssets.map((a) => ({
        id: a.localIdentifier,
        title: a.title,
        creationDate: a.creationDate,
        personOrPet: a.personOrPet,
        albumCategory: a.albumCategory,
        description: a.analysis?.description || a.descriptionText || '',
        ocrText: [a.analysis?.visibleText || '', a.ocrText || ''].filter(Boolean).join(' '),
      }));

      // Build chronological multi-turn history from previous turns (oldest -> newest)
      const historyPayload = [...askHistory]
        .reverse()
        .slice(-4)
        .flatMap((turn) => [
          { role: 'user' as const, text: turn.question },
          { role: 'assistant' as const, text: turn.answer },
        ]);

      const res = await aiFetch('/v1/ask-library/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          question: q,
          contextAssets: contextPayload,
          history: historyPayload,
        }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.message || `HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const evt of events) {
          const line = evt.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          try {
            const payload = JSON.parse(jsonStr);
            if (payload.type === 'chunk' && typeof payload.text === 'string') {
              accumulatedAnswer += payload.text;
              setLiveAnswer(accumulatedAnswer);
            } else if (payload.type === 'citations' && Array.isArray(payload.citations)) {
              resolvedCitations = payload.citations;
              setLiveCitations(resolvedCitations);
            } else if (payload.type === 'followUps' && Array.isArray(payload.followUps)) {
              resolvedFollowUps = payload.followUps;
              setLiveFollowUps(resolvedFollowUps);
            } else if (payload.type === 'error') {
              throw new Error(payload.message || 'Strömningsfel från OpenAI API');
            }
          } catch (parseErr: any) {
            if (parseErr?.message && !parseErr.message.includes('JSON')) {
              throw parseErr;
            }
          }
        }
      }

      if (accumulatedAnswer.trim()) {
        setAskHistory((prev) => [
          {
            id: `ask-${Date.now()}`,
            question: q,
            answer: accumulatedAnswer.trim(),
            citations: resolvedCitations,
            followUps: resolvedFollowUps,
            latencyMs: Date.now() - startTime,
            createdAt: new Date().toISOString(),
          },
          ...prev.slice(0, 9),
        ]);
        setAskInput('');
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setAskError(err?.message || 'Kunde inte hämta svar från Fråga PicFinder.');
      }
    } finally {
      setIsAsking(false);
    }
  };

  const handleResetConversation = () => {
    askAbortRef.current?.abort();
    setAskHistory([]);
    setLiveQuestion('');
    setLiveAnswer('');
    setLiveCitations([]);
    setLiveFollowUps([]);
    setAskError(null);
    setAskInput('');
  };

  const handleGenerateSmartAlbums = async () => {
    if (isGeneratingAlbums || assets.length === 0) return;
    if (isOfflineMode) {
      setAlbumsError('Stäng av Offline-läge för att skapa AI-kurerade album.');
      return;
    }
    setIsGeneratingAlbums(true);
    setAlbumsError(null);
    try {
      const sampled = sampleDiverseAssetsForAlbums(assets, 400);
      const res = await aiFetch('/v1/insights/smart-albums', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assets: sampled.map((a) => ({
            id: a.localIdentifier,
            title: a.title,
            albumCategory: a.albumCategory,
            colors: a.analysis?.dominantColors || [],
            tags: a.analysis?.tags || [],
            description: a.analysis?.description || a.descriptionText || '',
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(data?.collections)) {
        throw new Error(data?.message || 'Kunde inte skapa smarta album.');
      }
      setSmartAlbums(data.collections);
    } catch (err: any) {
      setAlbumsError(err?.message || 'Kunde inte skapa smarta album.');
    } finally {
      setIsGeneratingAlbums(false);
    }
  };

  const handleCompareDuplicateCluster = async (clusterId: string, clusterAssets: IndexedAsset[]) => {
    if (isOfflineMode || comparingClusterId) return;
    setComparingClusterId(clusterId);
    try {
      const candidates = clusterAssets.slice(0, 4);
      const res = await aiFetch('/v1/duplicates/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          images: candidates.map((a) => ({
            id: a.localIdentifier,
            title: a.title,
            imageBase64: a.thumbnailUrl || a.imageUrl,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.bestAssetId) {
        setCompareResults((prev) => ({
          ...prev,
          [clusterId]: {
            bestAssetId: data.bestAssetId,
            similarityPercent: data.similarityPercent ?? 95,
            reason: data.reason || 'Rekommenderas baserat på skärpa och komposition.',
            comparisons: Array.isArray(data.comparisons) ? data.comparisons : [],
          },
        }));
      }
    } finally {
      setComparingClusterId(null);
    }
  };

  const handleCopyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
  };

  const surfaceClass = isLight
    ? 'bg-white border border-slate-200/90 text-slate-900 shadow-xs'
    : 'bg-slate-900/75 border border-slate-800 text-slate-100';

  const subtleSurfaceClass = isLight
    ? 'bg-slate-50/90 border border-slate-200/80 text-slate-700'
    : 'bg-slate-900/50 border border-slate-800/90 text-slate-300';

  return (
    <div
      className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragging(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
          onImportFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Hero & High-Capacity Multi-Library Workspace Header */}
      <section className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <h2
              className={`text-3xl sm:text-4xl font-bold tracking-tight leading-[1.12] ${
                isLight ? 'text-slate-950' : 'text-white'
              }`}
            >
              Hitta rätt bild och få exakta svar ur hela ditt bibliotek
            </h2>
            <p className={`text-sm sm:text-[15px] leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
              Kombinerar {vectorDimension}D multimodala vektorer, svensk grammatik, OCR-läsning, visuell bildsökning och flerstegs-AI över upp till 500 bilder per fråga.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <label
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                isLight
                  ? 'bg-white border border-slate-200 text-slate-800 hover:bg-slate-50'
                  : 'bg-slate-900 border border-slate-700 text-slate-200 hover:bg-slate-800'
              }`}
              title="Ladda upp enstaka eller hundratals bilder samtidigt"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Ladda upp bilder</span>
              <input type="file" accept="image/*" multiple onChange={onUploadPhotos} className="hidden" />
            </label>

            <label
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                isLight
                  ? 'bg-white border border-slate-200 text-slate-800 hover:bg-slate-50'
                  : 'bg-slate-900 border border-slate-700 text-slate-200 hover:bg-slate-800'
              }`}
              title="Importera en hel bildmapp från datorn"
            >
              <FolderUp className="w-3.5 h-3.5" />
              <span>Välj mapp</span>
              <input
                type="file"
                accept="image/*"
                multiple
                {...({ webkitdirectory: '', directory: '' } as any)}
                onChange={onUploadPhotos}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={onOpenSimulator}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                isLight
                  ? 'bg-slate-900 text-white hover:bg-slate-800'
                  : 'bg-white text-slate-950 hover:bg-slate-200'
              }`}
            >
              <span>Öppna Android-app</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Multi-Library Space Selector Bar */}
        {libraries.length > 0 && onSelectLibrary && (
          <div className="space-y-2">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => {
                  setActiveAlbumFilter(null);
                  onSelectLibrary('all');
                }}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums flex items-center gap-1.5 ${
                  activeLibraryId === 'all'
                    ? isLight
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-white text-slate-950'
                    : isLight
                    ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Alla bibliotek</span>
                <span className="opacity-75">({allAssetsCount ?? assets.length})</span>
              </button>

              {libraries.map((lib) => {
                const isActive = activeLibraryId === lib.id;
                const isCustom = lib.id !== 'default' && lib.id !== 'work-docs';
                return (
                  <div key={lib.id} className="inline-flex items-center shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveAlbumFilter(null);
                        onSelectLibrary(lib.id);
                      }}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                        isActive
                          ? 'bg-blue-600 border-blue-600 text-white font-semibold'
                          : isLight
                          ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>{lib.name}</span>
                      {isActive && <span className="tabular-nums opacity-85">({assets.length})</span>}
                    </button>
                    {isCustom && onDeleteLibrary && (
                      <button
                        type="button"
                        onClick={() => void onDeleteLibrary(lib.id)}
                        title={`Ta bort biblioteket ${lib.name}`}
                        aria-label={`Ta bort biblioteket ${lib.name}`}
                        className={`ml-1 p-1.5 rounded-lg border text-xs transition-colors ${
                          isLight
                            ? 'border-slate-200 text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                            : 'border-slate-800 text-slate-500 hover:text-rose-400 hover:bg-slate-800'
                        }`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}

              {onCreateLibrary && (
                <button
                  type="button"
                  onClick={() => setShowNewLibForm((v) => !v)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 ${
                    isLight
                      ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      : 'bg-slate-900/50 border-slate-800 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nytt bibliotek</span>
                </button>
              )}
            </div>

            {showNewLibForm && onCreateLibrary && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (newLibName.trim().length < 2) return;
                  await onCreateLibrary(newLibName);
                  setNewLibName('');
                  setShowNewLibForm(false);
                }}
                className={`p-3 rounded-xl flex flex-wrap items-center gap-2 ${surfaceClass}`}
              >
                <input
                  type="text"
                  value={newLibName}
                  onChange={(e) => setNewLibName(e.target.value)}
                  placeholder="Namn på nytt bibliotek (t.ex. Sommar 2026, Projekt, Fakturor)..."
                  aria-label="Namn på nytt bibliotek"
                  className={`flex-1 min-w-[220px] px-3 py-1.5 rounded-lg border text-xs outline-none ${
                    isLight
                      ? 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-600'
                      : 'bg-slate-950 border-slate-800 text-white focus:border-blue-500'
                  }`}
                />
                <button
                  type="submit"
                  disabled={newLibName.trim().length < 2}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  Skapa bibliotek
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewLibForm(false)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                    isLight ? 'text-slate-600 hover:bg-slate-100' : 'text-slate-400 hover:bg-slate-800'
                  }`}
                >
                  Avbryt
                </button>
              </form>
            )}
          </div>
        )}

        {/* Single Focal Anchor Command Studio */}
        <div className={`rounded-2xl p-4 sm:p-5 space-y-4 ${surfaceClass}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Segmented Mode Control (Search / Ask / AI Studio) */}
            <div
              role="tablist"
              aria-label="Välj sökläge"
              className={`inline-flex items-center p-1 rounded-lg border self-start overflow-x-auto max-w-full ${
                isLight ? 'bg-slate-100 border-slate-200/80' : 'bg-slate-950/70 border-slate-800'
              }`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={studioMode === 'search'}
                onClick={() => setStudioMode('search')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                  studioMode === 'search'
                    ? isLight
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'bg-slate-800 text-white'
                    : isLight
                    ? 'text-slate-600 hover:text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Search className="w-3.5 h-3.5" />
                <span>Skarp AI-bildsök</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={studioMode === 'ask'}
                onClick={() => setStudioMode('ask')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                  studioMode === 'ask'
                    ? isLight
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'bg-slate-800 text-white'
                    : isLight
                    ? 'text-slate-600 hover:text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <MessageSquareText className="w-3.5 h-3.5" />
                <span>Fråga biblioteket</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={studioMode === 'albums'}
                onClick={() => setStudioMode('albums')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                  studioMode === 'albums'
                    ? isLight
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'bg-slate-800 text-white'
                    : isLight
                    ? 'text-slate-600 hover:text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>AI-analys &amp; Album</span>
              </button>
            </div>

            <div className={`text-xs tabular-nums ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
              {indexingPhase === 'indexing' ? (
                <span>
                  Indexerar bilder: {indexingProgress.done}/{indexingProgress.total} ({vectorDimension}D)
                </span>
              ) : (
                <span>
                  {insights.indexed}/{insights.total} indexerade · {insights.withOcr} OCR · {vectorDimension}D
                </span>
              )}
            </div>
          </div>

          {studioMode === 'search' && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSubmitSearch(searchInput);
                }}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <div className="relative flex-1">
                  <Search
                    className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                      isLight ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder='Sök motiv, månad/år, färg, OCR eller använd filter (t.ex. "bilar utan snö", "mars")...'
                    aria-label="Sök i ditt bildbibliotek med AI"
                    className={`w-full pl-10 pr-9 py-2.5 rounded-xl border text-sm outline-none transition-colors ${
                      isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400 focus:bg-white focus:border-blue-600'
                        : 'bg-slate-950/70 border-slate-800 text-white placeholder-slate-500 focus:border-blue-500'
                    }`}
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={handleClearSearch}
                      aria-label="Rensa sökning"
                      className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md ${
                        isLight ? 'text-slate-400 hover:text-slate-700' : 'text-slate-500 hover:text-slate-200'
                      }`}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                  <button
                    type="button"
                    onClick={() => setUseAiRerank((v) => !v)}
                    title="Aktivera djup AI-rerankning av topp 20 kandidater för högre precision"
                    className={`px-3 py-2.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                      useAiRerank
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>AI-rerank</span>
                  </button>

                  {onVisualSearch && (
                    <label
                      className={`px-3 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                        isLight
                          ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:bg-slate-800'
                      }`}
                      title="Sök i biblioteket genom att ladda upp en referensbild"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Sök med bild</span>
                      <input type="file" accept="image/*" onChange={handleVisualFilePick} className="hidden" />
                    </label>
                  )}

                  <button
                    type="submit"
                    disabled={isSearching}
                    className="flex-1 sm:flex-initial px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    {isSearching ? 'Söker…' : 'Sök bilder'}
                  </button>
                </div>
              </form>

              {/* Quick Prompt Triggers */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-0.5">
                <span className={`text-xs font-medium shrink-0 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  Förslag:
                </span>
                {QUICK_SEARCH_EXAMPLES.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => void handleSubmitSearch(example)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                      isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-slate-950'
                        : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {example}
                  </button>
                ))}
              </div>
            </>
          )}

          {studioMode === 'ask' && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSubmitAsk(askInput);
                }}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <div className="relative flex-1">
                  <MessageSquareText
                    className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                      isLight ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  />
                  <input
                    type="text"
                    value={askInput}
                    onChange={(e) => setAskInput(e.target.value)}
                    placeholder={
                      askHistory.length > 0
                        ? 'Ställ en följdfråga (AI kommer ihåg tidigare svar i tråden)...'
                        : 'Ställ en fråga om innehåll, registreringsskyltar, koder, datum eller kvitton...'
                    }
                    aria-label="Fråga PicFinder AI om ditt bildbibliotek"
                    className={`w-full pl-10 pr-9 py-2.5 rounded-xl border text-sm outline-none transition-colors ${
                      isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400 focus:bg-white focus:border-blue-600'
                        : 'bg-slate-950/70 border-slate-800 text-white placeholder-slate-500 focus:border-blue-500'
                    }`}
                  />
                  {askInput && (
                    <button
                      type="button"
                      onClick={() => setAskInput('')}
                      aria-label="Rensa fråga"
                      className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md ${
                        isLight ? 'text-slate-400 hover:text-slate-700' : 'text-slate-500 hover:text-slate-200'
                      }`}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {askHistory.length > 0 && (
                    <button
                      type="button"
                      onClick={handleResetConversation}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
                        isLight
                          ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      Ny chatt
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={isAsking || !askInput.trim()}
                    className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    {isAsking ? 'Analyserar…' : 'Fråga AI'}
                  </button>
                </div>
              </form>

              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-0.5">
                <span className={`text-xs font-medium shrink-0 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  Förslag:
                </span>
                {QUICK_ASK_EXAMPLES.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => void handleSubmitAsk(example)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                      isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-slate-950'
                        : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {example}
                  </button>
                ))}
              </div>
            </>
          )}

          {studioMode === 'albums' && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                Låt OpenAI AI skapa temabaserade album över upp till 400 bilder och hitta seriebilder/dubletter via vektorlikhet.
              </div>
              <button
                type="button"
                onClick={handleGenerateSmartAlbums}
                disabled={isGeneratingAlbums || assets.length === 0}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isGeneratingAlbums ? 'Kurerar album…' : 'Skapa AI-album (upp till 400 bilder)'}</span>
              </button>
            </div>
          )}

          {/* Search Intent Diagnostics Readout */}
          {studioMode === 'search' && (searchOutcome || activeAlbumFilter) && (searchInput.trim() || activeAlbumFilter) && (
            <div
              className={`pt-3 border-t flex flex-wrap items-center gap-x-4 gap-y-1 text-xs ${
                isLight ? 'border-slate-100 text-slate-600' : 'border-slate-800 text-slate-300'
              }`}
            >
              <span className="font-semibold tabular-nums">
                {activeAlbumFilter
                  ? `Album "${activeAlbumFilter.title}" · ${displayedAssets.length} bilder`
                  : `${displayedAssets.length === 1 ? '1 träff' : `${displayedAssets.length} träffar`} för “${searchInput.trim()}”`}
              </span>
              {activeAlbumFilter && (
                <button
                  type="button"
                  onClick={() => setActiveAlbumFilter(null)}
                  className="text-blue-600 dark:text-blue-400 font-semibold hover:underline"
                >
                  Visa alla igen
                </button>
              )}
              {searchOutcome?.intentMeta?.intent && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Tolkning: {searchOutcome.intentMeta.intent}</span>
                </>
              )}
              {searchOutcome?.intentMeta?.expandedTerms && searchOutcome.intentMeta.expandedTerms.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Synonymer: {searchOutcome.intentMeta.expandedTerms.slice(0, 4).join(', ')}</span>
                </>
              )}
              {searchOutcome?.intentMeta?.excludedTerms && searchOutcome.intentMeta.excludedTerms.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Utesluter: {searchOutcome.intentMeta.excludedTerms.join(', ')}</span>
                </>
              )}
              {searchOutcome?.textOnly && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Lokalt lexikalt läge</span>
                </>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Drag & Drop Overlay Notice */}
      {isDragging && (
        <div className="rounded-2xl border-2 border-dashed border-blue-500 bg-blue-500/10 p-8 text-center">
          <Upload className="w-7 h-7 text-blue-500 mx-auto mb-2" />
          <div className="text-sm font-semibold">Släpp bilder här för att lägga till dem i biblioteket</div>
        </div>
      )}

      {/* Main Two-Column Balanced Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Main Content Area (8 cols) */}
        <div className="lg:col-span-8 space-y-6">
          {studioMode === 'ask' && (
            <div className="space-y-6">
              {askError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-300">
                  {askError}
                </div>
              )}

              {(liveAnswer || isAsking) ? (
                <article className={`rounded-2xl p-6 space-y-5 ${surfaceClass}`}>
                  <div className="flex items-center justify-between gap-4 border-b pb-3 border-slate-200/70 dark:border-slate-800">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        <span>Svar från Fråga PicFinder</span>
                      </div>
                      {liveQuestion && (
                        <div className={`text-xs mt-0.5 truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                          Fråga: {liveQuestion}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs shrink-0">
                      <span className={`tabular-nums ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        {isAsking ? 'Strömmar svar…' : `${liveCitations.length} källfoton`}
                      </span>
                      {liveAnswer && !isAsking && (
                        <button
                          type="button"
                          onClick={() => handleCopyText('live-answer', liveAnswer)}
                          className={`inline-flex items-center gap-1 font-medium hover:underline ${
                            isLight ? 'text-slate-600' : 'text-slate-300'
                          }`}
                        >
                          {copiedId === 'live-answer' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedId === 'live-answer' ? 'Kopierat' : 'Kopiera'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className={`text-[15px] leading-relaxed whitespace-pre-wrap ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                    {liveAnswer ? renderFormattedProse(liveAnswer, isLight) : 'Söker igenom upp till 500 bilder, OCR-texter och motiv…'}
                  </div>

                  {liveCitations.length > 0 && (
                    <div className="pt-4 border-t border-slate-200/70 dark:border-slate-800 space-y-3">
                      <h3 className={`text-xs font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        Citerade källfoton i ditt bibliotek
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {liveCitations.map((cit) => {
                          const asset = assets.find((a) => a.localIdentifier === cit.id);
                          if (!asset) return null;
                          return (
                            <button
                              key={cit.id}
                              type="button"
                              onClick={() => setSelectedAssetId(asset.localIdentifier)}
                              className={`flex items-center gap-3 p-2.5 rounded-xl border text-left transition-colors ${
                                isLight
                                  ? 'bg-slate-50 border-slate-200 hover:border-blue-500 hover:bg-white'
                                  : 'bg-slate-950/60 border-slate-800 hover:border-blue-500'
                              }`}
                            >
                              {!brokenImageIds[asset.localIdentifier] ? (
                                <img
                                  src={asset.thumbnailUrl || asset.imageUrl}
                                  alt={asset.title}
                                  referrerPolicy="no-referrer"
                                  onError={() =>
                                    setBrokenImageIds((prev) => ({ ...prev, [asset.localIdentifier]: true }))
                                  }
                                  className="w-14 h-14 rounded-lg object-cover shrink-0"
                                />
                              ) : (
                                <div className="w-14 h-14 rounded-lg bg-slate-200 dark:bg-slate-800 flex items-center justify-center shrink-0">
                                  <ImageIcon className="w-5 h-5 text-slate-400" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="text-xs font-semibold truncate">{asset.title}</div>
                                <div className={`text-[11px] truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                  {asset.albumCategory || 'Bibliotek'} · {new Date(asset.creationDate).toLocaleDateString('sv-SE')}
                                </div>
                                {asset.ocrText && (
                                  <div className="text-[11px] font-mono truncate text-blue-600 dark:text-blue-400">
                                    OCR: {asset.ocrText}
                                  </div>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {liveFollowUps.length > 0 && !isAsking && (
                    <div className="pt-4 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                      <div className={`text-xs font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        Följdfrågor
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {liveFollowUps.map((fq) => (
                          <button
                            key={fq}
                            type="button"
                            onClick={() => void handleSubmitAsk(fq)}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-medium text-left transition-colors ${
                              isLight
                                ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300'
                                : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white'
                            }`}
                          >
                            {fq}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              ) : (
                <div className={`rounded-2xl p-8 text-center space-y-3 ${surfaceClass}`}>
                  <MessageSquareText className="w-8 h-8 text-blue-600 dark:text-blue-400 mx-auto" />
                  <h3 className="text-lg font-semibold">Ställ valfri fråga till ditt bildbibliotek</h3>
                  <p className={`text-sm max-w-md mx-auto leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                    Fråga PicFinder analyserar upp till 500 bilders OCR-text, objekt, färger och datum med stöd för följdfrågor och klickbara källfoton.
                  </p>
                </div>
              )}

              {/* Multi-turn Conversation History */}
              {askHistory.length > 1 && (
                <div className="space-y-3">
                  <h3 className={`text-xs font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    Konversationshistorik i denna session
                  </h3>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border rounded-2xl border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40">
                    {askHistory.slice(1).map((item) => (
                      <div key={item.id} className="p-4 space-y-1.5">
                        <div className="flex items-center justify-between gap-3">
                          <div className="text-xs font-semibold">{item.question}</div>
                          <span className={`text-[11px] tabular-nums shrink-0 ${isLight ? 'text-slate-400' : 'text-slate-500'}`}>
                            {item.citations.length} källor
                          </span>
                        </div>
                        <p className={`text-xs leading-relaxed line-clamp-3 ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                          {item.answer}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {studioMode === 'albums' && (
            <div className="space-y-6">
              {albumsError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-300">
                  {albumsError}
                </div>
              )}

              {/* AI Smart Albums */}
              <section className={`rounded-2xl p-5 space-y-4 ${surfaceClass}`}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold">AI-kurerade Smarta Album</h3>
                    <p className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      Automatiska temabaserade samlingar från upp till 400 indexerade bilder
                    </p>
                  </div>
                  <span className="text-xs font-medium tabular-nums opacity-70">
                    {smartAlbums.length} samlingar
                  </span>
                </div>

                {smartAlbums.length === 0 ? (
                  <div className={`rounded-xl p-6 text-center space-y-2 ${subtleSurfaceClass}`}>
                    <Sparkles className="w-6 h-6 text-blue-500 mx-auto" />
                    <div className="text-sm font-semibold">Inga smarta album skapade ännu</div>
                    <p className="text-xs opacity-80 max-w-md mx-auto">
                      Klicka på &ldquo;Skapa AI-album (upp till 400 bilder)&rdquo; ovan för att låta OpenAI sortera ditt bibliotek i temabaserade samlingar.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {smartAlbums.map((album) => {
                      const previewAssets = album.assetIds
                        .map((id) => assets.find((a) => a.localIdentifier === id))
                        .filter((a): a is IndexedAsset => Boolean(a));
                      return (
                        <button
                          key={album.title}
                          type="button"
                          onClick={() => {
                            setActiveAlbumFilter(album);
                            setStudioMode('search');
                          }}
                          className={`rounded-xl border p-3.5 text-left space-y-3 transition-colors ${
                            isLight
                              ? 'bg-slate-50 border-slate-200 hover:border-blue-500 hover:bg-white'
                              : 'bg-slate-950/60 border-slate-800 hover:border-blue-500'
                          }`}
                        >
                          <div className="grid grid-cols-3 gap-1.5 h-20 rounded-lg overflow-hidden bg-slate-200 dark:bg-slate-800">
                            {previewAssets.slice(0, 3).map((pa) => (
                              <img
                                key={pa.localIdentifier}
                                src={pa.thumbnailUrl || pa.imageUrl}
                                alt={pa.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ))}
                          </div>
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <div className="text-sm font-semibold truncate">{album.title}</div>
                              <span className="text-xs font-semibold tabular-nums text-blue-600 dark:text-blue-400 shrink-0">
                                {previewAssets.length} bilder
                              </span>
                            </div>
                            <div className={`text-xs truncate ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                              {album.subtitle}
                            </div>
                            <p className={`text-[11px] line-clamp-2 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                              {album.themeSummary}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Vector Near-Duplicate & Burst Studio */}
              <section className={`rounded-2xl p-5 space-y-4 ${surfaceClass}`}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold">AI Dubblett- &amp; Seriebildsrensare</h3>
                    <p className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      Hittar automatiskt seriebilder och nära dubletter med cosinuslikhet &ge; 91%
                    </p>
                  </div>
                  <span className="text-xs font-semibold tabular-nums">
                    {duplicateClusters.length} grupper
                  </span>
                </div>

                {duplicateClusters.length === 0 ? (
                  <div className={`rounded-xl p-6 text-center space-y-1.5 ${subtleSurfaceClass}`}>
                    <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto" />
                    <div className="text-sm font-semibold">Inga dubletter hittades i detta bibliotek</div>
                    <p className="text-xs opacity-80">Alla bilder har unika visuella vektorer.</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {duplicateClusters.map((cluster) => {
                      const cmp = compareResults[cluster.clusterId];
                      const bestId = cmp?.bestAssetId || cluster.assets[0].localIdentifier;
                      return (
                        <div
                          key={cluster.clusterId}
                          className={`rounded-xl p-4 border space-y-3 ${
                            isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/60 border-slate-800'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-semibold tabular-nums">
                              {cluster.assets.length} snarlika bilder · {Math.round(cluster.similarity * 100)}% likhet ({cluster.source === 'preset' ? 'Seriebild' : 'AI-vektor'})
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isOfflineMode || comparingClusterId === cluster.clusterId}
                                onClick={() => void handleCompareDuplicateCluster(cluster.clusterId, cluster.assets)}
                                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors disabled:opacity-50 ${
                                  isLight
                                    ? 'bg-white border-slate-200 text-slate-800 hover:bg-slate-100'
                                    : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                                }`}
                              >
                                {comparingClusterId === cluster.clusterId ? 'Analyserar skärpa…' : 'Jämför med AI'}
                              </button>
                              {onMergeDuplicates && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onMergeDuplicates(
                                      cluster.clusterId,
                                      bestId,
                                      cluster.assets.map((a) => a.localIdentifier)
                                    )
                                  }
                                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
                                >
                                  Behåll bästa &amp; rensa ({cluster.assets.length - 1})
                                </button>
                              )}
                            </div>
                          </div>

                          {cmp && (
                            <div className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">
                              AI-rekommendation: {cmp.reason}
                            </div>
                          )}

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            {cluster.assets.map((item) => {
                              const isBest = item.localIdentifier === bestId;
                              const itemCmp = cmp?.comparisons.find((c) => c.id === item.localIdentifier);
                              return (
                                <button
                                  key={item.localIdentifier}
                                  type="button"
                                  onClick={() => setSelectedAssetId(item.localIdentifier)}
                                  className={`rounded-lg overflow-hidden border text-left transition-colors ${
                                    isBest
                                      ? 'border-emerald-500 ring-2 ring-emerald-500/30'
                                      : isLight
                                      ? 'border-slate-200'
                                      : 'border-slate-800'
                                  }`}
                                >
                                  <div className="aspect-square bg-slate-200 dark:bg-slate-800 relative">
                                    <img
                                      src={item.thumbnailUrl || item.imageUrl}
                                      alt={item.title}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover"
                                    />
                                    {isBest && (
                                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">
                                        Bäst
                                      </span>
                                    )}
                                  </div>
                                  <div className="p-2 space-y-0.5">
                                    <div className="text-[11px] font-semibold truncate">{item.title}</div>
                                    {itemCmp && (
                                      <div className="text-[10px] tabular-nums opacity-75">
                                        Skärpa {itemCmp.sharpnessScore}/10 · Komp {itemCmp.compositionScore}/10
                                      </div>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {studioMode === 'search' && (
            <div className="space-y-4">
              {/* Interactive Filter & Sort Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  className={`inline-flex items-center p-1 rounded-lg border overflow-x-auto no-scrollbar max-w-full ${
                    isLight ? 'bg-slate-100 border-slate-200/80' : 'bg-slate-900 border-slate-800'
                  }`}
                >
                  {(
                    [
                      { id: 'all', label: 'Alla' },
                      { id: 'foto', label: 'Foton' },
                      { id: 'dokument', label: 'Kvitto & Dokument' },
                      { id: 'skärmdump', label: 'Skärmdumpar' },
                      { id: 'favorites', label: 'Favoriter' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setMediaFilter(tab.id)}
                      className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        mediaFilter === tab.id
                          ? isLight
                            ? 'bg-white text-slate-950 shadow-xs'
                            : 'bg-slate-800 text-white'
                          : isLight
                          ? 'text-slate-600 hover:text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <SlidersHorizontal className={`w-3.5 h-3.5 ${isLight ? 'text-slate-400' : 'text-slate-500'}`} />
                  <select
                    aria-label="Sortera resultat"
                    value={sortMode}
                    onChange={(e) => setSortMode(e.target.value as SortMode)}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium outline-none ${
                      isLight
                        ? 'bg-white border-slate-200 text-slate-700'
                        : 'bg-slate-900 border-slate-800 text-slate-200'
                    }`}
                  >
                    <option value="relevance">Relevans först</option>
                    <option value="newest">Nyast först</option>
                  </select>
                </div>
              </div>

              {/* Photo Results / Windowed Library Grid */}
              {displayedAssets.length === 0 ? (
                <div className={`rounded-2xl p-10 text-center space-y-3 ${surfaceClass}`}>
                  <Search className={`w-7 h-7 mx-auto ${isLight ? 'text-slate-400' : 'text-slate-500'}`} />
                  <h3 className="text-base font-semibold">Inga bilder matchade sökningen</h3>
                  <p className={`text-xs max-w-sm mx-auto ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    Prova att byta bibliotek, ta bort ett filter eller ladda upp fler bilder.
                  </p>
                  {(searchInput || activeAlbumFilter) && (
                    <button
                      type="button"
                      onClick={handleClearSearch}
                      className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                    >
                      Visa hela biblioteket
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                    {displayedAssets.slice(0, visibleCount).map((asset) => {
                      const match = resultMap.get(asset.localIdentifier);
                      const pct = match ? Math.min(99, Math.max(40, Math.round(match.score * 100))) : null;
                      const mediaLabel = asset.analysis?.mediaType || asset.mediaType || 'foto';

                      return (
                        <article
                          key={asset.localIdentifier}
                          className={`group rounded-xl overflow-hidden transition-colors ${surfaceClass}`}
                        >
                          <div className="relative aspect-[4/3] overflow-hidden bg-slate-200 dark:bg-slate-800">
                            <button
                              type="button"
                              onClick={() => setSelectedAssetId(asset.localIdentifier)}
                              className="w-full h-full block text-left"
                              aria-label={`Öppna ${asset.title}`}
                            >
                              {!brokenImageIds[asset.localIdentifier] ? (
                                <img
                                  src={asset.thumbnailUrl || asset.imageUrl}
                                  alt={asset.title}
                                  referrerPolicy="no-referrer"
                                  loading="lazy"
                                  decoding="async"
                                  onError={() =>
                                    setBrokenImageIds((prev) => ({ ...prev, [asset.localIdentifier]: true }))
                                  }
                                  className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                                />
                              ) : (
                                <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center">
                                  <ImageIcon className="w-6 h-6 text-slate-400 mb-1" />
                                  <span className="text-[11px] text-slate-500 truncate max-w-full">{asset.title}</span>
                                </div>
                              )}
                              <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/55 to-transparent pointer-events-none" />
                            </button>

                            <button
                              type="button"
                              onClick={() => onToggleFavorite(asset.localIdentifier)}
                              aria-label={asset.isFavorite ? 'Ta bort favorit' : 'Markera som favorit'}
                              className="absolute top-2 right-2 w-8 h-8 rounded-lg bg-black/45 hover:bg-black/65 text-white flex items-center justify-center transition-colors"
                            >
                              <Heart className={`w-4 h-4 ${asset.isFavorite ? 'fill-rose-500 text-rose-500' : ''}`} />
                            </button>
                          </div>

                          <div className="p-3 space-y-1">
                            <button
                              type="button"
                              onClick={() => setSelectedAssetId(asset.localIdentifier)}
                              className="text-left w-full"
                            >
                              <h3 className="text-sm font-semibold truncate hover:underline">{asset.title}</h3>
                            </button>

                            {/* Clean Zero-Pill Metadata with · separators */}
                            <div className={`text-xs flex items-center gap-1.5 truncate tabular-nums ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                              {pct !== null ? (
                                <>
                                  <span className="font-semibold text-blue-600 dark:text-blue-400">
                                    {match?.confidenceLabel === 'Exakt träff' ? `Exakt · ${pct}%` : `${pct}% träff`}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                </>
                              ) : null}
                              <span className="capitalize">{mediaLabel}</span>
                              <span aria-hidden="true">·</span>
                              <span>{new Date(asset.creationDate).toLocaleDateString('sv-SE')}</span>
                            </div>

                            {match?.matchReasons && match.matchReasons.length > 0 ? (
                              <p className={`text-[11px] truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                {match.matchReasons.join(' · ')}
                              </p>
                            ) : asset.ocrText ? (
                              <p className={`text-[11px] font-mono truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                {asset.ocrText}
                              </p>
                            ) : null}
                          </div>
                        </article>
                      );
                    })}
                  </div>

                  {displayedAssets.length > visibleCount && (
                    <div className="flex items-center justify-between pt-2 text-xs">
                      <span className={`tabular-nums ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        Visar {Math.min(visibleCount, displayedAssets.length)} av {displayedAssets.length} bilder
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setVisibleCount((prev) => prev + GRID_PAGE_SIZE)}
                          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors"
                        >
                          Visa fler (+{GRID_PAGE_SIZE})
                        </button>
                        <button
                          type="button"
                          onClick={() => setVisibleCount(displayedAssets.length)}
                          className={`px-3.5 py-2 rounded-lg border font-semibold transition-colors ${
                            isLight
                              ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                              : 'bg-slate-900 border-slate-800 text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          Visa alla ({displayedAssets.length})
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* Right Insights & Filters Sidebar (4 cols) */}
        <aside className="lg:col-span-4 space-y-6">
          {/* Library Coverage Metrics */}
          <section className={`rounded-2xl p-5 space-y-4 ${surfaceClass}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Biblioteksöversikt</h3>
              <span className={`text-xs tabular-nums ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                {insights.avgConfidence > 0 ? `${Math.round(insights.avgConfidence * 100)}% snittsäkerhet` : 'AI-index'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className={`rounded-xl p-3 ${subtleSurfaceClass}`}>
                <div className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Indexerade</div>
                <div className="text-xl font-bold tabular-nums mt-0.5">
                  {insights.indexed}/{insights.total}
                </div>
              </div>
              <div className={`rounded-xl p-3 ${subtleSurfaceClass}`}>
                <div className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>OCR-text</div>
                <div className="text-xl font-bold tabular-nums mt-0.5">{insights.withOcr}</div>
              </div>
              <div className={`rounded-xl p-3 ${subtleSurfaceClass}`}>
                <div className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Vektorer ({vectorDimension}D)</div>
                <div className="text-xl font-bold tabular-nums mt-0.5">{insights.withVectors}</div>
              </div>
              <div className={`rounded-xl p-3 ${subtleSurfaceClass}`}>
                <div className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Favoriter</div>
                <div className="text-xl font-bold tabular-nums mt-0.5">{insights.favoriteCount}</div>
              </div>
            </div>

            {insights.topCategories.length > 0 && (
              <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                <div className={`text-xs font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  Snabbsök per kategori
                </div>
                <div className="divide-y divide-slate-200/60 dark:divide-slate-800/80">
                  {insights.topCategories.slice(0, 5).map((cat) => (
                    <button
                      key={cat.category}
                      type="button"
                      onClick={() => void handleSubmitSearch(cat.category)}
                      className="w-full py-2 flex items-center justify-between text-xs hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                    >
                      <span className="font-medium flex items-center gap-2">
                        <FolderOpen className="w-3.5 h-3.5 opacity-65" />
                        <span>{cat.category}</span>
                      </span>
                      <span className="tabular-nums opacity-70">{cat.count}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {insights.topColors.length > 0 && (
              <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                <div className={`text-xs font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  Dominerande färger i biblioteket
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {insights.topColors.map((c) => (
                    <button
                      key={c.color}
                      type="button"
                      onClick={() => void handleSubmitSearch(c.color)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium border capitalize transition-colors tabular-nums ${
                        isLight
                          ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {c.color} · {c.count}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Subscription / Daily Quota Card */}
          <section className={`rounded-2xl p-5 space-y-3 ${surfaceClass}`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Crown className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-semibold">
                  {subscription.isPro ? 'PicFinder Pro aktiv' : 'Daglig sökkvot'}
                </h3>
              </div>
              <span className={`text-xs font-semibold tabular-nums ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                {subscription.isPro ? 'Oändligt' : `${remainingFree}/${FREE_SEARCH_LIMIT} kvar idag`}
              </span>
            </div>
            <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
              {subscription.isPro
                ? 'Du har obegränsad AI-bildsökning och Fråga PicFinder i hela ditt bibliotek.'
                : `Gratisplanen inkluderar ${FREE_SEARCH_LIMIT} AI-sökningar per dag. Uppgradera för ${PRO_PLAN_PRICE_SEK} kr/mån för obegränsade sökningar.`}
            </p>
            {!subscription.isPro && (
              <button
                type="button"
                onClick={onOpenPaywall}
                className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
              >
                Uppgradera till PicFinder Pro · {PRO_PLAN_PRICE_SEK} kr/mån
              </button>
            )}

            {(onResetQuota || onSimulateNextDay || onTestPro) && (
              <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                <div className={`text-[11px] font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  Testläge för sökkvot &amp; Pro
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {onResetQuota && (
                    <button
                      type="button"
                      onClick={onResetQuota}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors ${
                        isLight
                          ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <RotateCcw className="w-3 h-3 shrink-0" />
                      <span>Återställ (2/dag)</span>
                    </button>
                  )}
                  {onSimulateNextDay && (
                    <button
                      type="button"
                      onClick={onSimulateNextDay}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors ${
                        isLight
                          ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <Calendar className="w-3 h-3 shrink-0" />
                      <span>Simulera ny dag</span>
                    </button>
                  )}
                </div>
                {!subscription.isPro && onTestPro && (
                  <button
                    type="button"
                    onClick={onTestPro}
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                      isLight
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                        : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300 hover:bg-emerald-500/20'
                    }`}
                  >
                    <Sparkles className="w-3 h-3 shrink-0" />
                    <span>Testa PicFinder Pro gratis (förhandsvisning)</span>
                  </button>
                )}
              </div>
            )}
          </section>
        </aside>
      </div>

      {/* Photo Detail & Similar Photos Lightbox Modal */}
      {selectedAsset &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={selectedAsset.title}
            className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setSelectedAssetId(null)}
          >
          <div
            className={`max-w-4xl w-full rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12 max-h-[90vh] ${surfaceClass}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="md:col-span-7 bg-black flex items-center justify-center min-h-[260px] max-h-[60vh] md:max-h-[85vh]">
              <img
                src={selectedAsset.imageUrl}
                alt={selectedAsset.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>

            <div className="md:col-span-5 p-5 overflow-y-auto space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold">{selectedAsset.title}</h3>
                  <div className={`text-xs mt-0.5 tabular-nums ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    {selectedAsset.albumCategory || 'Bibliotek'} ·{' '}
                    {new Date(selectedAsset.creationDate).toLocaleDateString('sv-SE')}
                    {selectedAsset.width && selectedAsset.height ? ` · ${selectedAsset.width}×${selectedAsset.height}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedAssetId(null)}
                  aria-label="Stäng förhandsvisning"
                  className={`p-1.5 rounded-lg ${isLight ? 'hover:bg-slate-100' : 'hover:bg-slate-800'}`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onVisualSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      const img = selectedAsset.imageUrl;
                      const label = `Liknar: ${selectedAsset.title}`;
                      const id = selectedAsset.localIdentifier;
                      setSelectedAssetId(null);
                      setStudioMode('search');
                      setSearchInput(label);
                      void onVisualSearch(img, label, id);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Hitta visuellt liknande</span>
                  </button>
                )}

                {onMoveAssetToLibrary && libraries.length > 1 && (
                  <select
                    aria-label="Flytta till bibliotek"
                    value={selectedAsset.libraryId || 'default'}
                    onChange={(e) => void onMoveAssetToLibrary(selectedAsset.localIdentifier, e.target.value)}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium outline-none ${
                      isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-700'
                        : 'bg-slate-950 border-slate-800 text-slate-200'
                    }`}
                  >
                    {libraries.map((lib) => (
                      <option key={lib.id} value={lib.id}>
                        Bibliotek: {lib.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                {selectedAsset.analysis?.description || selectedAsset.descriptionText || 'Ingen beskrivning ännu.'}
              </p>

              {selectedAsset.analysis?.aesthetics && (
                <div className={`text-xs tabular-nums ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  Estetik: {selectedAsset.analysis.aesthetics.aestheticScore}/10 · Ljus: {selectedAsset.analysis.aesthetics.lighting} · Stämning: {selectedAsset.analysis.aesthetics.mood}
                </div>
              )}

              {(selectedAsset.ocrText || selectedAsset.analysis?.visibleText) && (
                <div className={`rounded-xl p-3 space-y-1.5 ${subtleSurfaceClass}`}>
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5" />
                      <span>Avläst OCR-text</span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyText(
                          `ocr-${selectedAsset.localIdentifier}`,
                          selectedAsset.ocrText || selectedAsset.analysis?.visibleText || ''
                        )
                      }
                      className="text-[11px] font-medium hover:underline"
                    >
                      {copiedId === `ocr-${selectedAsset.localIdentifier}` ? 'Kopierat' : 'Kopiera'}
                    </button>
                  </div>
                  <div className="text-xs font-mono whitespace-pre-wrap break-words">
                    {selectedAsset.ocrText || selectedAsset.analysis?.visibleText}
                  </div>
                </div>
              )}

              {selectedAsset.analysis?.objects && selectedAsset.analysis.objects.length > 0 && (
                <div className="space-y-1">
                  <div className={`text-xs font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    Identifierade objekt
                  </div>
                  <div className={`text-xs ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    {selectedAsset.analysis.objects
                      .map((o) => [...(o.attributes || []), o.name].join(' '))
                      .join(' · ')}
                  </div>
                </div>
              )}

              {similarAssets.length > 0 && (
                <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                  <div className={`text-xs font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    Liknande foton
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {similarAssets.map((sim) => (
                      <button
                        key={sim.asset.localIdentifier}
                        type="button"
                        onClick={() => setSelectedAssetId(sim.asset.localIdentifier)}
                        className={`p-1.5 rounded-lg border text-left transition-colors ${
                          isLight
                            ? 'border-slate-200 hover:border-blue-500'
                            : 'border-slate-800 hover:border-blue-500'
                        }`}
                      >
                        <img
                          src={sim.asset.thumbnailUrl || sim.asset.imageUrl}
                          alt={sim.asset.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-16 rounded object-cover mb-1"
                        />
                        <div className="text-[11px] font-medium truncate">{sim.asset.title}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>,
          document.body
        )}
    </div>
  );
};
