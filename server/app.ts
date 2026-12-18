import express from 'express';
import multer from 'multer';
import {
  ASPECT_RATIOS,
  STYLE_PRESETS,
  SUBJECT_TYPE_LABELS,
} from '../shared/styles.ts';
import type { CreateGenerationInput, GenerationMode } from '../shared/types.ts';
import { loadServerConfig, validateComfyUiUrl } from './config.ts';
import type { ServerConfig } from './config.ts';
import { GenerationJobManager } from './jobManager.ts';
import { enhancePromptWithAssistant } from './promptBuilder.ts';
import { ComfyUIProvider } from './providers/comfyuiProvider.ts';
import { ExternalProvider } from './providers/externalProvider.ts';
import type { AIProvider } from './providers/types.ts';
import {
  detectImageMimeFromMagicBytes,
  LocalFileRepository,
} from './repository.ts';
import type { StorageRepository } from './repository.ts';

export interface StudioAppDependencies {
  config?: ServerConfig;
  repository?: StorageRepository;
  providers?: AIProvider[];
}

interface RateBucket {
  count: number;
  resetAt: number;
}

function createSimpleRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, RateBucket>();
  return (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    const key = req.ip || 'local';
    const now = Date.now();
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (existing.count >= maxRequests) {
      res.status(429).json({
        error:
          'Trop de requêtes envoyées en peu de temps. Patientez quelques secondes avant de réessayer.',
      });
      return;
    }
    existing.count += 1;
    next();
  };
}

