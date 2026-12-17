import React, { useState, useMemo } from 'react';
import {
  Database,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Search,
  Eye,
  Sparkles,
  Download,
  RefreshCw,
  FileText,
  ShieldCheck,
  Palette,
  HardDrive,
  Upload,
  FolderOpen,
  Cpu,
} from 'lucide-react';
import {
  DEFAULT_PHOTO_LIBRARIES,
  IndexedAsset,
  PhotoLibrarySpace,
  computeLibraryBreakdown,
  computeLibraryInsights,
} from '../services/picfinderEngine';
import {
  formatBytesSv,
  serializeLibraryBackup,
  StorageEstimateInfo,
} from '../services/libraryStorage';
import { PhotoDetailModal } from './PhotoDetailModal';

interface Props {
  assets: IndexedAsset[];
  libraries?: PhotoLibrarySpace[];
  vectorDimension?: 768 | 1536 | 3072;
  theme?: 'light' | 'dark';
  storageInfo?: StorageEstimateInfo | null;
  onReindex: () => void;
  onRescanAll?: () => void;
  onRescanAsset?: (id: string) => Promise<void> | void;
  onRevectorizeAll?: (dim: 768 | 1536 | 3072) => Promise<void> | void;
  onChangeVectorDimension?: (dim: 768 | 1536 | 3072) => void;
  onImportBackup?: (rawJson: string) => Promise<{ importedCount: number; error?: string }>;
  onVisualSearch?: (imageBase64OrUrl: string, sourceLabel?: string, excludeId?: string) => void;
  onQuickSearch?: (query: string) => void;
}

