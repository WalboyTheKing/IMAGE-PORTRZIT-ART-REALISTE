import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  Loader2,
  Square,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  EvaluationChecklist,
  GenerationJob,
  ProviderInfo,
  StylePreset,
  SubjectCustomization,
  UploadedReference,
} from '../../shared/types.ts';
import { studioApi } from '../api.ts';
import { ReferenceUploader } from '../components/ReferenceUploader.tsx';
import { StyleLibraryPicker } from '../components/StyleLibraryPicker.tsx';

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

export function TransformView({
  styles,
  providers,
  uploads,
  initialStyleId,
  initialPrompt,
  onUploadsChanged,
  onJobFinished,
}: TransformViewProps) {
  const [sourceUploadId, setSourceUploadId] = useState<string | undefined>(
    undefined
  );
  const [styleId, setStyleId] = useState(
    initialStyleId || 'african-semi-realistic'
  );
  const [optionalNote, setOptionalNote] = useState(initialPrompt || '');
  const [compareRatio, setCompareRatio] = useState(50);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeJob, setActiveJob] = useState<GenerationJob | null>(null);
  const [savingEval, setSavingEval] = useState(false);

  const sourceUpload = uploads.find((u) => u.id === sourceUploadId);
  const comfy = providers.find((p) => p.id === 'comfyui-local');

  useEffect(() => {
    if (initialStyleId) {
      setStyleId(initialStyleId);
    }
  }, [initialStyleId]);

  useEffect(() => {
    if (typeof initialPrompt === 'string') {
      setOptionalNote(initialPrompt);
    }
  }, [initialPrompt]);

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

  async function handleTransform() {
    setError(null);
    if (!sourceUploadId) {
      setError('Importez ou sélectionnez d’abord la photo à transformer.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await studioApi.createGeneration({
        mode: 'img2img',
        autoOrchestrate: true,
        styleId,
        prompt: optionalNote.trim(),
        providerId: 'comfyui-local',
        referenceImageId: sourceUploadId,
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
    const nextEval: EvaluationChecklist = {
      ...current,
      [field]: current[field] === val ? null : val,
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

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-7 space-y-5">
        <div className="rounded-xl border border-white/8 bg-[#12141B] p-4 sm:p-5 space-y-3">
          <ReferenceUploader
            title="01. Importer votre photo"
            helperText="La personne, la coiffure, les vêtements et le cadrage d’origine sont automatiquement analysés et préservés sans réglage manuel."
            uploads={uploads}
            selectedUploadId={sourceUploadId}
            onSelectUpload={(u) => setSourceUploadId(u?.id)}
            onUploadsChanged={onUploadsChanged}
          />
          {sourceUpload?.width && sourceUpload?.height && (
            <div className="text-xs text-zinc-400 tabular-nums">
              Format original détecté : {sourceUpload.width}×{sourceUpload.height} px
            </div>
          )}
        </div>

        <div className="rounded-xl border border-white/8 bg-[#12141B] p-4 sm:p-5 space-y-5">
          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-zinc-100">
              02. Choisir le style artistique
            </h2>
            <StyleLibraryPicker
              styles={styles}
              selectedStyleId={styleId}
              onSelect={(style) => setStyleId(style.id)}
            />
          </div>

          <div className="space-y-2 pt-3 border-t border-white/8">
            <label
              htmlFor="transform-optional-note"
              className="block text-sm font-semibold text-zinc-100"
            >
              03. Description facultative
            </label>
            <textarea
              id="transform-optional-note"
              rows={2}
              value={optionalNote}
              onChange={(e) => setOptionalNote(e.target.value)}
              placeholder="Optionnel — ex. Fond studio doux, lumière chaleureuse. Laissez vide pour une transformation 100 % automatique."
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[#0B0C10] border border-white/10 text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500 leading-relaxed"
            />
          </div>
        </div>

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
            className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-500 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {submitting || isRunning ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Wand2 className="w-4 h-4" />
            )}
            <span>
              {isRunning
                ? 'Transformation en cours...'
                : 'Transformer ma photo'}
            </span>
          </button>

          {isRunning && (
            <button
              type="button"
              onClick={() => void handleCancel()}
              className="inline-flex items-center gap-1.5 px-4 py-3 text-xs font-medium rounded-xl border border-white/15 bg-[#1B1F2B] text-zinc-200 hover:bg-[#242938] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Annuler</span>
            </button>
          )}

          {comfy && comfy.status !== 'ready' && (
            <span className="text-xs text-amber-300">
              Connectez ComfyUI (GPU Colab ou CPU local) dans Paramètres pour démarrer.
            </span>
          )}
        </div>
      </div>

      <div className="xl:col-span-5 xl:sticky xl:top-6 space-y-4">
        <div className="rounded-xl border border-white/8 bg-[#12141B] p-4 sm:p-5 space-y-4">
          <h3 className="text-sm font-semibold text-zinc-100">
            Comparaison Avant / Après
          </h3>

          {!sourceUpload && !resultImg ? (
            <div className="aspect-[3/4] rounded-xl border border-dashed border-white/10 bg-[#0B0C10] flex items-center justify-center p-6 text-center text-xs text-zinc-500">
              Importez une photo puis cliquez sur « Transformer ma photo » pour voir le portrait numérique final.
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
                    <span className="font-mono tabular-nums">
                      {activeJob.progress}%
                    </span>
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
                    alt="Portrait numérique généré"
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
                    <span>Photo réelle</span>
                    <span>Glisser pour comparer</span>
                    <span>Portrait numérique</span>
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

                {activeJob?.qualityReport && (
                  <div className="rounded-lg border border-white/8 bg-[#0B0C10] p-3 space-y-1.5 text-xs">
                    <div className="flex items-center gap-1.5 font-medium text-zinc-200">
                      {activeJob.qualityReport.issuesDetected.length === 0 ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      )}
                      <span>Contrôle qualité automatique</span>
                    </div>
                    <p className="text-zinc-400 leading-relaxed">
                      {activeJob.qualityReport.summary}
                    </p>
                    {activeJob.qualityReport.issuesDetected.length > 0 && (
                      <div className="text-amber-300">
                        Points relevés :{' '}
                        {activeJob.qualityReport.issuesDetected.join(' · ')}
                      </div>
                    )}
                    {activeJob.autoRetryCount ? (
                      <div className="text-[11px] text-indigo-300">
                        Une correction automatique de fidélité a été appliquée.
                      </div>
                    ) : null}
                  </div>
                )}

                {activeJob && (
                  <div className="rounded-lg border border-white/8 bg-[#0B0C10] p-3 space-y-2">
                    <div className="text-xs font-medium text-zinc-200">
                      Votre validation (4 critères)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          ['identityOk', 'Visage fidèle'],
                          ['hairOk', 'Coiffure intacte'],
                          ['clothingOk', 'Vêtements exacts'],
                          ['styleOk', 'Rendu peinture'],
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
                                onClick={() =>
                                  void handleUpdateEvaluation(key, true)
                                }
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
                                onClick={() =>
                                  void handleUpdateEvaluation(key, false)
                                }
                                title="À revoir"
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
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-500 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Télécharger</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleDeleteOutput()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-red-500/20 bg-red-950/20 text-red-300 hover:bg-red-950/35 cursor-pointer whitespace-nowrap"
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
