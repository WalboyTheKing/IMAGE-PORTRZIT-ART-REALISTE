import crypto from 'node:crypto';
import {
  ASPECT_RATIOS,
  STYLE_PRESETS,
  WORKFLOW_PROFILES,
} from '../shared/styles.ts';
import type {
  ControlNetType,
  CreateGenerationInput,
  GeneratedOutputImage,
  GenerationJob,
  ImageWorkflowProfile,
  ProviderInfo,
} from '../shared/types.ts';
import { compileStudioPrompt } from './promptBuilder.ts';
import type { AIProvider } from './providers/types.ts';
import {
  computeProportionalDimensions,
  readImageDimensionsFromBuffer,
  type StorageRepository,
} from './repository.ts';

export class GenerationJobManager {
  private readonly repo: StorageRepository;
  private readonly providers: Map<string, AIProvider>;
  private readonly activeControllers = new Map<string, AbortController>();
  private readonly recentFingerprints = new Map<string, number>();

  constructor(repo: StorageRepository, providers: AIProvider[]) {
    this.repo = repo;
    this.providers = new Map(providers.map((p) => [p.id, p]));
  }

  async getProvidersStatus(hasGeminiAssistantKey: boolean): Promise<ProviderInfo[]> {
    const settings = await this.repo.getSettings();
    const statuses = await Promise.all(
      Array.from(this.providers.values()).map((provider) =>
        provider.getStatus(settings)
      )
    );

    statuses.push({
      id: 'gemini-prompt-assistant',
      name: 'Assistant de prompt (Gemini 4 Hydrogen)',
      type: 'assistant',
      status: hasGeminiAssistantKey ? 'ready' : 'unavailable',
      message: hasGeminiAssistantKey
        ? 'Disponible pour enrichir vos descriptions ou analyser une image de référence.'
        : 'Clé GEMINI_API_KEY absente : l’enrichissement déterministe local reste actif.',
      models: hasGeminiAssistantKey ? ['gemini-4-hydrogen'] : [],
      capabilities: {
        txt2img: false,
        img2img: false,
        referenceGuidance: false,
        inpaint: false,
      },
      costNotice: 'Assistant texte uniquement (aucune génération d’image payante).',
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
      prompt: input.prompt.trim(),
      styleId: input.styleId,
      referenceImageId: input.referenceImageId ?? '',
      providerId,
      denoise: input.denoiseStrength ?? '',
      seed: input.seed ?? '',
    });
    const lastTs = this.recentFingerprints.get(fingerprint);
    if (lastTs && Date.now() - lastTs < 2500) {
      throw new Error(
        'Soumission identique détectée il y a moins de 2 secondes. Patientez un instant pour éviter un doublon.'
      );
    }
    this.recentFingerprints.set(fingerprint, Date.now());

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

    const { compiledPrompt, negativePrompt, style } = compileStudioPrompt(
      input.prompt,
      input.styleId,
      input.negativePrompt,
      input.customization
    );

    const profileId: ImageWorkflowProfile | undefined =
      input.profile && input.profile in WORKFLOW_PROFILES
        ? input.profile
        : undefined;
    const profileDefaults = profileId ? WORKFLOW_PROFILES[profileId] : undefined;

    const ratioObj =
      ASPECT_RATIOS.find((r) => r.id === input.aspectRatio) ?? ASPECT_RATIOS[0];

    const targetBoxW = clampDimension(
      input.width ?? profileDefaults?.width ?? ratioObj.width,
      256,
      1024
    );
    const targetBoxH = clampDimension(
      input.height ?? profileDefaults?.height ?? ratioObj.height,
      256,
      1024
    );

    let width = targetBoxW;
    let height = targetBoxH;

    if (
      (input.mode === 'img2img' || input.mode === 'reference') &&
      referenceRecord &&
      referenceBuffer
    ) {
      const dims =
        referenceRecord.width && referenceRecord.height
          ? { width: referenceRecord.width, height: referenceRecord.height }
          : readImageDimensionsFromBuffer(
              referenceBuffer,
              referenceRecord.mimeType
            );
      if (dims) {
        const proportional = computeProportionalDimensions(
          dims.width,
          dims.height,
          targetBoxW,
          targetBoxH
        );
        width = proportional.width;
        height = proportional.height;
      }
    }

    const steps = clampNumber(
      input.steps ??
        profileDefaults?.steps ??
        style.recommendedSteps ??
        settings.defaultSteps,
      8,
      60
    );
    const cfgScale = clampNumber(
      input.cfgScale ??
        profileDefaults?.cfg ??
        style.recommendedCfg ??
        settings.defaultCfg,
      1,
      18
    );
    const denoiseStrength = clampNumber(
      input.denoiseStrength ??
        profileDefaults?.denoise ??
        style.recommendedDenoise,
      0.1,
      1.0
    );
    const batchCount = clampNumber(input.batchCount ?? 1, 1, 4);
    const seed =
      typeof input.seed === 'number' && Number.isFinite(input.seed) && input.seed >= 0
        ? Math.floor(input.seed)
        : Math.floor(Math.random() * 2_147_483_647);

    const sampler =
      typeof input.sampler === 'string' && input.sampler.trim()
        ? input.sampler.trim().slice(0, 60)
        : profileDefaults?.sampler || 'dpmpp_2m';
    const scheduler =
      typeof input.scheduler === 'string' && input.scheduler.trim()
        ? input.scheduler.trim().slice(0, 60)
        : profileDefaults?.scheduler || 'karras';

    const useIPAdapter =
      typeof input.useIPAdapter === 'boolean'
        ? input.useIPAdapter
        : profileDefaults?.useIPAdapter ?? false;
    const ipAdapterStrength = clampNumber(
      input.ipAdapterStrength ?? profileDefaults?.ipAdapterStrength ?? 0.55,
      0.1,
      1.2
    );

    const useControlNet =
      typeof input.useControlNet === 'boolean'
        ? input.useControlNet
        : profileDefaults?.useControlNet ?? false;
    const controlNetType: ControlNetType =
      input.controlNetType === 'canny' ||
      input.controlNetType === 'depth' ||
      input.controlNetType === 'none'
        ? input.controlNetType
        : profileDefaults?.controlNetType ?? 'canny';
    const controlNetStrength = clampNumber(
      input.controlNetStrength ?? profileDefaults?.controlNetStrength ?? 0.65,
      0.1,
      1.2
    );

    const now = new Date().toISOString();
    const job: GenerationJob = {
      id: `job_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      ownerId: 'local-studio-user',
      mode: input.mode,
      profile: profileId,
      status: 'queued',
      progress: 5,
      statusMessage: 'Tâche enregistrée dans la file d’attente...',
      providerId,
      modelName:
        input.checkpoint?.trim() ||
        settings.defaultCheckpoint ||
        providerStatus.models[0] ||
        'auto',
      prompt: input.prompt.trim(),
      compiledPrompt,
      negativePrompt,
      styleId: style.id,
      styleName: style.name,
      aspectRatio: ratioObj.id,
      width,
      height,
      steps,
      cfgScale,
      denoiseStrength,
      sampler,
      scheduler,
      useIPAdapter,
      ipAdapterStrength,
      useControlNet,
      controlNetType,
      controlNetStrength,
      seed,
      batchCount,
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

    void this.runJobAsync(
      job,
      provider,
      referenceRecord && referenceBuffer
        ? { record: referenceRecord, buffer: referenceBuffer }
        : undefined
    );

    return job;
  }

  private async runJobAsync(
    job: GenerationJob,
    provider: AIProvider,
    referenceImage?: {
      record: NonNullable<Awaited<ReturnType<StorageRepository['getUploadById']>>>;
      buffer: Buffer;
    }
  ): Promise<void> {
    const controller = new AbortController();
    this.activeControllers.set(job.id, controller);

    try {
      await this.repo.updateJob(job.id, (existing) => ({
        ...existing,
        status: 'processing',
        progress: 10,
        statusMessage: 'Initialisation du moteur de génération...',
        updatedAt: new Date().toISOString(),
      }));

      const settings = await this.repo.getSettings();
      const result = await provider.execute({
        job,
        settings,
        referenceImage,
        signal: controller.signal,
        onProgress: async (progress, message, providerPromptId) => {
          await this.repo.updateJob(job.id, (existing) => {
            if (existing.status === 'cancelled') {
              return existing;
            }
            return {
              ...existing,
              status: 'processing',
              progress: Math.max(existing.progress, Math.min(99, progress)),
              statusMessage: message,
              providerPromptId: providerPromptId ?? existing.providerPromptId,
              updatedAt: new Date().toISOString(),
            };
          });
        },
      });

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

      const current = await this.repo.getJobById(job.id);
      if (current?.status === 'cancelled') {
        return;
      }

      const completedAt = new Date().toISOString();
      await this.repo.updateJob(job.id, (existing) => ({
        ...existing,
        status: 'completed',
        progress: 100,
        statusMessage: 'Génération terminée.',
        modelName: result.modelUsed,
        engineModulesUsed: result.engineModulesUsed,
        endpointUsed: result.endpointUsed,
        outputImages: savedOutputs,
        updatedAt: completedAt,
        completedAt,
      }));
    } catch (error) {
      const current = await this.repo.getJobById(job.id);
      if (current?.status === 'cancelled') {
        return;
      }
      const errMessage =
        error instanceof Error ? error.message : 'Erreur inconnue pendant la génération.';
      await this.repo.updateJob(job.id, (existing) => ({
        ...existing,
        status: 'failed',
        progress: 0,
        statusMessage: 'Échec de la génération.',
        error: errMessage,
        updatedAt: new Date().toISOString(),
      }));
    } finally {
      this.activeControllers.delete(job.id);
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

    const controller = this.activeControllers.get(id);
    if (controller) {
      controller.abort();
    }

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

export function getStyleById(id: string) {
  return STYLE_PRESETS.find((s) => s.id === id) ?? STYLE_PRESETS[0];
}
