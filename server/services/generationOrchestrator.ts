import crypto from 'node:crypto';
import {
  ASPECT_RATIOS,
  STYLE_PRESETS,
  WORKFLOW_PROFILES,
} from '../../shared/styles.ts';
import type {
  ControlNetType,
  CreateGenerationInput,
  GeneratedOutputImage,
  GenerationJob,
  ImageAnalysisResult,
  ProviderInfo,
  QualityEvaluationReport,
  WorkflowSelectionDecision,
} from '../../shared/types.ts';
import { analyzeReferencePhoto } from '../ai/imageAnalyzer.ts';
import { buildOrchestratedPrompt } from '../ai/promptEngine.ts';
import { evaluateGeneratedPortrait } from '../ai/qualityEvaluator.ts';
import { selectOptimalWorkflow } from '../ai/workflowSelector.ts';
import { compileStudioPrompt } from '../promptBuilder.ts';
import type { AIProvider } from '../providers/types.ts';
import {
  computeProportionalDimensions,
  readImageDimensionsFromBuffer,
  type StorageRepository,
} from '../repository.ts';
import { GenerationQueue } from './generationQueue.ts';
import { buildModelRegistryFromObjectInfo } from './modelRegistry.ts';

export class GenerationOrchestrator {
  private readonly repo: StorageRepository;
  private readonly providers: Map<string, AIProvider>;
  private readonly queue = new GenerationQueue();
  private readonly allowAiVision: boolean;

  constructor(
    repo: StorageRepository,
    providers: AIProvider[],
    allowAiVision = true
  ) {
    this.repo = repo;
    this.providers = new Map(providers.map((p) => [p.id, p]));
    this.allowAiVision = allowAiVision;
  }

  async getProvidersStatus(
    hasGeminiAssistantKey: boolean
  ): Promise<ProviderInfo[]> {
    const settings = await this.repo.getSettings();
    const statuses = await Promise.all(
      Array.from(this.providers.values()).map((provider) =>
        provider.getStatus(settings)
      )
    );

    statuses.push({
      id: 'gemini-prompt-assistant',
      name: 'Assistant d’analyse & contrôle qualité (Gemini 4 Hydrogen)',
      type: 'assistant',
      status: hasGeminiAssistantKey ? 'ready' : 'unavailable',
      message: hasGeminiAssistantKey
        ? 'Disponible pour analyser la photo d’origine et vérifier la fidélité après génération.'
        : 'Clé GEMINI_API_KEY absente : l’orchestrateur utilise l’analyse structurelle locale.',
      models: hasGeminiAssistantKey ? ['gemini-4-hydrogen'] : [],
      capabilities: {
        txt2img: false,
        img2img: false,
        referenceGuidance: false,
        inpaint: false,
      },
      costNotice: 'Analyse texte/vision uniquement (aucune génération payante).',
    });

    return statuses;
  }

