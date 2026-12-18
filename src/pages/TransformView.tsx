import { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Info,
  Loader2,
  Shuffle,
  Sparkles,
  Square,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  RECOMMENDED_PORTRAIT_PROMPTS,
  WORKFLOW_PROFILES,
} from '../../shared/styles.ts';
import type {
  ControlNetType,
  EvaluationChecklist,
  GenerationJob,
  ImageWorkflowProfile,
  ProviderInfo,
  StylePreset,
  SubjectCustomization,
  UploadedReference,
} from '../../shared/types.ts';
import { studioApi } from '../api.ts';
import { ReferenceUploader } from '../components/ReferenceUploader.tsx';
import { StyleLibraryPicker } from '../components/StyleLibraryPicker.tsx';
import { SubjectCustomizer } from '../components/SubjectCustomizer.tsx';

interface TransformViewProps {
  styles: StylePreset[];
  providers: ProviderInfo[];
  uploads: UploadedReference[];
  initialStyleId?: string;
  initialPrompt?: string;
  initialSubjectType?: SubjectCustomization['subjectType'];
  onUploadsChanged: () => Promise<void> | void;
  onJobFinished: () => Promise<void> | void;
}

const PROFILE_ORDER: ImageWorkflowProfile[] = [
  'portrait_identity',
  'cpu_fast',
  'artistic_painting',
];