export async function createStudioApp(deps: StudioAppDependencies = {}) {
  const config = deps.config ?? loadServerConfig();
  const repository =
    deps.repository ??
    new LocalFileRepository(config.storageDir, {
      comfyuiUrl: config.comfyuiUrl,
      comfyuiGpuUrl: config.comfyuiGpuUrl,
      defaultCheckpoint: config.comfyuiDefaultCheckpoint,
      timeoutMs: config.comfyuiTimeoutMs,
    });

  await repository.init();

  const providers: AIProvider[] = deps.providers ?? [
    new ComfyUIProvider(),
    new ExternalProvider(config.externalProviderUrl, config.externalProviderKey),
  ];

  const jobManager = new GenerationJobManager(
    repository,
    providers,
    config.hasGeminiAssistantKey
  );

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  const uploadMiddleware = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 10 * 1024 * 1024, // 10 MB max
      files: 1,
    },
  });

  const generationLimiter = createSimpleRateLimiter(30, 60_000);
  const uploadLimiter = createSimpleRateLimiter(40, 60_000);

  app.get('/api/health', async (_req, res) => {
    try {
      const providersStatus = await jobManager.getProvidersStatus(
        config.hasGeminiAssistantKey
      );
      res.json({
        ok: true,
        service: 'ai-image-studio',
        timestamp: new Date().toISOString(),
        nodeVersion: process.version,
        storageMode: config.supabaseUrl ? 'local+supabase-ready' : 'local-json',
        providers: providersStatus.map((p) => ({
          id: p.id,
          status: p.status,
        })),
      });
    } catch (error) {
      res.status(500).json({
        ok: false,
        error:
          error instanceof Error ? error.message : 'Erreur interne du serveur',
      });
    }
  });

  app.get('/api/providers/status', async (_req, res) => {
    try {
      const statuses = await jobManager.getProvidersStatus(
        config.hasGeminiAssistantKey
      );
      res.json({ providers: statuses });
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Impossible de vérifier les moteurs IA.',
      });
    }
  });

  app.get('/api/styles', (_req, res) => {
    res.json({
      styles: STYLE_PRESETS,
      aspectRatios: ASPECT_RATIOS,
      subjectTypes: SUBJECT_TYPE_LABELS,
    });
  });

  app.get('/api/settings', async (_req, res) => {
    const settings = await repository.getSettings();
    res.json({
      settings,
      environment: {
        hasGeminiAssistantKey: config.hasGeminiAssistantKey,
        hasExternalProviderEnv: Boolean(
          config.externalProviderUrl && config.externalProviderKey
        ),
        hasSupabaseEnv: Boolean(config.supabaseUrl && config.supabaseServiceKey),
      },
    });
  });

  app.put('/api/settings', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const patch: Record<string, unknown> = {};

      if (typeof body.comfyuiUrl === 'string' && body.comfyuiUrl.trim()) {
        patch.comfyuiUrl = validateComfyUiUrl(body.comfyuiUrl.trim());
      }
      if (typeof body.comfyuiGpuUrl === 'string') {
        const trimmedGpu = body.comfyuiGpuUrl.trim();
        patch.comfyuiGpuUrl = trimmedGpu ? validateComfyUiUrl(trimmedGpu) : '';
      }
      if (
        body.preferredComfyEndpoint === 'auto' ||
        body.preferredComfyEndpoint === 'gpu' ||
        body.preferredComfyEndpoint === 'cpu'
      ) {
        patch.preferredComfyEndpoint = body.preferredComfyEndpoint;
      }
      if (typeof body.defaultCheckpoint === 'string') {
        patch.defaultCheckpoint = body.defaultCheckpoint.trim().slice(0, 200);
      }
      if (typeof body.timeoutMs === 'number' && Number.isFinite(body.timeoutMs)) {
        patch.timeoutMs = Math.max(
          15_000,
          Math.min(1_800_000, Math.round(body.timeoutMs))
        );
      }
      if (typeof body.defaultStyleId === 'string') {
        const exists = STYLE_PRESETS.some((s) => s.id === body.defaultStyleId);
        if (exists) {
          patch.defaultStyleId = body.defaultStyleId;
        }
      }
      if (typeof body.defaultSteps === 'number' && Number.isFinite(body.defaultSteps)) {
        patch.defaultSteps = Math.max(
          8,
          Math.min(60, Math.round(body.defaultSteps))
        );
      }
      if (typeof body.defaultCfg === 'number' && Number.isFinite(body.defaultCfg)) {
        patch.defaultCfg = Math.max(1, Math.min(18, body.defaultCfg));
      }
      if (typeof body.allowExternalProvider === 'boolean') {
        patch.allowExternalProvider = body.allowExternalProvider;
      }
      if (typeof body.externalConsentGiven === 'boolean') {
        patch.externalConsentGiven = body.externalConsentGiven;
      }

      const updated = await repository.updateSettings(patch);
      res.json({ settings: updated });
    } catch (error) {
      res.status(400).json({
        error:
          error instanceof Error ? error.message : 'Paramètres invalides.',
      });
    }
  });

  app.post('/api/prompts/enhance', async (req, res) => {
    try {
      const body = req.body as {
        prompt?: string;
        styleId?: string;
        referenceImageId?: string;
        customization?: CreateGenerationInput['customization'];
      };

      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      const styleId =
        typeof body.styleId === 'string'
          ? body.styleId
          : 'african-semi-realistic';

      if (!prompt && !body.referenceImageId) {
        res.status(400).json({
          error:
            'Saisissez une description ou sélectionnez une image source avant d’améliorer le prompt.',
        });
        return;
      }

      let refBase64: string | undefined;
      let refMime: string | undefined;
      if (typeof body.referenceImageId === 'string' && body.referenceImageId) {
        const refRecord = await repository.getUploadById(body.referenceImageId);
        if (refRecord) {
          const bytes = await repository.readUploadBytes(refRecord);
          refBase64 = bytes.toString('base64');
          refMime = refRecord.mimeType;
        }
      }

      const result = await enhancePromptWithAssistant({
        prompt,
        styleId,
        customization: body.customization,
        referenceImageBase64: refBase64,
        referenceImageMimeType: refMime,
      });

      res.json(result);
    } catch (error) {
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Erreur lors de l’amélioration du prompt.',
      });
    }
  });

  app.post('/api/uploads', uploadLimiter, (req, res) => {
    uploadMiddleware.single('file')(req, res, async (uploadErr) => {
      if (uploadErr) {
        res.status(400).json({
          error:
            uploadErr instanceof Error
              ? uploadErr.message
              : 'Fichier invalide (taille maximale 10 Mo).',
        });
        return;
      }

      if (!req.file || !req.file.buffer) {
        res.status(400).json({ error: 'Aucun fichier image reçu.' });
        return;
      }

      const detectedMime = detectImageMimeFromMagicBytes(req.file.buffer);
      if (!detectedMime) {
        res.status(400).json({
          error:
            'Format non supporté. Importez une véritable image PNG, JPEG ou WEBP.',
        });
        return;
      }

      const isCharRef = req.body?.isCharacterReference === 'true';
      const label =
        typeof req.body?.label === 'string' ? req.body.label : undefined;

      try {
        const saved = await repository.saveUploadBuffer({
          buffer: req.file.buffer,
          mimeType: detectedMime,
          originalName: req.file.originalname || 'image',
          label,
          isCharacterReference: isCharRef,
        });
        res.status(201).json({ upload: saved });
      } catch (error) {
        res.status(500).json({
          error:
            error instanceof Error
              ? error.message
              : 'Impossible d’enregistrer le fichier.',
        });
      }
    });
  });

  app.get('/api/uploads', async (_req, res) => {
    const uploads = await repository.listUploads();
    res.json({ uploads });
  });

  app.patch('/api/uploads/:id', async (req, res) => {
    const body = req.body as {
      isCharacterReference?: boolean;
      label?: string;
    };
    const updated = await repository.toggleCharacterReference(
      req.params.id,
      Boolean(body.isCharacterReference),
      typeof body.label === 'string' ? body.label : undefined
    );
    if (!updated) {
      res.status(404).json({ error: 'Image importée introuvable.' });
      return;
    }
    res.json({ upload: updated });
  });

  app.delete('/api/uploads/:id', async (req, res) => {
    const deleted = await repository.deleteUpload(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Image importée introuvable.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.post('/api/generations', generationLimiter, async (req, res) => {
    try {
      const body = req.body as Partial<CreateGenerationInput>;
      const mode: GenerationMode =
        body.mode === 'img2img' || body.mode === 'reference'
          ? body.mode
          : 'txt2img';

      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      const hasReferencePhoto =
        (mode === 'img2img' || mode === 'reference') &&
        typeof body.referenceImageId === 'string' &&
        body.referenceImageId.trim().length > 0;

      if (!prompt && !body.customization && !hasReferencePhoto) {
        res.status(400).json({
          error: 'Veuillez saisir une description ou importer une photo pour lancer la génération.',
        });
        return;
      }

      if (prompt.length > 2000) {
        res.status(400).json({
          error: 'La description dépasse la limite de 2000 caractères.',
        });
        return;
      }

      const job = await jobManager.enqueueGeneration({
        mode,
        profile: body.profile,
        autoOrchestrate:
          typeof body.autoOrchestrate === 'boolean'
            ? body.autoOrchestrate
            : true,
        prompt,
        negativePrompt:
          typeof body.negativePrompt === 'string'
            ? body.negativePrompt.slice(0, 1000)
            : undefined,
        styleId:
          typeof body.styleId === 'string'
            ? body.styleId
            : 'african-semi-realistic',
        providerId:
          typeof body.providerId === 'string' ? body.providerId : 'comfyui-local',
        checkpoint:
          typeof body.checkpoint === 'string' ? body.checkpoint : undefined,
        aspectRatio: body.aspectRatio ?? '3:4',
        width: typeof body.width === 'number' ? body.width : undefined,
        height: typeof body.height === 'number' ? body.height : undefined,
        steps: typeof body.steps === 'number' ? body.steps : undefined,
        cfgScale: typeof body.cfgScale === 'number' ? body.cfgScale : undefined,
        denoiseStrength:
          typeof body.denoiseStrength === 'number'
            ? body.denoiseStrength
            : undefined,
        sampler: typeof body.sampler === 'string' ? body.sampler : undefined,
        scheduler:
          typeof body.scheduler === 'string' ? body.scheduler : undefined,
        useIPAdapter:
          typeof body.useIPAdapter === 'boolean'
            ? body.useIPAdapter
            : undefined,
        ipAdapterStrength:
          typeof body.ipAdapterStrength === 'number'
            ? body.ipAdapterStrength
            : undefined,
        useControlNet:
          typeof body.useControlNet === 'boolean'
            ? body.useControlNet
            : undefined,
        controlNetType: body.controlNetType,
        controlNetStrength:
          typeof body.controlNetStrength === 'number'
            ? body.controlNetStrength
            : undefined,
        seed: typeof body.seed === 'number' ? body.seed : undefined,
        batchCount:
          typeof body.batchCount === 'number' ? body.batchCount : undefined,
        referenceImageId:
          typeof body.referenceImageId === 'string'
            ? body.referenceImageId
            : undefined,
        customization: body.customization,
        consentExternalTransfer: Boolean(body.consentExternalTransfer),
      });

      res.status(201).json({ job });
    } catch (error) {
      res.status(400).json({
        error:
          error instanceof Error
            ? error.message
            : 'Impossible de démarrer la génération.',
      });
    }
  });

  app.get('/api/generations', async (_req, res) => {
    const jobs = await repository.listJobs();
    res.json({ jobs });
  });

  app.get('/api/generations/:id', async (req, res) => {
    const job = await repository.getJobById(req.params.id);
    if (!job) {
      res.status(404).json({ error: 'Tâche introuvable.' });
      return;
    }
    res.json({ job });
  });

  app.post('/api/generations/:id/cancel', async (req, res) => {
    const job = await jobManager.cancelJob(req.params.id);
    if (!job) {
      res.status(404).json({ error: 'Tâche introuvable.' });
      return;
    }
    res.json({ job });
  });

  app.post('/api/generations/:id/retry', generationLimiter, async (req, res) => {
    try {
      const job = await jobManager.retryJob(req.params.id);
      res.status(201).json({ job });
    } catch (error) {
      res.status(400).json({
        error:
          error instanceof Error ? error.message : 'Impossible de relancer la tâche.',
      });
    }
  });

  app.get('/api/gallery', async (req, res) => {
    const allJobs = await repository.listJobs();
    const styleId =
      typeof req.query.styleId === 'string' ? req.query.styleId : '';
    const favoriteOnly = req.query.favoriteOnly === 'true';
    const search =
      typeof req.query.search === 'string'
        ? req.query.search.trim().toLowerCase()
        : '';
    const dateFrom =
      typeof req.query.dateFrom === 'string' ? req.query.dateFrom : '';

    const items = allJobs.filter((job) => {
      if (job.status !== 'completed' || job.outputImages.length === 0) {
        return false;
      }
      if (styleId && styleId !== 'all' && job.styleId !== styleId) {
        return false;
      }
      if (favoriteOnly && !job.isFavorite) {
        return false;
      }
      if (search) {
        const hay = `${job.prompt} ${job.styleName} ${job.modelName}`.toLowerCase();
        if (!hay.includes(search)) {
          return false;
        }
      }
      if (dateFrom) {
        if (job.createdAt.slice(0, 10) < dateFrom) {
          return false;
        }
      }
      return true;
    });

    res.json({ items });
  });

  app.get('/api/gallery/:id', async (req, res) => {
    const job = await repository.getJobById(req.params.id);
    if (!job) {
      res.status(404).json({ error: 'Création introuvable.' });
      return;
    }
    res.json({ item: job });
  });

  app.delete('/api/gallery/:id', async (req, res) => {
    const deleted = await repository.deleteJob(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Création introuvable.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.patch('/api/gallery/:id/evaluation', async (req, res) => {
    const body = req.body as {
      identityOk?: boolean | null;
      hairOk?: boolean | null;
      clothingOk?: boolean | null;
      styleOk?: boolean | null;
      notes?: string;
    };
    const normalizeTri = (val: unknown): boolean | null =>
      val === true ? true : val === false ? false : null;

    const updated = await repository.updateJob(req.params.id, (existing) => ({
      ...existing,
      evaluation: {
        identityOk: normalizeTri(body.identityOk),
        hairOk: normalizeTri(body.hairOk),
        clothingOk: normalizeTri(body.clothingOk),
        styleOk: normalizeTri(body.styleOk),
        notes:
          typeof body.notes === 'string'
            ? body.notes.replace(/[<>]/g, '').slice(0, 400)
            : existing.evaluation?.notes,
        updatedAt: new Date().toISOString(),
      },
      updatedAt: new Date().toISOString(),
    }));
    if (!updated) {
      res.status(404).json({ error: 'Création introuvable.' });
      return;
    }
    res.json({ item: updated });
  });

  app.post('/api/favorites', async (req, res) => {
    const body = req.body as { jobId?: string; isFavorite?: boolean };
    if (!body.jobId) {
      res.status(400).json({ error: 'Identifiant jobId requis.' });
      return;
    }
    const updated = await repository.updateJob(body.jobId, (existing) => ({
      ...existing,
      isFavorite:
        typeof body.isFavorite === 'boolean'
          ? body.isFavorite
          : !existing.isFavorite,
      updatedAt: new Date().toISOString(),
    }));
    if (!updated) {
      res.status(404).json({ error: 'Création introuvable.' });
      return;
    }
    res.json({ item: updated });
  });

  app.get('/api/files/:folder/:filename', (req, res) => {
    const { folder, filename } = req.params;
    if (folder !== 'uploads' && folder !== 'generations') {
      res.status(404).json({ error: 'Dossier inconnu.' });
      return;
    }
    try {
      const safePath = repository.resolveSafeFilePath(folder, filename);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.sendFile(safePath, (err) => {
        if (err && !res.headersSent) {
          res.status(404).json({ error: 'Fichier introuvable.' });
        }
      });
    } catch {
      res.status(400).json({ error: 'Chemin de fichier invalide.' });
    }
  });

  return { app, repository, jobManager, config };
}