export const DatabaseInspector: React.FC<Props> = ({
  assets,
  libraries = DEFAULT_PHOTO_LIBRARIES,
  vectorDimension = 1536,
  theme = 'dark',
  storageInfo,
  onReindex,
  onRescanAll,
  onRescanAsset,
  onRevectorizeAll,
  onChangeVectorDimension,
  onImportBackup,
  onVisualSearch,
  onQuickSearch,
}) => {
  const isLight = theme === 'light';
  const [filter, setFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'indexed' | 'ocr' | 'uploads'>('all');
  const [visibleRows, setVisibleRows] = useState<number>(80);
  const [selectedAsset, setSelectedAsset] = useState<IndexedAsset | null>(null);
  const [rescanningId, setRescanningId] = useState<string | null>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const insights = useMemo(() => computeLibraryInsights(assets), [assets]);
  const libraryStats = useMemo(
    () => computeLibraryBreakdown(assets, libraries),
    [assets, libraries]
  );

  const activeVectorDim = useMemo(() => {
    const sample = assets.find((a) => a.embedding && a.embedding.length > 0);
    return sample?.embedding?.length || vectorDimension;
  }, [assets, vectorDimension]);

  const filteredAssets = useMemo(() => {
    return assets.filter((a) => {
      if (statusFilter === 'indexed' && a.status !== 'indexed') return false;
      if (statusFilter === 'ocr' && !(a.ocrText || '').trim()) return false;
      if (statusFilter === 'uploads' && !a.isUserUpload) return false;

      if (!filter.trim()) return true;
      const f = filter.trim().toLowerCase();
      return (
        a.localIdentifier.toLowerCase().includes(f) ||
        a.title.toLowerCase().includes(f) ||
        (a.descriptionText || '').toLowerCase().includes(f) ||
        (a.ocrText || '').toLowerCase().includes(f) ||
        (a.analysis?.tags || []).some((t) => t.toLowerCase().includes(f)) ||
        (a.analysis?.dominantColors || []).some((c) => c.toLowerCase().includes(f))
      );
    });
  }, [assets, filter, statusFilter]);

  const handleExportJson = () => {
    const exportRows = assets.map((a) => ({
      id: a.localIdentifier,
      libraryId: a.libraryId || 'default',
      title: a.title,
      status: a.status,
      mediaType: a.mediaType,
      albumCategory: a.albumCategory,
      creationDate: a.creationDate,
      description: a.descriptionText,
      ocrText: a.ocrText,
      tags: a.analysis?.tags || [],
      dominantColors: a.analysis?.dominantColors || [],
      confidence: a.analysis?.confidence?.overall,
      vectorDimensions: a.embedding?.length || 0,
    }));
    const blob = new Blob([JSON.stringify(exportRows, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `picfinder-index-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportFullBackup = () => {
    const payload = serializeLibraryBackup(assets, libraries);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `picfinder-backup-${new Date().toISOString().slice(0, 10)}.picfinder.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleBackupFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportBackup) return;
    try {
      const text = await file.text();
      const res = await onImportBackup(text);
      if (res.error) {
        setImportStatus(`Fel: ${res.error}`);
      } else {
        setImportStatus(`Importerade ${res.importedCount} bilder från ${file.name}.`);
      }
    } catch {
      setImportStatus('Kunde inte läsa backup-filen.');
    }
  };

  const handleRowRescan = async (id: string) => {
    if (!onRescanAsset || rescanningId) return;
    setRescanningId(id);
    try {
      await onRescanAsset(id);
    } finally {
      setRescanningId(null);
    }
  };

  const cardClass = isLight ? 'liquid-glass-light text-slate-900' : 'liquid-glass-dark text-slate-100';

  return (
    <div className="max-w-6xl mx-auto w-full p-4 sm:p-6 space-y-5">
      {/* Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className={`rounded-3xl p-4 transition-all ${cardClass}`}>
          <div className={`text-xs font-semibold ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
            Totalt i GRDB-tabell
          </div>
          <div className={`text-2xl font-bold mt-1 tabular-nums ${isLight ? 'text-slate-900' : 'text-white'}`}>
            {insights.total}
          </div>
          <div className={`text-[11px] mt-0.5 font-mono flex items-center gap-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
            <HardDrive className="w-3 h-3 shrink-0" />
            <span>
              {storageInfo
                ? `${storageInfo.backend} · ${formatBytesSv(storageInfo.libraryPayloadBytes)}${storageInfo.quotaBytes ? ` / ${formatBytesSv(storageInfo.quotaBytes)}` : ''}`
                : `indexed_asset · ${insights.userUploadCount} egna`}
            </span>
          </div>
        </div>

        <div className={`rounded-3xl p-4 transition-all ${cardClass}`}>
          <div className="text-xs font-semibold flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Vektoriserade & Sökbara</span>
          </div>
          <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
            {insights.withVectors}/{insights.total}
          </div>
          <div className={`text-[11px] mt-0.5 tabular-nums ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
            {insights.pending > 0 ? `${insights.pending} i kö` : '100% vDSP + FTS5'}
          </div>
        </div>

        <div className={`rounded-3xl p-4 transition-all ${cardClass}`}>
          <div className="text-xs font-semibold flex items-center gap-1.5 text-indigo-600 dark:text-sky-400">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>AI-tillförlitlighet (Snitt)</span>
          </div>
          <div className={`text-2xl font-bold mt-1 tabular-nums ${isLight ? 'text-indigo-700' : 'text-sky-300'}`}>
            {Math.round(insights.avgConfidence * 100)}%
          </div>
          <div className={`text-[11px] mt-0.5 tabular-nums ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
            {insights.withOcr} bilder med OCR-text
          </div>
        </div>

        <div className={`rounded-3xl p-4 transition-all ${cardClass}`}>
          <div className="text-xs font-semibold flex items-center gap-1.5 text-purple-600 dark:text-purple-400">
            <Database className="w-3.5 h-3.5" />
            <span>Vektor- &amp; Synsmotor</span>
          </div>
          <div className={`text-sm font-bold font-mono mt-1.5 truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>
            text-embedding-3-large
          </div>
          <div className={`text-[11px] mt-1 font-mono tabular-nums ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
            {activeVectorDim}D aktiv · gpt-6.3-astra
          </div>
        </div>
      </div>

      {/* Multi-Library Capacity, Vector Precision & Backup Management */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Per-Library Breakdown & Storage Quota */}
        <div className={`lg:col-span-7 rounded-3xl p-4 space-y-3 ${cardClass}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <FolderOpen className="w-4 h-4 text-blue-500" />
              <span>Bibliotek &amp; Lagringskapacitet (IndexedDB v2)</span>
            </div>
            {storageInfo?.quotaBytes ? (
              <span className="text-[11px] font-mono tabular-nums opacity-80">
                {formatBytesSv(storageInfo.usedBytes ?? storageInfo.libraryPayloadBytes)} / {formatBytesSv(storageInfo.quotaBytes)}
              </span>
            ) : null}
          </div>

          {storageInfo?.quotaBytes ? (
            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-blue-600 transition-all"
                style={{
                  width: `${Math.min(
                    100,
                    Math.max(1, Math.round(((storageInfo.usedBytes ?? storageInfo.libraryPayloadBytes) / storageInfo.quotaBytes) * 100))
                  )}%`,
                }}
              />
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            {libraryStats.map((stat) => (
              <div
                key={stat.library.id}
                className={`rounded-2xl p-3 border text-xs flex items-center justify-between gap-2 ${
                  isLight ? 'bg-white/70 border-black/5' : 'bg-white/[0.03] border-white/10'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-semibold truncate">{stat.library.name}</div>
                  <div className={`text-[11px] tabular-nums ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    {stat.indexed}/{stat.total} indexerade · {stat.withOcr} OCR
                  </div>
                </div>
                <span className="text-sm font-bold tabular-nums text-blue-600 dark:text-blue-400 shrink-0">
                  {stat.total}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Vector Precision Selector & Full Backup Restore */}
        <div className={`lg:col-span-5 rounded-3xl p-4 space-y-3 ${cardClass}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Cpu className="w-4 h-4 text-purple-500" />
              <span>AI-vektorprecision &amp; Backup</span>
            </div>
            <span className="text-[11px] font-mono tabular-nums opacity-75">
              Vald: {vectorDimension}D
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {([768, 1536, 3072] as const).map((dim) => (
              <button
                key={dim}
                type="button"
                onClick={() => onChangeVectorDimension?.(dim)}
                className={`py-2 px-2 rounded-xl border text-xs font-semibold tabular-nums transition-colors ${
                  vectorDimension === dim
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : isLight
                    ? 'bg-white/80 border-black/10 text-slate-700 hover:bg-white'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                }`}
              >
                {dim}D {dim === 768 ? 'Snabb' : dim === 1536 ? 'Pro' : 'Max'}
              </button>
            ))}
          </div>

          {onRevectorizeAll && (
            <button
              type="button"
              onClick={() => void onRevectorizeAll(vectorDimension)}
              className="w-full py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Vektorisera om hela biblioteket i {vectorDimension}D</span>
            </button>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleExportFullBackup}
              className={`flex-1 py-2 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                isLight
                  ? 'bg-white/80 hover:bg-white border-black/10 text-slate-700'
                  : 'bg-white/10 hover:bg-white/15 border-white/10 text-slate-200'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Full backup (.picfinder.json)</span>
            </button>

            {onImportBackup && (
              <label
                className={`flex-1 py-2 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  isLight
                    ? 'bg-white/80 hover:bg-white border-black/10 text-slate-700'
                    : 'bg-white/10 hover:bg-white/15 border-white/10 text-slate-200'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Återställ backup</span>
                <input
                  type="file"
                  accept=".json,.picfinder.json,application/json"
                  onChange={handleBackupFileChange}
                  className="hidden"
                />
              </label>
            )}
          </div>

          {importStatus && (
            <div className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
              {importStatus}
            </div>
          )}
        </div>
      </div>

      {/* Dominant Color & Category Insights Strip */}
      {(insights.topColors.length > 0 || insights.topCategories.length > 0) && (
        <div className={`rounded-3xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${cardClass}`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`font-semibold flex items-center gap-1.5 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
              <Palette className="w-3.5 h-3.5 text-indigo-500" />
              <span>Vanligaste färger:</span>
            </span>
            {insights.topColors.map((c) => (
              <button
                key={c.color}
                type="button"
                onClick={() => setFilter(c.color)}
                className={`px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors tabular-nums ${
                  isLight
                    ? 'bg-white/75 border-black/10 text-slate-700 hover:bg-blue-50 hover:text-blue-700'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                }`}
              >
                {c.color} ({c.count})
              </button>
            ))}
          </div>

          <div className={`text-[11px] font-medium tabular-nums ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
            {insights.topCategories.map((c) => `${c.category}: ${c.count}`).join(' · ')}
          </div>
        </div>
      )}

      {/* Main Database Table Card */}
      <div className={`rounded-3xl overflow-hidden ${cardClass}`}>
        <div className={`p-4 border-b flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 ${
          isLight ? 'border-black/5 bg-white/40' : 'border-white/10 bg-white/[0.03]'
        }`}>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
            <div className="relative flex-1 max-w-md">
              <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${isLight ? 'text-slate-400' : 'text-slate-500'}`} />
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Sök ID, titel, färg, OCR eller tagg..."
                className={`w-full pl-9 pr-3 py-1.5 rounded-xl text-xs outline-none transition-colors ${
                  isLight
                    ? 'bg-white/80 border border-black/10 text-slate-900 placeholder-slate-400 focus:border-blue-500'
                    : 'bg-slate-950/70 border border-white/15 text-slate-100 placeholder-slate-500 focus:border-sky-400'
                }`}
              />
            </div>

            <div className={`inline-flex items-center p-0.5 rounded-xl border text-[11px] font-semibold shrink-0 ${
              isLight ? 'bg-white/70 border-black/10' : 'bg-white/5 border-white/10'
            }`}>
              {[
                { id: 'all', label: `Alla (${assets.length})` },
                { id: 'indexed', label: `Indexerade (${insights.indexed})` },
                { id: 'ocr', label: `Har OCR (${insights.withOcr})` },
                { id: 'uploads', label: `Egna (${insights.userUploadCount})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id as any)}
                  className={`px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap tabular-nums ${
                    statusFilter === tab.id
                      ? 'bg-blue-600 text-white shadow-xs'
                      : isLight
                        ? 'text-slate-600 hover:text-slate-900'
                        : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportJson}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-xl font-semibold border transition-colors whitespace-nowrap ${
                isLight
                  ? 'bg-white/80 hover:bg-white border-black/10 text-slate-700'
                  : 'bg-white/10 hover:bg-white/15 border-white/10 text-slate-200'
              }`}
              title="Exportera hela sökindexet som JSON"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportera JSON</span>
            </button>

            {onRescanAll && (
              <button
                type="button"
                onClick={onRescanAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white text-xs rounded-xl font-semibold transition-all shadow-md whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Skanna om alla med AI</span>
              </button>
            )}

            <button
              type="button"
              onClick={onReindex}
              className={`px-3 py-1.5 text-xs rounded-xl font-semibold border transition-colors whitespace-nowrap ${
                isLight
                  ? 'bg-white/80 hover:bg-white border-black/10 text-slate-700'
                  : 'bg-white/10 hover:bg-white/15 border-white/10 text-slate-200'
              }`}
            >
              Kör om indexering
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className={`text-[11px] uppercase tracking-wider border-b font-mono ${
              isLight
                ? 'bg-white/60 text-slate-500 border-black/5'
                : 'bg-slate-950/60 text-slate-400 border-white/10'
            }`}>
              <tr>
                <th className="px-4 py-3">Bild</th>
                <th className="px-4 py-3">Identifierare &amp; Titel</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Säkerhet</th>
                <th className="px-4 py-3">AI Sammanfattning</th>
                <th className="px-4 py-3">Vektor</th>
                <th className="px-4 py-3 text-right">Åtgärd</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isLight ? 'divide-black/5' : 'divide-white/10'}`}>
              {filteredAssets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center">
                    <div className={`text-sm font-semibold ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                      Inga poster matchar filtret
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFilter('');
                        setStatusFilter('all');
                      }}
                      className="mt-2 text-xs font-semibold text-blue-500 hover:underline"
                    >
                      Rensa filter
                    </button>
                  </td>
                </tr>
              ) : (
                filteredAssets.slice(0, visibleRows).map((asset) => {
                  const confPct =
                    typeof asset.analysis?.confidence?.overall === 'number'
                      ? Math.round(asset.analysis.confidence.overall * 100)
                      : null;
                  return (
                    <tr
                      key={asset.localIdentifier}
                      className={`transition-colors ${
                        isLight ? 'hover:bg-white/60' : 'hover:bg-white/[0.04]'
                      }`}
                    >
                      <td className="px-4 py-2.5">
                        <img
                          src={asset.imageUrl}
                          alt={asset.title}
                          referrerPolicy="no-referrer"
                          className={`w-10 h-10 object-cover rounded-xl shrink-0 border ${
                            isLight ? 'bg-slate-100 border-black/10' : 'bg-slate-800 border-white/10'
                          }`}
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <div className={`font-semibold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                          {asset.title}
                        </div>
                        <div className={`text-[10px] font-mono truncate max-w-[160px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                          {asset.localIdentifier}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        {asset.status === 'indexed' && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>indexed</span>
                          </span>
                        )}
                        {asset.status === 'pending' && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                            <Clock className="w-3.5 h-3.5" />
                            <span>pending</span>
                          </span>
                        )}
                        {asset.status === 'failed' && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>failed</span>
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums">
                        <div className="flex items-center gap-1.5">
                          <span className={confPct !== null && confPct >= 90 ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : isLight ? 'text-slate-600' : 'text-slate-300'}>
                            {confPct !== null ? `${confPct}%` : '—'}
                          </span>
                          {(asset.ocrText || '').trim() && (
                            <span title="Har OCR-text">
                              <FileText className="w-3 h-3 text-amber-500" />
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 max-w-xs">
                        <p className={`line-clamp-2 text-xs ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                          {asset.descriptionText || 'Ingen analys sparad än'}
                        </p>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums">
                        {asset.embedding ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            Float[{asset.embedding.length}]
                          </span>
                        ) : (
                          <span className={isLight ? 'text-slate-400' : 'text-slate-600'}>—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          {onRescanAsset && (
                            <button
                              type="button"
                              onClick={() => handleRowRescan(asset.localIdentifier)}
                              disabled={rescanningId === asset.localIdentifier}
                              className={`p-1.5 rounded-lg transition-colors disabled:opacity-50 ${
                                isLight
                                  ? 'text-slate-500 hover:text-indigo-700 hover:bg-indigo-50'
                                  : 'text-slate-400 hover:text-sky-300 hover:bg-white/10'
                              }`}
                              title="Skanna om denna bild med OpenAI AI"
                            >
                              <RefreshCw className={`w-3.5 h-3.5 ${rescanningId === asset.localIdentifier ? 'animate-spin' : ''}`} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedAsset(asset)}
                            className={`p-1.5 rounded-lg transition-colors ${
                              isLight
                                ? 'text-slate-500 hover:text-slate-900 hover:bg-black/5'
                                : 'text-slate-400 hover:text-white hover:bg-white/10'
                            }`}
                            title="Inspektera bild och sökdokument"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {filteredAssets.length > visibleRows && (
          <div className={`px-4 py-3 border-t flex items-center justify-between gap-2 text-xs ${
            isLight ? 'border-black/5 bg-white/40 text-slate-600' : 'border-white/10 bg-white/[0.02] text-slate-300'
          }`}>
            <span className="tabular-nums">
              Visar {Math.min(visibleRows, filteredAssets.length)} av {filteredAssets.length} rader
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setVisibleRows((prev) => prev + 80)}
                className="px-3 py-1 rounded-xl bg-blue-600 text-white font-semibold hover:bg-blue-500 transition-colors"
              >
                Visa fler (+80)
              </button>
              <button
                type="button"
                onClick={() => setVisibleRows(filteredAssets.length)}
                className={`px-3 py-1 rounded-xl font-semibold border transition-colors ${
                  isLight
                    ? 'bg-white/80 border-black/10 text-slate-700 hover:bg-white'
                    : 'bg-white/10 border-white/10 text-slate-200 hover:bg-white/15'
                }`}
              >
                Visa alla ({filteredAssets.length})
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal */}
      <PhotoDetailModal
        asset={
          selectedAsset
            ? assets.find((a) => a.localIdentifier === selectedAsset.localIdentifier) ?? selectedAsset
            : null
        }
        allAssets={assets}
        theme={theme}
        onClose={() => setSelectedAsset(null)}
        onRescanAsset={onRescanAsset}
        onSelectAsset={(next) => setSelectedAsset(next)}
        onSearchTerm={onQuickSearch}
        onVisualSearch={onVisualSearch}
      />
    </div>
  );
};
