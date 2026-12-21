import React from 'react';
import {
  X,
  Sparkles,
  FileText,
  Tag,
  Eye,
  Info,
  Layers,
  Heart,
  Trash2,
  Copy,
  Calendar,
  Check,
  User,
  CopyCheck,
  RefreshCw,
  ShieldCheck,
  Palette,
  Camera
} from 'lucide-react';
import { IndexedAsset, SearchResult, findSimilarAssets } from '../services/picfinderEngine';

interface Props {
  asset: IndexedAsset | null;
  allAssets?: IndexedAsset[];
  searchResult?: SearchResult;
  theme?: 'light' | 'dark';
  onClose: () => void;
  onToggleFavorite?: (id: string) => void;
  onSaveNotes?:(id:string,notes:string)=>void;
  onNamePerson?:(id:string,name:string)=>void;
  onDeleteAsset?: (id: string) => void;
  onRescanAsset?: (id: string) => Promise<void> | void;
  onSelectAsset?: (asset: IndexedAsset) => void;
  onSearchTerm?: (term: string) => void;
  onVisualSearch?: (imageBase64OrUrl: string, sourceLabel?: string, excludeId?: string) => void;
}

export const PhotoDetailModal: React.FC<Props> = ({
  asset,
  allAssets = [],
  searchResult,
  theme = 'dark',
  onClose,
  onToggleFavorite,
  onSaveNotes,
  onNamePerson,
  onDeleteAsset,
  onRescanAsset,
  onSelectAsset,
  onSearchTerm,
  onVisualSearch,
}) => {
  const [copiedOcr, setCopiedOcr] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [isRescanning, setIsRescanning] = React.useState(false);
  const isLight = theme === 'light';

  React.useEffect(() => {
    setConfirmDelete(false);
    setIsRescanning(false);
  }, [asset?.localIdentifier]);

  if (!asset) return null;

  const handleRescanClick = async () => {
    if (!onRescanAsset || isRescanning) return;
    setIsRescanning(true);
    try {
      await onRescanAsset(asset.localIdentifier);
    } finally {
      setIsRescanning(false);
    }
  };

  const handleCopyOcr = () => {
    if (asset.ocrText) {
      navigator.clipboard.writeText(asset.ocrText);
      setCopiedOcr(true);
      setTimeout(() => setCopiedOcr(false), 2000);
    }
  };

  const formattedDate = new Date(asset.creationDate).toLocaleDateString('sv-SE', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div
      className="pf-view fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/65 backdrop-blur-xl animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-modal-title" data-photo-details=""
      onClick={onClose}
    >
      <div
        className={`rounded-[32px] max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden transition-colors ${
          isLight
            ? 'liquid-glass-light text-slate-900'
            : 'liquid-glass-dark text-slate-100'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Liquid Glass Modal Header */}
        <div
          className={`flex items-center justify-between px-5 py-3.5 border-b backdrop-blur-2xl ${
            isLight
              ? 'border-black/5 bg-white/50'
              : 'border-white/10 bg-white/[0.04]'
          }`}
        >
          <div className="flex items-center gap-2 truncate">
            <h3
              id="photo-modal-title"
              className={`font-semibold text-sm sm:text-base truncate ${isLight ? 'text-slate-900' : 'text-white'}`}
            >
              {asset.title}
            </h3>
            {asset.isUserUpload && (
              <span className={`text-[11px] font-medium shrink-0 ${
                isLight ? 'text-blue-600' : 'text-sky-400'
              }`}>
                · Eget foto
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onToggleFavorite && (
              <button
                type="button"
                onClick={() => onToggleFavorite(asset.localIdentifier)}
                aria-label={asset.isFavorite ? 'Ta bort från favoriter' : 'Lägg till i favoriter'}
                className={`p-2 rounded-full transition-colors ${
                  asset.isFavorite
                    ? isLight
                      ? 'text-rose-500 bg-rose-500/15 hover:bg-rose-500/25'
                      : 'text-rose-400 bg-rose-500/20 hover:bg-rose-500/30'
                    : isLight
                      ? 'text-slate-500 hover:text-slate-900 hover:bg-black/5'
                      : 'text-slate-400 hover:text-white hover:bg-white/10'
                }`}
                title={asset.isFavorite ? 'Ta bort från favoriter' : 'Lägg till i favoriter'}
              >
                <Heart className={`w-4 h-4 ${asset.isFavorite ? 'fill-rose-500' : ''}`} />
              </button>
            )}

            {onNamePerson && <button className="text-xs px-2 py-1 rounded-lg bg-indigo-500/20" onClick={()=>{
              const name=prompt('Namn på person eller djur. Använd samma namn för att gruppera. Tomt fält tar bort namnet.',asset.personOrPet || '');
              if(name!==null) onNamePerson(asset.localIdentifier,name.trim().slice(0,60));
            }}>Namn</button>}
            {onDeleteAsset && (
              confirmDelete ? (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteAsset(asset.localIdentifier);
                    onClose();
                  }}
                  className="px-2.5 py-1 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors"
                >
                  Bekräfta radera
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  aria-label="Radera bild"
                  className={`p-2 rounded-full transition-colors ${
                    isLight
                      ? 'text-slate-500 hover:text-rose-600 hover:bg-rose-500/10'
                      : 'text-slate-400 hover:text-rose-400 hover:bg-white/10'
                  }`}
                  title="Radera bild"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )
            )}

            <button
              type="button"
              onClick={onClose}
              className={`p-1.5 rounded-full transition-colors ml-1 ${
                isLight
                  ? 'text-slate-500 hover:text-slate-900 hover:bg-black/5'
                  : 'text-slate-400 hover:text-white hover:bg-white/10'
              }`}
              aria-label="Stäng modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content body */}
        <div className="overflow-y-auto p-5 space-y-5">
          {/* Main Image View */}
          <div className={`relative rounded-2xl overflow-hidden flex justify-center items-center group ${
            isLight
              ? 'bg-slate-900/5 border border-black/10'
              : 'bg-black/50 border border-white/10'
          }`}>
            <img
              src={asset.imageUrl}
              alt={asset.title}
              referrerPolicy="no-referrer"
              className="max-h-80 object-contain w-full rounded-xl transition-transform duration-300"
            />

            {/* Liquid Glass Semantic Match Overlay */}
            {searchResult && (
              <div className="absolute top-3 right-3 bg-slate-950/75 backdrop-blur-xl text-white text-xs px-3.5 py-1.5 rounded-full shadow-xl font-medium flex items-center gap-1.5 border border-white/25">
                <Sparkles className="w-3.5 h-3.5 text-sky-300" />
                <span className="font-bold tabular-nums">Match: {(searchResult.score * 100).toFixed(0)}%</span>
                <span className="text-slate-300 text-[10px] hidden sm:inline tabular-nums">
                  (Sem: {(searchResult.semantic * 100).toFixed(0)}% · Lex: {(searchResult.lexical * 100).toFixed(0)}%)
                </span>
              </div>
            )}

            {/* Duplicate overlay */}
            {asset.duplicateGroup && (
              <div className="absolute top-3 left-3 bg-slate-950/75 backdrop-blur-xl text-amber-300 border border-amber-400/30 text-xs px-3 py-1 rounded-full shadow flex items-center gap-1.5">
                <CopyCheck className="w-3.5 h-3.5 text-amber-400" />
                <span>Dublett · Seriebild</span>
              </div>
            )}
          </div>

          {asset.isUserUpload && onSaveNotes && <form key={asset.localIdentifier} className="grid gap-2"
            onSubmit={e=>{e.preventDefault();onSaveNotes(asset.localIdentifier,String(new FormData(e.currentTarget).get('notes')).trim())}}>
            <label className="grid gap-1.5 text-sm font-medium">
             Egna beskrivningar
             <textarea aria-label="Egna beskrivningar" name="notes" maxLength={1200} rows={3}
              className="w-full rounded-xl border border-current/15 bg-slate-400/10 p-3 text-base font-normal"
              defaultValue={asset.searchNotes || ''} placeholder={'Milo på stranden\nKvällspromenad i Visby'}/>
             <span className="text-xs font-normal opacity-80">En beskrivning per rad. Du kan söka på ord från flera rader.</span>
            </label>
            <button type="submit" className="justify-self-end rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white">Spara beskrivningar</button>
          </form>}

          {/* Clean unboxed metadata row */}
          <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs px-1 ${
            isLight ? 'text-slate-600' : 'text-slate-400'
          }`}>
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              <span>{formattedDate}</span>
            </div>
            {asset.personOrPet && (
              <>
                <span aria-hidden="true">·</span>
                <div className={`flex items-center gap-1.5 font-medium ${isLight ? 'text-blue-600' : 'text-sky-400'}`}>
                  <User className="w-3.5 h-3.5" />
                  <span>{asset.personOrPet}</span>
                </div>
              </>
            )}
            {asset.albumCategory && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium">Album: {asset.albumCategory}</span>
              </>
            )}
          </div>

          {/* Apple Intelligence Refractive Glass Description */}
          <div className="relative p-[1.5px] rounded-2xl ai-intelligence-gradient shadow-md">
            <div className={`rounded-[14px] p-4 space-y-2.5 backdrop-blur-2xl ${
              isLight
                ? 'bg-white/90 text-slate-800'
                : 'bg-slate-950/88 text-slate-200'
            }`}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                <div className={`flex items-center gap-1.5 ${isLight ? 'text-indigo-700' : 'text-sky-300'}`}>
                  <Sparkles className="w-4 h-4" />
                  <span>{asset.isUserUpload?'Bildanalys':'Exempelbild'}</span>
                </div>
                <div className="flex items-center gap-2">
                  {asset.analysis?.confidence && (
                    <span className={`inline-flex items-center gap-1 text-[11px] font-medium tabular-nums ${
                      isLight ? 'text-emerald-700' : 'text-emerald-400'
                    }`}>
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Tillförlitlighet: {Math.round(asset.analysis.confidence.overall * 100)}%
                    </span>
                  )}
                  <span className={`text-[11px] font-mono ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    {asset.isUserUpload?(asset.analysisModel || ''):'Förberedd beskrivning'}
                  </span>
                  {onRescanAsset && (
                    <button
                      type="button"
                      onClick={handleRescanClick}
                      disabled={isRescanning}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all disabled:opacity-60 ${
                        isLight
                          ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
                          : 'bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/30'
                      }`}
                    >
                      <RefreshCw className={`w-3 h-3 ${isRescanning ? 'animate-spin' : ''}`} />
                      <span>{isRescanning ? 'Skannar...' : 'Skanna om med AI'}</span>
                    </button>
                  )}
                </div>
              </div>

              {asset.analysis?.description ? (
                <p className={`text-sm leading-relaxed font-sans ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                  {asset.analysis.description}
                </p>
              ) : (
                <p className={`text-xs italic ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  {isRescanning ? 'Skannar bilden med OpenAI Vision (HIGH thinking)...' : asset.analysis?'Inget säkert motiv identifierat.':'Ingen bildanalys sparad ännu.'}
                </p>
              )}

              {asset.analysis?.dominantColors && asset.analysis.dominantColors.length > 0 && (
                <div className={`flex flex-wrap items-center gap-1.5 pt-1 text-[11px] ${
                  isLight ? 'text-slate-600' : 'text-slate-400'
                }`}>
                  <Palette className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                  <span className="font-medium">Färger:</span>
                  {asset.analysis.dominantColors.map((color, idx) =>
                    onSearchTerm ? (
                      <button
                        key={color}
                        type="button"
                        onClick={() => {
                          onSearchTerm(color);
                          onClose();
                        }}
                        className={`hover:underline font-medium transition-colors ${
                          isLight ? 'text-indigo-700 hover:text-indigo-900' : 'text-sky-300 hover:text-sky-200'
                        }`}
                        title={`Sök efter färg: ${color}`}
                      >
                        {color}{idx < (asset.analysis?.dominantColors?.length || 0) - 1 ? ' ·' : ''}
                      </button>
                    ) : (
                      <span key={color}>
                        {color}{idx < (asset.analysis?.dominantColors?.length || 0) - 1 ? ' ·' : ''}
                      </span>
                    )
                  )}
                </div>
              )}

              {asset.analysis?.aesthetics && (
                <div className={`text-[11px] tabular-nums pt-0.5 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                  Estetik: {asset.analysis.aesthetics.aestheticScore}/10 · Ljus: {asset.analysis.aesthetics.lighting} · Stämning: {asset.analysis.aesthetics.mood}
                </div>
              )}

              {onVisualSearch && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onVisualSearch(asset.imageUrl, `Liknar: ${asset.title}`, asset.localIdentifier);
                      onClose();
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                      isLight
                        ? 'bg-blue-600 hover:bg-blue-700 text-white'
                        : 'bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/30'
                    }`}
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Hitta visuellt liknande</span>
                  </button>
                </div>
              )}

              {asset.analysis?.confidence?.uncertainDetails && asset.analysis.confidence.uncertainDetails.length > 0 && (
                <div className={`text-[11px] ${isLight ? 'text-amber-700' : 'text-amber-300/90'}`}>
                  Osäkra detaljer: {asset.analysis.confidence.uncertainDetails.join(', ')}
                </div>
              )}
            </div>
          </div>

          {/* Objects and Scene Clusters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className={`rounded-2xl p-3.5 backdrop-blur-xl border ${
              isLight ? 'bg-white/60 border-white/80' : 'bg-white/[0.05] border-white/10'
            }`}>
              <div className={`flex items-center gap-1.5 text-xs font-semibold mb-2 ${
                isLight ? 'text-slate-700' : 'text-slate-200'
              }`}>
                <Layers className="w-3.5 h-3.5 text-amber-500" />
                <span>Identifierade objekt</span>
              </div>
              <div className={`text-xs leading-relaxed ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                {(asset.analysis?.objects || []).map((obj, i) => (
                  <div key={i} className="py-1 border-b last:border-b-0 border-black/5 dark:border-white/5">
                    <span className={`font-semibold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                      {obj.count && obj.count > 1 ? `${obj.count}× ` : ''}{obj.name}
                    </span>
                    {obj.attributes && obj.attributes.length > 0 && (
                      <span className={`${isLight ? 'text-slate-500' : 'text-slate-400'} ml-1.5`}>
                        {obj.attributes.join(', ')}
                      </span>
                    )}
                    {obj.locationInFrame && (
                      <span className={`${isLight ? 'text-slate-400' : 'text-slate-500'} ml-1.5 text-[10px]`}>
                        ({obj.locationInFrame})
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className={`rounded-2xl p-3.5 backdrop-blur-xl border ${
              isLight ? 'bg-white/60 border-white/80' : 'bg-white/[0.05] border-white/10'
            }`}>
              <div className={`flex items-center gap-1.5 text-xs font-semibold mb-2 ${
                isLight ? 'text-slate-700' : 'text-slate-200'
              }`}>
                <Eye className="w-3.5 h-3.5 text-emerald-500" />
                <span>Miljö & Aktiviteter</span>
              </div>
              <div className="space-y-2 text-xs">
                {(asset.analysis?.scene?.length ?? 0) > 0 && (
                  <p className={isLight ? 'text-slate-700' : 'text-slate-300'}>
                    <span className={`font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Miljö: </span>
                    {asset.analysis?.scene?.join(' · ')}
                  </p>
                )}
                {(asset.analysis?.activities?.length ?? 0) > 0 && (
                  <p className={isLight ? 'text-slate-700' : 'text-slate-300'}>
                    <span className={`font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Aktiviteter: </span>
                    {asset.analysis?.activities?.join(' · ')}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* OCR text with copy button */}
          {asset.ocrText && (
            <div className={`rounded-2xl p-3.5 backdrop-blur-xl border space-y-2 ${
              isLight ? 'bg-amber-50/70 border-amber-200/70' : 'bg-white/[0.05] border-white/10'
            }`}>
              <div className="flex items-center justify-between text-xs font-semibold">
                <div className={`flex items-center gap-1.5 ${isLight ? 'text-amber-900' : 'text-slate-200'}`}>
                  <FileText className="w-3.5 h-3.5 text-amber-500" />
                  <span>OCR-text (Vision / On-Device)</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyOcr}
                  className={`flex items-center gap-1 text-[11px] font-semibold transition-colors ${
                    isLight ? 'text-amber-700 hover:text-amber-900' : 'text-amber-300 hover:text-amber-200'
                  }`}
                >
                  {copiedOcr ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedOcr ? 'Kopierad' : 'Kopiera text'}</span>
                </button>
              </div>
              <pre className={`text-xs font-mono whitespace-pre-wrap p-3 rounded-xl border max-h-36 overflow-y-auto ${
                isLight ? 'bg-white/80 text-slate-800 border-amber-200/60' : 'bg-black/40 text-amber-100/90 border-white/10'
              }`}>
                {asset.ocrText}
              </pre>
            </div>
          )}

          {/* Clickable Search Tags */}
          {asset.analysis?.tags && asset.analysis.tags.length > 0 && (
            <div className="space-y-1.5 px-1">
              <div className={`flex items-center gap-1.5 text-xs font-semibold ${
                isLight ? 'text-slate-700' : 'text-slate-300'
              }`}>
                <Tag className="w-3.5 h-3.5 text-indigo-500" />
                <span>Sökord & Synonymer</span>
                {onSearchTerm && (
                  <span className={`text-[10px] font-normal ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    (klicka för att söka)
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {asset.analysis.tags.map((t) =>
                  onSearchTerm ? (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        onSearchTerm(t);
                        onClose();
                      }}
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border transition-all hover:scale-105 ${
                        isLight
                          ? 'bg-white/75 border-black/10 text-slate-700 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:bg-sky-500/20 hover:text-sky-200 hover:border-sky-400/30'
                      }`}
                    >
                      #{t}
                    </button>
                  ) : (
                    <span
                      key={t}
                      className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}
                    >
                      #{t}
                    </span>
                  )
                )}
              </div>
            </div>
          )}

          {/* Visually Similar Photos Strip */}
          {allAssets.length > 1 && (() => {
            const similar = findSimilarAssets(asset.localIdentifier, allAssets, 4);
            if (similar.length === 0) return null;
            return (
              <div className={`rounded-2xl p-3.5 backdrop-blur-xl border space-y-2.5 ${
                isLight ? 'bg-white/60 border-white/80' : 'bg-white/[0.04] border-white/10'
              }`}>
                <div className="flex items-center justify-between text-xs">
                  <span className={`font-semibold flex items-center gap-1.5 ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                    <Sparkles className="w-3.5 h-3.5 text-purple-500" />
                    <span>Visuellt liknande foton</span>
                  </span>
                  <span className={`text-[10px] font-mono ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    vDSP Cosinuslikhet
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {similar.map(({ asset: simAsset, similarity }) => (
                    <button
                      key={simAsset.localIdentifier}
                      type="button"
                      onClick={() => onSelectAsset?.(simAsset)}
                      className={`group text-left rounded-xl overflow-hidden border transition-all active:scale-95 ${
                        isLight
                          ? 'bg-white/80 border-black/10 hover:border-blue-400'
                          : 'bg-white/5 border-white/10 hover:border-sky-400/50'
                      }`}
                    >
                      <div className="aspect-square relative overflow-hidden bg-slate-900">
                        <img
                          src={simAsset.imageUrl}
                          alt={simAsset.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-full bg-slate-950/75 text-white text-[9px] font-bold tabular-nums backdrop-blur-md">
                          {Math.round(similarity * 100)}%
                        </span>
                      </div>
                      <div className={`p-1.5 text-[10px] font-medium truncate ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                        {simAsset.title}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Generated Search Document */}
          {asset.searchDocument && (
            <div className={`rounded-2xl p-3.5 backdrop-blur-xl border space-y-2 ${
              isLight ? 'bg-white/60 border-white/80' : 'bg-white/[0.04] border-white/10'
            }`}>
              <div className={`flex items-center justify-between text-xs ${
                isLight ? 'text-slate-600' : 'text-slate-400'
              }`}>
                <span className={`font-semibold flex items-center gap-1.5 ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                  <Info className="w-3.5 h-3.5 text-blue-500" />
                  <span>Genererat Sökdokument</span>
                </span>
                <span className="text-[11px] font-mono tabular-nums">
                  {asset.embedding?.length || 768} dimensioner
                </span>
              </div>
              <pre className={`text-[11px] font-mono whitespace-pre-wrap leading-relaxed max-h-32 overflow-y-auto p-2.5 rounded-xl border ${
                isLight ? 'bg-white/75 text-slate-700 border-black/5' : 'bg-black/40 text-slate-300 border-white/10'
              }`}>
                {asset.searchDocument}
              </pre>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className={`px-5 py-3 border-t backdrop-blur-2xl flex justify-end ${
          isLight ? 'border-black/5 bg-white/50' : 'border-white/10 bg-white/[0.04]'
        }`}>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white rounded-xl text-sm font-semibold transition-all shadow-md"
          >
            Klar
          </button>
        </div>
      </div>
    </div>
  );
};