export function TransformView({
  styles,
  providers,
  uploads,
  initialStyleId,
  initialPrompt,
  initialSubjectType,
  onUploadsChanged,
  onJobFinished,
}: TransformViewProps) {
  const [sourceUploadId, setSourceUploadId] = useState<string | undefined>(
    undefined
  );
  const [profile, setProfile] =
    useState<ImageWorkflowProfile>('portrait_identity');
  const [styleId, setStyleId] = useState(
    initialStyleId || 'african-semi-realistic'
  );
  const [instructions, setInstructions] = useState(
    initialPrompt || RECOMMENDED_PORTRAIT_PROMPTS.positive
  );
  const [negativePrompt, setNegativePrompt] = useState(
    RECOMMENDED_PORTRAIT_PROMPTS.negative
  );

  const [denoiseStrength, setDenoiseStrength] = useState(0.28);
  const [steps, setSteps] = useState(20);
  const [targetSize, setTargetSize] = useState<'fast-cpu' | 'portrait' | 'square'>('portrait');
  const [cfgScale, setCfgScale] = useState(5.5);

  const [useIPAdapter, setUseIPAdapter] = useState(true);
  const [ipAdapterStrength, setIpAdapterStrength] = useState(0.55);
  const [controlNetType, setControlNetType] =
    useState<ControlNetType>('canny');
  const [controlNetStrength, setControlNetStrength] = useState(0.65);

  const [seedMode, setSeedMode] = useState<'random' | 'fixed'>('random');
  const [fixedSeed, setFixedSeed] = useState<number>(123456789);
  const [compareRatio, setCompareRatio] = useState(50);

  const [customization, setCustomization] = useState<SubjectCustomization>({
    subjectType: initialSubjectType || 'libre',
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
  const [savingEval, setSavingEval] = useState(false);

  const sourceUpload = uploads.find((u) => u.id === sourceUploadId);
  const comfy = providers.find((p) => p.id === 'comfyui-local');
  const hasIPAdapter = Boolean(comfy?.capabilities.ipAdapterDetected);
  const hasControlNet = Boolean(comfy?.capabilities.controlNetDetected);

  useEffect(() => {
    if (initialStyleId) {
      setStyleId(initialStyleId);
    }
  }, [initialStyleId]);

  useEffect(() => {
    if (initialPrompt) {
      setInstructions(initialPrompt);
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
        // Ignore transient poll errors
      }
    }, 1200);

    return () => window.clearInterval(timer);
  }, [activeJob, onJobFinished]);

  function applyWorkflowProfile(nextProfileId: ImageWorkflowProfile) {
    const cfg = WORKFLOW_PROFILES[nextProfileId];
    setProfile(nextProfileId);
    setSteps(cfg.steps);
    setCfgScale(cfg.cfg);
    setDenoiseStrength(cfg.denoise);
    setUseIPAdapter(cfg.useIPAdapter);
    setIpAdapterStrength(cfg.ipAdapterStrength || 0.55);
    setControlNetType(cfg.controlNetType);
    setControlNetStrength(cfg.controlNetStrength || 0.65);
    setTargetSize(nextProfileId === 'cpu_fast' ? 'fast-cpu' : 'portrait');
  }

  function handleSelectStyle(style: StylePreset) {
    setStyleId(style.id);
    if (profile === 'cpu_fast') {
      setDenoiseStrength(Math.min(0.28, style.recommendedDenoise));
    } else {
      setDenoiseStrength(Math.min(0.45, style.recommendedDenoise));
    }
    setCfgScale(Math.min(6.5, style.recommendedCfg));
  }

  function applyRecommendedPrompts() {
    setInstructions(RECOMMENDED_PORTRAIT_PROMPTS.positive);
    setNegativePrompt(RECOMMENDED_PORTRAIT_PROMPTS.negative);
    setEnhanceNote(
      'Préréglage « Portrait fidèle » appliqué : préservation explicite du visage, de la coiffure d’origine et des vêtements.'
    );
  }

  async function handleAnalyzeAndEnhance() {
    setError(null);
    setEnhanceNote(null);
    if (!sourceUploadId) {
      setError('Importez d’abord votre photo réelle pour pouvoir l’analyser.');
      return;
    }
    setEnhancing(true);
    try {
      const res = await studioApi.enhancePrompt({
        prompt: instructions,
        styleId,
        referenceImageId: sourceUploadId,
        customization,
      });
      setInstructions(res.enhancedPrompt);
      if (res.suggestedNegative) {
        setNegativePrompt(res.suggestedNegative);
      }
      setEnhanceNote(
        res.usedAi
          ? 'Photo analysée : la coiffure, la tenue et les traits réels ont été verrouillés dans le prompt et le negative prompt.'
          : res.note || 'Prompt adapté localement.'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erreur d’analyse de la photo.'
      );
    } finally {
      setEnhancing(false);
    }
  }

  async function handleTransform() {
    setError(null);
    if (!sourceUploadId) {
      setError('Veuillez d’abord importer ou choisir une photo à transformer.');
      return;
    }

    const sizeMap = {
      'fast-cpu': { width: 384, height: 512, ratio: '3:4' as const },
      portrait: { width: 512, height: 640, ratio: '4:5' as const },
      square: { width: 512, height: 512, ratio: '1:1' as const },
    };
    const chosenSize = sizeMap[targetSize];
    const profileCfg = WORKFLOW_PROFILES[profile];

    setSubmitting(true);
    try {
      const res = await studioApi.createGeneration({
        mode: 'img2img',
        profile,
        prompt: instructions,
        negativePrompt: negativePrompt.trim() || undefined,
        styleId,
        providerId: 'comfyui-local',
        aspectRatio: chosenSize.ratio,
        width: chosenSize.width,
        height: chosenSize.height,
        steps,
        cfgScale,
        denoiseStrength,
        sampler: profileCfg.sampler,
        scheduler: profileCfg.scheduler,
        useIPAdapter,
        ipAdapterStrength,
        useControlNet: controlNetType !== 'none',
        controlNetType,
        controlNetStrength,
        seed: seedMode === 'fixed' ? fixedSeed : undefined,
        referenceImageId: sourceUploadId,
        customization,
      });
      setActiveJob(res.job);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de lancer la transformation.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateEvaluation(
    field: keyof Omit<EvaluationChecklist, 'notes' | 'updatedAt'>,
    val: boolean
  ) {
    if (!activeJob) {
      return;
    }
    const current: EvaluationChecklist = activeJob.evaluation ?? {
      identityOk: null,
      hairOk: null,
      clothingOk: null,
      styleOk: null,
    };
    const nextValue = current[field] === val ? null : val;
    const nextEval: EvaluationChecklist = {
      ...current,
      [field]: nextValue,
    };
    setSavingEval(true);
    try {
      const res = await studioApi.evaluateGalleryItem(activeJob.id, nextEval);
      setActiveJob(res.item);
      await onJobFinished();
    } finally {
      setSavingEval(false);
    }
  }

  async function handleCancel() {
    if (!activeJob) {
      return;
    }
    const res = await studioApi.cancelGeneration(activeJob.id);
    setActiveJob(res.job);
    await onJobFinished();
  }

  async function handleDeleteOutput() {
    if (!activeJob) {
      return;
    }
    await studioApi.deleteGalleryItem(activeJob.id);
    setActiveJob(null);
    await onJobFinished();
  }

  const isRunning =
    activeJob?.status === 'queued' || activeJob?.status === 'processing';
  const resultImg = activeJob?.outputImages[0];

  const wantsGuidance = useIPAdapter || controlNetType !== 'none';
  const missingGuidance =
    (useIPAdapter && !hasIPAdapter) ||
    (controlNetType !== 'none' && !hasControlNet);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-7 space-y-5">
        <div className="rounded-xl border border-white/8 bg-[#12141B] p-4 sm:p-5 space-y-4">
          <ReferenceUploader
            title="1. Photo réelle à transformer"
            helperText="Le format d’origine est respecté sans rognage (crop désactivé) pour ne jamais couper le front, les cheveux ou les côtés sur une photo de famille."
            uploads={uploads}
            selectedUploadId={sourceUploadId}
            onSelectUpload={(u) => setSourceUploadId(u?.id)}
            onUploadsChanged={onUploadsChanged}
          />

          {sourceUpload?.width && sourceUpload?.height && (
            <div className="text-[11px] font-mono text-zinc-400">
              Photo détectée : {sourceUpload.width}×{sourceUpload.height} px ·
              Redimensionnement proportionnel automatique (aucun rognage)
            </div>
          )}
        </div>

        <div className="rounded-xl border border-white/8 bg-[#12141B] p-4 sm:p-5 space-y-4">
          <div>
            <div className="text-xs font-semibold text-zinc-100 mb-1">
              2. Profil de génération (CPU local vs GPU T4)
            </div>
            <p className="text-xs text-zinc-400 mb-3">
              Séparez identité, structure et style selon la machine connectée.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {PROFILE_ORDER.map((id) => {
                const cfg = WORKFLOW_PROFILES[id];
                const active = profile === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => applyWorkflowProfile(id)}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-indigo-500 bg-indigo-950/35'
                        : 'border-white/8 bg-[#0B0C10] hover:border-white/20'
                    }`}
                  >
                    <div className="text-xs font-semibold text-zinc-100">
                      {cfg.label}
                    </div>
                    <div className="text-[11px] text-indigo-300 mt-0.5">
                      {cfg.subtitle}
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-1.5 leading-relaxed">
                      {cfg.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {comfy && wantsGuidance && missingGuidance && (
            <div className="rounded-lg border border-amber-500/25 bg-amber-950/20 p-3 flex items-start gap-2.5 text-xs text-amber-200 leading-relaxed">
              <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                Sur le serveur ComfyUI connecté ({comfy.activeEndpointRole === 'gpu' ? 'GPU' : 'CPU local'}),{' '}
                {!hasIPAdapter && !hasControlNet
                  ? 'IP-Adapter et ControlNet ne sont pas encore installés : le studio appliquera un repli automatique vers img2img proportionnel (pensez à garder un Denoise ≤ 0.28 sur CPU ou à relier un GPU Colab T4 dans Paramètres).'
                  : !hasIPAdapter
                    ? 'IP-Adapter n’est pas encore détecté (ControlNet seul sera activé).'
                    : 'ControlNet n’est pas encore détecté (IP-Adapter seul sera activé).'}
              </span>
            </div>
          )}

          <StyleLibraryPicker
            styles={styles}
            selectedStyleId={styleId}
            onSelect={handleSelectStyle}
          />

          <div className="space-y-2 pt-2 border-t border-white/8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="transform-instructions"
                className="text-xs font-medium text-zinc-300"
              >
                Description fidèle de votre photo et du rendu voulu
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={applyRecommendedPrompts}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-white/15 bg-[#1B1F2B] text-zinc-200 hover:bg-[#232838] cursor-pointer whitespace-nowrap"
                >
                  <span>Prompt fidèle recommandé</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleAnalyzeAndEnhance()}
                  disabled={enhancing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-indigo-500/50 bg-indigo-600/20 text-indigo-200 hover:bg-indigo-600/35 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {enhancing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>Analyser ma photo</span>
                </button>
              </div>
            </div>
            <textarea
              id="transform-instructions"
              rows={3}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[#0B0C10] border border-white/10 text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500 leading-relaxed"
            />
            {enhanceNote && (
              <p className="text-xs text-indigo-300">{enhanceNote}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="transform-negative"
              className="block text-xs font-medium text-zinc-300 mb-1"
            >
              Éléments à interdire (Negative prompt)
            </label>
            <input
              id="transform-negative"
              type="text"
              value={negativePrompt}
              onChange={(e) => setNegativePrompt(e.target.value)}
              placeholder="changed hairstyle, added braids, cornrows, altered face..."
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="space-y-3 pt-2 border-t border-white/8">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-zinc-300">
                <span>Intensité de transformation (Denoise)</span>
                <span className="font-mono">{denoiseStrength.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.15}
                max={0.75}
                step={0.01}
                value={denoiseStrength}
                onChange={(e) =>
                  setDenoiseStrength(Number.parseFloat(e.target.value))
                }
                className="w-full accent-indigo-500"
              />
              <div className="flex justify-between text-[11px] text-zinc-500">
                <span>0.22–0.28 · Pur img2img fidèle</span>
                <span>0.35 · Avec ControlNet + IP-Adapter</span>
                <span>0.45+ · Style marqué</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-white/8">
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs font-medium text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useIPAdapter}
                    onChange={(e) => setUseIPAdapter(e.target.checked)}
                    className="accent-indigo-500"
                  />
                  <span>
                    Identité (IP-Adapter){' '}
                    <span className="text-zinc-500 font-normal">
                      {hasIPAdapter ? '· disponible' : '· non installé'}
                    </span>
                  </span>
                </label>
                {useIPAdapter && (
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400">
                      <span>Force IP-Adapter</span>
                      <span className="font-mono">
                        {ipAdapterStrength.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={1.0}
                      step={0.05}
                      value={ipAdapterStrength}
                      onChange={(e) =>
                        setIpAdapterStrength(Number.parseFloat(e.target.value))
                      }
                      className="w-full accent-indigo-500"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-medium text-zinc-200">
                  <span>
                    Structure (ControlNet){' '}
                    <span className="text-zinc-500 font-normal">
                      {hasControlNet ? '· disponible' : '· non installé'}
                    </span>
                  </span>
                </div>
                <select
                  value={controlNetType}
                  onChange={(e) =>
                    setControlNetType(e.target.value as ControlNetType)
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100 focus:outline-none focus:border-indigo-500"
                >
                  <option value="canny">Canny (contours, visage & coiffure)</option>
                  <option value="depth">Depth (volumes & profondeur)</option>
                  <option value="none">Désactivé (img2img seul)</option>
                </select>
                {controlNetType !== 'none' && (
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400">
                      <span>Force ControlNet</span>
                      <span className="font-mono">
                        {controlNetStrength.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={1.0}
                      step={0.05}
                      value={controlNetStrength}
                      onChange={(e) =>
                        setControlNetStrength(Number.parseFloat(e.target.value))
                      }
                      className="w-full accent-indigo-500"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-white/8">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Budget de résolution
              </label>
              <select
                value={targetSize}
                onChange={(e) =>
                  setTargetSize(
                    e.target.value as 'fast-cpu' | 'portrait' | 'square'
                  )
                }
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="portrait">Équilibré (512×640 max)</option>
                <option value="fast-cpu">Rapide CPU (384×512 max)</option>
                <option value="square">Carré max (512×512)</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs text-zinc-300 mb-1.5">
                <span>Étapes (Steps)</span>
                <span className="font-mono">{steps}</span>
              </div>
              <input
                type="range"
                min={10}
                max={35}
                step={1}
                value={steps}
                onChange={(e) => setSteps(Number.parseInt(e.target.value, 10))}
                className="w-full accent-indigo-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs text-zinc-300 mb-1.5">
                <span>Guidage (CFG)</span>
                <span className="font-mono">{cfgScale.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={3}
                max={10}
                step={0.5}
                value={cfgScale}
                onChange={(e) =>
                  setCfgScale(Number.parseFloat(e.target.value))
                }
                className="w-full accent-indigo-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs text-zinc-300 mb-1.5">
                <span>Graine (Seed)</span>
                <button
                  type="button"
                  onClick={() =>
                    setSeedMode((m) => (m === 'random' ? 'fixed' : 'random'))
                  }
                  className="text-[11px] text-indigo-300 hover:text-indigo-200 cursor-pointer"
                >
                  {seedMode === 'random' ? 'Aléatoire' : 'Fixe'}
                </button>
              </div>
              {seedMode === 'random' ? (
                <button
                  type="button"
                  onClick={() => {
                    setFixedSeed(Math.floor(Math.random() * 2_147_483_647));
                    setSeedMode('fixed');
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs rounded-lg border border-white/10 bg-[#0B0C10] text-zinc-300 hover:border-white/25 cursor-pointer"
                >
                  <Shuffle className="w-3 h-3" />
                  <span>Fixer une seed</span>
                </button>
              ) : (
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    max={2147483647}
                    value={fixedSeed}
                    onChange={(e) =>
                      setFixedSeed(
                        Math.max(0, Number.parseInt(e.target.value || '0', 10))
                      )
                    }
                    className="w-full px-2 py-1.5 text-xs font-mono rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setFixedSeed(Math.floor(Math.random() * 2_147_483_647))
                    }
                    title="Nouvelle seed aléatoire"
                    className="p-2 rounded-lg border border-white/10 bg-[#0B0C10] text-zinc-300 hover:text-white cursor-pointer"
                  >
                    <Shuffle className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        <SubjectCustomizer value={customization} onChange={setCustomization} />

        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-950/25 px-3.5 py-2.5 text-xs text-red-300 leading-relaxed">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleTransform()}
            disabled={submitting || isRunning}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-500 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {submitting || isRunning ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Wand2 className="w-4 h-4" />
            )}
            <span>
              {isRunning
                ? 'Transformation en cours...'
                : 'Lancer la transformation'}
            </span>
          </button>

          {isRunning && (
            <button
              type="button"
              onClick={() => void handleCancel()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium rounded-xl border border-white/15 bg-[#1B1F2B] text-zinc-200 hover:bg-[#242938] cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Annuler</span>
            </button>
          )}

          {comfy && comfy.status !== 'ready' && (
            <span className="text-xs text-amber-300">
              Moteur ComfyUI requis (CPU local ou GPU Colab) pour exécuter la transformation.
            </span>
          )}
        </div>
      </div>

      <div className="xl:col-span-5 xl:sticky xl:top-6 space-y-4">
        <div className="rounded-xl border border-white/8 bg-[#12141B] p-4 sm:p-5 space-y-4">
          <h3 className="text-sm font-semibold text-zinc-100">
            Comparaison Original / Résultat
          </h3>

          {!sourceUpload && !resultImg ? (
            <div className="aspect-[3/4] rounded-xl border border-dashed border-white/10 bg-[#0B0C10] flex items-center justify-center p-6 text-center text-xs text-zinc-500">
              Importez une photo à gauche pour prévisualiser l’original et
              comparer le résultat transformé.
            </div>
          ) : sourceUpload && !resultImg ? (
            <div className="space-y-3">
              <div className="aspect-[3/4] rounded-xl overflow-hidden border border-white/10 bg-[#0B0C10] relative">
                <img
                  src={sourceUpload.url}
                  alt={sourceUpload.label}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
              {isRunning && activeJob && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-zinc-300">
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
              {activeJob?.status === 'failed' && (
                <div className="rounded-lg border border-red-500/25 bg-red-950/25 p-3 text-xs text-red-300">
                  {activeJob.error || activeJob.statusMessage}
                </div>
              )}
            </div>
          ) : (
            resultImg &&
            sourceUpload && (
              <div className="space-y-3">
                <div className="relative aspect-[3/4] rounded-xl overflow-hidden border border-white/10 bg-[#0B0C10] select-none">
                  <img
                    src={resultImg.url}
                    alt="Résultat transformé"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-contain"
                  />
                  <div
                    className="absolute inset-0 overflow-hidden"
                    style={{ clipPath: `inset(0 ${100 - compareRatio}% 0 0)` }}
                  >
                    <img
                      src={sourceUpload.url}
                      alt="Photo originale"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-white/80 pointer-events-none"
                    style={{ left: `${compareRatio}%` }}
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-zinc-400">
                    <span>Original</span>
                    <span>Glisser pour comparer</span>
                    <span>Transformé</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={compareRatio}
                    onChange={(e) =>
                      setCompareRatio(Number.parseInt(e.target.value, 10))
                    }
                    className="w-full accent-indigo-500"
                    aria-label="Curseur de comparaison avant après"
                  />
                </div>

                {activeJob && (
                  <div className="rounded-lg border border-white/8 bg-[#0B0C10] p-3 space-y-2">
                    <div className="text-[11px] text-zinc-400 font-mono">
                      {activeJob.width}×{activeJob.height} · Seed {activeJob.seed}{' '}
                      {activeJob.engineModulesUsed?.length
                        ? `· ${activeJob.engineModulesUsed.join(' + ')}`
                        : ''}
                    </div>
                    <div className="text-xs font-medium text-zinc-200">
                      Grille d’évaluation rapide (4 critères)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          ['identityOk', 'Identité / Visage'],
                          ['hairOk', 'Coiffure d’origine'],
                          ['clothingOk', 'Vêtements fidèles'],
                          ['styleOk', 'Style peinture'],
                        ] as const
                      ).map(([key, label]) => {
                        const val = activeJob.evaluation?.[key] ?? null;
                        return (
                          <div
                            key={key}
                            className="flex items-center justify-between gap-1.5 rounded-lg border border-white/8 bg-[#12141B] px-2.5 py-1.5 text-[11px]"
                          >
                            <span className="text-zinc-300 truncate">{label}</span>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={savingEval}
                                onClick={() => void handleUpdateEvaluation(key, true)}
                                title="Valider"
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
                                disabled={savingEval}
                                onClick={() => void handleUpdateEvaluation(key, false)}
                                title="À corriger"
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
                )}

                <div className="flex flex-wrap gap-2">
                  <a
                    href={resultImg.url}
                    download={resultImg.filename}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-500"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Télécharger</span>
                  </a>
                  {activeJob && (
                    <button
                      type="button"
                      onClick={() => {
                        setFixedSeed(activeJob.seed);
                        setSeedMode('fixed');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-white/10 bg-[#1B1F2B] text-zinc-200 hover:bg-[#232838] cursor-pointer"
                    >
                      <span>Garder cette seed</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDeleteOutput()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-red-500/20 bg-red-950/20 text-red-300 hover:bg-red-950/35 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Supprimer</span>
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
