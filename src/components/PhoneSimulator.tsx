import {aiFetch} from '../aiFetch';
import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  Search,
  Pause,
  Play,
  RotateCcw,
  Wifi,
  WifiOff,
  Battery,
  AlertCircle,
  FileQuestion,
  ShieldCheck,
  Upload,
  Layers,
  ChevronRight,
  Maximize2,
  Smartphone,
  Images,
  FolderHeart,
  Users,
  CopyCheck,
  Heart,
  Calendar,
  ChevronLeft,
  CheckCircle2,
  Trash2,
  Filter,
  Plus,
  PlayCircle,
  EyeOff,
  SlidersHorizontal,
  Compass,
  PawPrint,
  Coffee,
  FileText,
  Sun,
  Moon,
  Palette,
  MessageSquareText,
  Check,
  X,
  FolderOpen,
  HardDrive,
  Crown,
  Infinity as InfinityIcon,
  Landmark,
  RefreshCw,
  Lock,
  Wallet,
} from 'lucide-react';
import { IndexedAsset, SearchOutcome, SearchResult } from '../services/picfinderEngine';
import {
  formatBytesSv,
  sampleDiverseAssetsForAlbums,
  selectRelevantContextAssets,
  StorageEstimateInfo,
} from '../services/libraryStorage';
import {
  FREE_SEARCH_LIMIT,
  PRO_PLAN_PRICE_SEK,
  SubscriptionState,
  createInitialSubscriptionState,
  getRemainingFreeSearches,
} from '../services/subscription';
import type { PayoutAccountSummary, RevenueSummary, RevenueTransaction } from '../services/payments';
import { PhotoDetailModal } from './PhotoDetailModal';

export type IosTab = 'library' | 'search' | 'albums' | 'people' | 'utilities';

interface MemoryDef {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  coverUrl: string;
  gradient: string;
  matcher: (a: IndexedAsset) => boolean;
}

interface SmartAlbumCollection {
  title: string;
  subtitle: string;
  themeSummary: string;
  assetIds: string[];
}

interface Props {
  assets: IndexedAsset[];
  searchOutcome: SearchOutcome | null;
  indexingPhase: 'idle' | 'scanning' | 'indexing' | 'paused' | 'finished';
  indexingProgress: { done: number; total: number };
  pauseReason: string;
  isOfflineMode: boolean;
  theme: 'light' | 'dark';
  subscription?: SubscriptionState;
  payoutStatus?: PayoutAccountSummary | null;
  revenueData?: { summary: RevenueSummary; transactions: RevenueTransaction[] } | null;
  ownerAuthStatus?: { lockEnabled: boolean; unlocked: boolean; source: 'env' | 'claimed' | 'none' };
  resumedAskRequest?: { id: number; query: string } | null;
  onConsumeAskQuota?: (query: string) => boolean;
  onOpenPaywall?: () => void;
  onResetSubscription?: () => void;
  onSimulateNextDay?: () => void;
  onTestPro?: () => void;
  onSavePayoutConfig?: (payload: {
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
  }) => Promise<PayoutAccountSummary>;
  onSavePaymentLink?: (paymentLinkUrl: string) => Promise<void>;
  onOwnerAuth?: (mode: 'claim' | 'login', passcode: string) => Promise<void>;
  onOwnerLock?: () => void;
  onRefreshPayoutStatus?: () => Promise<void> | void;
  onRefreshRevenue?: () => Promise<void> | void;
  onSearch: (query: string) => void;
  onPauseIndexing: () => void;
  onResumeIndexing: () => void;
  onUploadPhotos: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onImportFiles?: (files: FileList | File[]) => void;
  importProgress?: { done: number; total: number } | null;
  storageInfo?: StorageEstimateInfo | null;
  onResetDatabase: () => void;
  onToggleFavorite: (id: string) => void;
  onSaveNotes?:(id:string,notes:string)=>void;
  onNamePerson:(id:string,name:string)=>void;
  onDeleteAsset: (id: string) => void;
  onMergeDuplicates: (group: string, preferredAssetId?: string) => void;
  onToggleTheme: () => void;
  onOpenThemeModal?: () => void;
  onRescanAsset?: (id: string) => Promise<void> | void;
  onBatchFavorite?: (ids: string[], favorite: boolean) => void;
  onBatchDelete?: (ids: string[]) => void;
  onBatchRescan?: (ids: string[]) => Promise<void> | void;
}