  async enqueueGeneration(input: CreateGenerationInput): Promise<GenerationJob> {
    const providerId = input.providerId || 'comfyui-local';
    const provider = this.providers.get(providerId);
    if (!provider) {
      throw new Error(`Fournisseur inconnu : ${providerId}`);
    }

    const fingerprint = JSON.stringify({
      mode: input.mode,
      profile: input.profile ?? '',
      prompt: (input.prompt || '').trim(),
      styleId: input.styleId,
      referenceImageId: input.referenceImageId ?? '',
      providerId,
      denoise: input.denoiseStrength ?? '',
      seed: input.seed ?? '',
    });
    this.queue.assertNotDuplicate(fingerprint);

    const settings = await this.repo.getSettings();
    const providerStatus = await provider.getStatus(settings);
    if (providerStatus.status !== 'ready') {
      throw new Error(providerStatus.message);
    }

    let referenceRecord = undefined;
    let referenceBuffer = undefined;

    if (input.mode === 'img2img' || input.mode === 'reference') {
      if (!input.referenceImageId) {
        throw new Error(
          'Une image source ou de référence est requise pour ce mode.'
        );
      }
      referenceRecord = await this.repo.getUploadById(input.referenceImageId);
      if (!referenceRecord) {
        throw new Error('Image de référence introuvable.');
      }
      referenceBuffer = await this.repo.readUploadBytes(referenceRecord);
    }

    const style =
      STYLE_PRESETS.find((s) => s.id === input.styleId) ?? STYLE_PRESETS[0];

    const isAutoImg2Img =
      (input.mode === 'img2img' || input.mode === 'reference') &&
      input.autoOrchestrate !== false;

    const ratioObj =
      ASPECT_RATIOS.find((r) => r.id === input.aspectRatio) ?? ASPECT_RATIOS[0];

    let initialWidth = clampDimension(
      input.width ?? ratioObj.width,
      256,
      1024
    );
    let initialHeight = clampDimension(
      input.height ?? ratioObj.height,
      256,
      1024
    );

    if (referenceRecord && referenceBuffer) {
      const dims =
        referenceRecord.width && referenceRecord.height
          ? { width: referenceRecord.width, height: referenceRecord.height }
          : readImageDimensionsFromBuffer(
              referenceBuffer,
              referenceRecord.mimeType
            );
      if (dims) {
        const boxW = providerStatus.capabilities.sdxlReady ? 768 : 512;
        const boxH = providerStatus.capabilities.sdxlReady ? 1024 : 640;
        const prop = computeProportionalDimensions(
          dims.width,
          dims.height,
          input.width ?? boxW,
          input.height ?? boxH
        );
        initialWidth = prop.width;
        initialHeight = prop.height;
      }
    }

    const compiledFallback = compileStudioPrompt(
      input.prompt || '',
      style.id,
      input.negativePrompt,
      input.customization
    );

    const profileDefaults =
      input.profile && input.profile in WORKFLOW_PROFILES
        ? WORKFLOW_PROFILES[input.profile]
        : undefined;

    const seed =
      typeof input.seed === 'number' &&
      Number.isFinite(input.seed) &&
      input.seed >= 0
        ? Math.floor(input.seed)
        : Math.floor(Math.random() * 2_147_483_647);

    const now = new Date().toISOString();
    const job: GenerationJob = {
      id: `job_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      ownerId: 'local-studio-user',
      mode: input.mode,
      profile: input.profile,
      status: 'queued',
      progress: 5,
      statusMessage: isAutoImg2Img
        ? 'Analyse automatique de la photo en file d’attente...'
        : 'Tâche enregistrée dans la file d’attente...',
      providerId,
      modelName:
        input.checkpoint?.trim() ||
        settings.defaultCheckpoint ||
        providerStatus.models[0] ||
        'auto',
      prompt: (input.prompt || '').trim() || `Portrait fidèle (${style.name})`,
      compiledPrompt: compiledFallback.compiledPrompt,
      negativePrompt: compiledFallback.negativePrompt,
      styleId: style.id,
      styleName: style.name,
      aspectRatio: ratioObj.id,
      width: initialWidth,
      height: initialHeight,
      steps: clampNumber(
        input.steps ?? profileDefaults?.steps ?? style.recommendedSteps,
        8,
        60
      ),
      cfgScale: clampNumber(
        input.cfgScale ?? profileDefaults?.cfg ?? style.recommendedCfg,
        1,
        18
      ),
      denoiseStrength: clampNumber(
        input.denoiseStrength ??
          profileDefaults?.denoise ??
          style.recommendedDenoise,
        0.1,
        1.0
      ),
      sampler: input.sampler || profileDefaults?.sampler || 'dpmpp_2m',
      scheduler: input.scheduler || profileDefaults?.scheduler || 'karras',
      useIPAdapter: input.useIPAdapter ?? profileDefaults?.useIPAdapter ?? false,
      ipAdapterStrength: clampNumber(
        input.ipAdapterStrength ?? profileDefaults?.ipAdapterStrength ?? 0.55,
        0.1,
        1.2
      ),
      useControlNet:
        input.useControlNet ?? profileDefaults?.useControlNet ?? false,
      controlNetType: (input.controlNetType ??
        profileDefaults?.controlNetType ??
        'canny') as ControlNetType,
      controlNetStrength: clampNumber(
        input.controlNetStrength ??
          profileDefaults?.controlNetStrength ??
          0.65,
        0.1,
        1.2
      ),
      autoRetryCount: 0,
      seed,
      batchCount: clampNumber(input.batchCount ?? 1, 1, 4),
      referenceImageId: referenceRecord?.id,
      referenceImageUrl: referenceRecord?.url,
      customization: input.customization,
      outputImages: [],
      consentExternalTransfer: Boolean(input.consentExternalTransfer),
      isFavorite: false,
      createdAt: now,
      updatedAt: now,
    };

    await this.repo.createJob(job);

    void this.runOrchestratedJob(
      job,
      provider,
      providerStatus,
      input,
      referenceRecord && referenceBuffer
        ? { record: referenceRecord, buffer: referenceBuffer }
        : undefined
    );

    return job;
  }

  private async runOrchestratedJob(
    initialJob: GenerationJob,
    provider: AIProvider,
    initialProviderStatus: ProviderInfo,
    rawInput: CreateGenerationInput,
    referenceImage?: {
      record: NonNullable<
        Awaited<ReturnType<StorageRepository['getUploadById']>>
      >;
      buffer: Buffer;
    }
  ): Promise<void> {
    const controller = new AbortController();
    this.queue.registerController(initialJob.id, controller);

    try {
      const settings = await this.repo.getSettings();
      let workingJob = initialJob;
      let analysis: ImageAnalysisResult | undefined;
      let workflowDecision: WorkflowSelectionDecision | undefined;

      const isAutonomousTransform =
        (initialJob.mode === 'img2img' || initialJob.mode === 'reference') &&
        referenceImage &&
        rawInput.autoOrchestrate !== false;

      if (isAutonomousTransform && referenceImage) {
        await this.repo.updateJob(initialJob.id, (existing) => ({
          ...existing,
          status: 'processing',
          progress: 8,
          statusMessage:
            'Analyse automatique : visages, coiffure, vêtements et cadrage...',
          updatedAt: new Date().toISOString(),
        }));

        analysis = await analyzeReferencePhoto({
          buffer: referenceImage.buffer,
          mimeType: referenceImage.record.mimeType,
          recordedWidth: referenceImage.record.width,
          recordedHeight: referenceImage.record.height,
          userPrompt: rawInput.prompt,
          customization: rawInput.customization,
          allowAiVision: this.allowAiVision,
        });

        const registry =
          initialProviderStatus.capabilities.registry ??
          buildModelRegistryFromObjectInfo({
            endpointUrl: initialProviderStatus.endpoint || settings.comfyuiUrl,
            endpointRole: initialProviderStatus.activeEndpointRole ?? 'cpu',
            nodeSchemas: {},
          }).registry;
        // Inject discovered checkpoints when mock/non-ComfyUI provider doesn't expose registry
        if (
          registry.checkpoints.length === 0 &&
          initialProviderStatus.models.length > 0
        ) {
          registry.checkpoints = [...initialProviderStatus.models];
          registry.sd15Checkpoints = [...initialProviderStatus.models];
        }

        const style =
          STYLE_PRESETS.find((s) => s.id === initialJob.styleId) ??
          STYLE_PRESETS[0];

        workflowDecision = selectOptimalWorkflow({
          analysis,
          registry,
          preferredCheckpoint:
            rawInput.checkpoint?.trim() || settings.defaultCheckpoint,
          requestedProfile: rawInput.profile,
          styleRecommendedDenoise: style.recommendedDenoise,
        });

        const builtPrompt = buildOrchestratedPrompt({
          styleId: initialJob.styleId,
          userPrompt: rawInput.prompt,
          customNegative: rawInput.negativePrompt,
          analysis,
          customization: rawInput.customization,
        });

        workingJob =
          (await this.repo.updateJob(initialJob.id, (existing) => ({
            ...existing,
            status: 'processing',
            progress: 14,
            statusMessage: `Sélection autonome : ${workflowDecision!.workflowLabel}...`,
            internalWorkflow: workflowDecision!.workflowId,
            workflowReason: workflowDecision!.reason,
            modelName: workflowDecision!.checkpoint,
            compiledPrompt: builtPrompt.positivePrompt,
            negativePrompt: builtPrompt.negativePrompt,
            width: workflowDecision!.targetWidth,
            height: workflowDecision!.targetHeight,
            steps: workflowDecision!.steps,
            cfgScale: workflowDecision!.cfg,
            denoiseStrength: workflowDecision!.denoise,
            sampler: workflowDecision!.sampler,
            scheduler: workflowDecision!.scheduler,
            useIPAdapter:
              workflowDecision!.useIPAdapter || workflowDecision!.useFaceId,
            ipAdapterStrength: workflowDecision!.useFaceId
              ? workflowDecision!.faceIdStrength
              : workflowDecision!.ipAdapterStrength,
            useControlNet: workflowDecision!.useControlNet,
            controlNetType: workflowDecision!.controlNetType,
            controlNetStrength: workflowDecision!.controlNetStrength,
            imageAnalysis: analysis,
            updatedAt: new Date().toISOString(),
          }))) ?? initialJob;
      } else {
        workingJob =
          (await this.repo.updateJob(initialJob.id, (existing) => ({
            ...existing,
            status: 'processing',
            progress: 10,
            statusMessage: 'Initialisation du moteur de génération...',
            updatedAt: new Date().toISOString(),
          }))) ?? initialJob;
      }

      const executePass = async (
        jobPass: GenerationJob,
        decisionPass?: WorkflowSelectionDecision
      ) =>
        provider.execute({
          job: jobPass,
          settings,
          referenceImage,
          workflowDecision: decisionPass,
          signal: controller.signal,
          onProgress: async (progress, message, providerPromptId) => {
            await this.repo.updateJob(jobPass.id, (existing) => {
              if (existing.status === 'cancelled') {
                return existing;
              }
              return {
                ...existing,
                status: 'processing',
                progress: Math.max(existing.progress, Math.min(96, progress)),
                statusMessage: message,
                providerPromptId:
                  providerPromptId ?? existing.providerPromptId,
                updatedAt: new Date().toISOString(),
              };
            });
          },
        });

      let result = await executePass(workingJob, workflowDecision);
      let qualityReport: QualityEvaluationReport | undefined;
      let autoRetryCount = 0;

      if (
        isAutonomousTransform &&
        referenceImage &&
        result.images[0] &&
        !controller.signal.aborted
      ) {
        await this.repo.updateJob(workingJob.id, (existing) => ({
          ...existing,
          progress: 94,
          statusMessage:
            'Contrôle qualité automatique (identité, coiffure, composition)...',
          updatedAt: new Date().toISOString(),
        }));

        qualityReport = await evaluateGeneratedPortrait({
          originalBuffer: referenceImage.buffer,
          originalMimeType: referenceImage.record.mimeType,
          generatedBuffer: result.images[0].buffer,
          generatedExtension: result.images[0].extension,
          expectedWidth: workingJob.width,
          expectedHeight: workingJob.height,
          analysis,
          allowAutoRetry: true,
          allowAiVision: this.allowAiVision,
        });

        // At most 1 automatic retry if quality evaluator spots a fixable drift
        if (qualityReport.shouldRetry && workflowDecision) {
          autoRetryCount = 1;
          const tighterDecision: WorkflowSelectionDecision = {
            ...workflowDecision,
            denoise: Math.max(0.2, workflowDecision.denoise - 0.06),
            controlNetStrength: workflowDecision.useControlNet
              ? Math.min(0.75, workflowDecision.controlNetStrength + 0.15)
              : 0,
          };

          const retrySeed = Math.floor(Math.random() * 2_147_483_647);
          const retryJob: GenerationJob = {
            ...workingJob,
            seed: retrySeed,
            denoiseStrength: tighterDecision.denoise,
            controlNetStrength: tighterDecision.controlNetStrength,
            negativePrompt: qualityReport.retryAdjustmentNote
              ? `${workingJob.negativePrompt}, ${qualityReport.retryAdjustmentNote}`
              : workingJob.negativePrompt,
          };

          await this.repo.updateJob(workingJob.id, (existing) => ({
            ...existing,
            progress: 45,
            autoRetryCount: 1,
            seed: retrySeed,
            denoiseStrength: tighterDecision.denoise,
            controlNetStrength: tighterDecision.controlNetStrength,
            statusMessage:
              'Ajustement automatique de fidélité (nouvelle passe unique)...',
            updatedAt: new Date().toISOString(),
          }));

          result = await executePass(retryJob, tighterDecision);

          if (result.images[0]) {
            qualityReport = await evaluateGeneratedPortrait({
              originalBuffer: referenceImage.buffer,
              originalMimeType: referenceImage.record.mimeType,
              generatedBuffer: result.images[0].buffer,
              generatedExtension: result.images[0].extension,
              expectedWidth: retryJob.width,
              expectedHeight: retryJob.height,
              analysis,
              allowAutoRetry: false,
              allowAiVision: this.allowAiVision,
            });
          }
          workingJob = retryJob;
        }
      }

      const savedOutputs: GeneratedOutputImage[] = [];
      for (const img of result.images) {
        const saved = await this.repo.saveGeneratedImageBuffer({
          buffer: img.buffer,
          extension: img.extension,
        });
        savedOutputs.push({
          ...saved,
          width: img.width,
          height: img.height,
        });
      }

      const current = await this.repo.getJobById(workingJob.id);
      if (current?.status === 'cancelled') {
        return;
      }

      const completedAt = new Date().toISOString();
      await this.repo.updateJob(workingJob.id, (existing) => ({
        ...existing,
        status: 'completed',
        progress: 100,
        statusMessage: 'Portrait numérique prêt.',
        modelName: result.modelUsed,
        engineModulesUsed: result.engineModulesUsed,
        endpointUsed: result.endpointUsed,
        autoRetryCount,
        qualityReport,
        outputImages: savedOutputs,
        updatedAt: completedAt,
        completedAt,
      }));
    } catch (error) {
      const current = await this.repo.getJobById(initialJob.id);
      if (current?.status === 'cancelled') {
        return;
      }
      const errMessage =
        error instanceof Error
          ? error.message
          : 'Erreur inconnue pendant la génération.';
      await this.repo.updateJob(initialJob.id, (existing) => ({
        ...existing,
        status: 'failed',
        progress: 0,
        statusMessage: 'Échec de la génération.',
        error: errMessage,
        updatedAt: new Date().toISOString(),
      }));
    } finally {
      this.queue.releaseController(initialJob.id);
    }
  }

  async cancelJob(id: string): Promise<GenerationJob | null> {
    const job = await this.repo.getJobById(id);
    if (!job) {
      return null;
    }
    if (
      job.status === 'completed' ||
      job.status === 'failed' ||
      job.status === 'cancelled'
    ) {
      return job;
    }

    this.queue.abortController(id);

    if (job.providerPromptId) {
      const provider = this.providers.get(job.providerId);
      const settings = await this.repo.getSettings();
      if (provider) {
        await provider.cancel(job.providerPromptId, settings);
      }
    }

    return this.repo.updateJob(id, (existing) => ({
      ...existing,
      status: 'cancelled',
      statusMessage: 'Tâche annulée.',
      updatedAt: new Date().toISOString(),
    }));
  }

  async retryJob(id: string): Promise<GenerationJob> {
    const existing = await this.repo.getJobById(id);
    if (!existing) {
      throw new Error('Tâche introuvable.');
    }
    return this.enqueueGeneration({
      mode: existing.mode,
      profile: existing.profile,
      autoOrchestrate: true,
      prompt: existing.prompt,
      negativePrompt: undefined,
      styleId: existing.styleId,
      providerId: existing.providerId,
      checkpoint: existing.modelName,
      aspectRatio: existing.aspectRatio,
      width: existing.width,
      height: existing.height,
      steps: existing.steps,
      cfgScale: existing.cfgScale,
      denoiseStrength: existing.denoiseStrength,
      sampler: existing.sampler,
      scheduler: existing.scheduler,
      useIPAdapter: existing.useIPAdapter,
      ipAdapterStrength: existing.ipAdapterStrength,
      useControlNet: existing.useControlNet,
      controlNetType: existing.controlNetType,
      controlNetStrength: existing.controlNetStrength,
      seed: existing.seed,
      batchCount: existing.batchCount,
      referenceImageId: existing.referenceImageId,
      customization: existing.customization,
      consentExternalTransfer: existing.consentExternalTransfer,
    });
  }
}

function clampDimension(val: number, min: number, max: number): number {
  const num = Number.isFinite(val) ? Math.round(val / 8) * 8 : 512;
  return Math.max(min, Math.min(max, num));
}

function clampNumber(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) {
    return min;
  }
  return Math.max(min, Math.min(max, val));
}
