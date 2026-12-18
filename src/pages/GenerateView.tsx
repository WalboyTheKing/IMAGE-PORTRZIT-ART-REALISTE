import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  Heart,
  Loader2,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Wand2,
} from 'lucide-react';
import type {
  AspectRatioOption,
  GenerationJob,
  GenerationMode,
  ProviderInfo,
  StylePreset,
  SubjectCustomization,
  UploadedReference,
} from '../../shared/types.ts';
import { studioApi } from '../api.ts';
import { ReferenceUploader } from '../components/ReferenceUploader.tsx';
import { StyleLibraryPicker } from '../components/StyleLibraryPicker.tsx';
import { SubjectCustomizer } from '../components/SubjectCustomizer.tsx';

interface GenerateViewProps {
  styles: StylePreset[];
  aspectRatios: AspectRatioOption[];
  providers: ProviderInfo[];
  uploads: UploadedReference[];
  initialStyleId?: string;
  initialPrompt?: string;
  initialSubjectType?: SubjectCustomization['subjectType'];
  onUploadsChanged: () => Promise<void> | void;
  onJobFinished: () => Promise<void> | void;
}

export function GenerateView({
  styles,
  aspectRatios,
  providers,
  uploads,
  initialStyleId,
  initialPrompt,
  initialSubjectType,
  onUploadsChanged,
  onJobFinished,
}: GenerateViewProps) {
  const [mode, setMode] = useState<GenerationMode>('txt2img');
  const [prompt, setPrompt] = useState(
    initialPrompt ||
      'Portrait élégant d’une femme souriante en tenue moderne, lumière douce de studio'
  );
  const [negativePrompt, setNegativePrompt] = useState('');
  const [styleId, setStyleId] = useState(
    initialStyleId || 'african-semi-realistic'
  );
  const [aspectRatio, setAspectRatio] =
    useState<AspectRatioOption['id']>('3:4');
  const [batchCount, setBatchCount] = useState(1);
  const [steps, setSteps] = useState(28);
  const [cfgScale, setCfgScale] = useState(7);
  const [seed, setSeed] = useState<string>('');
  const [denoiseStrength, setDenoiseStrength] = useState(0.5);
  const [checkpoint, setCheckpoint] = useState('');
  const [referenceUploadId, setReferenceUploadId] = useState<
    string | undefined
  >(undefined);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [customization, setCustomization] = useState<SubjectCustomization>({
    subjectType: initialSubjectType || 'solo',
    clothing: '',
    hairstyle: '',
    pose: '',
    framing: '',
    lighting: '',
    background: '',
  });

  const [enhancing, setEnhancing] = useState(false);
  const [enhanceNote, setEnhanceNote] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeJob, setActiveJob] = useState<GenerationJob | null>(null);

  const comfy = providers.find((p) => p.id === 'comfyui-local');
  const availableModels = comfy?.models ?? [];

  useEffect(() => {
    if (initialStyleId) {
      setStyleId(initialStyleId);
    }
  }, [initialStyleId]);

  useEffect(() => {
    if (initialPrompt) {
      setPrompt(initialPrompt);
    }
  }, [initialPrompt]);

  useEffect(() => {
    if (initialSubjectType) {
      setCustomization((prev) => ({
        ...prev,
        subjectType: initialSubjectType,
      }));
    }
  }, [initialSubjectType]);

  useEffect(() => {
    if (!activeJob) {
      return;
    }
    if (activeJob.status !== 'queued' && activeJob.status !== 'processing') {
      return;
    }

    const timer = window.setInterval(async () => {
      try {
        const res = await studioApi.getGeneration(activeJob.id);
        setActiveJob(res.job);
        if (
          res.job.status === 'completed' ||
          res.job.status === 'failed' ||
          res.job.status === 'cancelled'
        ) {
          await onJobFinished();
        }
      } catch {
        // Ignore transient poll error
      }
    }, 1200);

    return () => window.clearInterval(timer);
  }, [activeJob, onJobFinished]);

  function handleSelectStyle(style: StylePreset) {
    setStyleId(style.id);
    setSteps(style.recommendedSteps);
    setCfgScale(style.recommendedCfg);
    setDenoiseStrength(style.recommendedDenoise);
    setAspectRatio(style.recommendedAspectRatio);
  }

  async function handleEnhancePrompt() {
    setError(null);
    setEnhanceNote(null);
    setEnhancing(true);
    try {
      const res = await studioApi.enhancePrompt({
        prompt,
        styleId,
        referenceImageId: mode === 'reference' ? referenceUploadId : undefined,
        customization,
      });
      setPrompt(res.enhancedPrompt);
      if (res.suggestedNegative && !negativePrompt) {
        setNegativePrompt(res.suggestedNegative);
      }
      if (res.note) {
        setEnhanceNote(res.note);
      } else if (res.usedAi) {
        setEnhanceNote('Prompt enrichi pour ComfyUI via Gemini 4 Hydrogen.');
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible d’améliorer le prompt.'
      );
    } finally {
      setEnhancing(false);
    }
  }

  async function handleGenerate() {
    setError(null);
    if (mode === 'reference' && !referenceUploadId) {
      setError(
        'Sélectionnez ou importez une image de référence avant de lancer ce mode.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const parsedSeed = seed.trim() ? Number.parseInt(seed.trim(), 10) : undefined;
      const res = await studioApi.createGeneration({
        mode,
        prompt,
        negativePrompt: negativePrompt.trim() || undefined,
        styleId,
        providerId: 'comfyui-local',
        checkpoint: checkpoint || undefined,
        aspectRatio,
        steps,
        cfgScale,
        denoiseStrength,
        seed: Number.isFinite(parsedSeed) ? parsedSeed : undefined,
        batchCount,
        referenceImageId: mode === 'reference' ? referenceUploadId : undefined,
        customization,
      });
      setActiveJob(res.job);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'La génération n’a pas pu démarrer.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancel() {
    if (!activeJob) {
      return;
    }
    try {
      const res = await studioApi.cancelGeneration(activeJob.id);
      setActiveJob(res.job);
      await onJobFinished();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Annulation impossible.');
    }
  }

  async function handleToggleFavorite() {
    if (!activeJob) {
      return;
    }
    const res = await studioApi.toggleFavorite(
      activeJob.id,
      !activeJob.isFavorite
    );
    setActiveJob(res.item);
    await onJobFinished();
  }

  async function handleDeleteResult() {
    if (!activeJob) {
      return;
    }
    await studioApi.deleteGalleryItem(activeJob.id);
    setActiveJob(null);
    await onJobFinished();
  }

  const isRunning =
    activeJob?.status === 'queued' || activeJob?.status === 'processing';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-7 space-y-5">
        <div className="rounded-xl border border-white/8 bg-[#12141B] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-zinc-100">
              Mode et description
            </h2>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0C10] border border-white/8">
              <button
                type="button"
                onClick={() => setMode('txt2img')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'txt2img'
                    ? 'bg-indigo-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                Texte vers image
              </button>
              <button
                type="button"
                onClick={() => setMode('reference')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'reference'
                    ? 'bg-indigo-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                Guidé par référence
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="prompt-textarea"
                className="text-xs font-medium text-zinc-300"
              >
                Description de l’image souhaitée
              </label>
              <button
                type="button"
                onClick={() => void handleEnhancePrompt()}
                disabled={enhancing}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border border-indigo-500/35 bg-indigo-950/30 text-indigo-200 hover:bg-indigo-950/50 transition-colors cursor-pointer disabled:opacity-50"
              >
                {enhancing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>Améliorer le prompt</span>
              </button>
            </div>

            <textarea
              id="prompt-textarea"
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Décrivez le sujet, son expression, sa tenue, l’éclairage et le décor..."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[#0B0C10] border border-white/10 text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500 leading-relaxed"
            />

            {enhanceNote && (
              <p className="text-xs text-indigo-300">{enhanceNote}</p>
            )}
          </div>

          {mode === 'reference' && (
            <div className="pt-2 border-t border-white/8 space-y-3">
              <ReferenceUploader
                title="Image de référence du personnage"
                helperText="La cohérence du visage dépend du modèle local, de la photo source et de la force de transformation (ou d’IP-Adapter si installé dans ComfyUI)."
                uploads={uploads}
                selectedUploadId={referenceUploadId}
                onSelectUpload={(u) => setReferenceUploadId(u?.id)}
                onUploadsChanged={onUploadsChanged}
              />
              <div>
                <div className="flex items-center justify-between text-xs text-zinc-300 mb-1">
                  <span>Force de guidage / transformation (Denoise)</span>
                  <span className="font-mono">{denoiseStrength.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={0.85}
                  step={0.02}
                  value={denoiseStrength}
                  onChange={(e) =>
                    setDenoiseStrength(Number.parseFloat(e.target.value))
                  }
                  className="w-full accent-indigo-500"
                />
                <p className="text-[11px] text-zinc-500 mt-1">
                  Note : sans LoRA personnalisé entraîné, l’apparence reste une
                  approximation guidée par l’image de référence et la graine
                  (seed).
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-white/8 bg-[#12141B] p-4 sm:p-5">
          <StyleLibraryPicker
            styles={styles}
            selectedStyleId={styleId}
            onSelect={handleSelectStyle}
          />
        </div>

        <SubjectCustomizer value={customization} onChange={setCustomization} />

        <div className="rounded-xl border border-white/8 bg-[#12141B] p-4 sm:p-5 space-y-4">
          <h3 className="text-sm font-medium text-zinc-200">
            Format et paramètres
          </h3>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {aspectRatios.map((r) => {
              const active = aspectRatio === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setAspectRatio(r.id)}
                  className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-indigo-600/20 border-indigo-500 text-zinc-100'
                      : 'bg-[#0B0C10] border-white/10 text-zinc-300 hover:border-white/25'
                  }`}
                >
                  <div className="text-xs font-medium">{r.label}</div>
                  <div className="text-[11px] text-zinc-500 font-mono">
                    {r.width}×{r.height}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Nombre d’images (batch)
              </label>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4].map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setBatchCount(count)}
                    className={`w-9 h-9 text-xs font-mono rounded-lg border cursor-pointer ${
                      batchCount === count
                        ? 'bg-indigo-600 border-indigo-500 text-white'
                        : 'bg-[#0B0C10] border-white/10 text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    {count}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 hover:text-white cursor-pointer"
            >
              <span>Paramètres avancés (Steps, CFG, Seed)</span>
              {showAdvanced ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
          </div>

          {showAdvanced && (
            <div className="pt-3 border-t border-white/8 space-y-3">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Negative prompt (éléments à éviter)
                </label>
                <input
                  type="text"
                  value={negativePrompt}
                  onChange={(e) => setNegativePrompt(e.target.value)}
                  placeholder="Ex. flou, doigts déformés, texte, filigrane..."
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Étapes (Steps) : <span className="font-mono">{steps}</span>
                  </label>
                  <input
                    type="range"
                    min={10}
                    max={50}
                    step={1}
                    value={steps}
                    onChange={(e) => setSteps(Number.parseInt(e.target.value, 10))}
                    className="w-full accent-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Guidage (CFG) : <span className="font-mono">{cfgScale}</span>
                  </label>
                  <input
                    type="range"
                    min={2}
                    max={14}
                    step={0.5}
                    value={cfgScale}
                    onChange={(e) =>
                      setCfgScale(Number.parseFloat(e.target.value))
                    }
                    className="w-full accent-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Graine (Seed, vide = aléatoire)
                  </label>
                  <input
                    type="number"
                    value={seed}
                    onChange={(e) => setSeed(e.target.value)}
                    placeholder="Aléatoire"
                    className="w-full px-3 py-1.5 text-xs font-mono rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {availableModels.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Modèle checkpoint ComfyUI
                  </label>
                  <select
                    value={checkpoint}
                    onChange={(e) => setCheckpoint(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="">Automatique ({availableModels[0]})</option>
                    {availableModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-950/25 px-3.5 py-2.5 text-xs text-red-300 leading-relaxed">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={submitting || isRunning}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-500 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {submitting || isRunning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Wand2 className="w-4 h-4" />
              )}
              <span>{isRunning ? 'Génération en cours...' : 'Générer'}</span>
            </button>

            {isRunning && (
              <button
                type="button"
                onClick={() => void handleCancel()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium rounded-xl border border-white/15 bg-[#1B1F2B] text-zinc-200 hover:bg-[#242938] cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Annuler</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="xl:col-span-5 xl:sticky xl:top-6 space-y-4">
        <div className="rounded-xl border border-white/8 bg-[#12141B] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-zinc-100">
              Aperçu du résultat
            </h3>
            {activeJob && (
              <span className="text-xs font-mono text-zinc-400">
                {activeJob.id}
              </span>
            )}
          </div>

          {!activeJob ? (
            <div className="aspect-[3/4] rounded-xl border border-dashed border-white/10 bg-[#0B0C10] flex flex-col items-center justify-center p-6 text-center space-y-2">
              <Wand2 className="w-8 h-8 text-zinc-600" />
              <div className="text-sm font-medium text-zinc-300">
                Prêt pour votre création
              </div>
              <p className="text-xs text-zinc-500 max-w-xs leading-relaxed">
                Les images générées via ComfyUI apparaîtront ici dès que le
                workflow local aura terminé.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {(activeJob.status === 'queued' ||
                activeJob.status === 'processing') && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-zinc-300">
                    <span>{activeJob.statusMessage}</span>
                    <span className="font-mono">{activeJob.progress}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-[#0B0C10] overflow-hidden">
                    <div
                      className="h-full bg-indigo-500 transition-all"
                      style={{ width: `${activeJob.progress}%` }}
                    />
                  </div>
                </div>
              )}

              {activeJob.status === 'failed' && (
                <div className="rounded-xl border border-red-500/25 bg-red-950/25 p-4 space-y-2">
                  <div className="text-xs font-semibold text-red-300">
                    Échec de la tâche
                  </div>
                  <p className="text-xs text-red-200/90 leading-relaxed">
                    {activeJob.error || activeJob.statusMessage}
                  </p>
                </div>
              )}

              {activeJob.outputImages.length > 0 ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-3">
                    {activeJob.outputImages.map((img) => (
                      <div
                        key={img.id}
                        className="rounded-xl overflow-hidden border border-white/10 bg-[#0B0C10]"
                      >
                        <img
                          src={img.url}
                          alt={activeJob.prompt}
                          referrerPolicy="no-referrer"
                          className="w-full h-auto object-contain"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="text-xs text-zinc-400">
                    {activeJob.styleName} · {activeJob.modelName} ·{' '}
                    <span className="font-mono">
                      {activeJob.width}×{activeJob.height} · seed{' '}
                      {activeJob.seed}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <a
                      href={activeJob.outputImages[0].url}
                      download={activeJob.outputImages[0].filename}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-500"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Télécharger</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleGenerate()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-white/10 bg-[#1B1F2B] text-zinc-200 hover:bg-[#232838] cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Recommencer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleFavorite()}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                        activeJob.isFavorite
                          ? 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                          : 'bg-[#1B1F2B] border-white/10 text-zinc-200 hover:bg-[#232838]'
                      }`}
                    >
                      <Heart
                        className={`w-3.5 h-3.5 ${
                          activeJob.isFavorite ? 'fill-rose-400 text-rose-400' : ''
                        }`}
                      />
                      <span>{activeJob.isFavorite ? 'Favori' : 'Enregistrer'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteResult()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-red-500/20 bg-red-950/20 text-red-300 hover:bg-red-950/35 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Supprimer</span>
                    </button>
                  </div>
                </div>
              ) : (
                activeJob.status !== 'failed' && (
                  <div className="aspect-[3/4] rounded-xl border border-white/10 bg-[#0B0C10] flex items-center justify-center">
                    <Loader2 className="w-7 h-7 text-indigo-400 animate-spin" />
                  </div>
                )
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