export const PhoneSimulator: React.FC<Props> = ({
  assets,
  searchOutcome,
  indexingPhase,
  indexingProgress,
  pauseReason,
  isOfflineMode,
  theme,
  subscription = createInitialSubscriptionState(),
  payoutStatus = null,
  revenueData = null,
  ownerAuthStatus = { lockEnabled: false, unlocked: true, source: 'none' },
  resumedAskRequest,
  onConsumeAskQuota,
  onOpenPaywall,
  onResetSubscription,
  onSimulateNextDay,
  onTestPro,
  onSavePayoutConfig,
  onSavePaymentLink,
  onOwnerAuth,
  onOwnerLock,
  onRefreshPayoutStatus,
  onRefreshRevenue,
  onSearch,
  onPauseIndexing,
  onResumeIndexing,
  onUploadPhotos,
  onImportFiles,
  importProgress,
  storageInfo,
  onResetDatabase,
  onToggleFavorite,
  onSaveNotes,
  onNamePerson,
  onDeleteAsset,
  onMergeDuplicates,
  onToggleTheme,
  onOpenThemeModal,
  onRescanAsset,
  onBatchFavorite,
  onBatchDelete,
  onBatchRescan,
}) => {
  const isLight = theme === 'light';
  const remainingFreeSearches = getRemainingFreeSearches(subscription);
  // Navigation & View State
  const [activeTab, setActiveTab] = useState<IosTab>('library');
  const [selectedAlbum, setSelectedAlbum] = useState<string | null>(null);
  const [selectedPerson, setSelectedPerson] = useState<string | null>(null);
  const [libraryFilter, setLibraryFilter] = useState<'all' | 'uploads' | 'favorites'>('all');
  const [activeMemoryId, setActiveMemoryId] = useState<string | null>(null);
  const [visibleGridCount, setVisibleGridCount] = useState<number>(90);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const gridSentinelRef = useRef<HTMLDivElement | null>(null);

  // Multi-Select State
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Permission & Consent
  const [permissionStatus, setPermissionStatus] = useState<'notDetermined' | 'authorized' | 'limited' | 'denied'>('authorized');
  const [hasConsent, setHasConsent] = useState(true);

  // Search & Ask AI (SSE RAG)
  const [searchMode, setSearchMode] = useState<'search' | 'ask'>('search');
  const [query, setQuery] = useState('');
  const [askQuestion, setAskQuestion] = useState('');
  const [askAnswer, setAskAnswer] = useState('');
  const [askCitations, setAskCitations] = useState<Array<{ id: string; title: string }>>([]);
  const [isAskingAi, setIsAskingAi] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);

  // AI Smart Albums State
  const [smartAlbums, setSmartAlbums] = useState<SmartAlbumCollection[]>([]);
  const [isGeneratingAlbums, setIsGeneratingAlbums] = useState(false);
  const [smartAlbumsError, setSmartAlbumsError] = useState<string | null>(null);

  const [selectedAsset, setSelectedAsset] = useState<IndexedAsset | null>(null);
  const [selectedResult, setSelectedResult] = useState<SearchResult | undefined>(undefined);
  const [currentTime, setCurrentTime] = useState('09:41');
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [isDynamicIslandExpanded, setIsDynamicIslandExpanded] = useState(false);
  const [dupCompareState, setDupCompareState] = useState<
    Record<string, { loading?: boolean; bestAssetId?: string; reason?: string; error?: string }>
  >({});

  // Google Pay Merchant, Stripe Payment Link & Swedish Bank Account configuration state
  const [showPayoutForm, setShowPayoutForm] = useState(false);
  const [payoutModeTab, setPayoutModeTab] = useState<'google_pay' | 'bank' | 'payment_link'>('google_pay');
  const [googlePayEmail, setGooglePayEmail] = useState('');
  const [googlePayMerchantId, setGooglePayMerchantId] = useState('');
  const [paymentsProfileId, setPaymentsProfileId] = useState('');
  const [merchantDisplayName, setMerchantDisplayName] = useState('PicFinder Pro');
  const [paymentLinkInput, setPaymentLinkInput] = useState('');
  const [payoutHolder, setPayoutHolder] = useState('');
  const [payoutBank, setPayoutBank] = useState('');
  const [payoutInputType, setPayoutInputType] = useState<'iban' | 'clearing'>('iban');
  const [payoutIban, setPayoutIban] = useState('');
  const [payoutClearing, setPayoutClearing] = useState('');
  const [payoutAccountNum, setPayoutAccountNum] = useState('');
  const [isSavingPayout, setIsSavingPayout] = useState(false);
  const [payoutError, setPayoutError] = useState<string | null>(null);
  const [ownerPasscodeInput, setOwnerPasscodeInput] = useState('');
  const [showOwnerClaimForm, setShowOwnerClaimForm] = useState(false);
  const [ownerAuthError, setOwnerAuthError] = useState<string | null>(null);
  const [isAuthenticatingOwner, setIsAuthenticatingOwner] = useState(false);

  const handleOwnerAuthSubmit = async (e: React.FormEvent, mode: 'claim' | 'login') => {
    e.preventDefault();
    if (!onOwnerAuth || isAuthenticatingOwner) return;
    setOwnerAuthError(null);
    setIsAuthenticatingOwner(true);
    try {
      await onOwnerAuth(mode, ownerPasscodeInput);
      setOwnerPasscodeInput('');
      setShowOwnerClaimForm(false);
    } catch (err: any) {
      setOwnerAuthError(err?.message || 'Kunde inte verifiera ägarlösenordet.');
    } finally {
      setIsAuthenticatingOwner(false);
    }
  };

  const handleSavePayoutForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingPayout) return;
    setPayoutError(null);
    setIsSavingPayout(true);
    try {
      if (payoutModeTab === 'payment_link') {
        if (!onSavePaymentLink) return;
        await onSavePaymentLink(paymentLinkInput);
      } else if (payoutModeTab === 'google_pay') {
        if (!onSavePayoutConfig) return;
        await onSavePayoutConfig({
          payoutMode: 'google_pay',
          googlePayEmail,
          googlePayMerchantId,
          paymentsProfileId,
          merchantDisplayName,
        });
        setGooglePayMerchantId('');
        setPaymentsProfileId('');
      } else {
        if (!onSavePayoutConfig) return;
        await onSavePayoutConfig({
          payoutMode: 'bank',
          accountHolderName: payoutHolder,
          bankName: payoutBank,
          iban: payoutInputType === 'iban' ? payoutIban : undefined,
          clearingNumber: payoutInputType === 'clearing' ? payoutClearing : undefined,
          accountNumber: payoutInputType === 'clearing' ? payoutAccountNum : undefined,
        });
        // Clear raw IBAN / account numbers immediately after server masks them
        setPayoutIban('');
        setPayoutClearing('');
        setPayoutAccountNum('');
      }
      setShowPayoutForm(false);
    } catch (err: any) {
      setPayoutError(err?.message || 'Kunde inte spara betalningsinställningen.');
    } finally {
      setIsSavingPayout(false);
    }
  };

  const handleAiCompareDuplicates = async (group: string, groupAssets: IndexedAsset[]) => {
    setDupCompareState((prev) => ({ ...prev, [group]: { loading: true } }));
    try {
      const res = await aiFetch('/v1/duplicates/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          images: groupAssets.slice(0, 4).map((a) => ({
            id: a.localIdentifier,
            title: a.title,
            imageBase64: a.thumbnailUrl || a.imageUrl,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDupCompareState((prev) => ({
          ...prev,
          [group]: { error: data.message || `HTTP ${res.status}` },
        }));
        return;
      }
      setDupCompareState((prev) => ({
        ...prev,
        [group]: { bestAssetId: data.bestAssetId, reason: data.reason },
      }));
    } catch (err: any) {
      setDupCompareState((prev) => ({
        ...prev,
        [group]: { error: err?.message || 'Kunde inte jämföra bilder' },
      }));
    }
  };

  // Update clock
  useEffect(() => {
    const updateTime = () => {
      const d = new Date();
      setCurrentTime(d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    };
    updateTime();
    const timer = setInterval(updateTime, 30000);
    return () => clearInterval(timer);
  }, []);

  // Configure directory picker attribute cleanly
  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute('webkitdirectory', '');
      folderInputRef.current.setAttribute('directory', '');
    }
  }, [activeTab]);

  // Reset visible grid window when changing library filter or memory
  useEffect(() => {
    setVisibleGridCount(90);
  }, [libraryFilter, activeMemoryId]);

  // Auto-load next slice of photos smoothly when scrolling large libraries
  useEffect(() => {
    const sentinel = gridSentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleGridCount((prev) => prev + 90);
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [activeTab, libraryFilter, activeMemoryId, assets.length]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      onSearch(query.trim());
    }
  };

  const handleSampleClick = (suggestion: string) => {
    setQuery(suggestion);
    onSearch(suggestion);
  };

  const handleOpenAsset = (assetId: string) => {
    const asset = assets.find((a) => a.localIdentifier === assetId);
    if (asset) {
      setSelectedAsset(asset);
      const res = searchOutcome?.results.find((r) => r.id === assetId);
      setSelectedResult(res);
    }
  };

  const handleAskLibrary = async (q: string, bypassQuota = false) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    if (isOfflineMode) {
      setAskError('Stäng av Offline-läge för att ställa AI-frågor till biblioteket.');
      return;
    }
    if (!bypassQuota && onConsumeAskQuota && !onConsumeAskQuota(trimmed)) {
      return;
    }
    setIsAskingAi(true);
    setAskError(null);
    setAskAnswer('');
    setAskCitations([]);

    try {
      const relevantAssets = selectRelevantContextAssets(assets, trimmed, 120);
      const res = await aiFetch('/v1/ask-library/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          contextAssets: relevantAssets.map((a) => ({
            id: a.localIdentifier,
            title: a.title,
            creationDate: a.creationDate,
            personOrPet: a.personOrPet,
            albumCategory: a.albumCategory,
            description: a.descriptionText || a.analysis?.description,
            ocrText: a.ocrText,
          })),
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || `HTTP ${res.status}`);
      }
      const reader = res.body?.getReader();
      if (!reader) throw new Error('Kunde inte öppna strömmen');
      const decoder = new TextDecoder();
      let buffer = '';
      let full = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';
        for (const evt of events) {
          const line = evt.trim();
          if (!line.startsWith('data:')) continue;
          const payload = JSON.parse(line.slice(5).trim());
          if (payload.type === 'chunk') {
            full += payload.text;
            setAskAnswer(full);
          } else if (payload.type === 'citations') {
            setAskCitations(payload.citations || []);
          } else if (payload.type === 'error') {
            setAskError(payload.message || 'Strömningsfel');
          }
        }
      }
    } catch (err: any) {
      setAskError(err?.message || 'Kunde inte nå PicFinder AI');
    } finally {
      setIsAskingAi(false);
    }
  };

  useEffect(() => {
    if (resumedAskRequest?.query) {
      setActiveTab('search');
      setSearchMode('ask');
      setAskQuestion(resumedAskRequest.query);
      void handleAskLibrary(resumedAskRequest.query, true);
    }
  }, [resumedAskRequest?.id]);

  const handleGenerateSmartAlbums = async () => {
    if (isOfflineMode || assets.length === 0) return;
    setIsGeneratingAlbums(true);
    setSmartAlbumsError(null);
    try {
      const res = await aiFetch('/v1/insights/smart-albums', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assets: sampleDiverseAssetsForAlbums(assets, 120).map((a) => ({
            id: a.localIdentifier,
            title: a.title,
            albumCategory: a.albumCategory,
            colors: a.analysis?.dominantColors || [],
            tags: a.analysis?.tags || [],
            description: a.descriptionText || a.analysis?.description,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || `HTTP ${res.status}`);
      }
      setSmartAlbums(data.collections || []);
    } catch (err: any) {
      setSmartAlbumsError(err?.message || 'Kunde inte skapa smarta album');
    } finally {
      setIsGeneratingAlbums(false);
    }
  };

  const toggleSelectAsset = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const memories: MemoryDef[] = [
    {
      id: 'mem-pets',
      badge: 'Minnen ✨',
      title: 'Husdjur & Gyllene stunder',
      subtitle: 'Husdjur',
      coverUrl: 'https://images.unsplash.com/photo-1552053831-71594a27632d?auto=format&fit=crop&w=600&q=80',
      gradient: 'from-amber-500 via-rose-500 to-purple-600',
      matcher: (a) => a.albumCategory === 'Husdjur' || /hund|katt/i.test(a.title),
    },
    {
      id: 'mem-work',
      badge: 'Fokus & Bygg 💻',
      title: 'Kod, Möten & Teknik',
      subtitle: 'Arbete',
      coverUrl: 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?auto=format&fit=crop&w=600&q=80',
      gradient: 'from-cyan-600 via-blue-600 to-indigo-800',
      matcher: (a) => a.albumCategory === 'Dokument' || /kod|dator|träbord/i.test(a.title),
    },
    {
      id: 'mem-outdoor',
      badge: 'Natur & Resor 🌲',
      title: 'Berg, Bil & Äventyr',
      subtitle: 'Utomhus',
      coverUrl: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=600&q=80',
      gradient: 'from-emerald-500 via-teal-600 to-blue-700',
      matcher: (a) => a.albumCategory === 'Natur' || a.albumCategory === 'Resor',
    },
  ];

  const activeMemory = memories.find((m) => m.id === activeMemoryId) || null;

  // Filtered library photos
  const filteredLibraryAssets = assets.filter((a) => {
    if (activeMemory && !activeMemory.matcher(a)) return false;
    if (libraryFilter === 'uploads') return a.isUserUpload;
    if (libraryFilter === 'favorites') return a.isFavorite;
    return true;
  });

  // Grouped duplicates
  const duplicateGroups: Record<string, IndexedAsset[]> = {};
  assets.forEach((a) => {
    if (a.duplicateGroup) {
      if (!duplicateGroups[a.duplicateGroup]) duplicateGroups[a.duplicateGroup] = [];
      duplicateGroups[a.duplicateGroup].push(a);
    }
  });

  // People & Pets mapping
  const peopleMap: Record<string, { count: number; cover: string; type: 'pet' | 'person'; color: string }> = {
  };
  Object.setPrototypeOf(peopleMap,null);
  for(const a of assets){
    if(!a.personOrPet) continue;
    const group=peopleMap[a.personOrPet]??={count:0,cover:a.thumbnailUrl||a.imageUrl,type:'person',color:'from-indigo-400 to-purple-500'};
    group.count++;
  }

  // Colorful Albums with custom jewel gradients and Apple icons
  const albums = [
    {
      name: 'Alla foton',
      count: assets.length,
      cover: assets[0]?.imageUrl,
      gradient: 'from-blue-600 via-indigo-600 to-purple-600',
      icon: Images,
      accent: 'text-blue-400'
    },
    {
      name: 'Favoriter',
      count: assets.filter((a) => a.isFavorite).length,
      cover: assets.find((a) => a.isFavorite)?.imageUrl,
      gradient: 'from-rose-500 via-pink-600 to-red-600',
      icon: Heart,
      accent: 'text-rose-400'
    },
    {
      name: 'Mina egna bilder',
      count: assets.filter((a) => a.isUserUpload).length,
      cover: assets.find((a) => a.isUserUpload)?.imageUrl,
      gradient: 'from-cyan-500 via-blue-600 to-indigo-600',
      icon: Upload,
      accent: 'text-cyan-400'
    },
    {
      name: 'Husdjur',
      count: assets.filter((a) => a.albumCategory === 'Husdjur').length,
      cover: assets.find((a) => a.albumCategory === 'Husdjur')?.imageUrl,
      gradient: 'from-amber-500 via-orange-500 to-amber-700',
      icon: PawPrint,
      accent: 'text-amber-400'
    },
    {
      name: 'Dokument & Kvitton',
      count: assets.filter((a) => a.albumCategory === 'Dokument').length,
      cover: assets.find((a) => a.albumCategory === 'Dokument')?.imageUrl,
      gradient: 'from-violet-600 via-purple-700 to-indigo-800',
      icon: FileText,
      accent: 'text-purple-400'
    },
    {
      name: 'Natur & Resor',
      count: assets.filter((a) => a.albumCategory === 'Natur' || a.albumCategory === 'Resor').length,
      cover: assets.find((a) => a.albumCategory === 'Natur' || a.albumCategory === 'Resor')?.imageUrl,
      gradient: 'from-emerald-500 via-teal-600 to-cyan-700',
      icon: Compass,
      accent: 'text-emerald-400'
    },
    {
      name: 'Fika & Mat',
      count: assets.filter((a) => a.albumCategory === 'Fika').length,
      cover: assets.find((a) => a.albumCategory === 'Fika')?.imageUrl,
      gradient: 'from-orange-400 via-pink-500 to-rose-500',
      icon: Coffee,
      accent: 'text-orange-400'
    },
  ];

  return (
    <div className="flex flex-col items-center justify-center p-2 sm:p-5 w-full">
      {/* Simulation Controls Top Toolbar (Liquid Glass) */}
      <div className={`w-full max-w-md mb-3 rounded-2xl p-2.5 px-3.5 flex flex-wrap items-center justify-between gap-2 text-xs transition-all ${
        isLight
          ? 'liquid-glass-light text-slate-700'
          : 'liquid-glass-dark text-slate-300'
      }`}>
        <div className="flex items-center gap-2 font-medium">
          <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
          <span className={`font-semibold whitespace-nowrap ${isLight ? 'text-slate-900' : 'text-white'}`}>Google Pixel 9 Pro</span>
          <span className={`text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>· Android 15</span>
        </div>
        <div className="flex items-center gap-1.5 w-full sm:w-auto min-w-0">
          {/* Theme Quick Toggle */}
          <button
            onClick={onToggleTheme}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl font-semibold transition-all text-xs whitespace-nowrap shrink-0 ${
              isLight
                ? 'bg-white/80 hover:bg-white text-slate-800 border border-black/5 shadow-xs'
                : 'bg-white/10 hover:bg-white/15 text-sky-300 border border-white/10'
            }`}
            title="Växla mellan Ljust och Mörkt tema"
          >
            {isLight ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                <span>Ljust</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-sky-400 fill-sky-400" />
                <span>Mörkt</span>
              </>
            )}
          </button>

          {/* Open Android Appearance Modal */}
          {onOpenThemeModal && (
            <button
              onClick={onOpenThemeModal}
              aria-label="Välj Android-utseende"
              className={`p-1.5 rounded-xl border transition-colors shrink-0 ${
                isLight
                  ? 'bg-white/70 hover:bg-white border-black/5 text-slate-700'
                  : 'bg-white/10 hover:bg-white/15 border-white/10 text-slate-200'
              }`}
              title="Välj Android-utseende (Ljust/Mörkt)"
            >
              <Palette className="w-3.5 h-3.5 text-indigo-500" />
            </button>
          )}

          <select
            value={permissionStatus}
            onChange={(e) => setPermissionStatus(e.target.value as any)}
            className={`border text-xs rounded-xl px-2 py-1 outline-none font-medium min-w-0 flex-1 sm:flex-initial truncate ${
              isLight
                ? 'bg-white/75 border-black/10 text-slate-800'
                : 'bg-white/10 border-white/10 text-slate-200'
            }`}
            title="Simulera Android READ_MEDIA_IMAGES-behörighet"
          >
            <option value="authorized">MediaStore: Full åtkomst</option>
            <option value="limited">MediaStore: Valda foton</option>
            <option value="notDetermined">MediaStore: Fråga först</option>
            <option value="denied">MediaStore: Nekad</option>
          </select>

          <button
            onClick={() => setIsFullScreen(!isFullScreen)}
            aria-label={isFullScreen ? 'Växla till Pixel-skal' : 'Växla till helskärm'}
            className={`p-1.5 rounded-xl border transition-colors shrink-0 ${
              isLight
                ? 'bg-white/70 hover:bg-white border-black/5 text-slate-700'
                : 'bg-white/10 hover:bg-white/15 border-white/10 text-slate-200'
            }`}
            title={isFullScreen ? 'Växla till Pixel-skal' : 'Växla till helskärm'}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Google Pixel 9 Pro Android Device Chassis with Hardware Buttons */}
      <div className="relative flex items-center justify-center">
        {/* Right Side Pixel Buttons (Power on top, Volume Rocker below) */}
        {!isFullScreen && (
          <div className="hidden sm:flex flex-col gap-3.5 absolute -right-3 top-28 z-0">
            <div className={`w-1.5 h-10 rounded-r-sm ${isLight ? 'bg-zinc-400' : 'bg-zinc-700'}`} title="Power / OpenAI Button" />
            <div className={`w-1.5 h-20 rounded-r-sm ${isLight ? 'bg-zinc-400' : 'bg-zinc-700'}`} title="Volume Rocker" />
          </div>
        )}

        {/* Android Device Frame */}
        <div
          className={`relative transition-all duration-300 ${
            isFullScreen
              ? 'w-full max-w-3xl h-[800px] rounded-[32px] border border-white/20 shadow-2xl'
              : `w-full max-w-[385px] h-[720px] rounded-[42px] border-[9px] ${
                  isLight
                    ? 'border-zinc-300/90 ring-1 ring-black/10 shadow-[0_25px_75px_rgba(15,23,42,0.2),0_0_40px_rgba(16,185,129,0.08)] bg-[#EDF2FB]'
                    : 'border-zinc-800 ring-1 ring-white/15 shadow-[0_28px_85px_rgba(0,0,0,0.9),0_0_55px_rgba(56,189,248,0.15)] bg-[#060913]'
                }`
          } overflow-hidden flex flex-col font-sans select-none`}
        >
          {/* Internal Ambient Material You Wallpaper Glow */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
            {isLight ? (
              <>
                <div className="absolute -top-16 -right-12 w-60 h-60 rounded-full bg-sky-300/45 blur-3xl" />
                <div className="absolute top-1/3 -left-16 w-64 h-64 rounded-full bg-indigo-300/35 blur-3xl" />
                <div className="absolute -bottom-12 right-0 w-64 h-64 rounded-full bg-rose-200/45 blur-3xl" />
              </>
            ) : (
              <>
                <div className="absolute -top-16 -right-12 w-60 h-60 rounded-full bg-sky-500/20 blur-3xl" />
                <div className="absolute top-1/3 -left-16 w-64 h-64 rounded-full bg-indigo-600/20 blur-3xl" />
                <div className="absolute -bottom-12 right-0 w-64 h-64 rounded-full bg-purple-600/20 blur-3xl" />
              </>
            )}
          </div>

          {/* Android Punch-Hole Camera & Expandable OpenAI Live Chip */}
          {!isFullScreen && (
            <div
              onClick={() => setIsDynamicIslandExpanded(!isDynamicIslandExpanded)}
              className={`absolute top-2.5 left-1/2 -translate-x-1/2 z-40 cursor-pointer transition-all duration-300 ease-out shadow-2xl overflow-hidden ${
                isDynamicIslandExpanded
                  ? 'w-[90%] rounded-3xl p-3.5 ring-1 ring-emerald-400/50 bg-slate-950/90 backdrop-blur-2xl border border-white/15'
                  : 'h-6 rounded-full flex items-center gap-2 px-2.5 bg-black/95 border border-white/10 hover:scale-105 active:scale-95'
              }`}
              title="Android 15 · Tryck för AI-status"
            >
              {!isDynamicIslandExpanded ? (
                <>
                  <span className="w-3 h-3 rounded-full bg-slate-950 ring-1 ring-slate-700 flex items-center justify-center">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-950" />
                  </span>
                  {indexingPhase === 'indexing' ? (
                    <span className="text-[10px] font-mono font-bold text-cyan-400 flex items-center gap-1">
                      <Sparkles className="w-2.5 h-2.5 text-cyan-400 animate-spin" />
                      <span>{indexingProgress.done}/{indexingProgress.total}</span>
                    </span>
                  ) : (
                    <span className="text-[10px] font-semibold text-slate-200 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      <span>Play Store</span>
                    </span>
                  )}
                </>
              ) : (
                <div className="space-y-2 text-white">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-lg ai-intelligence-gradient flex items-center justify-center text-white">
                        <Sparkles className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <div className="text-xs font-bold leading-none">PicFinder Android · Google Play</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">Android 15 · Room FTS5 &amp; ML Kit OCR</div>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono font-semibold text-emerald-300">
                      Aktiv
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 pt-1 text-[10px]">
                    <div className="bg-white/10 p-2 rounded-xl border border-white/10">
                      <div className="text-slate-400 font-medium">Synsmodell</div>
                      <div className="font-mono text-sky-300 font-bold mt-0.5">gpt-6.3-astra</div>
                    </div>
                    <div className="bg-white/10 p-2 rounded-xl border border-white/10">
                      <div className="text-slate-400 font-medium">Play Billing</div>
                      <div className="font-mono text-emerald-300 font-bold mt-0.5">69 kr / mån</div>
                    </div>
                  </div>

                  <div className="text-[9px] text-slate-400 flex items-center justify-between pt-0.5 border-t border-white/10">
                    <span>Tryck för att minimera</span>
                    <span className="text-emerald-400 font-semibold">MediaStore On-Device Privacy</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Android 15 Status Bar */}
          <div className={`relative z-30 h-11 pt-2.5 px-6 flex items-center justify-between text-xs font-semibold shrink-0 ${
            isLight ? 'text-slate-900' : 'text-white'
          }`}>
            <span className="font-semibold tracking-tight tabular-nums">{currentTime}</span>
            <div className="flex items-center gap-1.5">
              {isOfflineMode ? (
                <WifiOff className="w-3.5 h-3.5 text-rose-500" />
              ) : (
                <Wifi className={`w-3.5 h-3.5 ${isLight ? 'text-slate-900' : 'text-white'}`} />
              )}
              <span className={`text-[10px] font-bold ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>5G</span>
              <div className="flex items-center">
                <div className={`w-5 h-2.5 border rounded-[3px] p-[1px] flex items-center ${
                  isLight ? 'border-black/75' : 'border-white/75'
                }`}>
                  <div className="w-3.5 h-full bg-emerald-500 rounded-[1px]" />
                </div>
                <div className={`w-[1.5px] h-1 rounded-r-xs ml-[1px] ${
                  isLight ? 'bg-black/75' : 'bg-white/75'
                }`} />
              </div>
            </div>
          </div>

          {/* Screen Content Container */}
          <div className={`flex-1 overflow-hidden flex flex-col relative z-10 ${
            isLight ? 'text-slate-900' : 'text-slate-100'
          }`}>
            {/* Case 1: Permission Not Determined */}
            {permissionStatus === 'notDetermined' && (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
                <div className="p-[2px] rounded-3xl ai-intelligence-gradient shadow-2xl shadow-indigo-500/30 mb-2">
                  <div className="w-20 h-20 rounded-[22px] bg-slate-950/90 text-white flex items-center justify-center">
                    <Images className="w-9 h-9 text-sky-300" />
                  </div>
                </div>
                <h2 className={`text-2xl font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Ditt bildbibliotek</h2>
                <p className={`text-sm leading-relaxed max-w-xs ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                  Ge åtkomst till dina bilder för att söka med semantisk AI, se vackra album, personer och hitta dubletter.
                </p>
                <button
                  onClick={() => setPermissionStatus('authorized')}
                  className="w-full mt-4 py-3.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 active:scale-[0.98] transition-all text-white font-semibold rounded-2xl text-sm shadow-xl shadow-blue-600/30"
                >
                  Ge åtkomst till bilder
                </button>
              </div>
            )}

            {/* Case 2: Permission Denied */}
            {permissionStatus === 'denied' && (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
                <div className="w-16 h-16 rounded-3xl bg-rose-500/15 text-rose-500 flex items-center justify-center mb-2 border border-rose-500/20">
                  <AlertCircle className="w-8 h-8" />
                </div>
                <h2 className={`text-xl font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Ingen åtkomst till bilder</h2>
                <p className={`text-sm leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                  Ge PicFinder åtkomst i Inställningar för att kunna bläddra i ditt bibliotek och söka.
                </p>
                <button
                  onClick={() => setPermissionStatus('authorized')}
                  className={`w-full mt-4 py-3 rounded-2xl text-sm font-semibold active:scale-[0.98] transition-all ${
                    isLight ? 'liquid-glass-light text-slate-900' : 'liquid-glass-dark text-white'
                  }`}
                >
                  Öppna Inställningar
                </button>
              </div>
            )}

            {/* Case 3: Consent Screen */}
            {(permissionStatus === 'authorized' || permissionStatus === 'limited') && !hasConsent && (
              <div className="flex-1 flex flex-col justify-between p-6">
                <div className="space-y-4 pt-4">
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-500 text-white flex items-center justify-center shadow-lg shadow-blue-500/20">
                    <ShieldCheck className="w-8 h-8" />
                  </div>
                  <h2 className={`text-2xl font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Så analyseras dina bilder</h2>
                  <div className={`space-y-3 text-sm leading-relaxed ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    <p>
                      För att förstå vad bilderna föreställer skickas en nedskalad kopia (högst 768 pixlar, utan plats- och EXIF-data) av varje bild till PicFinders server och vidare till OpenAI.
                    </p>
                    <p className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      Bilderna skickas aldrig i full upplösning. Analysresultaten och vektorerna sparas bara på din telefon.
                    </p>
                  </div>
                </div>

                <div className="pt-6">
                  <button
                    onClick={() => setHasConsent(true)}
                    className="w-full py-3.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 active:scale-[0.98] transition-all text-white font-semibold rounded-2xl text-base shadow-xl shadow-blue-600/30"
                  >
                    Jag godkänner
                  </button>
                </div>
              </div>
            )}

            {/* Case 4: Main Tabs */}
            {(permissionStatus === 'authorized' || permissionStatus === 'limited') && hasConsent && (
              <div className="flex-1 flex flex-col overflow-hidden relative">
                {/* ======================================================== */}
                {/* TAB 1: BIBLIOTEK (Photos Library with Liquid Glass)      */}
                {/* ======================================================== */}
                {activeTab === 'library' && (
                  <div
                    className="flex-1 flex flex-col overflow-hidden relative"
                    onDragOver={(e) => {
                      if (!onImportFiles) return;
                      e.preventDefault();
                      setIsDraggingOver(true);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                        setIsDraggingOver(false);
                      }
                    }}
                    onDrop={(e) => {
                      if (!onImportFiles) return;
                      e.preventDefault();
                      setIsDraggingOver(false);
                      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
                        onImportFiles(e.dataTransfer.files);
                      }
                    }}
                  >
                    {isDraggingOver && (
                      <div className="absolute inset-3 z-40 rounded-3xl border-2 border-dashed border-blue-500 bg-blue-600/20 backdrop-blur-md flex flex-col items-center justify-center text-center p-6 pointer-events-none">
                        <Upload className="w-8 h-8 text-blue-400 mb-2 animate-bounce" />
                        <div className="text-sm font-bold text-white drop-shadow">Släpp bilder här</div>
                        <div className="text-[11px] text-white/90 mt-0.5">Optimeras automatiskt för hela ditt bibliotek</div>
                      </div>
                    )}
                    {/* Floating Frosted Glass Header */}
                    <div className={`px-4 pt-2 pb-2.5 flex items-center justify-between border-b backdrop-blur-2xl saturate-180 z-20 ${
                      isLight
                        ? 'bg-white/55 border-white/70 text-slate-900 shadow-[0_4px_20px_rgba(15,23,42,0.04)]'
                        : 'bg-slate-950/45 border-white/10 text-white shadow-[0_4px_20px_rgba(0,0,0,0.25)]'
                    }`}>
                      <div className="flex items-baseline gap-2">
                        <h1 className={`text-2xl font-bold tracking-tight ${
                          isLight ? 'text-slate-900' : 'text-white'
                        }`}>
                          Bibliotek
                        </h1>
                        <span className={`text-xs font-medium tabular-nums ${
                          isLight ? 'text-slate-500' : 'text-slate-400'
                        }`}>
                          · {filteredLibraryAssets.length}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (isSelecting) {
                              setIsSelecting(false);
                              setSelectedIds([]);
                            } else {
                              setIsSelecting(true);
                            }
                          }}
                          className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-all active:scale-95 ${
                            isSelecting
                              ? 'bg-blue-600 text-white shadow-sm'
                              : isLight
                                ? 'liquid-glass-light text-slate-700 hover:bg-white'
                                : 'liquid-glass-dark text-slate-200 hover:bg-white/15'
                          }`}
                        >
                          {isSelecting ? 'Klar' : 'Välj'}
                        </button>

                        <button
                          onClick={onToggleTheme}
                          aria-label={`Växla till ${isLight ? 'mörkt' : 'ljust'} tema`}
                          className={`p-2 rounded-full transition-all active:scale-95 ${
                            isLight
                              ? 'liquid-glass-light text-slate-700 hover:bg-white'
                              : 'liquid-glass-dark text-amber-300 hover:bg-white/15'
                          }`}
                          title={`Växla till ${isLight ? 'mörkt' : 'ljust'} tema`}
                        >
                          {isLight ? <Moon className="w-4 h-4 text-indigo-600" /> : <Sun className="w-4 h-4 text-amber-400" />}
                        </button>

                        <label
                          aria-label="Ladda upp egna foton"
                          className="p-2 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white hover:from-blue-500 hover:to-indigo-500 cursor-pointer shadow-lg shadow-blue-600/30 ring-1 ring-white/30 active:scale-95 transition-all"
                          title="Ladda upp egna foton"
                        >
                          <Plus className="w-4 h-4" />
                          <input type="file" accept="image/*" multiple onChange={onUploadPhotos} className="hidden" />
                        </label>
                      </div>
                    </div>

                    {/* Interactive Memories (Minnen) Carousel */}
                    <div className="px-3 pt-2.5 pb-1">
                      <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
                        {memories.map((mem) => {
                          const count = assets.filter(mem.matcher).length;
                          const isActive = activeMemoryId === mem.id;
                          return (
                            <button
                              key={mem.id}
                              type="button"
                              onClick={() => setActiveMemoryId(isActive ? null : mem.id)}
                              className={`min-w-[242px] h-28 rounded-2xl overflow-hidden relative bg-gradient-to-tr ${mem.gradient} p-3.5 flex flex-col justify-between text-left shadow-lg group shrink-0 transition-all duration-200 active:scale-[0.98] ring-1 ring-white/25 ${
                                isActive ? 'ring-2 ring-white ring-offset-2 ring-offset-blue-600/40' : ''
                              }`}
                            >
                              <img
                                src={mem.coverUrl}
                                alt={mem.title}
                                referrerPolicy="no-referrer"
                                className="absolute inset-0 w-full h-full object-cover mix-blend-overlay opacity-70 group-hover:scale-105 transition-transform duration-500"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-black/25 pointer-events-none" />
                              <div className="relative z-10 flex items-center justify-between w-full">
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-white/95 drop-shadow-sm">
                                  {mem.badge}
                                </span>
                                <div className="w-6 h-6 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center text-white">
                                  <PlayCircle className="w-4 h-4" />
                                </div>
                              </div>
                              <div className="relative z-10">
                                <h3 className="text-sm font-bold text-white drop-shadow-sm leading-tight">{mem.title}</h3>
                                <p className="text-[11px] text-white/85 font-medium tabular-nums mt-0.5">
                                  {mem.subtitle} · {count} foton{isActive ? ' · Aktiv' : ''}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Active Memory Banner */}
                    {activeMemory && (
                      <div className={`mx-3 mt-1 px-3 py-1.5 rounded-xl flex items-center justify-between text-xs border ${
                        isLight
                          ? 'bg-indigo-50/90 border-indigo-200 text-indigo-900'
                          : 'bg-sky-500/15 border-sky-400/30 text-sky-200'
                      }`}>
                        <span className="font-semibold truncate">
                          Minne: {activeMemory.title} ({filteredLibraryAssets.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveMemoryId(null)}
                          className="ml-2 text-[11px] font-bold hover:underline shrink-0"
                        >
                          Visa alla
                        </button>
                      </div>
                    )}

                    {/* Segmented Filter Pills with Liquid Glass styling */}
                    <div className="px-3 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar text-xs">
                      <div className={`inline-flex items-center gap-1 p-1 rounded-2xl ${
                        isLight ? 'liquid-glass-light' : 'liquid-glass-dark'
                      }`}>
                        <button
                          onClick={() => setLibraryFilter('all')}
                          className={`px-3 py-1 rounded-xl font-semibold transition-all text-xs shrink-0 tabular-nums ${
                            libraryFilter === 'all'
                              ? isLight
                                ? 'bg-white text-slate-900 shadow-sm'
                                : 'bg-white/20 text-white shadow-sm'
                              : isLight
                                ? 'text-slate-600 hover:text-slate-900'
                                : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          Alla ({assets.length})
                        </button>
                        <button
                          onClick={() => setLibraryFilter('uploads')}
                          className={`px-3 py-1 rounded-xl font-semibold transition-all flex items-center gap-1.5 text-xs shrink-0 tabular-nums ${
                            libraryFilter === 'uploads'
                              ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-sm'
                              : isLight
                                ? 'text-slate-600 hover:text-slate-900'
                                : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          <Upload className="w-3 h-3" />
                          <span>Egna ({assets.filter((a) => a.isUserUpload).length})</span>
                        </button>
                        <button
                          onClick={() => setLibraryFilter('favorites')}
                          className={`px-3 py-1 rounded-xl font-semibold transition-all flex items-center gap-1.5 text-xs shrink-0 tabular-nums ${
                            libraryFilter === 'favorites'
                              ? 'bg-gradient-to-r from-rose-500 to-pink-500 text-white shadow-sm'
                              : isLight
                                ? 'text-slate-600 hover:text-slate-900'
                                : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          <Heart className="w-3 h-3 fill-current" />
                          <span>Favoriter ({assets.filter((a) => a.isFavorite).length})</span>
                        </button>
                      </div>
                    </div>

                    {/* Bulk Import Progress Bar */}
                    {importProgress && (
                      <div className={`mx-3 mt-1 px-3 py-2 rounded-2xl border text-[11px] flex items-center justify-between gap-2 ${
                        isLight
                          ? 'bg-blue-50/90 border-blue-200 text-blue-900'
                          : 'bg-sky-500/15 border-sky-400/30 text-sky-200'
                      }`}>
                        <span className="font-semibold">Optimerar bilder för biblioteket…</span>
                        <span className="font-mono font-bold tabular-nums">
                          {importProgress.done}/{importProgress.total}
                        </span>
                      </div>
                    )}

                    {/* Photo Grid */}
                    <div className="flex-1 overflow-y-auto px-2.5 py-1 pb-28">
                      {filteredLibraryAssets.length === 0 ? (
                        <div className={`h-48 flex flex-col items-center justify-center text-center p-6 rounded-3xl mx-1 ${
                          isLight ? 'liquid-glass-light text-slate-500' : 'liquid-glass-dark text-slate-400'
                        }`}>
                          <Upload className="w-8 h-8 text-blue-500 mb-2" />
                          <div className={`font-bold text-sm ${isLight ? 'text-slate-900' : 'text-white'}`}>
                            Inga foton matchar detta filter
                          </div>
                          <div className={`text-xs mt-1 max-w-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                            Tryck på pluset (+) i hörnet för att ladda upp egna bilder eller välj Alla.
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-3 gap-1.5">
                            {filteredLibraryAssets.slice(0, visibleGridCount).map((asset) => {
                              const isSelected = selectedIds.includes(asset.localIdentifier);
                              return (
                                <div
                                  key={asset.localIdentifier}
                                  onClick={() =>
                                    isSelecting
                                      ? toggleSelectAsset(asset.localIdentifier)
                                      : handleOpenAsset(asset.localIdentifier)
                                  }
                                  className={`group relative aspect-square overflow-hidden rounded-2xl cursor-pointer active:scale-95 transition-all shadow-sm ${
                                    isSelected
                                      ? 'ring-2 ring-blue-500'
                                      : isLight
                                        ? 'bg-white/70 ring-1 ring-white/80'
                                        : 'bg-slate-900/70 ring-1 ring-white/10'
                                  }`}
                                >
                                  <img
                                    src={asset.imageUrl}
                                    alt={asset.title}
                                    referrerPolicy="no-referrer"
                                    className={`w-full h-full object-cover transition-transform duration-300 ${
                                      isSelected ? 'scale-95 opacity-85' : 'group-hover:scale-105'
                                    }`}
                                    loading="lazy"
                                    onError={(e) => {
                                      (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?auto=format&fit=crop&w=800&q=80';
                                    }}
                                  />
                                  {isSelecting && (
                                    <div className={`absolute top-1.5 left-1.5 w-5 h-5 rounded-full flex items-center justify-center border shadow ${
                                      isSelected
                                        ? 'bg-blue-600 border-white text-white'
                                        : 'bg-black/40 border-white/70 text-transparent'
                                    }`}>
                                      <Check className="w-3 h-3" />
                                    </div>
                                  )}
                                  {/* Frosted glass favorite heart icon */}
                                  {asset.isFavorite && (
                                    <div className="absolute top-1.5 right-1.5 p-1 bg-slate-950/45 rounded-full text-rose-400 backdrop-blur-md border border-white/20 shadow">
                                      <Heart className="w-3 h-3 fill-rose-500 text-rose-500" />
                                    </div>
                                  )}
                                  {/* User upload frosted badge */}
                                  {asset.isUserUpload && (
                                    <div className="absolute bottom-1.5 left-1.5 px-2 py-0.5 bg-slate-950/60 border border-white/25 text-white text-[9px] font-semibold rounded-full shadow backdrop-blur-md">
                                      Egen
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {filteredLibraryAssets.length > visibleGridCount && (
                            <div ref={gridSentinelRef} className="pt-3 flex justify-center">
                              <button
                                type="button"
                                onClick={() => setVisibleGridCount((prev) => prev + 90)}
                                className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all tabular-nums ${
                                  isLight
                                    ? 'liquid-glass-light text-blue-700 hover:bg-white'
                                    : 'liquid-glass-dark text-sky-300 hover:bg-white/15'
                                }`}
                              >
                                Visa fler foton ({filteredLibraryAssets.length - visibleGridCount} kvar)
                              </button>
                            </div>
                          )}
                        </>
                      )}

                      {/* Sync Status Footer */}
                      <div className={`py-6 text-center text-xs space-y-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        <div className={`font-semibold tabular-nums ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                          {assets.length} foton i biblioteket
                          {storageInfo ? ` · ${formatBytesSv(storageInfo.libraryPayloadBytes)} (${storageInfo.backend})` : ''}
                        </div>
                        <div className="flex items-center justify-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Indexerad med OpenAI AI & vDSP</span>
                        </div>
                      </div>
                    </div>

                    {/* Multi-Select Floating Liquid Glass Action Bar */}
                    {isSelecting && selectedIds.length > 0 && (
                      <div className="absolute bottom-20 left-4 right-4 z-30 flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-950/90 text-white backdrop-blur-2xl border border-white/15 shadow-2xl text-xs">
                        <span className="font-semibold tabular-nums">{selectedIds.length} valda</span>
                        <div className="flex items-center gap-1.5">
                          {onBatchFavorite && (
                            <button
                              type="button"
                              onClick={() => {
                                onBatchFavorite(selectedIds, true);
                                setIsSelecting(false);
                                setSelectedIds([]);
                              }}
                              className="px-2.5 py-1 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 font-semibold flex items-center gap-1"
                              title="Favoritmarkera valda"
                            >
                              <Heart className="w-3.5 h-3.5" />
                              <span>Favorit</span>
                            </button>
                          )}
                          {onBatchRescan && (
                            <button
                              type="button"
                              onClick={() => {
                                const ids = [...selectedIds];
                                setIsSelecting(false);
                                setSelectedIds([]);
                                onBatchRescan(ids);
                              }}
                              className="px-2.5 py-1 rounded-xl bg-sky-500/20 hover:bg-sky-500/35 text-sky-300 font-semibold flex items-center gap-1"
                              title="Skanna om valda med AI"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>Skanna</span>
                            </button>
                          )}
                          {onBatchDelete && (
                            <button
                              type="button"
                              onClick={() => {
                                onBatchDelete(selectedIds);
                                setIsSelecting(false);
                                setSelectedIds([]);
                              }}
                              className="px-2.5 py-1 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold flex items-center gap-1"
                              title="Radera valda"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* ======================================================== */}
                {/* TAB 2: SÖK (Apple Intelligence Liquid Glass Search)      */}
                {/* ======================================================== */}
                {activeTab === 'search' && (
                  <div className="flex-1 flex flex-col overflow-hidden">
                    <div className={`px-4 pt-2 pb-2.5 backdrop-blur-2xl saturate-180 border-b flex items-center justify-between ${
                      isLight
                        ? 'bg-white/55 border-white/70 text-slate-900'
                        : 'bg-slate-950/45 border-white/10 text-white'
                    }`}>
                      <div className="flex items-baseline gap-2">
                        <h1 className="text-2xl font-bold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-blue-500 via-indigo-500 to-purple-500">
                          PicFinder
                        </h1>
                        <span className={`text-xs font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                          · {searchMode === 'ask' ? 'Fråga AI' : 'AI Sök'}
                        </span>
                      </div>

                      <div className={`inline-flex items-center p-0.5 rounded-xl border text-[11px] font-semibold ${
                        isLight ? 'bg-white/75 border-black/10' : 'bg-white/10 border-white/10'
                      }`}>
                        <button
                          type="button"
                          onClick={() => setSearchMode('search')}
                          className={`px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap ${
                            searchMode === 'search'
                              ? 'bg-blue-600 text-white shadow-xs'
                              : isLight
                                ? 'text-slate-600'
                                : 'text-slate-300'
                          }`}
                        >
                          Bildsök
                        </button>
                        <button
                          type="button"
                          onClick={() => setSearchMode('ask')}
                          className={`px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap flex items-center gap-1 ${
                            searchMode === 'ask'
                              ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-xs'
                              : isLight
                                ? 'text-slate-600'
                                : 'text-slate-300'
                          }`}
                        >
                          <MessageSquareText className="w-3 h-3" />
                          <span>Fråga AI</span>
                        </button>
                      </div>
                    </div>

                    {/* IndexStatusBar */}
                    {indexingPhase === 'scanning' && (
                      <div className={`border-b px-4 py-2 flex items-center gap-2.5 text-xs backdrop-blur-xl ${
                        isLight ? 'bg-white/50 border-white/70 text-slate-700' : 'bg-white/5 border-white/10 text-slate-300'
                      }`}>
                        <span className="w-3.5 h-3.5 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin shrink-0" />
                        <span>Läser bildbiblioteket …</span>
                      </div>
                    )}

                    {indexingPhase === 'indexing' && (
                      <div className={`border-b px-4 py-2 flex items-center gap-2.5 text-xs backdrop-blur-xl ${
                        isLight ? 'bg-white/50 border-white/70 text-slate-700' : 'bg-white/5 border-white/10 text-slate-200'
                      }`}>
                        <div className="flex-1 bg-black/10 dark:bg-white/10 rounded-full h-1.5 overflow-hidden">
                          <div
                            className="ai-intelligence-gradient h-full transition-all duration-300"
                            style={{
                              width: `${Math.min(100, (indexingProgress.done / Math.max(indexingProgress.total, 1)) * 100)}%`,
                            }}
                          />
                        </div>
                        <span className="font-mono text-[11px] text-blue-600 dark:text-sky-300 shrink-0 font-bold tabular-nums">
                          {indexingProgress.done}/{indexingProgress.total}
                        </span>
                        <button
                          onClick={onPauseIndexing}
                          className={`font-semibold text-xs px-2.5 py-0.5 rounded-lg transition-colors ${
                            isLight ? 'bg-white/80 text-blue-600 border border-black/5' : 'bg-white/10 text-sky-300 border border-white/10'
                          }`}
                        >
                          Pausa
                        </button>
                      </div>
                    )}

                    {indexingPhase === 'paused' && (
                      <div className="bg-amber-500/15 backdrop-blur-xl border-b border-amber-500/30 px-4 py-2 flex items-center justify-between text-xs text-amber-900 dark:text-amber-200">
                        <div className="flex items-center gap-2 truncate">
                          <Pause className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                          <span className="truncate">{pauseReason || 'Indexeringen är pausad.'}</span>
                        </div>
                        <button
                          onClick={onResumeIndexing}
                          className="ml-2 px-2.5 py-1 rounded-lg bg-amber-500 text-white font-semibold text-xs shrink-0"
                        >
                          Fortsätt
                        </button>
                      </div>
                    )}

                    {/* Search Quota & PicFinder Pro Status Strip */}
                    <div
                      className={`px-3.5 py-1.5 border-b flex items-center justify-between gap-2 text-[11px] backdrop-blur-xl ${
                        subscription.isPro
                          ? isLight
                            ? 'bg-indigo-50/75 border-indigo-200/70 text-indigo-800'
                            : 'bg-indigo-500/12 border-indigo-400/20 text-sky-200'
                          : remainingFreeSearches === 0
                          ? isLight
                            ? 'bg-amber-50/90 border-amber-200 text-amber-900'
                            : 'bg-amber-500/15 border-amber-400/25 text-amber-200'
                          : isLight
                          ? 'bg-white/45 border-white/60 text-slate-600'
                          : 'bg-white/[0.03] border-white/10 text-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0 truncate tabular-nums">
                        {subscription.isPro ? (
                          <>
                            <InfinityIcon className="w-3.5 h-3.5 text-indigo-500 dark:text-sky-400 shrink-0" />
                            <span className="font-semibold truncate">PicFinder Pro · Oändliga sökningar</span>
                          </>
                        ) : remainingFreeSearches === 0 ? (
                          <>
                            <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            <span className="font-semibold truncate">
                              0 av {FREE_SEARCH_LIMIT} gratis sökningar kvar idag
                            </span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3 h-3 text-blue-500 shrink-0" />
                            <span className="font-medium truncate">
                              {remainingFreeSearches} av {FREE_SEARCH_LIMIT} gratis sökningar kvar idag
                            </span>
                          </>
                        )}
                      </div>

                      {onOpenPaywall && (
                        <button
                          type="button"
                          onClick={onOpenPaywall}
                          className={`shrink-0 font-semibold px-2.5 py-0.5 rounded-full text-[10px] transition-all tabular-nums ${
                            subscription.isPro
                              ? isLight
                                ? 'bg-white/80 text-indigo-700 hover:bg-white'
                                : 'bg-white/10 text-sky-300 hover:bg-white/15'
                              : 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-xs hover:brightness-110'
                          }`}
                        >
                          {subscription.isPro ? 'Hantera plan' : `Pro · ${PRO_PLAN_PRICE_SEK} kr/mån`}
                        </button>
                      )}
                    </div>

                    {searchMode === 'ask' ? (
                      /* In-Simulator Streaming SSE RAG Assistant */
                      <div className="flex-1 flex flex-col overflow-hidden">
                        <div className="p-3 space-y-2.5">
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              handleAskLibrary(askQuestion);
                            }}
                            className="relative"
                          >
                            <div className="absolute -inset-[1.5px] ai-intelligence-gradient rounded-2xl blur-[2px] opacity-70 pointer-events-none" />
                            <div className={`relative flex items-center rounded-2xl overflow-hidden backdrop-blur-2xl ${
                              isLight
                                ? 'bg-white/90 border border-white text-slate-900 shadow-lg'
                                : 'bg-slate-950/85 border border-white/20 text-white shadow-xl'
                            }`}>
                              <MessageSquareText className="w-4 h-4 text-purple-500 ml-3 shrink-0" />
                              <input
                                type="text"
                                value={askQuestion}
                                onChange={(e) => setAskQuestion(e.target.value)}
                                placeholder="Fråga biblioteket (t.ex. registreringsskylt, kod...)"
                                className={`w-full pl-2.5 pr-2 py-2.5 bg-transparent text-xs sm:text-sm outline-none ${
                                  isLight ? 'text-slate-900 placeholder-slate-500' : 'text-white placeholder-slate-400'
                                }`}
                              />
                              <button
                                type="submit"
                                disabled={isAskingAi || !askQuestion.trim()}
                                className="mr-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 text-white text-xs font-semibold disabled:opacity-50 shrink-0"
                              >
                                {isAskingAi ? '...' : 'Fråga'}
                              </button>
                            </div>
                          </form>

                          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 text-[11px]">
                            {[
                              'Vad står på bilens skylt?',
                              'Vilka husdjur finns?',
                              'Vilken kod syns på datorn?',
                            ].map((q) => (
                              <button
                                key={q}
                                type="button"
                                onClick={() => {
                                  setAskQuestion(q);
                                  handleAskLibrary(q);
                                }}
                                className={`shrink-0 px-2.5 py-1 rounded-full font-semibold transition-all ${
                                  isLight
                                    ? 'liquid-glass-light text-slate-800 hover:bg-white'
                                    : 'liquid-glass-dark text-slate-200 hover:bg-white/15'
                                }`}
                              >
                                {q}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="flex-1 overflow-y-auto px-3 pb-24 space-y-3">
                          {askError && (
                            <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-500 text-xs">
                              {askError}
                            </div>
                          )}

                          {!askAnswer && !isAskingAi && !askError && (
                            <div className={`p-6 rounded-3xl text-center space-y-2.5 ${
                              isLight ? 'liquid-glass-light' : 'liquid-glass-dark'
                            }`}>
                              <Sparkles className="w-7 h-7 text-purple-500 mx-auto" />
                              <h3 className={`text-base font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                                Fråga PicFinder AI (SSE RAG)
                              </h3>
                              <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                                Ställ frågor om detaljer, OCR-text, färger och motiv i dina {assets.length} bilder och få strömmande svar med direktlänkar.
                              </p>
                            </div>
                          )}

                          {(askAnswer || isAskingAi) && (
                            <div className="p-[1.5px] rounded-3xl ai-intelligence-gradient shadow-lg">
                              <div className={`rounded-[22px] p-4 space-y-3 ${
                                isLight ? 'bg-white/95 text-slate-800' : 'bg-slate-950/90 text-slate-100'
                              }`}>
                                <div className="flex items-center justify-between text-xs font-semibold">
                                  <span className="flex items-center gap-1.5 text-indigo-500 dark:text-sky-300">
                                    <Sparkles className="w-3.5 h-3.5" />
                                    <span>GPT-6.3 Astra AI-svar</span>
                                  </span>
                                  {isAskingAi && (
                                    <span className="text-[10px] font-mono text-purple-500">Strömmar…</span>
                                  )}
                                </div>

                                <div className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap">
                                  {(askAnswer || 'Läser ditt bildbibliotek…')
                                    .split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
                                    .map((part, idx) => {
                                      if (part.startsWith('**') && part.endsWith('**')) {
                                        return (
                                          <strong key={idx} className="font-bold">
                                            {part.slice(2, -2)}
                                          </strong>
                                        );
                                      }
                                      if (part.startsWith('`') && part.endsWith('`')) {
                                        return (
                                          <code
                                            key={idx}
                                            className={`px-1 py-0.5 rounded font-mono text-[11px] ${
                                              isLight ? 'bg-slate-200/80 text-slate-900' : 'bg-white/15 text-sky-200'
                                            }`}
                                          >
                                            {part.slice(1, -1)}
                                          </code>
                                        );
                                      }
                                      return <span key={idx}>{part}</span>;
                                    })}
                                </div>

                                {askCitations.length > 0 && (
                                  <div className="pt-2 border-t border-black/5 dark:border-white/10 space-y-2">
                                    <div className={`text-[11px] font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                      Citerade foton ({askCitations.length})
                                    </div>
                                    <div className="grid grid-cols-2 gap-1.5">
                                      {askCitations.map((cit) => {
                                        const citedAsset = assets.find((a) => a.localIdentifier === cit.id);
                                        if (!citedAsset) return null;
                                        return (
                                          <button
                                            key={cit.id}
                                            type="button"
                                            onClick={() => handleOpenAsset(cit.id)}
                                            className={`flex items-center gap-2 p-1.5 rounded-xl border text-left transition-all active:scale-95 ${
                                              isLight
                                                ? 'bg-white/80 border-black/10 hover:border-blue-400'
                                                : 'bg-white/5 border-white/10 hover:border-sky-400/50'
                                            }`}
                                          >
                                            <img
                                              src={citedAsset.imageUrl}
                                              alt={citedAsset.title}
                                              referrerPolicy="no-referrer"
                                              className="w-9 h-9 rounded-lg object-cover shrink-0"
                                            />
                                            <span className="text-[10px] font-semibold line-clamp-2">
                                              {citedAsset.title}
                                            </span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <>
                        {/* Search Input Box with Apple Intelligence Liquid Glass Rim */}
                        <div className="p-3">
                          <form onSubmit={handleFormSubmit} className="relative group">
                            <div className="absolute -inset-[1.5px] ai-intelligence-gradient rounded-2xl blur-[2px] opacity-65 group-focus-within:opacity-100 transition duration-300 pointer-events-none" />
                            <div className={`relative flex items-center rounded-2xl overflow-hidden backdrop-blur-2xl ${
                              isLight
                                ? 'bg-white/90 border border-white text-slate-900 shadow-lg shadow-indigo-500/10'
                                : 'bg-slate-950/85 border border-white/20 text-white shadow-xl shadow-black/40'
                            }`}>
                              <Sparkles className="w-4 h-4 text-sky-500 ml-3 shrink-0" />
                              <input
                                type="text"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                placeholder="Beskriv bilden du letar efter"
                                className={`w-full pl-2.5 pr-1 py-2.5 bg-transparent text-sm outline-none ${
                                  isLight ? 'text-slate-900 placeholder-slate-500' : 'text-white placeholder-slate-400'
                                }`}
                              />
                              {query && (
                                <button
                                  type="button"
                                  aria-label="Rensa sökning"
                                  onClick={() => {
                                    setQuery('');
                                    onSearch('');
                                  }}
                                  className={`px-2 py-1 text-xs ${isLight ? 'text-slate-400 hover:text-slate-700' : 'text-slate-400 hover:text-white'}`}
                                >
                                  ✕
                                </button>
                              )}
                              <button
                                type="submit"
                                disabled={!query.trim()}
                                className="mr-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-xs font-semibold disabled:opacity-40 shrink-0 shadow-xs transition-all hover:brightness-110"
                              >
                                Sök
                              </button>
                            </div>
                          </form>

                          {/* Liquid Glass Suggestion Buttons */}
                          <div className="flex items-center gap-1.5 overflow-x-auto pt-2.5 pb-1 text-xs no-scrollbar">
                            <span className={`text-[11px] font-semibold shrink-0 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>Förslag:</span>
                            {[
                              '🐶 Hund med tulpan',
                              '👤 Svartvitt porträtt',
                              '💻 Kod på laptop',
                              '🍳 Ägg på brödskiva',
                              '🎮 Spelkontroll',
                              '⛰️ Berg och dalgång',
                              '🏎️ Svart Porsche',
                              '🐱 Svartvit katt',
                            ].map((label) => (
                              <button
                                key={label}
                                onClick={() => handleSampleClick(label.replace(/^[^\wåäöÅÄÖ]+\s*/, ''))}
                                className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all hover:scale-105 active:scale-95 ${
                                  isLight
                                    ? 'liquid-glass-light text-slate-800 hover:bg-white'
                                    : 'liquid-glass-dark text-slate-200 hover:bg-white/15'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Search Results Area */}
                        <div className="flex-1 overflow-y-auto px-2.5 pb-24">
                          {!searchOutcome && (
                            <div className={`h-full flex flex-col items-center justify-center p-6 text-center space-y-3 rounded-3xl mx-1 ${
                              isLight ? 'liquid-glass-light' : 'liquid-glass-dark'
                            }`}>
                              <div className="p-[1.5px] rounded-3xl ai-intelligence-gradient shadow-xl shadow-indigo-500/20">
                                <div className="w-15 h-15 rounded-[22px] bg-slate-950/85 backdrop-blur-xl flex items-center justify-center text-white">
                                  <Sparkles className="w-7 h-7 text-sky-300" />
                                </div>
                              </div>
                              <h3 className={`text-lg font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Sök med egna ord</h3>
                              <p className={`text-xs max-w-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                                Beskriv vad du minns: ”golden retriever med gul tulpan”, färg (”svart”, ”gul”), årstid eller synlig text.
                              </p>
                            </div>
                          )}

                          {searchOutcome && searchOutcome.results.length > 0 && (
                            <div>
                              {searchOutcome.textOnly && (
                                <div className="mb-2 p-2.5 bg-amber-500/15 backdrop-blur-xl border border-amber-500/30 rounded-2xl text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2">
                                  <WifiOff className="w-4 h-4 text-amber-500 shrink-0" />
                                  <span>Ingen anslutning – visar bara träffar på text och ord.</span>
                                </div>
                              )}

                              <div className={`flex items-center justify-between px-2 py-1.5 text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                                <span className={`font-semibold tabular-nums ${isLight ? 'text-slate-900' : 'text-white'}`}>
                                  {searchOutcome.results.length === 1
                                    ? '1 träff funnen'
                                    : `${searchOutcome.results.length} träffar funna`}
                                </span>
                                <span className={`text-[11px] font-medium ${isLight ? 'text-blue-600' : 'text-sky-400'}`}>
                                  {searchOutcome.textOnly ? 'FTS5 Lexikal Sökning' : 'Hybrid Vektor + OpenAI AI'}
                                </span>
                              </div>

                              {searchOutcome.intentMeta?.intent && (
                                <div className={`mx-1 mb-1.5 px-2.5 py-1.5 rounded-xl text-[11px] leading-snug ${
                                  isLight ? 'bg-blue-50/90 text-blue-900 border border-blue-200/70' : 'bg-sky-950/50 text-sky-200 border border-sky-500/25'
                                }`}>
                                  <span className="font-semibold">Tolkning: </span>
                                  <span>{searchOutcome.intentMeta.intent}</span>
                                  {searchOutcome.intentMeta.excludedTerms && searchOutcome.intentMeta.excludedTerms.length > 0 && (
                                    <span className="opacity-80"> · Utesluter: {searchOutcome.intentMeta.excludedTerms.join(', ')}</span>
                                  )}
                                </div>
                              )}

                              <div className="grid grid-cols-3 gap-1.5 mt-1">
                                {searchOutcome.results.map((res) => {
                                  const asset = assets.find((a) => a.localIdentifier === res.id);
                                  if (!asset) return null;
                                  const pct = Math.round(res.score * 100);
                                  return (
                                    <div
                                      key={res.id}
                                      onClick={() => handleOpenAsset(res.id)}
                                      className={`group relative aspect-square overflow-hidden rounded-2xl cursor-pointer active:scale-95 transition-all shadow-sm ring-1 hover:ring-2 hover:ring-blue-500 ${
                                        isLight ? 'bg-white/70 ring-white/80' : 'bg-slate-900/70 ring-white/15'
                                      }`}
                                    >
                                      <img
                                        src={asset.imageUrl}
                                        alt={asset.title}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                                        loading="lazy"
                                      />
                                      <div className={`absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold text-white backdrop-blur-xl border border-white/25 shadow tabular-nums ${
                                        pct >= 70 ? 'bg-emerald-600/80' : 'bg-slate-950/70'
                                      }`}>
                                        {pct}%
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {searchOutcome && searchOutcome.results.length === 0 && (
                            <div className={`h-full flex flex-col items-center justify-center p-6 text-center space-y-3 rounded-3xl mx-1 ${
                              isLight ? 'liquid-glass-light' : 'liquid-glass-dark'
                            }`}>
                              <div className={`w-14 h-14 rounded-full flex items-center justify-center border ${
                                isLight ? 'bg-white/80 text-slate-500 border-black/5' : 'bg-white/10 text-slate-300 border-white/10'
                              }`}>
                                <FileQuestion className="w-7 h-7" />
                              </div>
                              <h3 className={`text-base font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Inga träffar</h3>
                              <p className={`text-xs max-w-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                                Inga bilder matchade ”{query}”. Prova andra sökord eller ladda upp fler bilder.
                              </p>
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* ======================================================== */}
                {/* TAB 3: ALBUM (Liquid Glass Album Cards)                  */}
                {/* ======================================================== */}
                {activeTab === 'albums' && (
                  <div className="flex-1 flex flex-col overflow-hidden">
                    <div className={`px-4 pt-2 pb-2.5 backdrop-blur-2xl saturate-180 border-b flex items-center justify-between ${
                      isLight ? 'bg-white/55 border-white/70 text-slate-900' : 'bg-slate-950/45 border-white/10 text-white'
                    }`}>
                      {selectedAlbum ? (
                        <button
                          onClick={() => setSelectedAlbum(null)}
                          className="flex items-center gap-1 text-sm font-semibold text-blue-600 dark:text-sky-400"
                        >
                          <ChevronLeft className="w-5 h-5" />
                          <span>Album</span>
                        </button>
                      ) : (
                        <h1 className={`text-2xl font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                          Album
                        </h1>
                      )}
                    </div>

                    <div className="flex-1 overflow-y-auto p-3.5 pb-24 space-y-4">
                      {selectedAlbum ? (
                        /* Filtered Album View */
                        <div className="space-y-3">
                          <div className="flex items-center justify-between px-1">
                            <h2 className={`text-lg font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{selectedAlbum}</h2>
                            <span className={`text-xs font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                              {assets.filter((a) => {
                                if (selectedAlbum === 'Favoriter') return a.isFavorite;
                                if (selectedAlbum === 'Mina egna bilder') return a.isUserUpload;
                                if (selectedAlbum === 'Alla foton') return true;
                                if (selectedAlbum === 'Husdjur') return a.albumCategory === 'Husdjur';
                                if (selectedAlbum === 'Dokument & Kvitton') return a.albumCategory === 'Dokument';
                                if (selectedAlbum === 'Natur & Resor') return a.albumCategory === 'Natur' || a.albumCategory === 'Resor';
                                if (selectedAlbum === 'Fika & Mat') return a.albumCategory === 'Fika';
                                return true;
                              }).length} bilder
                            </span>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5">
                            {assets
                              .filter((a) => {
                                if (selectedAlbum === 'Favoriter') return a.isFavorite;
                                if (selectedAlbum === 'Mina egna bilder') return a.isUserUpload;
                                if (selectedAlbum === 'Alla foton') return true;
                                if (selectedAlbum === 'Husdjur') return a.albumCategory === 'Husdjur';
                                if (selectedAlbum === 'Dokument & Kvitton') return a.albumCategory === 'Dokument';
                                if (selectedAlbum === 'Natur & Resor') return a.albumCategory === 'Natur' || a.albumCategory === 'Resor';
                                if (selectedAlbum === 'Fika & Mat') return a.albumCategory === 'Fika';
                                return true;
                              })
                              .map((asset) => (
                                <div
                                  key={asset.localIdentifier}
                                  onClick={() => handleOpenAsset(asset.localIdentifier)}
                                  className={`aspect-square rounded-2xl overflow-hidden cursor-pointer shadow-sm active:scale-95 transition-all ${
                                    isLight ? 'bg-white/70 ring-1 ring-white/80' : 'bg-slate-900/70 ring-1 ring-white/10'
                                  }`}
                                >
                                  <img src={asset.imageUrl} alt={asset.title} className="w-full h-full object-cover" />
                                </div>
                              ))}
                          </div>
                        </div>
                      ) : (
                        <>
                          {/* AI Smart Albums Curation Bar */}
                          <div className={`rounded-3xl p-3.5 space-y-2.5 ${
                            isLight ? 'liquid-glass-light text-slate-900' : 'liquid-glass-dark text-white'
                          }`}>
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <Sparkles className="w-4 h-4 text-indigo-500" />
                                <span className="text-xs font-bold">AI-kurerade Smarta Album</span>
                              </div>
                              <button
                                type="button"
                                onClick={handleGenerateSmartAlbums}
                                disabled={isGeneratingAlbums || isOfflineMode}
                                className="px-2.5 py-1 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-[11px] font-semibold disabled:opacity-50 whitespace-nowrap"
                              >
                                {isGeneratingAlbums ? 'Skapar…' : smartAlbums.length > 0 ? 'Uppdatera' : 'Skapa nu'}
                              </button>
                            </div>

                            {smartAlbumsError && (
                              <p className="text-[11px] text-rose-500">{smartAlbumsError}</p>
                            )}

                            {smartAlbums.length > 0 && (
                              <div className="space-y-2 pt-1">
                                {smartAlbums.map((col, idx) => (
                                  <div
                                    key={idx}
                                    className={`p-2.5 rounded-2xl border space-y-1.5 ${
                                      isLight ? 'bg-white/75 border-black/5' : 'bg-white/5 border-white/10'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between">
                                      <span className="text-xs font-bold">{col.title}</span>
                                      <span className="text-[10px] font-mono opacity-70 tabular-nums">
                                        {col.assetIds.length} foton
                                      </span>
                                    </div>
                                    <p className={`text-[11px] leading-snug ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                                      {col.subtitle || col.themeSummary}
                                    </p>
                                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
                                      {col.assetIds.map((id) => {
                                        const item = assets.find((a) => a.localIdentifier === id);
                                        if (!item) return null;
                                        return (
                                          <button
                                            key={id}
                                            type="button"
                                            onClick={() => handleOpenAsset(id)}
                                            className="w-11 h-11 rounded-xl overflow-hidden shrink-0 ring-1 ring-white/20"
                                          >
                                            <img
                                              src={item.imageUrl}
                                              alt={item.title}
                                              referrerPolicy="no-referrer"
                                              className="w-full h-full object-cover"
                                            />
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Main Liquid Glass Album Grid */}
                          <div className="grid grid-cols-2 gap-3">
                            {albums.map((alb) => (
                              <div
                                key={alb.name}
                                onClick={() => setSelectedAlbum(alb.name)}
                                className={`group rounded-3xl p-2.5 cursor-pointer active:scale-95 transition-all hover:scale-[1.01] ${
                                  isLight
                                    ? 'liquid-glass-light text-slate-900'
                                    : 'liquid-glass-dark text-white'
                                }`}
                              >
                                <div className={`aspect-square rounded-2xl overflow-hidden relative mb-2 bg-gradient-to-br ${alb.gradient} shadow-inner flex items-center justify-center`}>
                                  {alb.cover ? (
                                    <img
                                      src={alb.cover}
                                      alt={alb.name}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                      onError={(e) => {
                                        (e.target as HTMLElement).style.display = 'none';
                                      }}
                                    />
                                  ) : (
                                    <div className="flex flex-col items-center justify-center text-white/90">
                                      <alb.icon className="w-10 h-10 drop-shadow" />
                                    </div>
                                  )}
                                  <div className="absolute top-2 right-2 p-1.5 rounded-full bg-slate-950/45 backdrop-blur-xl border border-white/25 text-white shadow">
                                    <alb.icon className="w-3.5 h-3.5" />
                                  </div>
                                </div>
                                <div className={`font-semibold text-xs truncate px-0.5 ${isLight ? 'text-slate-900' : 'text-white'}`}>{alb.name}</div>
                                <div className={`text-[11px] font-medium px-0.5 tabular-nums ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>{alb.count} bilder</div>
                              </div>
                            ))}
                          </div>

                          {/* Mediatyper Section */}
                          <div className="pt-2 space-y-2">
                            <div className={`text-[11px] font-semibold px-1 ${
                              isLight ? 'text-slate-500' : 'text-slate-400'
                            }`}>
                              Mediatyper
                            </div>
                            <div className={`rounded-3xl divide-y text-xs overflow-hidden ${
                              isLight
                                ? 'liquid-glass-light divide-black/5 text-slate-800'
                                : 'liquid-glass-dark divide-white/10 text-slate-200'
                            }`}>
                              <div
                                onClick={() => setSelectedAlbum('Mina egna bilder')}
                                className="p-3 flex items-center justify-between cursor-pointer hover:bg-black/5 dark:hover:bg-slate-800/40 transition-colors"
                              >
                                <div className="flex items-center gap-2.5">
                                  <div className="w-6 h-6 rounded-lg bg-blue-500 text-white flex items-center justify-center shadow">
                                    <Upload className="w-3.5 h-3.5" />
                                  </div>
                                  <span className={`font-semibold ${isLight ? 'text-slate-900' : 'text-white'}`}>Importerade foton</span>
                                </div>
                                <div className="flex items-center gap-1.5 text-slate-400">
                                  <span>{assets.filter((a) => a.isUserUpload).length}</span>
                                  <ChevronRight className="w-4 h-4 text-slate-400" />
                                </div>
                              </div>

                              <div
                                onClick={() => setSelectedAlbum('Favoriter')}
                                className="p-3 flex items-center justify-between cursor-pointer hover:bg-black/5 dark:hover:bg-slate-800/40 transition-colors"
                              >
                                <div className="flex items-center gap-2.5">
                                  <div className="w-6 h-6 rounded-lg bg-rose-500 text-white flex items-center justify-center shadow">
                                    <Heart className="w-3.5 h-3.5 fill-white" />
                                  </div>
                                  <span className={`font-semibold ${isLight ? 'text-slate-900' : 'text-white'}`}>Favoriter</span>
                                </div>
                                <div className="flex items-center gap-1.5 text-slate-400">
                                  <span>{assets.filter((a) => a.isFavorite).length}</span>
                                  <ChevronRight className="w-4 h-4 text-slate-400" />
                                </div>
                              </div>

                              <div
                                onClick={() => setSelectedAlbum('Dokument & Kvitton')}
                                className="p-3 flex items-center justify-between cursor-pointer hover:bg-black/5 dark:hover:bg-slate-800/40 transition-colors"
                              >
                                <div className="flex items-center gap-2.5">
                                  <div className="w-6 h-6 rounded-lg bg-purple-500 text-white flex items-center justify-center shadow">
                                    <FileText className="w-3.5 h-3.5" />
                                  </div>
                                  <span className={`font-semibold ${isLight ? 'text-slate-900' : 'text-white'}`}>Dokument & Skanningar</span>
                                </div>
                                <div className="flex items-center gap-1.5 text-slate-400">
                                  <span>{assets.filter((a) => a.albumCategory === 'Dokument').length}</span>
                                  <ChevronRight className="w-4 h-4 text-slate-400" />
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Hjälpmedel Section */}
                          <div className="pt-2 space-y-2">
                            <div className={`text-[11px] font-semibold px-1 ${
                              isLight ? 'text-slate-500' : 'text-slate-400'
                            }`}>
                              Hjälpmedel & Verktyg
                            </div>
                            <div className={`rounded-3xl divide-y text-xs overflow-hidden ${
                              isLight
                                ? 'liquid-glass-light divide-black/5 text-slate-800'
                                : 'liquid-glass-dark divide-white/10 text-slate-200'
                            }`}>
                              <div
                                onClick={() => setActiveTab('utilities')}
                                className="p-3 flex items-center justify-between cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                              >
                                <div className="flex items-center gap-2.5">
                                  <div className="w-6 h-6 rounded-lg bg-amber-500 text-white flex items-center justify-center shadow">
                                    <CopyCheck className="w-3.5 h-3.5" />
                                  </div>
                                  <span className={`font-semibold ${isLight ? 'text-slate-900' : 'text-white'}`}>Dubletter</span>
                                </div>
                                <div className="flex items-center gap-1.5 text-slate-400">
                                  <span>{Object.keys(duplicateGroups).length}</span>
                                  <ChevronRight className="w-4 h-4 text-slate-400" />
                                </div>
                              </div>

                              <div
                                onClick={() => setActiveTab('people')}
                                className="p-3 flex items-center justify-between cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                              >
                                <div className="flex items-center gap-2.5">
                                  <div className="w-6 h-6 rounded-lg bg-indigo-500 text-white flex items-center justify-center shadow">
                                    <Users className="w-3.5 h-3.5" />
                                  </div>
                                  <span className={`font-semibold ${isLight ? 'text-slate-900' : 'text-white'}`}>Personer & Husdjur</span>
                                </div>
                                <div className="flex items-center gap-1.5 text-slate-400">
                                  <span>{Object.keys(peopleMap).length}</span>
                                  <ChevronRight className="w-4 h-4 text-slate-400" />
                                </div>
                              </div>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* ======================================================== */}
                {/* TAB 4: PERSONER & HUSDJUR (Liquid Glass Avatar Cards)    */}
                {/* ======================================================== */}
                {activeTab === 'people' && (
                  <div className="flex-1 flex flex-col overflow-hidden">
                    <div className={`px-4 pt-2 pb-2.5 backdrop-blur-2xl saturate-180 border-b flex items-center justify-between ${
                      isLight ? 'bg-white/55 border-white/70 text-slate-900' : 'bg-slate-950/45 border-white/10 text-white'
                    }`}>
                      {selectedPerson ? (
                        <button
                          onClick={() => setSelectedPerson(null)}
                          className="flex items-center gap-1 text-sm font-semibold text-blue-600 dark:text-sky-400"
                        >
                          <ChevronLeft className="w-5 h-5" />
                          <span>Personer & Husdjur</span>
                        </button>
                      ) : (
                        <h1 className={`text-2xl font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                          Personer & Husdjur
                        </h1>
                      )}
                    </div>

                    <div className="flex-1 overflow-y-auto p-4 pb-24 space-y-4">
                      {selectedPerson ? (
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <h2 className={`text-lg font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{selectedPerson}</h2>
                            <span className={`text-xs font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                              {assets.filter((a) => a.personOrPet === selectedPerson).length} foton
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            {assets
                              .filter((a) => a.personOrPet === selectedPerson)
                              .map((asset) => (
                                <div
                                  key={asset.localIdentifier}
                                  onClick={() => handleOpenAsset(asset.localIdentifier)}
                                  className={`aspect-square rounded-2xl overflow-hidden cursor-pointer shadow-sm active:scale-95 transition-all ${
                                    isLight ? 'bg-white/70 ring-1 ring-white/80' : 'bg-slate-900/70 ring-1 ring-white/10'
                                  }`}
                                >
                                  <img src={asset.imageUrl} alt={asset.title} className="w-full h-full object-cover" />
                                </div>
                              ))}
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-3.5">
                          {Object.entries(peopleMap).map(([name, data]) => (
                            <div
                              key={name}
                              onClick={() => setSelectedPerson(name)}
                              className={`group flex flex-col items-center p-4 rounded-3xl cursor-pointer active:scale-95 transition-all hover:scale-[1.02] ${
                                isLight ? 'liquid-glass-light text-slate-900' : 'liquid-glass-dark text-white'
                              }`}
                            >
                              <div className={`w-20 h-20 rounded-full p-[2.5px] bg-gradient-to-tr ${data.color} mb-2.5 shadow-md`}>
                                <div className={`w-full h-full rounded-full overflow-hidden ${isLight ? 'bg-white' : 'bg-slate-950'}`}>
                                  <img src={data.cover} alt={name} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                                </div>
                              </div>
                              <span className={`font-semibold text-xs text-center ${isLight ? 'text-slate-900' : 'text-white'}`}>{name}</span>
                              <span className={`text-[11px] font-medium tabular-nums ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>{data.count} bilder</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* ======================================================== */}
                {/* TAB 5: VERKTYG & DUBLETTER (Liquid Glass Tiles)          */}
                {/* ======================================================== */}
                {activeTab === 'utilities' && (
                  <div className="flex-1 flex flex-col overflow-hidden">
                    <div className={`px-4 pt-2 pb-2.5 backdrop-blur-2xl saturate-180 border-b ${
                      isLight ? 'bg-white/55 border-white/70 text-slate-900' : 'bg-slate-950/45 border-white/10 text-white'
                    }`}>
                      <h1 className={`text-2xl font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                        Verktyg
                      </h1>
                    </div>

                    <div className="flex-1 overflow-y-auto p-4 pb-24 space-y-5">
                      {/* Subscription & Search Quota Card */}
                      <div className="space-y-2">
                        <div className={`text-xs font-semibold px-1 ${
                          isLight ? 'text-slate-500' : 'text-slate-400'
                        }`}>
                          Prenumeration & Sökkvot
                        </div>

                        <div className={`rounded-3xl p-4 space-y-3 ${
                          isLight ? 'liquid-glass-light text-slate-900' : 'liquid-glass-dark text-white'
                        }`}>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-xl ai-intelligence-gradient text-white flex items-center justify-center shadow shrink-0">
                                {subscription.isPro ? <Crown className="w-4.5 h-4.5" /> : <Sparkles className="w-4.5 h-4.5" />}
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-xs truncate">
                                  {subscription.isPro ? 'PicFinder Pro' : 'Gratisplan'}
                                </div>
                                <div className={`text-[11px] tabular-nums truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                  {subscription.isPro
                                    ? `${PRO_PLAN_PRICE_SEK} kr/mån · Oändligt med sökningar`
                                    : `${remainingFreeSearches} av ${FREE_SEARCH_LIMIT} gratis sökningar kvar idag`}
                                </div>
                              </div>
                            </div>

                            {onOpenPaywall && (
                              <button
                                type="button"
                                onClick={onOpenPaywall}
                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition-all tabular-nums ${
                                  subscription.isPro
                                    ? isLight
                                      ? 'bg-white/80 hover:bg-white text-indigo-700 border border-black/5'
                                      : 'bg-white/10 hover:bg-white/15 text-sky-300 border border-white/10'
                                    : 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md hover:brightness-110'
                                }`}
                              >
                                {subscription.isPro ? 'Hantera' : `${PRO_PLAN_PRICE_SEK} kr/mån`}
                              </button>
                            )}
                          </div>

                          {(onResetSubscription || onSimulateNextDay) && (
                            <div className="grid grid-cols-2 gap-2">
                              {onResetSubscription && (
                                <button
                                  type="button"
                                  onClick={onResetSubscription}
                                  className={`py-2 px-2.5 rounded-2xl text-[11px] font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                                    isLight
                                      ? 'bg-white/65 hover:bg-white border-black/5 text-slate-600'
                                      : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
                                  }`}
                                >
                                  <RotateCcw className="w-3 h-3 shrink-0" />
                                  <span>Återställ ({FREE_SEARCH_LIMIT}/dag)</span>
                                </button>
                              )}
                              {onSimulateNextDay && (
                                <button
                                  type="button"
                                  onClick={onSimulateNextDay}
                                  className={`py-2 px-2.5 rounded-2xl text-[11px] font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                                    isLight
                                      ? 'bg-white/65 hover:bg-white border-black/5 text-slate-600'
                                      : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
                                  }`}
                                >
                                  <Sparkles className="w-3 h-3 shrink-0" />
                                  <span>Simulera ny dag</span>
                                </button>
                              )}
                            </div>
                          )}

                          {!subscription.isPro && onTestPro && (
                            <button
                              type="button"
                              onClick={onTestPro}
                              className={`w-full py-2 px-3 rounded-2xl text-[11px] font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                                isLight
                                  ? 'bg-emerald-50/90 hover:bg-emerald-100 border-emerald-200 text-emerald-800'
                                  : 'bg-emerald-500/15 hover:bg-emerald-500/20 border-emerald-400/25 text-emerald-300'
                              }`}
                            >
                              <Sparkles className="w-3 h-3 shrink-0" />
                              <span>Testa Pro gratis (0 kr · testläge)</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Google Pay Merchant, Live Readiness & Payout Card */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between px-1">
                          <span className={`text-xs font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                            Ta betalt &amp; Utbetalningar (Ägarpanel)
                          </span>
                          <div className="flex items-center gap-1">
                            {ownerAuthStatus.lockEnabled && ownerAuthStatus.unlocked && onOwnerLock && (
                              <button
                                type="button"
                                onClick={onOwnerLock}
                                aria-label="Lås ägarpanel"
                                className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold border transition-colors ${
                                  isLight
                                    ? 'bg-white/75 hover:bg-white border-black/5 text-slate-600'
                                    : 'bg-white/10 hover:bg-white/15 border-white/10 text-slate-300'
                                }`}
                              >
                                Lås
                              </button>
                            )}
                            {onRefreshPayoutStatus && (
                              <button
                                type="button"
                                onClick={() => {
                                  void onRefreshPayoutStatus();
                                }}
                                aria-label="Uppdatera Google Pay-status"
                                className={`p-1 rounded-lg transition-colors ${
                                  isLight ? 'text-slate-400 hover:text-slate-700' : 'text-slate-500 hover:text-slate-200'
                                }`}
                                title="Uppdatera status"
                              >
                                <RefreshCw className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>

                        {ownerAuthStatus.lockEnabled && !ownerAuthStatus.unlocked ? (
                          <form
                            onSubmit={(e) => handleOwnerAuthSubmit(e, 'login')}
                            className={`rounded-3xl p-4 space-y-2.5 ${
                              isLight ? 'liquid-glass-light text-slate-900' : 'liquid-glass-dark text-white'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-xl bg-indigo-500/15 text-indigo-500 flex items-center justify-center shrink-0">
                                <Lock className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-xs">Ägarpanelen är låst</div>
                                <div className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                  Endast du som ägare kan ändra mottagarkonto och se intäkter.
                                </div>
                              </div>
                            </div>
                            <div className="flex gap-2">
                              <input
                                type="password"
                                required
                                value={ownerPasscodeInput}
                                onChange={(e) => setOwnerPasscodeInput(e.target.value)}
                                placeholder="Ägarlösenord"
                                aria-label="Ägarlösenord"
                                className={`flex-1 min-w-0 px-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                                  isLight
                                    ? 'bg-white/90 border-black/10 text-slate-900 placeholder:text-slate-400'
                                    : 'bg-white/5 border-white/10 text-white placeholder:text-slate-500'
                                }`}
                              />
                              <button
                                type="submit"
                                disabled={isAuthenticatingOwner}
                                className="px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold shrink-0 disabled:opacity-60"
                              >
                                Lås upp
                              </button>
                            </div>
                            {ownerAuthError && (
                              <div className="text-[10px] font-medium text-rose-500">{ownerAuthError}</div>
                            )}
                          </form>
                        ) : (
                          <>
                            <div className={`rounded-3xl p-4 space-y-3 ${
                              isLight ? 'liquid-glass-light text-slate-900' : 'liquid-glass-dark text-white'
                            }`}>
                              {/* Live Real-Money Readiness Banner */}
                              <div className={`rounded-2xl px-3 py-2 border text-[11px] flex items-center justify-between gap-2 ${
                                payoutStatus?.canReceiveRealMoney
                                  ? isLight
                                    ? 'bg-emerald-50/90 border-emerald-200 text-emerald-900'
                                    : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-200'
                                  : isLight
                                  ? 'bg-amber-50/90 border-amber-200 text-amber-900'
                                  : 'bg-amber-500/15 border-amber-400/25 text-amber-200'
                              }`}>
                                <div className="min-w-0">
                                  <div className="font-bold">
                                    {payoutStatus?.canReceiveRealMoney
                                      ? 'Redo att ta betalt på riktigt'
                                      : 'Pengar kan inte tas emot ännu'}
                                  </div>
                                  <div className="text-[10px] opacity-90 truncate">
                                    {payoutStatus?.readinessMode === 'stripe_api'
                                      ? 'Stripe API live · Köp på 69 kr/mån går till ditt konto'
                                      : payoutStatus?.readinessMode === 'payment_link'
                                      ? 'Stripe Betallänk aktiv · Köpare betalar riktiga 69 kr/mån'
                                      : payoutStatus?.stripeKeyInvalid
                                      ? 'STRIPE_SECRET_KEY är en exempelnyckel — byt eller lägg till Betallänk'
                                      : 'Lägg till STRIPE_SECRET_KEY eller klistra in en Stripe Betallänk'}
                                  </div>
                                </div>
                                <ShieldCheck className="w-4 h-4 shrink-0" />
                              </div>

                              <div className="flex items-start justify-between gap-2.5">
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shadow shrink-0 ${
                                    isLight ? 'bg-white border border-black/5' : 'bg-slate-900 border border-white/10'
                                  }`}>
                                    {payoutStatus?.payoutMode === 'bank' && !payoutStatus?.googlePayConfigured ? (
                                      <Landmark className="w-4.5 h-4.5 text-blue-500" />
                                    ) : (
                                      <svg className="w-4.5 h-4.5" viewBox="0 0 24 24" aria-hidden="true">
                                        <path
                                          fill="#4285F4"
                                          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                                        />
                                        <path
                                          fill="#34A853"
                                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                                        />
                                        <path
                                          fill="#FBBC05"
                                          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                                        />
                                        <path
                                          fill="#EA4335"
                                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                                        />
                                      </svg>
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="font-bold text-xs truncate">
                                      {payoutStatus?.payoutMode === 'bank' && payoutStatus?.bankName
                                        ? payoutStatus.bankName
                                        : payoutStatus?.googlePayConfigured
                                        ? payoutStatus.merchantDisplayName || 'Google Wallet / Pay-konto'
                                        : 'Google Wallet / Pay-konto'}
                                    </div>
                                    <div className={`text-[11px] tabular-nums truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                      {payoutStatus?.payoutMode === 'bank'
                                        ? payoutStatus.maskedIban || payoutStatus.maskedClearingAccount || 'Inget bankkonto sparat'
                                        : payoutStatus?.googlePayEmail
                                        ? [
                                            payoutStatus.googlePayEmail,
                                            payoutStatus.maskedPaymentsProfileId || payoutStatus.maskedGooglePayMerchantId,
                                          ]
                                            .filter(Boolean)
                                            .join(' · ')
                                        : payoutStatus?.maskedPaymentsProfileId ||
                                          payoutStatus?.maskedGooglePayMerchantId ||
                                          'Inget Google Wallet / Pay-konto kopplat ännu'}
                                    </div>
                                  </div>
                                </div>

                                {(onSavePayoutConfig || onSavePaymentLink) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPayoutError(null);
                                      if (payoutStatus?.merchantDisplayName) {
                                        setMerchantDisplayName(payoutStatus.merchantDisplayName);
                                      }
                                      if (payoutStatus?.paymentLinkUrl) {
                                        setPaymentLinkInput(payoutStatus.paymentLinkUrl);
                                      }
                                      if (payoutStatus?.payoutMode === 'bank') {
                                        setPayoutModeTab('bank');
                                      } else {
                                        setPayoutModeTab('google_pay');
                                      }
                                      setShowPayoutForm((prev) => !prev);
                                    }}
                                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold shrink-0 transition-all ${
                                      isLight
                                        ? 'bg-white/85 hover:bg-white text-blue-600 border border-black/5'
                                        : 'bg-white/10 hover:bg-white/15 text-sky-300 border border-white/10'
                                    }`}
                                  >
                                    {showPayoutForm
                                      ? 'Stäng'
                                      : payoutStatus?.googlePayConfigured ||
                                        payoutStatus?.maskedIban ||
                                        payoutStatus?.maskedClearingAccount ||
                                        payoutStatus?.paymentLinkUrl
                                      ? 'Ändra'
                                      : 'Koppla konto'}
                                  </button>
                                )}
                              </div>

                              {/* Status summary rows */}
                              <div className={`grid grid-cols-2 gap-2 text-[10px] ${
                                isLight ? 'text-slate-600' : 'text-slate-300'
                              }`}>
                                <div className={`rounded-2xl px-2.5 py-2 border ${
                                  payoutStatus?.googlePayConfigured
                                    ? isLight
                                      ? 'bg-emerald-50/80 border-emerald-200/80 text-emerald-800'
                                      : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                                    : isLight
                                    ? 'bg-amber-50/80 border-amber-200/80 text-amber-800'
                                    : 'bg-amber-500/10 border-amber-500/25 text-amber-300'
                                }`}>
                                  <div className="font-semibold">Mottagarkonto</div>
                                  <div className="opacity-85">
                                    {payoutStatus?.payoutMode === 'bank' && payoutStatus?.maskedIban
                                      ? 'Bankkonto sparat'
                                      : payoutStatus?.googlePayConfigured
                                      ? 'Google Pay sparat'
                                      : 'Ej kopplat ännu'}
                                  </div>
                                </div>

                                <div className={`rounded-2xl px-2.5 py-2 border ${
                                  payoutStatus?.canReceiveRealMoney
                                    ? isLight
                                      ? 'bg-emerald-50/80 border-emerald-200/80 text-emerald-800'
                                      : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                                    : isLight
                                    ? 'bg-slate-100/80 border-black/5 text-slate-600'
                                    : 'bg-white/5 border-white/10 text-slate-300'
                                }`}>
                                  <div className="font-semibold">Betalväxel ({PRO_PLAN_PRICE_SEK} kr)</div>
                                  <div className="opacity-85 tabular-nums">
                                    {payoutStatus?.stripeConfigured
                                      ? typeof payoutStatus?.availableSek === 'number'
                                        ? `${payoutStatus.availableSek} kr redo`
                                        : 'Live via Stripe'
                                      : payoutStatus?.paymentLinkUrl
                                      ? 'Live via Betallänk'
                                      : 'Väntar på aktivering'}
                                  </div>
                                </div>
                              </div>

                              {/* Google Pay / Bank Account / Stripe Payment Link Form */}
                              {showPayoutForm && (
                                <form onSubmit={handleSavePayoutForm} className={`space-y-2.5 pt-2 border-t ${
                                  isLight ? 'border-black/5' : 'border-white/10'
                                }`}>
                                  <div className={`grid grid-cols-3 gap-1 p-1 rounded-xl ${
                                    isLight ? 'bg-black/5' : 'bg-white/5'
                                  }`}>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setPayoutModeTab('google_pay');
                                        setPayoutError(null);
                                      }}
                                      className={`py-1 rounded-lg text-[10px] font-semibold transition-all ${
                                        payoutModeTab === 'google_pay'
                                          ? isLight
                                            ? 'bg-white text-slate-900 shadow-xs'
                                            : 'bg-white/15 text-white'
                                          : isLight
                                          ? 'text-slate-500'
                                          : 'text-slate-400'
                                      }`}
                                    >
                                      Google Pay
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setPayoutModeTab('bank');
                                        setPayoutError(null);
                                      }}
                                      className={`py-1 rounded-lg text-[10px] font-semibold transition-all ${
                                        payoutModeTab === 'bank'
                                          ? isLight
                                            ? 'bg-white text-slate-900 shadow-xs'
                                            : 'bg-white/15 text-white'
                                          : isLight
                                          ? 'text-slate-500'
                                          : 'text-slate-400'
                                      }`}
                                    >
                                      Bank (IBAN)
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setPayoutModeTab('payment_link');
                                        setPayoutError(null);
                                      }}
                                      className={`py-1 rounded-lg text-[10px] font-semibold transition-all ${
                                        payoutModeTab === 'payment_link'
                                          ? isLight
                                            ? 'bg-white text-slate-900 shadow-xs'
                                            : 'bg-white/15 text-white'
                                          : isLight
                                          ? 'text-slate-500'
                                          : 'text-slate-400'
                                      }`}
                                    >
                                      Betallänk
                                    </button>
                                  </div>

                                  {payoutModeTab === 'payment_link' ? (
                                    <div className="space-y-2">
                                      <input
                                        type="url"
                                        value={paymentLinkInput}
                                        onChange={(e) => setPaymentLinkInput(e.target.value)}
                                        placeholder="https://buy.stripe.com/..."
                                        aria-label="Stripe Betallänk URL"
                                        className={`w-full px-3 py-2 rounded-xl text-xs font-mono border focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                                          isLight
                                            ? 'bg-white/90 border-black/10 text-slate-900 placeholder:text-slate-400'
                                            : 'bg-white/5 border-white/10 text-white placeholder:text-slate-500'
                                        }`}
                                      />
                                      <div className={`text-[10px] leading-snug ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                        Skapa en <strong>69 kr/mån</strong>-länk i Stripe Dashboard → Payment Links. När köpare betalar där går pengarna rakt till ditt Stripe- &amp; bankkonto.
                                      </div>
                                    </div>
                                  ) : payoutModeTab === 'google_pay' ? (
                                    <div className="space-y-2">
                                      <input
                                        type="email"
                                        required
                                        value={googlePayEmail}
                                        onChange={(e) => setGooglePayEmail(e.target.value)}
                                        placeholder="Google-konto (t.ex. namn@gmail.com)"
                                        aria-label="Google-konto e-post"
                                        className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                                          isLight
                                            ? 'bg-white/90 border-black/10 text-slate-900 placeholder:text-slate-400'
                                            : 'bg-white/5 border-white/10 text-white placeholder:text-slate-500'
                                        }`}
                                      />
                                      <div className="grid grid-cols-2 gap-2">
                                        <input
                                          type="text"
                                          value={googlePayMerchantId}
                                          onChange={(e) => setGooglePayMerchantId(e.target.value)}
                                          placeholder="Merchant ID (valfritt)"
                                          aria-label="Google Pay Merchant ID"
                                          className={`px-3 py-2 rounded-xl text-xs font-mono tabular-nums border focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                                            isLight
                                              ? 'bg-white/90 border-black/10 text-slate-900 placeholder:text-slate-400'
                                              : 'bg-white/5 border-white/10 text-white placeholder:text-slate-500'
                                          }`}
                                        />
                                        <input
                                          type="text"
                                          required
                                          value={merchantDisplayName}
                                          onChange={(e) => setMerchantDisplayName(e.target.value)}
                                          placeholder="Butiksnamn"
                                          aria-label="Butiksnamn"
                                          className={`px-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                                            isLight
                                              ? 'bg-white/90 border-black/10 text-slate-900 placeholder:text-slate-400'
                                              : 'bg-white/5 border-white/10 text-white placeholder:text-slate-500'
                                          }`}
                                        />
                                      </div>
                                      <input
                                        type="text"
                                        value={paymentsProfileId}
                                        onChange={(e) => setPaymentsProfileId(e.target.value)}
                                        placeholder="Google Payments-profil ID (valfritt, t.ex. 1234-5678-9012)"
                                        aria-label="Google Payments-profil ID"
                                        className={`w-full px-3 py-2 rounded-xl text-xs font-mono tabular-nums border focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                                          isLight
                                            ? 'bg-white/90 border-black/10 text-slate-900 placeholder:text-slate-400'
                                            : 'bg-white/5 border-white/10 text-white placeholder:text-slate-500'
                                        }`}
                                      />
                                    </div>
                                  ) : (
                                    <>
                                      <div className="grid grid-cols-2 gap-2">
                                        <input
                                          type="text"
                                          required
                                          value={payoutHolder}
                                          onChange={(e) => setPayoutHolder(e.target.value)}
                                          placeholder="Kontoinnehavare"
                                          aria-label="Kontoinnehavare"
                                          className={`px-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                                            isLight
                                              ? 'bg-white/90 border-black/10 text-slate-900 placeholder:text-slate-400'
                                              : 'bg-white/5 border-white/10 text-white placeholder:text-slate-500'
                                          }`}
                                        />
                                        <input
                                          type="text"
                                          required
                                          value={payoutBank}
                                          onChange={(e) => setPayoutBank(e.target.value)}
                                          placeholder="Bank (t.ex. Swedbank)"
                                          aria-label="Banknamn"
                                          className={`px-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                                            isLight
                                              ? 'bg-white/90 border-black/10 text-slate-900 placeholder:text-slate-400'
                                              : 'bg-white/5 border-white/10 text-white placeholder:text-slate-500'
                                          }`}
                                        />
                                      </div>

                                      {/* Segmented IBAN vs Clearing */}
                                      <div className={`grid grid-cols-2 gap-1 p-1 rounded-xl ${
                                        isLight ? 'bg-black/5' : 'bg-white/5'
                                      }`}>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setPayoutInputType('iban');
                                            setPayoutError(null);
                                          }}
                                          className={`py-1 rounded-lg text-[11px] font-semibold transition-all ${
                                            payoutInputType === 'iban'
                                              ? isLight
                                                ? 'bg-white text-slate-900 shadow-xs'
                                                : 'bg-white/15 text-white'
                                              : isLight
                                              ? 'text-slate-500'
                                              : 'text-slate-400'
                                          }`}
                                        >
                                          Svenskt IBAN (SE)
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setPayoutInputType('clearing');
                                            setPayoutError(null);
                                          }}
                                          className={`py-1 rounded-lg text-[11px] font-semibold transition-all ${
                                            payoutInputType === 'clearing'
                                              ? isLight
                                                ? 'bg-white text-slate-900 shadow-xs'
                                                : 'bg-white/15 text-white'
                                              : isLight
                                              ? 'text-slate-500'
                                              : 'text-slate-400'
                                          }`}
                                        >
                                          Clearing + Konto
                                        </button>
                                      </div>

                                      {payoutInputType === 'iban' ? (
                                        <input
                                          type="text"
                                          required
                                          value={payoutIban}
                                          onChange={(e) => setPayoutIban(e.target.value)}
                                          placeholder="SE45 5000 0000 0583 9825 7466"
                                          aria-label="Svenskt IBAN-nummer"
                                          className={`w-full px-3 py-2 rounded-xl text-xs font-mono tabular-nums border focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                                            isLight
                                              ? 'bg-white/90 border-black/10 text-slate-900 placeholder:text-slate-400'
                                              : 'bg-white/5 border-white/10 text-white placeholder:text-slate-500'
                                          }`}
                                        />
                                      ) : (
                                        <div className="grid grid-cols-5 gap-2">
                                          <input
                                            type="text"
                                            required
                                            value={payoutClearing}
                                            onChange={(e) => setPayoutClearing(e.target.value)}
                                            placeholder="Clearing"
                                            aria-label="Clearingnummer"
                                            className={`col-span-2 px-3 py-2 rounded-xl text-xs font-mono tabular-nums border focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                                              isLight
                                                ? 'bg-white/90 border-black/10 text-slate-900 placeholder:text-slate-400'
                                                : 'bg-white/5 border-white/10 text-white placeholder:text-slate-500'
                                            }`}
                                          />
                                          <input
                                            type="text"
                                            required
                                            value={payoutAccountNum}
                                            onChange={(e) => setPayoutAccountNum(e.target.value)}
                                            placeholder="Kontonummer"
                                            aria-label="Kontonummer"
                                            className={`col-span-3 px-3 py-2 rounded-xl text-xs font-mono tabular-nums border focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                                              isLight
                                                ? 'bg-white/90 border-black/10 text-slate-900 placeholder:text-slate-400'
                                                : 'bg-white/5 border-white/10 text-white placeholder:text-slate-500'
                                            }`}
                                          />
                                        </div>
                                      )}
                                    </>
                                  )}

                                  {payoutError && (
                                    <div className="text-[11px] font-medium text-rose-500 bg-rose-500/10 border border-rose-500/20 rounded-xl px-2.5 py-1.5">
                                      {payoutError}
                                    </div>
                                  )}

                                  <button
                                    type="submit"
                                    disabled={isSavingPayout}
                                    className="w-full py-2 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-xs font-semibold shadow hover:brightness-110 transition-all disabled:opacity-60 flex items-center justify-center gap-1.5"
                                  >
                                    <Lock className="w-3.5 h-3.5" />
                                    <span>
                                      {isSavingPayout
                                        ? 'Validerar & sparar...'
                                        : payoutModeTab === 'payment_link'
                                        ? 'Spara Stripe Betallänk'
                                        : payoutModeTab === 'google_pay'
                                        ? 'Spara Google Pay-konto'
                                        : 'Spara utbetalningskonto'}
                                    </span>
                                  </button>
                                </form>
                              )}

                              {/* Step-by-step live money setup checklist + optional owner lock */}
                              <div className={`rounded-2xl p-2.5 text-[10px] space-y-1 border ${
                                isLight
                                  ? 'bg-white/55 border-black/5 text-slate-600'
                                  : 'bg-white/5 border-white/10 text-slate-300'
                              }`}>
                                <div className={`font-semibold ${isLight ? 'text-slate-800' : 'text-white'}`}>
                                  Så kommer kundernas {PRO_PLAN_PRICE_SEK} kr/mån in till dig:
                                </div>
                                <div><strong>1. Google Play Store &amp; Stripe:</strong> I Android-appen sköter Google Play Billing (<code className="font-mono">picfinder_pro_monthly</code>) köpen direkt. För webben kan du även klistra in en 69 kr/mån-länk under <em>Ändra → Betallänk</em> (Google Pay &amp; Kort ingår automatiskt).</div>
                                <div><strong>2. Full automatik (API):</strong> Lägg till <code className="font-mono">STRIPE_SECRET_KEY</code> i AI Studio → Settings → Secrets så verifieras köp och Google Pay direkt i appen.</div>
                                <div>Stripe betalar sedan ut nettot (ca 66,16 kr/köp) till ditt svenska bankkonto.</div>

                                {!ownerAuthStatus.lockEnabled && onOwnerAuth && (
                                  <div className="pt-1.5">
                                    {!showOwnerClaimForm ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOwnerAuthError(null);
                                          setShowOwnerClaimForm(true);
                                        }}
                                        className={`inline-flex items-center gap-1 font-semibold underline ${
                                          isLight ? 'text-blue-600' : 'text-sky-300'
                                        }`}
                                      >
                                        <Lock className="w-3 h-3" />
                                        <span>Skydda ägarpanelen med lösenord innan du delar appen</span>
                                      </button>
                                    ) : (
                                      <div className="flex items-center gap-1.5 pt-1">
                                        <input
                                          type="password"
                                          value={ownerPasscodeInput}
                                          onChange={(e) => setOwnerPasscodeInput(e.target.value)}
                                          placeholder="Välj ägarlösenord (minst 4 tecken)"
                                          aria-label="Nytt ägarlösenord"
                                          className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-xl text-[11px] border focus:outline-none ${
                                            isLight
                                              ? 'bg-white border-black/10 text-slate-900'
                                              : 'bg-slate-900/70 border-white/15 text-white'
                                          }`}
                                        />
                                        <button
                                          type="button"
                                          disabled={isAuthenticatingOwner}
                                          onClick={(e) => {
                                            void handleOwnerAuthSubmit(e as any, 'claim');
                                          }}
                                          className="px-2.5 py-1.5 rounded-xl bg-blue-600 text-white text-[11px] font-semibold shrink-0"
                                        >
                                          Lås
                                        </button>
                                      </div>
                                    )}
                                    {ownerAuthError && (
                                      <div className="text-[10px] font-medium text-rose-500 mt-1">{ownerAuthError}</div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Buyer Revenue → Google Wallet / Pay Ledger Card */}
                            <div className={`rounded-3xl p-4 space-y-3 ${
                              isLight ? 'liquid-glass-light text-slate-900' : 'liquid-glass-dark text-white'
                            }`}>
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow shrink-0">
                                    <Wallet className="w-4 h-4" />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="font-bold text-xs truncate">Intäkter från köpare</div>
                                    <div className={`text-[10px] truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                      Mål: {revenueData?.summary.destinationLabel || 'Google Wallet / Pay'}
                                    </div>
                                  </div>
                                </div>
                                {onRefreshRevenue && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void onRefreshRevenue();
                                    }}
                                    aria-label="Uppdatera intäkter"
                                    className={`p-1.5 rounded-xl border transition-colors shrink-0 ${
                                      isLight
                                        ? 'bg-white/80 hover:bg-white border-black/5 text-slate-600'
                                        : 'bg-white/10 hover:bg-white/15 border-white/10 text-slate-300'
                                    }`}
                                  >
                                    <RefreshCw className="w-3 h-3" />
                                  </button>
                                )}
                              </div>

                              {/* 3-Column Tabular KPI Strip */}
                              <div className="grid grid-cols-3 gap-2">
                                <div className={`rounded-2xl px-2.5 py-2 border ${
                                  isLight ? 'bg-white/70 border-black/5' : 'bg-white/5 border-white/10'
                                }`}>
                                  <div className={`text-[9px] font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                    Brutto
                                  </div>
                                  <div className="text-xs font-bold tabular-nums mt-0.5">
                                    {(revenueData?.summary.totalGrossSek ?? 0).toLocaleString('sv-SE')} kr
                                  </div>
                                </div>
                                <div className={`rounded-2xl px-2.5 py-2 border ${
                                  isLight ? 'bg-emerald-50/80 border-emerald-200/70' : 'bg-emerald-500/10 border-emerald-500/20'
                                }`}>
                                  <div className={`text-[9px] font-medium ${isLight ? 'text-emerald-700' : 'text-emerald-300'}`}>
                                    Netto till konto
                                  </div>
                                  <div className={`text-xs font-bold tabular-nums mt-0.5 ${isLight ? 'text-emerald-800' : 'text-emerald-200'}`}>
                                    {(revenueData?.summary.totalNetSek ?? 0).toLocaleString('sv-SE', {
                                      minimumFractionDigits: (revenueData?.summary.totalNetSek ?? 0) > 0 ? 2 : 0,
                                      maximumFractionDigits: 2,
                                    })}{' '}
                                    kr
                                  </div>
                                </div>
                                <div className={`rounded-2xl px-2.5 py-2 border ${
                                  isLight ? 'bg-white/70 border-black/5' : 'bg-white/5 border-white/10'
                                }`}>
                                  <div className={`text-[9px] font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                    Köpare
                                  </div>
                                  <div className="text-xs font-bold tabular-nums mt-0.5">
                                    {revenueData?.summary.buyerCount ?? 0} st
                                  </div>
                                </div>
                              </div>

                              {(typeof revenueData?.summary.availableSek === 'number' ||
                                typeof revenueData?.summary.pendingSek === 'number') && (
                                <div className={`rounded-2xl px-2.5 py-1.5 border text-[10px] tabular-nums flex items-center justify-between ${
                                  isLight ? 'bg-emerald-50/60 border-emerald-200/70 text-emerald-900' : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-200'
                                }`}>
                                  <span>Stripe-saldo redo: {(revenueData?.summary.availableSek ?? 0).toLocaleString('sv-SE')} kr</span>
                                  <span>På väg: {(revenueData?.summary.pendingSek ?? 0).toLocaleString('sv-SE')} kr</span>
                                </div>
                              )}

                              <div className={`text-[10px] tabular-nums flex items-center justify-between px-0.5 ${
                                isLight ? 'text-slate-500' : 'text-slate-400'
                              }`}>
                                <span>
                                  Live: {(revenueData?.summary.liveGrossSek ?? 0).toLocaleString('sv-SE')} kr
                                </span>
                                <span>
                                  Förhandsvisning: {(revenueData?.summary.previewGrossSek ?? 0).toLocaleString('sv-SE')} kr
                                </span>
                              </div>

                              {/* Recent Buyer Purchases */}
                              {revenueData && revenueData.transactions.length > 0 ? (
                                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                                  {revenueData.transactions.slice(0, 6).map((tx) => (
                                    <div
                                      key={tx.id}
                                      className={`rounded-2xl px-2.5 py-2 border flex items-center justify-between gap-2 ${
                                        isLight
                                          ? 'bg-white/75 border-black/5'
                                          : 'bg-white/5 border-white/10'
                                      }`}
                                    >
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5">
                                          <span className="text-[11px] font-semibold truncate">
                                            {tx.buyerLabel}
                                          </span>
                                          <span
                                            className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-md shrink-0 ${
                                              tx.mode === 'live'
                                                ? isLight
                                                  ? 'bg-emerald-100 text-emerald-800'
                                                  : 'bg-emerald-500/20 text-emerald-300'
                                                : isLight
                                                ? 'bg-amber-100 text-amber-800'
                                                : 'bg-amber-500/20 text-amber-300'
                                            }`}
                                          >
                                            {tx.statusLabel}
                                          </span>
                                        </div>
                                        <div className={`text-[10px] truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                          {tx.paymentMethod === 'google_pay' ? 'Google Pay' : 'Kort'} → {tx.destinationLabel}
                                        </div>
                                      </div>
                                      <div className="text-right shrink-0 tabular-nums">
                                        <div className="text-[11px] font-bold">
                                          +{tx.amountSek.toLocaleString('sv-SE')} kr
                                        </div>
                                        <div className={`text-[9px] ${isLight ? 'text-emerald-700' : 'text-emerald-300'}`}>
                                          {tx.netSek.toLocaleString('sv-SE', {
                                            minimumFractionDigits: 2,
                                            maximumFractionDigits: 2,
                                          })}{' '}
                                          kr netto
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className={`rounded-2xl px-3 py-2.5 text-[10px] border text-center ${
                                  isLight
                                    ? 'bg-white/55 border-black/5 text-slate-500'
                                    : 'bg-white/5 border-white/10 text-slate-400'
                                }`}>
                                  Inga köp registrerade ännu. När en köpare låser upp Pro ({PRO_PLAN_PRICE_SEK} kr/mån) visas brutto, avgift och netto mot ditt konto här.
                                </div>
                              )}
                            </div>
                          </>
                        )}
                      </div>

                      {/* Android Material Appearance Switcher Card */}
                      <div className="space-y-2">
                        <div className={`text-xs font-semibold px-1 ${
                          isLight ? 'text-slate-500' : 'text-slate-400'
                        }`}>
                          Systemutseende
                        </div>

                        <div className={`rounded-3xl p-3.5 flex items-center justify-between ${
                          isLight ? 'liquid-glass-light text-slate-800' : 'liquid-glass-dark text-white'
                        }`}>
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-500 to-indigo-600 text-white flex items-center justify-center shadow">
                              {isLight ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                            </div>
                            <div>
                              <div className="font-semibold text-xs">Utseende (Tema)</div>
                              <div className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                {isLight ? 'Ljust Android-tema aktivt' : 'Mörkt Android-tema aktivt'}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={onToggleTheme}
                              className={`px-3 py-1.5 rounded-xl font-semibold text-xs flex items-center gap-1.5 transition-all ${
                                isLight
                                  ? 'bg-white/85 hover:bg-white text-slate-900 border border-black/5 shadow-xs'
                                  : 'bg-white/10 hover:bg-white/15 text-sky-300 border border-white/10'
                              }`}
                            >
                              {isLight ? <Moon className="w-3.5 h-3.5 text-indigo-500" /> : <Sun className="w-3.5 h-3.5 text-amber-400" />}
                              <span>{isLight ? 'Mörkt' : 'Ljust'}</span>
                            </button>

                            {onOpenThemeModal && (
                              <button
                                onClick={onOpenThemeModal}
                                aria-label="Öppna utseendeväljare"
                                className={`p-2 rounded-xl border transition-colors ${
                                  isLight ? 'bg-white/75 hover:bg-white border-black/5 text-slate-700' : 'bg-white/10 hover:bg-white/15 border-white/10 text-slate-200'
                                }`}
                                title="Öppna Android-val"
                              >
                                <Palette className="w-3.5 h-3.5 text-indigo-500" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Duplicates Section */}
                      <div className="space-y-3">
                        <div className="flex items-center justify-between px-1">
                          <div className="flex items-center gap-2">
                            <CopyCheck className="w-4 h-4 text-amber-500" />
                            <h2 className={`text-xs font-semibold ${isLight ? 'text-slate-800' : 'text-white'}`}>
                              Dubletter & Seriebilder
                            </h2>
                          </div>
                          <span className={`text-xs font-medium tabular-nums ${
                            isLight ? 'text-slate-500' : 'text-slate-400'
                          }`}>
                            {Object.keys(duplicateGroups).length} grupper
                          </span>
                        </div>

                        {Object.keys(duplicateGroups).length === 0 ? (
                          <div className={`p-4 rounded-3xl text-xs text-center ${
                            isLight ? 'liquid-glass-light text-slate-500' : 'liquid-glass-dark text-slate-400'
                          }`}>
                            Inga dubletter funna i ditt bibliotek.
                          </div>
                        ) : (
                          Object.entries(duplicateGroups).map(([group, groupAssets]) => {
                            const aiResult = dupCompareState[group];
                            return (
                              <div
                                key={group}
                                className={`rounded-3xl p-4 space-y-3 ${
                                  isLight
                                    ? 'liquid-glass-light text-slate-900'
                                    : 'liquid-glass-dark text-white'
                                }`}
                              >
                                <div className="flex items-center justify-between text-xs">
                                  <span className={`font-semibold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                                    {groupAssets.length} snarlika seriebilder
                                  </span>
                                  <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums">
                                    98% likhet
                                  </span>
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                  {groupAssets.map((asset) => {
                                    const isBest = aiResult?.bestAssetId === asset.localIdentifier;
                                    return (
                                      <div
                                        key={asset.localIdentifier}
                                        onClick={() => handleOpenAsset(asset.localIdentifier)}
                                        className={`aspect-square rounded-2xl overflow-hidden relative cursor-pointer group shadow-xs ${
                                          isBest
                                            ? 'ring-2 ring-emerald-500'
                                            : isLight
                                              ? 'bg-white/70 ring-1 ring-white'
                                              : 'bg-slate-950/70 ring-1 ring-white/10'
                                        }`}
                                      >
                                        <img src={asset.imageUrl} alt={asset.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                                        {isBest && (
                                          <div className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full bg-emerald-600/90 text-white text-[9px] font-bold backdrop-blur-md">
                                            AI-val ✨
                                          </div>
                                        )}
                                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-[10px] font-bold text-white backdrop-blur-xs">
                                          Inspektera
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>

                                {aiResult?.reason && (
                                  <div className={`text-[11px] p-2.5 rounded-2xl border leading-relaxed ${
                                    isLight
                                      ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                                      : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
                                  }`}>
                                    <span className="font-bold">OpenAI-rekommendation: </span>
                                    {aiResult.reason}
                                  </div>
                                )}

                                {aiResult?.error && (
                                  <div className="text-[11px] p-2 rounded-xl bg-rose-500/15 text-rose-500 border border-rose-500/25">
                                    {aiResult.error}
                                  </div>
                                )}

                                <div className="flex flex-col gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleAiCompareDuplicates(group, groupAssets)}
                                    disabled={aiResult?.loading}
                                    className={`w-full py-2 rounded-2xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition-all ${
                                      isLight
                                        ? 'bg-white/80 hover:bg-white border-black/10 text-indigo-700'
                                        : 'bg-white/10 hover:bg-white/15 border-white/15 text-sky-300'
                                    }`}
                                  >
                                    <Sparkles className="w-3.5 h-3.5" />
                                    <span>{aiResult?.loading ? 'Analyserar skärpa…' : 'AI-jämför bildkvalitet'}</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => onMergeDuplicates(group, aiResult?.bestAssetId)}
                                    className="w-full py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 active:scale-98 transition-all text-white text-xs font-semibold rounded-2xl flex items-center justify-center gap-1.5 shadow-md shadow-blue-600/25"
                                  >
                                    <CopyCheck className="w-4 h-4" />
                                    <span>Slå samman dubletter (Behåll bästa bild)</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>

                      {/* Storage & Capacity Card */}
                      <div className="space-y-2">
                        <div className={`text-xs font-semibold px-1 ${
                          isLight ? 'text-slate-500' : 'text-slate-400'
                        }`}>
                          Lagringskapacitet för hela biblioteket
                        </div>
                        <div className={`rounded-3xl p-4 text-xs space-y-2 ${
                          isLight ? 'liquid-glass-light text-slate-800' : 'liquid-glass-dark text-slate-200'
                        }`}>
                          <div className="flex items-center justify-between">
                            <span className="flex items-center gap-2 font-semibold">
                              <HardDrive className="w-4 h-4 text-indigo-500" />
                              <span>{storageInfo?.backend || 'IndexedDB'} Bibliotekslagring</span>
                            </span>
                            <span className="font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                              {assets.length} foton
                            </span>
                          </div>
                          <div className={`text-[11px] leading-relaxed tabular-nums ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                            Använt: <strong className={isLight ? 'text-slate-900' : 'text-white'}>{formatBytesSv(storageInfo?.libraryPayloadBytes || 0)}</strong>
                            {storageInfo?.quotaBytes ? ` · Tillgängligt utrymme: ${formatBytesSv(storageInfo.quotaBytes)}` : ''}
                            . Uppladdade foton skalas automatiskt till 1280 px för att rymma hela bildbiblioteket.
                          </div>
                        </div>
                      </div>

                      {/* Apple Settings-Style Utilities List */}
                      <div className="space-y-2">
                        <div className={`text-xs font-semibold px-1 ${
                          isLight ? 'text-slate-500' : 'text-slate-400'
                        }`}>
                          Bibliotekshantering
                        </div>

                        <div className={`rounded-3xl divide-y text-xs overflow-hidden ${
                          isLight
                            ? 'liquid-glass-light divide-black/5 text-slate-800'
                            : 'liquid-glass-dark divide-white/10 text-slate-200'
                        }`}>
                          <label className="p-3.5 flex items-center justify-between cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                            <div className="flex items-center gap-3">
                              <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow">
                                <Upload className="w-4 h-4" />
                              </div>
                              <span className={`font-semibold ${isLight ? 'text-slate-900' : 'text-white'}`}>Importera egna bilder</span>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-400" />
                            <input type="file" accept="image/*" multiple onChange={onUploadPhotos} className="hidden" />
                          </label>

                          <button
                            type="button"
                            onClick={() => folderInputRef.current?.click()}
                            className="w-full p-3.5 flex items-center justify-between cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-left"
                          >
                            <div className="flex items-center gap-3">
                              <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow">
                                <FolderOpen className="w-4 h-4" />
                              </div>
                              <span className={`font-semibold ${isLight ? 'text-slate-900' : 'text-white'}`}>Importera hel mapp med foton</span>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-400" />
                          </button>

                          <div
                            onClick={onResetDatabase}
                            className="p-3.5 flex items-center justify-between cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                          >
                            <div className="flex items-center gap-3">
                              <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow">
                                <RotateCcw className="w-4 h-4" />
                              </div>
                              <span className={`font-semibold ${isLight ? 'text-slate-900' : 'text-white'}`}>Återställ standardbiblioteket</span>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-400" />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* ======================================================== */}
                {/* Floating Android Material 3 Bottom Navigation Bar        */}
                {/* ======================================================== */}
                <div className="absolute bottom-3 left-3 right-3 z-30 pointer-events-none flex flex-col items-center gap-1.5">
                  <div
                    className={`w-full pointer-events-auto rounded-[26px] px-1.5 py-1.5 flex items-center justify-around text-[10px] font-medium transition-all ${
                      isLight
                        ? 'liquid-glass-pill-light text-slate-600'
                        : 'liquid-glass-pill-dark text-slate-400'
                    }`}
                  >
                    <button
                      onClick={() => setActiveTab('library')}
                      className={`flex flex-col items-center gap-0.5 py-1.5 px-3 rounded-2xl transition-all ${
                        activeTab === 'library'
                          ? isLight
                            ? 'bg-blue-500/12 text-blue-600 font-semibold shadow-inner'
                            : 'bg-white/15 text-sky-300 font-semibold shadow-inner'
                          : isLight
                            ? 'hover:text-slate-900 active:scale-95'
                            : 'hover:text-white active:scale-95'
                      }`}
                    >
                      <Images className="w-4.5 h-4.5" />
                      <span>Bibliotek</span>
                    </button>

                    <button
                      onClick={() => setActiveTab('search')}
                      className={`flex flex-col items-center gap-0.5 py-1.5 px-3 rounded-2xl transition-all ${
                        activeTab === 'search'
                          ? isLight
                            ? 'bg-blue-500/12 text-blue-600 font-semibold shadow-inner'
                            : 'bg-white/15 text-sky-300 font-semibold shadow-inner'
                          : isLight
                            ? 'hover:text-slate-900 active:scale-95'
                            : 'hover:text-white active:scale-95'
                      }`}
                    >
                      <Sparkles className="w-4.5 h-4.5" />
                      <span>Sök</span>
                    </button>

                    <button
                      onClick={() => setActiveTab('albums')}
                      className={`flex flex-col items-center gap-0.5 py-1.5 px-3 rounded-2xl transition-all ${
                        activeTab === 'albums'
                          ? isLight
                            ? 'bg-blue-500/12 text-blue-600 font-semibold shadow-inner'
                            : 'bg-white/15 text-sky-300 font-semibold shadow-inner'
                          : isLight
                            ? 'hover:text-slate-900 active:scale-95'
                            : 'hover:text-white active:scale-95'
                      }`}
                    >
                      <FolderHeart className="w-4.5 h-4.5" />
                      <span>Album</span>
                    </button>

                    <button
                      onClick={() => setActiveTab('people')}
                      className={`flex flex-col items-center gap-0.5 py-1.5 px-3 rounded-2xl transition-all ${
                        activeTab === 'people'
                          ? isLight
                            ? 'bg-blue-500/12 text-blue-600 font-semibold shadow-inner'
                            : 'bg-white/15 text-sky-300 font-semibold shadow-inner'
                          : isLight
                            ? 'hover:text-slate-900 active:scale-95'
                            : 'hover:text-white active:scale-95'
                      }`}
                    >
                      <Users className="w-4.5 h-4.5" />
                      <span>Personer</span>
                    </button>

                    <button
                      onClick={() => setActiveTab('utilities')}
                      className={`flex flex-col items-center gap-0.5 py-1.5 px-3 rounded-2xl transition-all ${
                        activeTab === 'utilities'
                          ? isLight
                            ? 'bg-blue-500/12 text-blue-600 font-semibold shadow-inner'
                            : 'bg-white/15 text-sky-300 font-semibold shadow-inner'
                          : isLight
                            ? 'hover:text-slate-900 active:scale-95'
                            : 'hover:text-white active:scale-95'
                      }`}
                    >
                      <CopyCheck className="w-4.5 h-4.5" />
                      <span>Verktyg</span>
                    </button>
                  </div>

                  {/* Android Gesture Navigation Pill */}
                  <div className={`w-28 h-1 rounded-full ${
                    isLight ? 'bg-black/25' : 'bg-white/35'
                  }`} />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Hidden directory picker supporting entire photo folders */}
      <input
        ref={folderInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={onUploadPhotos}
        className="hidden"
      />

      {/* Simulator Bottom Actions */}
      <div className="w-full max-w-md mt-4 flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <label className="flex-1 min-w-[160px] flex items-center justify-center gap-2 py-3 px-4 bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-indigo-500 text-white rounded-2xl cursor-pointer font-semibold shadow-lg shadow-indigo-500/25 ring-1 ring-white/20 active:scale-98 transition-all whitespace-nowrap">
          <Upload className="w-4 h-4 shrink-0" />
          <span>Ladda upp bilder</span>
          <input type="file" accept="image/*" multiple onChange={onUploadPhotos} className="hidden" />
        </label>

        <button
          type="button"
          onClick={() => folderInputRef.current?.click()}
          className={`flex items-center gap-1.5 py-3 px-4 rounded-2xl font-semibold transition-all active:scale-98 whitespace-nowrap ${
            isLight
              ? 'liquid-glass-light text-indigo-700 hover:bg-white'
              : 'liquid-glass-dark text-sky-300 hover:bg-white/15'
          }`}
          title="Välj en hel mapp med foton från din dator eller telefon"
        >
          <FolderOpen className="w-4 h-4 shrink-0" />
          <span>Välj mapp</span>
        </button>

        <button
          onClick={onResetDatabase}
          className={`flex items-center gap-1.5 py-3 px-3.5 rounded-2xl font-semibold transition-all active:scale-98 whitespace-nowrap ${
            isLight
              ? 'liquid-glass-light text-slate-700 hover:bg-white'
              : 'liquid-glass-dark text-slate-200 hover:bg-white/15'
          }`}
          title="Återställ databas och indexera om"
        >
          <RotateCcw className="w-4 h-4 text-slate-400" />
          <span>Återställ</span>
        </button>
      </div>

      {/* Detail Modal */}
      <PhotoDetailModal
        asset={
          selectedAsset
            ? assets.find((a) => a.localIdentifier === selectedAsset.localIdentifier) ?? selectedAsset
            : null
        }
        allAssets={assets}
        searchResult={selectedResult}
        theme={theme}
        onClose={() => setSelectedAsset(null)}
        onToggleFavorite={onToggleFavorite}
        onSaveNotes={onSaveNotes}
        onNamePerson={onNamePerson} onDeleteAsset={onDeleteAsset}
        onRescanAsset={onRescanAsset}
        onSelectAsset={(next) => {
          setSelectedAsset(next);
          setSelectedResult(undefined);
        }}
        onSearchTerm={(term) => {
          setActiveTab('search');
          setSearchMode('search');
          setQuery(term);
          onSearch(term);
        }}
      />
    </div>
  );
};
