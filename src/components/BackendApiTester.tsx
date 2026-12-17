import {aiFetch} from '../aiFetch';
import React, { useState, useEffect } from 'react';
import {
  Send,
  Code,
  Terminal,
  Sparkles,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Check,
  Search,
  Layers,
  MessageSquareText,
  CopyCheck,
  Upload,
  Activity,
  Cpu,
  FolderHeart,
} from 'lucide-react';
import type { IndexedAsset } from '../services/picfinderEngine';
import {
  sampleDiverseAssetsForAlbums,
  selectRelevantContextAssets,
} from '../services/libraryStorage';

type ApiEndpointTab = 'analyze' | 'embed' | 'search' | 'rag' | 'duplicates' | 'smartalbums';

interface Props {
  theme?: 'light' | 'dark';
  assets?: IndexedAsset[];
  onSelectAssetId?: (id: string) => void;
}

interface HealthInfo {
  status: string;
  hasApiKey: boolean;
  models?: { vision: string; embedding: string };
  metrics?: { totalRequests: number; avgLatencyMs: number };
}

export const BackendApiTester: React.FC<Props> = ({
  theme = 'dark',
  assets = [],
}) => {
  const isLight = theme === 'light';

  const [activeTab, setActiveTab] = useState<ApiEndpointTab>('analyze');
  const [healthInfo, setHealthInfo] = useState<HealthInfo | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [statusCode, setStatusCode] = useState<number | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [responseJson, setResponseJson] = useState<any>(null);
  const [showSnippet, setShowSnippet] = useState<'json' | 'curl' | 'kotlin'>('json');
  const [copiedCode, setCopiedCode] = useState(false);

  // 1. /v1/analyze state
  const [analyzeSource, setAnalyzeSource] = useState<'canvas' | 'library' | 'upload'>('library');
  const [selectedLibraryId, setSelectedLibraryId] = useState<string>(assets[0]?.localIdentifier || '');
  const [uploadedBase64, setUploadedBase64] = useState<string>('');
  const [detailLevel, setDetailLevel] = useState<'fast' | 'deep'>('deep');
  const [language, setLanguage] = useState<'sv' | 'en'>('sv');
  const [includeAesthetics, setIncludeAesthetics] = useState(true);

  // 2. /v1/embed state
  const [embedLines, setEmbedLines] = useState(
    'En ljus golden retriever med en gul tulpan i munnen\nHund med blomma utomhus på stenplattor\nSvart Porsche sportbil på asfaltsväg'
  );
  const [embedTask, setEmbedTask] = useState<
    'RETRIEVAL_QUERY' | 'RETRIEVAL_DOCUMENT' | 'SEMANTIC_SIMILARITY' | 'CLASSIFICATION' | 'CLUSTERING'
  >('SEMANTIC_SIMILARITY');
  const [embedDim, setEmbedDim] = useState<768 | 1536 | 3072>(768);
  const [includeMatrix, setIncludeMatrix] = useState(true);
  const [includeEmbedImage, setIncludeEmbedImage] = useState(false);

  // 3. /v1/search/semantic state
  const [semanticQuery, setSemanticQuery] = useState('hund med gul blomma utomhus');
  const [expandQuery, setExpandQuery] = useState(true);

  // 4. /v1/ask-library/stream state
  const [ragQuestion, setRagQuestion] = useState('Vilka bilder visar djur och vad står det på bilens eller datorns text?');
  const [streamedAnswer, setStreamedAnswer] = useState('');
  const [ragCitations, setRagCitations] = useState<Array<{ id: string; title: string }>>([]);

  // 5. /v1/duplicates/compare state
  const duplicateCandidates = assets.filter((a) => Boolean(a.duplicateGroup));
  const defaultDupIds =
    duplicateCandidates.length >= 2
      ? duplicateCandidates.slice(0, 2).map((a) => a.localIdentifier)
      : assets.slice(0, 2).map((a) => a.localIdentifier);
  const [compareIds, setCompareIds] = useState<string[]>(defaultDupIds);

  useEffect(() => {
    if (!selectedLibraryId && assets.length > 0) {
      setSelectedLibraryId(assets[0].localIdentifier);
    }
    if (compareIds.length < 2 && assets.length >= 2) {
      const dups = assets.filter((a) => Boolean(a.duplicateGroup));
      setCompareIds(dups.length >= 2 ? dups.slice(0, 2).map((d) => d.localIdentifier) : assets.slice(0, 2).map((a) => a.localIdentifier));
    }
  }, [assets]);

  const fetchHealth = async () => {
    try {
      const res = await fetch('/v1/health');
      const data = await res.json();
      setHealthInfo(data);
    } catch {
      setHealthInfo(null);
    }
  };

  useEffect(() => {
    fetchHealth();
  }, []);

  const resetOutput = () => {
    setErrorMsg(null);
    setResponseJson(null);
    setStatusCode(null);
    setLatencyMs(null);
    setStreamedAnswer('');
    setRagCitations([]);
    setShowSnippet('json');
  };

  const makeSampleCanvasBase64 = (): string => {
    const canvas = document.createElement('canvas');
    canvas.width = 200;
    canvas.height = 200;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 200, 200);
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(1, '#312e81');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 200, 200);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(100, 90, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('PicFinder AI', 52, 165);
    }
    return canvas.toDataURL('image/jpeg', 0.85);
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setUploadedBase64((ev.target?.result as string) || '');
      setAnalyzeSource('upload');
    };
    reader.readAsDataURL(file);
  };

  // 1. Test /v1/analyze
  const handleRunAnalyze = async () => {
    setIsLoading(true);
    resetOutput();
    const start = performance.now();

    try {
      let imageBase64 = '';
      if (analyzeSource === 'canvas') {
        imageBase64 = makeSampleCanvasBase64();
      } else if (analyzeSource === 'upload') {
        if (!uploadedBase64) {
          setErrorMsg('Välj en bildfil först eller byt källa till Bibliotek/Testbild.');
          setIsLoading(false);
          return;
        }
        imageBase64 = uploadedBase64;
      } else {
        const asset = assets.find((a) => a.localIdentifier === selectedLibraryId) || assets[0];
        imageBase64 = asset ? asset.imageUrl : makeSampleCanvasBase64();
      }

      const res = await aiFetch('/v1/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          imageBase64,
          detailLevel,
          language,
          includeAesthetics,
        }),
      });

      setStatusCode(res.status);
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || `HTTP ${res.status}`);
      }
      setResponseJson(data);
      fetchHealth();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Ett nätverksfel uppstod');
    } finally {
      setLatencyMs(Math.round(performance.now() - start));
      setIsLoading(false);
    }
  };

  // 2. Test /v1/embed
  const handleRunEmbed = async () => {
    const texts = embedLines
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    if (texts.length === 0 && !includeEmbedImage) {
      setErrorMsg('Skriv minst en textrad att vektorisera.');
      return;
    }

    setIsLoading(true);
    resetOutput();
    const start = performance.now();

    try {
      const selectedAsset = assets.find((a) => a.localIdentifier === selectedLibraryId) || assets[0];
      const res = await aiFetch('/v1/embed', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          texts,
          taskType: embedTask,
          outputDimensionality: embedDim,
          includeSimilarityMatrix: includeMatrix,
          ...(includeEmbedImage && selectedAsset ? { imageBase64: selectedAsset.thumbnailUrl || selectedAsset.imageUrl } : {}),
        }),
      });

      setStatusCode(res.status);
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || `HTTP ${res.status}`);
        setResponseJson(data);
      } else if (Array.isArray(data.vectors)) {
        setResponseJson({
          ...data,
          _previewNote: `Visar de 5 första komponenterna av ${data.meta?.dimensions ?? embedDim} dimensioner per vektor.`,
          vectors: data.vectors.map((v: number[]) => v.slice(0, 5).map((n) => Number(n.toFixed(4)))),
        });
      } else {
        setResponseJson(data);
      }
      fetchHealth();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Ett nätverksfel uppstod');
    } finally {
      setLatencyMs(Math.round(performance.now() - start));
      setIsLoading(false);
    }
  };

  // 3. Test /v1/search/semantic
  const handleRunSemanticSearch = async () => {
    if (!semanticQuery.trim()) {
      setErrorMsg('Ange en sökfråga först.');
      return;
    }
    setIsLoading(true);
    resetOutput();
    const start = performance.now();

    try {
      const candidates = assets.map((a) => ({
        id: a.localIdentifier,
        title: a.title,
        searchDocument: a.searchDocument,
        ocrText: a.ocrText,
        tags: a.analysis?.tags || [],
        vector: a.embedding,
      }));

      const res = await aiFetch('/v1/search/semantic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: semanticQuery.trim(),
          expandQuery,
          topK: 6,
          candidates,
        }),
      });

      setStatusCode(res.status);
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || `HTTP ${res.status}`);
      }
      setResponseJson(data);
      fetchHealth();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Ett nätverksfel uppstod');
    } finally {
      setLatencyMs(Math.round(performance.now() - start));
      setIsLoading(false);
    }
  };

  // 4. Test /v1/ask-library/stream (SSE)
  const handleRunRagStream = async () => {
    if (!ragQuestion.trim()) {
      setErrorMsg('Skriv en fråga om ditt bibliotek först.');
      return;
    }
    setIsLoading(true);
    resetOutput();
    const start = performance.now();

    try {
      const selectedAssets = selectRelevantContextAssets(assets, ragQuestion.trim(), 120);
      const contextAssets = selectedAssets.map((a) => ({
        id: a.localIdentifier,
        title: a.title,
        creationDate: a.creationDate,
        personOrPet: a.personOrPet,
        albumCategory: a.albumCategory,
        description: a.descriptionText || a.analysis?.description,
        ocrText: a.ocrText,
      }));

      const res = await aiFetch('/v1/ask-library/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: ragQuestion.trim(),
          contextAssets,
        }),
      });

      setStatusCode(res.status);
      if (!res.ok) {
        const errData = await res.json();
        setErrorMsg(errData.message || `HTTP ${res.status}`);
        setResponseJson(errData);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error('Kunde inte läsa ström från servern');
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulatedText = '';
      let finalMeta: any = null;
      let finalCitations: Array<{ id: string; title: string }> = [];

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
            accumulatedText += payload.text;
            setStreamedAnswer(accumulatedText);
          } else if (payload.type === 'citations') {
            finalCitations = payload.citations || [];
            setRagCitations(finalCitations);
          } else if (payload.type === 'done') {
            finalMeta = payload;
          } else if (payload.type === 'error') {
            setErrorMsg(payload.message || 'Strömningsfel');
          }
        }
      }

      setResponseJson({
        model: finalMeta?.model || 'gpt-6.3-astra',
        answer: accumulatedText,
        citations: finalCitations,
        meta: finalMeta,
      });
      fetchHealth();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Ett nätverksfel uppstod');
    } finally {
      setLatencyMs(Math.round(performance.now() - start));
      setIsLoading(false);
    }
  };

  // 5. Test /v1/duplicates/compare
  const handleRunDuplicateCompare = async () => {
    const chosen = assets.filter((a) => compareIds.includes(a.localIdentifier)).slice(0, 4);
    if (chosen.length < 2) {
      setErrorMsg('Välj minst 2 bilder att jämföra.');
      return;
    }

    setIsLoading(true);
    resetOutput();
    const start = performance.now();

    try {
      const res = await aiFetch('/v1/duplicates/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          images: chosen.map((a) => ({
            id: a.localIdentifier,
            title: a.title,
            imageBase64: a.thumbnailUrl || a.imageUrl,
          })),
        }),
      });

      setStatusCode(res.status);
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || `HTTP ${res.status}`);
      }
      setResponseJson(data);
      fetchHealth();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Ett nätverksfel uppstod');
    } finally {
      setLatencyMs(Math.round(performance.now() - start));
      setIsLoading(false);
    }
  };

  // 6. Test /v1/insights/smart-albums
  const handleRunSmartAlbums = async () => {
    if (assets.length === 0) {
      setErrorMsg('Inga bilder i biblioteket att analysera.');
      return;
    }
    setIsLoading(true);
    resetOutput();
    const start = performance.now();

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
      setStatusCode(res.status);
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || `HTTP ${res.status}`);
      }
      setResponseJson(data);
      fetchHealth();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Ett nätverksfel uppstod');
    } finally {
      setLatencyMs(Math.round(performance.now() - start));
      setIsLoading(false);
    }
  };

  const getCodeSnippet = (lang: 'curl' | 'kotlin') => {
    if (lang === 'curl') {
      switch (activeTab) {
        case 'analyze':
          return `curl -X POST https://din-server.example/v1/analyze \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer <AI_ACCESS_CODE>" \\
  -d '{
    "imageBase64": "<base64-eller-url>",
    "detailLevel": "${detailLevel}",
    "language": "${language}",
    "includeAesthetics": ${includeAesthetics}
  }'`;
        case 'embed':
          return `curl -X POST https://din-server.example/v1/embed \\
  -H "Content-Type: application/json" \\
  -d '{
    "texts": ${JSON.stringify(embedLines.split('\n').map((s) => s.trim()).filter(Boolean))},
    "taskType": "${embedTask}",
    "outputDimensionality": ${embedDim},
    "includeSimilarityMatrix": ${includeMatrix}
  }'`;
        case 'search':
          return `curl -X POST https://din-server.example/v1/search/semantic \\
  -H "Content-Type: application/json" \\
  -d '{
    "query": "${semanticQuery}",
    "expandQuery": ${expandQuery},
    "topK": 6,
    "candidates": [...]
  }'`;
        case 'rag':
          return `curl -N -X POST https://din-server.example/v1/ask-library/stream \\
  -H "Content-Type: application/json" \\
  -d '{
    "question": "${ragQuestion}",
    "contextAssets": [...]
  }'`;
        case 'duplicates':
          return `curl -X POST https://din-server.example/v1/duplicates/compare \\
  -H "Content-Type: application/json" \\
  -d '{
    "images": [
      { "id": "${compareIds[0] || 'img-1'}", "imageBase64": "..." },
      { "id": "${compareIds[1] || 'img-2'}", "imageBase64": "..." }
    ]
  }'`;
        case 'smartalbums':
          return `curl -X POST https://din-server.example/v1/insights/smart-albums \\
  -H "Content-Type: application/json" \\
  -d '{
    "assets": [
      { "id": "...", "title": "...", "tags": [...], "colors": [...] }
    ]
  }'`;
      }
    }

    // Android Kotlin OkHttp + Coroutines snippet
    const endpointMap: Record<ApiEndpointTab, string> = {
      analyze: '/v1/analyze',
      embed: '/v1/embed',
      search: '/v1/search/semantic',
      rag: '/v1/ask-library/stream',
      duplicates: '/v1/duplicates/compare',
      smartalbums: '/v1/insights/smart-albums',
    };
    return `// Android Kotlin · OkHttp + Coroutines för ${endpointMap[activeTab]}
val mediaType = "application/json; charset=utf-8".toMediaType()
val request = Request.Builder()
    .url("\${AppConfig.API_BASE_URL}${endpointMap[activeTab]}")
    .addHeader("Authorization", "Bearer \${AppConfig.APP_TOKEN}")
    .post(payloadJson.toString().toRequestBody(mediaType))
    .build()

withContext(Dispatchers.IO) {
    okHttpClient.newCall(request).execute().use { response ->
        if (!response.isSuccessful) error("HTTP \${response.code}")
        JSONObject(response.body?.string() ?: "{}")
    }
}`;
  };

  const handleCopySnippet = () => {
    const content =
      showSnippet === 'json'
        ? JSON.stringify(responseJson || {}, null, 2)
        : getCodeSnippet(showSnippet);
    navigator.clipboard.writeText(content);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const cardClass = isLight
    ? 'liquid-glass-light text-slate-900'
    : 'liquid-glass-dark text-slate-100';

  const inputClass = isLight
    ? 'bg-white/75 border border-black/10 text-slate-900 placeholder-slate-400 focus:border-blue-500'
    : 'bg-slate-950/70 border border-white/15 text-slate-100 placeholder-slate-500 focus:border-sky-400';

  const tabs: Array<{ id: ApiEndpointTab; title: string; path: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'analyze', title: 'Vision & Thinking', path: '/v1/analyze', icon: Sparkles },
    { id: 'embed', title: 'Multimodal & Matris', path: '/v1/embed', icon: Layers },
    { id: 'search', title: 'Semantisk AI-sök', path: '/v1/search/semantic', icon: Search },
    { id: 'rag', title: 'Biblioteks-RAG (SSE)', path: '/v1/ask-library/stream', icon: MessageSquareText },
    { id: 'duplicates', title: 'Dublett-väljare', path: '/v1/duplicates/compare', icon: CopyCheck },
    { id: 'smartalbums', title: 'Smarta Album AI', path: '/v1/insights/smart-albums', icon: FolderHeart },
  ];

  const embedLabels = [
    ...embedLines.split('\n').map((s) => s.trim()).filter(Boolean).map((s) => s.slice(0, 22)),
    ...(includeEmbedImage ? ['[Bild]'] : []),
  ];

  return (
    <div className="max-w-6xl mx-auto w-full p-4 sm:p-6 space-y-5">
      {/* Liquid Glass Overview & Telemetry Header */}
      <div className={`rounded-3xl p-5 transition-all ${cardClass}`}>
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="p-[1.5px] rounded-xl ai-intelligence-gradient shadow-md">
                <div className="w-8 h-8 rounded-[10px] bg-slate-950/90 flex items-center justify-center text-sky-300">
                  <Terminal className="w-4 h-4" />
                </div>
              </div>
              <h2 className={`text-lg sm:text-xl font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                Avancerad OpenAI API-workbench
              </h2>
            </div>
            <p className={`text-xs sm:text-sm ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
              Direktintegration mot{' '}
              <code className={`font-mono font-semibold ${isLight ? 'text-blue-600' : 'text-sky-300'}`}>
                {healthInfo?.models?.vision || 'gpt-6.3-astra'}
              </code>{' '}
              &amp;{' '}
              <code className={`font-mono font-semibold ${isLight ? 'text-indigo-600' : 'text-purple-300'}`}>
                {healthInfo?.models?.embedding || 'text-embedding-3-large'}
              </code>{' '}
              med ThinkingLevel, SSE-strömning, RAG och vektoranalys.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-2xl border ${
              isLight ? 'bg-white/70 border-black/5 text-slate-700' : 'bg-white/5 border-white/10 text-slate-200'
            }`}>
              <Activity className="w-3.5 h-3.5 text-emerald-500" />
              <span className="font-mono tabular-nums">
                {healthInfo?.metrics?.totalRequests ?? 0} anrop
              </span>
              <span className="opacity-40">·</span>
              <span className="font-mono tabular-nums">
                {healthInfo?.metrics?.avgLatencyMs ?? 0} ms snitt
              </span>
            </div>

            <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-2xl border font-medium ${
              healthInfo?.hasApiKey
                ? isLight
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700'
                  : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                : isLight
                  ? 'bg-amber-500/10 border-amber-500/25 text-amber-800'
                  : 'bg-amber-500/15 border-amber-500/30 text-amber-300'
            }`}>
              <Cpu className="w-3.5 h-3.5" />
              <span>{healthInfo?.hasApiKey ? 'OpenAI API Aktiv' : 'API-nyckel saknas i Secrets'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Endpoint Selector Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                resetOutput();
              }}
              className={`text-left p-3 rounded-2xl transition-all active:scale-[0.98] border ${
                active
                  ? isLight
                    ? 'bg-white/95 border-blue-500/50 shadow-lg shadow-blue-500/10 ring-1 ring-blue-500/30'
                    : 'bg-white/15 border-sky-400/50 shadow-lg shadow-sky-500/15 ring-1 ring-sky-400/30'
                  : isLight
                    ? 'liquid-glass-light hover:bg-white/80 opacity-85 hover:opacity-100'
                    : 'liquid-glass-dark hover:bg-white/10 opacity-85 hover:opacity-100'
              }`}
            >
              <div className="flex items-center gap-2 mb-1">
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-500 dark:text-sky-300' : 'text-slate-400'}`} />
                <span className={`text-xs font-bold leading-tight ${
                  isLight ? 'text-slate-900' : 'text-white'
                }`}>
                  {tab.title}
                </span>
              </div>
              <div
                title={`POST ${tab.path}`}
                className={`text-[10.5px] font-mono truncate leading-snug ${isLight ? 'text-slate-500' : 'text-slate-400'}`}
              >
                POST {tab.path}
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Two-Column Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Request Builder (5 cols) */}
        <div className={`lg:col-span-5 rounded-3xl p-5 space-y-4 ${cardClass}`}>
          <div className="flex items-center justify-between">
            <h3 className={`text-sm font-bold flex items-center gap-2 ${isLight ? 'text-slate-900' : 'text-white'}`}>
              <Send className="w-4 h-4 text-blue-500" />
              <span>Konfigurera förfrågan</span>
            </h3>
            <span className={`text-[11px] font-mono ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
              JSON / REST
            </span>
          </div>

          {/* TAB 1: /v1/analyze */}
          {activeTab === 'analyze' && (
            <div className="space-y-3.5 text-xs">
              <div className="space-y-1.5">
                <label className={`block font-semibold ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                  Bildkälla
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'library', label: 'Bibliotek' },
                    { id: 'canvas', label: 'Testbild' },
                    { id: 'upload', label: 'Ladda upp' },
                  ].map((src) => (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => setAnalyzeSource(src.id as any)}
                      className={`py-1.5 px-2 rounded-xl font-semibold transition-all border ${
                        analyzeSource === src.id
                          ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                          : isLight
                            ? 'bg-white/60 border-black/5 text-slate-700 hover:bg-white'
                            : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {src.label}
                    </button>
                  ))}
                </div>
              </div>

              {analyzeSource === 'library' && assets.length > 0 && (
                <div>
                  <label htmlFor="analyze-library-select" className={`block font-semibold mb-1 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                    Välj foto från biblioteket
                  </label>
                  <select
                    id="analyze-library-select"
                    value={selectedLibraryId}
                    onChange={(e) => setSelectedLibraryId(e.target.value)}
                    className={`w-full p-2.5 rounded-xl outline-none font-medium ${inputClass}`}
                  >
                    {assets.map((a) => (
                      <option key={a.localIdentifier} value={a.localIdentifier}>
                        {a.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {analyzeSource === 'upload' && (
                <label className={`flex items-center justify-center gap-2 p-3 rounded-xl border border-dashed cursor-pointer transition-colors ${
                  isLight ? 'border-blue-400/50 bg-blue-50/40 text-blue-700' : 'border-sky-400/40 bg-sky-500/10 text-sky-300'
                }`}>
                  <Upload className="w-4 h-4" />
                  <span className="font-semibold">{uploadedBase64 ? 'Bild vald (klicka för att byta)' : 'Välj bildfil från enheten'}</span>
                  <input type="file" accept="image/*" onChange={handleUploadFile} className="hidden" />
                </label>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="detail-level-select" className={`block font-semibold mb-1 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                    ThinkingLevel
                  </label>
                  <select
                    id="detail-level-select"
                    value={detailLevel}
                    onChange={(e) => setDetailLevel(e.target.value as 'fast' | 'deep')}
                    className={`w-full p-2 rounded-xl outline-none ${inputClass}`}
                  >
                    <option value="fast">Snabb (MEDIUM)</option>
                    <option value="deep">Djupanalys (HIGH)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="language-select" className={`block font-semibold mb-1 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                    Språk
                  </label>
                  <select
                    id="language-select"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as 'sv' | 'en')}
                    className={`w-full p-2 rounded-xl outline-none ${inputClass}`}
                  >
                    <option value="sv">Svenska (sv)</option>
                    <option value="en">Engelska (en)</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={includeAesthetics}
                  onChange={(e) => setIncludeAesthetics(e.target.checked)}
                  className="rounded border-slate-400 text-blue-600 focus:ring-blue-500"
                />
                <span className={`font-medium ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                  Inkludera estetik, ljus, färgpalett &amp; albumförslag
                </span>
              </label>

              <button
                type="button"
                onClick={handleRunAnalyze}
                disabled={isLoading}
                className="w-full py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white rounded-xl font-semibold transition-all flex items-center justify-center gap-2 shadow-lg shadow-blue-600/25"
              >
                {isLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>{isLoading ? 'Analyserar med GPT-6.3 Astra...' : 'Kör /v1/analyze'}</span>
              </button>
            </div>
          )}

          {/* TAB 2: /v1/embed */}
          {activeTab === 'embed' && (
            <div className="space-y-3 text-xs">
              <div>
                <label htmlFor="embed-texts-area" className={`block font-semibold mb-1 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                  Texter att vektorisera (en per rad)
                </label>
                <textarea
                  id="embed-texts-area"
                  value={embedLines}
                  onChange={(e) => setEmbedLines(e.target.value)}
                  rows={4}
                  className={`w-full p-2.5 rounded-xl font-mono text-xs outline-none ${inputClass}`}
                  placeholder="Skriv en eller flera rader..."
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="embed-task-select" className={`block font-semibold mb-1 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                    Task Type
                  </label>
                  <select
                    id="embed-task-select"
                    value={embedTask}
                    onChange={(e) => setEmbedTask(e.target.value as any)}
                    className={`w-full p-2 rounded-xl outline-none ${inputClass}`}
                  >
                    <option value="SEMANTIC_SIMILARITY">SEMANTIC_SIMILARITY</option>
                    <option value="RETRIEVAL_QUERY">RETRIEVAL_QUERY</option>
                    <option value="RETRIEVAL_DOCUMENT">RETRIEVAL_DOCUMENT</option>
                    <option value="CLASSIFICATION">CLASSIFICATION</option>
                    <option value="CLUSTERING">CLUSTERING</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="embed-dim-select" className={`block font-semibold mb-1 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                    Dimensioner
                  </label>
                  <select
                    id="embed-dim-select"
                    value={embedDim}
                    onChange={(e) => setEmbedDim(Number(e.target.value) as 768 | 1536 | 3072)}
                    className={`w-full p-2 rounded-xl outline-none ${inputClass}`}
                  >
                    <option value={768}>768 dim (Snabb)</option>
                    <option value={1536}>1536 dim (Balanserad)</option>
                    <option value={3072}>3072 dim (Max precision)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeMatrix}
                    onChange={(e) => setIncludeMatrix(e.target.checked)}
                    className="rounded text-blue-600"
                  />
                  <span className={isLight ? 'text-slate-700' : 'text-slate-200'}>
                    Beräkna cosinuslikhetsmatris (NxN)
                  </span>
                </label>

                {assets.length > 0 && (
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeEmbedImage}
                      onChange={(e) => setIncludeEmbedImage(e.target.checked)}
                      className="rounded text-blue-600"
                    />
                    <span className={isLight ? 'text-slate-700' : 'text-slate-200'}>
                      Inkludera multimodal bildembedding ({assets[0]?.title.slice(0, 22)}…)
                    </span>
                  </label>
                )}
              </div>

              <button
                type="button"
                onClick={handleRunEmbed}
                disabled={isLoading}
                className="w-full py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white rounded-xl font-semibold transition-all flex items-center justify-center gap-2 shadow-lg shadow-blue-600/25"
              >
                {isLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4" />}
                <span>{isLoading ? 'Skapar vektorer...' : 'Kör /v1/embed'}</span>
              </button>
            </div>
          )}

          {/* TAB 3: /v1/search/semantic */}
          {activeTab === 'search' && (
            <div className="space-y-3 text-xs">
              <div>
                <label htmlFor="semantic-query-input" className={`block font-semibold mb-1 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                  Naturlig sökfråga
                </label>
                <input
                  id="semantic-query-input"
                  type="text"
                  value={semanticQuery}
                  onChange={(e) => setSemanticQuery(e.target.value)}
                  className={`w-full p-2.5 rounded-xl outline-none ${inputClass}`}
                  placeholder="t.ex. hund vid vattnet på sommaren"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={expandQuery}
                  onChange={(e) => setExpandQuery(e.target.checked)}
                  className="rounded text-blue-600"
                />
                <span className={isLight ? 'text-slate-700' : 'text-slate-200'}>
                  Aktivera AI-frågeexpansion (synonymer &amp; intention)
                </span>
              </label>

              <p className={`text-[11px] leading-relaxed ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                Söker över alla {assets.length} foton i biblioteket via OpenAI-expansion + vektorlikhet och BM25-liknande lexikal rankning.
              </p>

              <button
                type="button"
                onClick={handleRunSemanticSearch}
                disabled={isLoading}
                className="w-full py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white rounded-xl font-semibold transition-all flex items-center justify-center gap-2 shadow-lg shadow-blue-600/25"
              >
                {isLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                <span>{isLoading ? 'Söker semantiskt...' : 'Kör /v1/search/semantic'}</span>
              </button>
            </div>
          )}

          {/* TAB 4: /v1/ask-library/stream */}
          {activeTab === 'rag' && (
            <div className="space-y-3 text-xs">
              <div>
                <label htmlFor="rag-question-input" className={`block font-semibold mb-1 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                  Ställ en fråga till ditt bildbibliotek (SSE-strömning)
                </label>
                <textarea
                  id="rag-question-input"
                  value={ragQuestion}
                  onChange={(e) => setRagQuestion(e.target.value)}
                  rows={3}
                  className={`w-full p-2.5 rounded-xl outline-none ${inputClass}`}
                  placeholder="Fråga något om innehåll, kvitton, datum eller personer..."
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  'Vilken färg har sportbilen och vad står på registreringsskylten?',
                  'Vilka bilder visar djur?',
                  'Vad för kod visas på laptopskärmen?',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRagQuestion(preset)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                      isLight
                        ? 'bg-white/70 border-black/10 text-slate-700 hover:bg-white'
                        : 'bg-white/10 border-white/10 text-slate-200 hover:bg-white/15'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleRunRagStream}
                disabled={isLoading}
                className="w-full py-2.5 bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 hover:opacity-95 disabled:opacity-50 text-white rounded-xl font-semibold transition-all flex items-center justify-center gap-2 shadow-lg shadow-purple-600/25"
              >
                {isLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <MessageSquareText className="w-4 h-4" />}
                <span>{isLoading ? 'Strömmar svar (SSE)...' : 'Strömma svar från /v1/ask-library/stream'}</span>
              </button>
            </div>
          )}

          {/* TAB 5: /v1/duplicates/compare */}
          {activeTab === 'duplicates' && (
            <div className="space-y-3 text-xs">
              <div className={`font-semibold ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                Välj 2–4 bilder att jämföra med OpenAI Vision:
              </div>
              <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                {assets.map((a) => {
                  const checked = compareIds.includes(a.localIdentifier);
                  return (
                    <label
                      key={a.localIdentifier}
                      className={`flex items-center gap-2.5 p-2 rounded-xl border cursor-pointer transition-colors ${
                        checked
                          ? isLight
                            ? 'bg-blue-50/80 border-blue-400/50'
                            : 'bg-sky-500/15 border-sky-400/40'
                          : isLight
                            ? 'bg-white/50 border-black/5'
                            : 'bg-white/5 border-white/10'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          if (checked) {
                            setCompareIds(compareIds.filter((id) => id !== a.localIdentifier));
                          } else if (compareIds.length < 4) {
                            setCompareIds([...compareIds, a.localIdentifier]);
                          }
                        }}
                        className="rounded text-blue-600"
                      />
                      <img src={a.imageUrl} alt={a.title} className="w-8 h-8 rounded-lg object-cover shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className={`font-semibold truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>
                          {a.title}
                        </div>
                        {a.duplicateGroup && (
                          <div className="text-[10px] text-amber-500 font-medium">Dublettgrupp: {a.duplicateGroup}</div>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleRunDuplicateCompare}
                disabled={isLoading || compareIds.length < 2}
                className="w-full py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white rounded-xl font-semibold transition-all flex items-center justify-center gap-2 shadow-lg shadow-blue-600/25"
              >
                {isLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CopyCheck className="w-4 h-4" />}
                <span>{isLoading ? 'Jämför skärpa & komposition...' : 'Jämför via /v1/duplicates/compare'}</span>
              </button>
            </div>
          )}

          {/* TAB 6: /v1/insights/smart-albums */}
          {activeTab === 'smartalbums' && (
            <div className="space-y-3 text-xs">
              <div className={`font-semibold ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                Automatisk AI-kurering av bildsamlingar
              </div>
              <p className={`text-[11px] leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                Skickar metadata, färger och taggar för alla {assets.length} bilder i biblioteket till GPT-6.3 Astra för att automatiskt gruppera 3 temabaserade smarta album med motiveringar.
              </p>
              <button
                type="button"
                onClick={handleRunSmartAlbums}
                disabled={isLoading || assets.length === 0}
                className="w-full py-2.5 bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-600 hover:opacity-95 disabled:opacity-50 text-white rounded-xl font-semibold transition-all flex items-center justify-center gap-2 shadow-lg shadow-blue-600/25"
              >
                {isLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <FolderHeart className="w-4 h-4" />}
                <span>{isLoading ? 'Kurerar album med GPT-6.3 Astra...' : 'Skapa Smarta Album via API'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Right: Response & Live Visualizations (7 cols) */}
        <div className={`lg:col-span-7 rounded-3xl p-5 flex flex-col space-y-3 ${cardClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Code className="w-4 h-4 text-emerald-500" />
              <h3 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                Serversvar &amp; Kodexempel
              </h3>
            </div>

            <div className="flex items-center gap-2">
              {statusCode !== null && (
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold border ${
                    statusCode >= 200 && statusCode < 300
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30'
                      : 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30'
                  }`}
                >
                  HTTP {statusCode}
                </span>
              )}
              {responseJson?.meta?.cached && (
                <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  Cacheträff
                </span>
              )}
              {latencyMs !== null && (
                <span className={`text-[11px] font-mono tabular-nums ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  {latencyMs} ms
                </span>
              )}

              <div className={`flex items-center p-0.5 rounded-xl border text-[11px] font-semibold ${
                isLight ? 'bg-white/70 border-black/10' : 'bg-white/5 border-white/10'
              }`}>
                {(['json', 'curl', 'kotlin'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setShowSnippet(mode)}
                    className={`px-2 py-0.5 rounded-lg uppercase transition-colors ${
                      showSnippet === mode
                        ? 'bg-blue-600 text-white'
                        : isLight
                          ? 'text-slate-600 hover:text-slate-900'
                          : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleCopySnippet}
                aria-label="Kopiera kod eller svar"
                className={`p-1.5 rounded-xl border transition-colors ${
                  isLight ? 'bg-white/70 border-black/10 text-slate-600 hover:text-slate-900' : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {/* Live Streamed SSE Output Card (for RAG tab) */}
          {showSnippet === 'json' && activeTab === 'rag' && (streamedAnswer || isLoading) && (
            <div className="p-[1.5px] rounded-2xl ai-intelligence-gradient">
              <div className={`rounded-[14px] p-4 space-y-2.5 ${
                isLight ? 'bg-white/95 text-slate-800' : 'bg-slate-950/90 text-slate-100'
              }`}>
                <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-500 dark:text-sky-300">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Strömmande OpenAI-svar (SSE)</span>
                </div>
                <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap">
                  {streamedAnswer || 'Ansluter till ström…'}
                </p>
                {ragCitations.length > 0 && (
                  <div className="pt-2 border-t border-black/5 dark:border-white/10 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-semibold text-slate-500">Källor:</span>
                    {ragCitations.map((c) => (
                      <span
                        key={c.id}
                        className={`px-2 py-0.5 rounded-full font-medium ${
                          isLight ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-sky-500/15 text-sky-300 border border-sky-400/25'
                        }`}
                      >
                        {c.title}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Cosine Similarity Matrix Visualization (for Embed tab) */}
          {showSnippet === 'json' && activeTab === 'embed' && responseJson?.similarityMatrix && (
            <div className={`rounded-2xl p-3.5 border space-y-2 ${
              isLight ? 'bg-white/75 border-black/10' : 'bg-slate-950/65 border-white/10'
            }`}>
              <div className="text-xs font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                <span>Cosinuslikhetsmatris (1.00 = identisk)</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] font-mono border-collapse">
                  <thead>
                    <tr>
                      <th className="p-1.5 text-left opacity-60">#</th>
                      {embedLabels.map((lbl, idx) => (
                        <th key={idx} className="p-1.5 text-center truncate max-w-[110px]" title={lbl}>
                          T{idx + 1}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(responseJson.similarityMatrix as number[][]).map((row, rIdx) => (
                      <tr key={rIdx} className="border-t border-black/5 dark:border-white/10">
                        <td className="p-1.5 font-semibold truncate max-w-[140px]" title={embedLabels[rIdx]}>
                          T{rIdx + 1}: {embedLabels[rIdx]}
                        </td>
                        {row.map((val, cIdx) => (
                          <td key={cIdx} className="p-1.5 text-center tabular-nums">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md font-bold ${
                                val >= 0.85
                                  ? 'bg-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                                  : val >= 0.6
                                    ? 'bg-blue-500/20 text-blue-700 dark:text-sky-300'
                                    : 'opacity-70'
                              }`}
                            >
                              {val.toFixed(2)}
                            </span>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Main Code / JSON Inspector */}
          <div
            className={`flex-1 min-h-[290px] max-h-[430px] rounded-2xl p-3.5 font-mono text-[11px] overflow-auto border ${
              isLight
                ? 'bg-slate-950 text-slate-100 border-slate-800 shadow-inner'
                : 'bg-black/60 text-slate-100 border-white/10 shadow-inner'
            }`}
          >
            {showSnippet !== 'json' ? (
              <pre className="text-sky-300 whitespace-pre-wrap leading-relaxed">
                {getCodeSnippet(showSnippet)}
              </pre>
            ) : isLoading ? (
              <div className="h-full min-h-[240px] flex items-center justify-center text-slate-300 gap-2">
                <span className="w-4 h-4 border-2 border-sky-400 border-t-transparent rounded-full animate-spin" />
                <span>{activeTab === 'rag' ? 'Tar emot SSE-strömpaket i realtid…' : 'Anropar OpenAI API…'}</span>
              </div>
            ) : errorMsg ? (
              <div className="text-rose-300 p-2 space-y-2">
                <div className="font-bold flex items-center gap-1.5 text-rose-400">
                  <AlertTriangle className="w-4 h-4" />
                  <span>API-fel ({statusCode ?? 'Nätverk'})</span>
                </div>
                <div className="text-xs leading-relaxed">{errorMsg}</div>
                {responseJson && (
                  <pre className="text-[11px] text-rose-200/80 pt-2 border-t border-rose-500/20 whitespace-pre-wrap">
                    {JSON.stringify(responseJson, null, 2)}
                  </pre>
                )}
              </div>
            ) : responseJson ? (
              <pre className="text-emerald-300/95 whitespace-pre-wrap leading-relaxed">
                {JSON.stringify(responseJson, null, 2)}
              </pre>
            ) : (
              <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-slate-400 text-center p-4 space-y-1.5">
                <Sparkles className="w-6 h-6 text-sky-400/80 mb-1" />
                <span className="font-sans text-xs font-medium text-slate-300">
                  Redo att testa avancerade OpenAI API-slutpunkter
                </span>
                <span className="font-sans text-[11px] text-slate-400">
                  Klicka på kör-knappen till vänster eller växla till cURL / Kotlin för Android-kod.
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
