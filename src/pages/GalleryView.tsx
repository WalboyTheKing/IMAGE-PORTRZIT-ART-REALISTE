import { useState } from 'react';
import {
  Check,
  Download,
  FolderHeart,
  Heart,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { WORKFLOW_PROFILES } from '../../shared/styles.ts';
import type {
  EvaluationChecklist,
  GenerationJob,
  StylePreset,
} from '../../shared/types.ts';
import { studioApi } from '../api.ts';

interface GalleryViewProps {
  items: GenerationJob[];
  styles: StylePreset[];
  onRefresh: () => Promise<void> | void;
  onReuseParameters: (item: GenerationJob) => void;
}

function summarizeEvaluation(ev?: EvaluationChecklist): string | null {
  if (!ev) {
    return null;
  }
  const checks = [ev.identityOk, ev.hairOk, ev.clothingOk, ev.styleOk];
  const answered = checks.filter((c) => c !== null);
  if (answered.length === 0) {
    return null;
  }
  const passed = checks.filter((c) => c === true).length;
  return `Qualité ${passed}/4`;
}

export function GalleryView({
  items,
  styles,
  onRefresh,
  onReuseParameters,
}: GalleryViewProps) {
  const [search, setSearch] = useState('');
  const [styleFilter, setStyleFilter] = useState('all');
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [selectedItem, setSelectedItem] = useState<GenerationJob | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = items.filter((item) => {
    if (styleFilter !== 'all' && item.styleId !== styleFilter) {
      return false;
    }
    if (favoriteOnly && !item.isFavorite) {
      return false;
    }
    if (dateFrom && item.createdAt.slice(0, 10) < dateFrom) {
      return false;
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${item.prompt} ${item.styleName} ${item.modelName}`.toLowerCase();
      if (!hay.includes(q)) {
        return false;
      }
    }
    return true;
  });

  async function handleToggleFavorite(item: GenerationJob) {
    const res = await studioApi.toggleFavorite(item.id, !item.isFavorite);
    if (selectedItem?.id === item.id) {
      setSelectedItem(res.item);
    }
    await onRefresh();
  }

  async function handleUpdateEvaluation(
    item: GenerationJob,
    field: keyof Omit<EvaluationChecklist, 'notes' | 'updatedAt'>,
    val: boolean
  ) {
    const current: EvaluationChecklist = item.evaluation ?? {
      identityOk: null,
      hairOk: null,
      clothingOk: null,
      styleOk: null,
    };
    const nextEval: EvaluationChecklist = {
      ...current,
      [field]: current[field] === val ? null : val,
    };
    const res = await studioApi.evaluateGalleryItem(item.id, nextEval);
    if (selectedItem?.id === item.id) {
      setSelectedItem(res.item);
    }
    await onRefresh();
  }

  async function handleDelete(id: string) {
    await studioApi.deleteGalleryItem(id);
    setConfirmDeleteId(null);
    if (selectedItem?.id === id) {
      setSelectedItem(null);
    }
    await onRefresh();
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-white/8 bg-[#12141B] p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par description, style ou modèle..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={styleFilter}
            onChange={(e) => setStyleFilter(e.target.value)}
            aria-label="Filtrer par style"
            className="px-3 py-2 text-xs rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="all">Tous les styles</option>
            {styles.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="À partir de la date"
            className="px-3 py-2 text-xs font-mono rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-200 focus:outline-none focus:border-indigo-500"
          />

          <button
            type="button"
            onClick={() => setFavoriteOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap ${
              favoriteOnly
                ? 'bg-rose-950/35 border-rose-500/40 text-rose-200'
                : 'bg-[#0B0C10] border-white/10 text-zinc-300 hover:border-white/25'
            }`}
          >
            <Heart
              className={`w-3.5 h-3.5 ${
                favoriteOnly ? 'fill-rose-400 text-rose-400' : ''
              }`}
            />
            <span>Favoris</span>
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 bg-[#12141B] p-10 text-center space-y-2">
          <FolderHeart className="w-8 h-8 text-zinc-500 mx-auto" />
          <div className="text-sm font-medium text-zinc-200">
            {items.length === 0
              ? 'Votre galerie personnelle est vide'
              : 'Aucune création ne correspond aux filtres actifs'}
          </div>
          <p className="text-xs text-zinc-400 max-w-md mx-auto">
            {items.length === 0
              ? 'Seules vos vraies générations terminées s’affichent ici. Aucune fausse image n’est ajoutée par défaut.'
              : 'Modifiez la recherche, le style ou la date pour afficher vos créations.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((item) => {
            const img = item.outputImages[0];
            if (!img) {
              return null;
            }
            const evalSummary = summarizeEvaluation(item.evaluation);
            return (
              <div
                key={item.id}
                className="rounded-xl border border-white/8 bg-[#12141B] overflow-hidden flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => setSelectedItem(item)}
                  className="aspect-[3/4] bg-[#0B0C10] overflow-hidden cursor-pointer block w-full"
                >
                  <img
                    src={img.url}
                    alt={item.prompt}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover hover:scale-[1.02] transition-transform"
                  />
                </button>
                <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                  <div>
                    <button
                      type="button"
                      onClick={() => setSelectedItem(item)}
                      className="text-left text-xs font-medium text-zinc-100 line-clamp-2 hover:text-indigo-300 cursor-pointer"
                    >
                      {item.prompt}
                    </button>
                    <div className="text-[11px] text-zinc-500 mt-1 truncate">
                      {item.styleName} · {item.modelName}
                    </div>
                    <div className="text-[11px] text-zinc-500 font-mono">
                      {item.width}×{item.height} ·{' '}
                      {new Date(item.createdAt).toLocaleDateString('fr-FR')}
                      {evalSummary ? ` · ${evalSummary}` : ''}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/8">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleToggleFavorite(item)}
                        aria-label="Basculer favori"
                        className="p-2 rounded-lg hover:bg-white/5 text-zinc-300 cursor-pointer"
                      >
                        <Heart
                          className={`w-4 h-4 ${
                            item.isFavorite
                              ? 'fill-rose-400 text-rose-400'
                              : 'text-zinc-400'
                          }`}
                        />
                      </button>
                      <a
                        href={img.url}
                        download={img.filename}
                        aria-label="Télécharger l'image"
                        className="p-2 rounded-lg hover:bg-white/5 text-zinc-300"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                    </div>

                    {confirmDeleteId === item.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleDelete(item.id)}
                          className="px-2 py-1 text-[11px] font-medium rounded bg-red-600 text-white cursor-pointer"
                        >
                          Confirmer
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                        >
                          Non
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(item.id)}
                        aria-label="Supprimer la création"
                        className="p-2 rounded-lg hover:bg-red-950/40 text-zinc-400 hover:text-red-300 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedItem && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/12 bg-[#12141B] grid grid-cols-1 md:grid-cols-2">
            <div className="bg-[#0B0C10] flex items-center justify-center p-4">
              {selectedItem.outputImages[0] && (
                <img
                  src={selectedItem.outputImages[0].url}
                  alt={selectedItem.prompt}
                  referrerPolicy="no-referrer"
                  className="max-h-[75vh] w-auto object-contain rounded-lg"
                />
              )}
            </div>

            <div className="p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-semibold text-zinc-100">
                    Détails de la création
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSelectedItem(null)}
                    aria-label="Fermer"
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div>
                  <div className="text-xs text-zinc-400 mb-1">Prompt</div>
                  <p className="text-sm text-zinc-100 leading-relaxed">
                    {selectedItem.prompt}
                  </p>
                </div>

                {selectedItem.negativePrompt && (
                  <div>
                    <div className="text-xs text-zinc-400 mb-1">
                      Negative prompt
                    </div>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      {selectedItem.negativePrompt}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/8 text-xs">
                  <div>
                    <span className="text-zinc-500 block">Style</span>
                    <span className="text-zinc-200">{selectedItem.styleName}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block">Modèle</span>
                    <span className="text-zinc-200 font-mono break-all">
                      {selectedItem.modelName}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block">Dimensions / Denoise</span>
                    <span className="text-zinc-200 font-mono">
                      {selectedItem.width}×{selectedItem.height} ·{' '}
                      {selectedItem.denoiseStrength.toFixed(2)}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block">Steps / CFG / Seed</span>
                    <span className="text-zinc-200 font-mono">
                      {selectedItem.steps} / {selectedItem.cfgScale} /{' '}
                      {selectedItem.seed}
                    </span>
                  </div>
                  {selectedItem.profile && (
                    <div>
                      <span className="text-zinc-500 block">Profil</span>
                      <span className="text-zinc-200">
                        {WORKFLOW_PROFILES[selectedItem.profile]?.label ??
                          selectedItem.profile}
                      </span>
                    </div>
                  )}
                  {selectedItem.engineModulesUsed &&
                    selectedItem.engineModulesUsed.length > 0 && (
                      <div>
                        <span className="text-zinc-500 block">Pipeline exécuté</span>
                        <span className="text-zinc-200 font-mono">
                          {selectedItem.engineModulesUsed.join(' + ')}
                        </span>
                      </div>
                    )}
                </div>

                {(selectedItem.workflowReason || selectedItem.qualityReport?.summary) && (
                  <div className="pt-2 border-t border-white/8 space-y-1.5 text-xs">
                    {selectedItem.workflowReason && (
                      <div>
                        <span className="text-zinc-500 block">Stratégie automatique</span>
                        <span className="text-zinc-200">{selectedItem.workflowReason}</span>
                      </div>
                    )}
                    {selectedItem.qualityReport?.summary && (
                      <div>
                        <span className="text-zinc-500 block">Contrôle qualité</span>
                        <span className="text-zinc-200">
                          {selectedItem.qualityReport.summary}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <div className="pt-2 border-t border-white/8 space-y-2">
                  <div className="text-xs text-zinc-400">
                    Évaluation (Identité · Coiffure · Vêtements · Style)
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ['identityOk', 'Identité'],
                        ['hairOk', 'Coiffure'],
                        ['clothingOk', 'Vêtements'],
                        ['styleOk', 'Style'],
                      ] as const
                    ).map(([key, label]) => {
                      const val = selectedItem.evaluation?.[key] ?? null;
                      return (
                        <div
                          key={key}
                          className="flex items-center justify-between rounded-lg border border-white/8 bg-[#0B0C10] px-2.5 py-1.5 text-[11px]"
                        >
                          <span className="text-zinc-300">{label}</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                void handleUpdateEvaluation(
                                  selectedItem,
                                  key,
                                  true
                                )
                              }
                              className={`p-1 rounded cursor-pointer ${
                                val === true
                                  ? 'bg-emerald-600 text-white'
                                  : 'text-zinc-400 hover:bg-white/5'
                              }`}
                            >
                              <Check className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleUpdateEvaluation(
                                  selectedItem,
                                  key,
                                  false
                                )
                              }
                              className={`p-1 rounded cursor-pointer ${
                                val === false
                                  ? 'bg-red-600 text-white'
                                  : 'text-zinc-400 hover:bg-white/5'
                              }`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/8">
                {selectedItem.outputImages[0] && (
                  <a
                    href={selectedItem.outputImages[0].url}
                    download={selectedItem.outputImages[0].filename}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-500"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Télécharger</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onReuseParameters(selectedItem);
                    setSelectedItem(null);
                  }}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-white/10 bg-[#1B1F2B] text-zinc-200 hover:bg-[#232838] cursor-pointer"
                >
                  Réutiliser les paramètres
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(selectedItem.id)}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-red-500/20 bg-red-950/20 text-red-300 hover:bg-red-950/35 cursor-pointer"
                >
                  Supprimer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
