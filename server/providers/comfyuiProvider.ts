import crypto from 'node:crypto';
import type {
  ControlNetType,
  ImageWorkflowProfile,
  ModelRegistrySummary,
  ProviderInfo,
  StudioSettings,
} from '../../shared/types.ts';
import {
  buildModelRegistryFromObjectInfo,
  type ComfyObjectInfoNodeSchema,
  INSPECTED_COMFY_NODES,
} from '../services/modelRegistry.ts';
import { buildCpuFallbackWorkflow } from '../workflows/cpuFallback.ts';
import { buildFamilyPortraitWorkflow } from '../workflows/familyPortrait.ts';
import { buildFullBodyPortraitWorkflow } from '../workflows/fullBodyPortrait.ts';
import { buildPortraitIdentityWorkflow } from '../workflows/portraitIdentity.ts';
import { resolveGpuComfyEndpoint } from './gpuProvider.ts';
import { resolveLocalComfyEndpoint } from './localProvider.ts';
import type {
  AIProvider,
  ProviderExecutionContext,
  ProviderExecutionResult,
  ProviderGeneratedImage,
} from './types.ts';

interface ComfySystemStats {
  system?: {
    comfyui_version?: string;
    ram_total?: number;
    ram_free?: number;
  };
  devices?: Array<{
    name?: string;
    type?: string;
    vram_total?: number;
    vram_free?: number;
  }>;
}

interface ComfyHistoryEntry {
  status?: {
    status_str?: string;
    completed?: boolean;
    messages?: unknown[];
  };
  outputs?: Record<
    string,
    {
      images?: Array<{
        filename: string;
        subfolder: string;
        type: string;
      }>;
    }
  >;
}

export interface DetectedComfyCapabilities {
  ipAdapterUnifiedLoader: boolean;
  ipAdapterPresets: string[];
  ipAdapterAdvanced: boolean;
  ipAdapterWeightTypes: string[];
  ipAdapterCombineEmbeds: string[];
  ipAdapterEmbedsScaling: string[];
  controlNetLoader: boolean;
  controlNetModels: string[];
  controlNetApplyAdvanced: boolean;
  cannyNode: boolean;
  depthNodeName:
    | 'DepthAnythingPreprocessor'
    | 'MiDaS-DepthMapPreprocessor'
    | null;
  depthHasResolution: boolean;
  upscaleDetected: boolean;
}

function extractStringChoices(field: unknown): string[] {
  if (!Array.isArray(field) || !Array.isArray(field[0])) {
    return [];
  }
  return field[0].filter((item): item is string => typeof item === 'string');
}

export function parseComfyObjectInfoCapabilities(
  objectInfo: Record<string, ComfyObjectInfoNodeSchema | undefined>
): DetectedComfyCapabilities {
  const ipUnified = objectInfo.IPAdapterUnifiedLoader;
  const ipAdv = objectInfo.IPAdapterAdvanced;
  const cnLoader = objectInfo.ControlNetLoader;
  const cnApplyAdv = objectInfo.ControlNetApplyAdvanced;
  const canny = objectInfo.Canny;
  const depthAnything = objectInfo.DepthAnythingPreprocessor;
  const depthMidas = objectInfo['MiDaS-DepthMapPreprocessor'];
  const upscale = objectInfo.UpscaleModelLoader;

  const depthNodeName = depthAnything
    ? 'DepthAnythingPreprocessor'
    : depthMidas
      ? 'MiDaS-DepthMapPreprocessor'
      : null;

  const depthNode = depthAnything ?? depthMidas;
  const depthHasResolution = Boolean(
    depthNode?.input?.required?.resolution ||
      depthNode?.input?.optional?.resolution
  );

  return {
    ipAdapterUnifiedLoader: Boolean(ipUnified),
    ipAdapterPresets: extractStringChoices(ipUnified?.input?.required?.preset),
    ipAdapterAdvanced: Boolean(ipAdv),
    ipAdapterWeightTypes: extractStringChoices(
      ipAdv?.input?.required?.weight_type
    ),
    ipAdapterCombineEmbeds: extractStringChoices(
      ipAdv?.input?.required?.combine_embeds
    ),
    ipAdapterEmbedsScaling: extractStringChoices(
      ipAdv?.input?.required?.embeds_scaling
    ),
    controlNetLoader: Boolean(cnLoader),
    controlNetModels: extractStringChoices(
      cnLoader?.input?.required?.control_net_name
    ),
    controlNetApplyAdvanced: Boolean(cnApplyAdv),
    cannyNode: Boolean(canny),
    depthNodeName,
    depthHasResolution,
    upscaleDetected: Boolean(upscale),
  };
}

export function chooseControlNetModel(
  models: string[],
  desired: ControlNetType
): string | null {
  if (desired === 'none' || models.length === 0) {
    return null;
  }
  const keyword = desired === 'depth' ? 'depth' : 'canny';
  const exactMatch = models.find((m) => m.toLowerCase().includes(keyword));
  if (exactMatch) {
    return exactMatch;
  }
  if (desired === 'depth') {
    const cannyFallback = models.find((m) =>
      m.toLowerCase().includes('canny')
    );
    return cannyFallback ?? null;
  }
  return null;
}

export function chooseIPAdapterPreset(
  presets: string[],
  profile?: ImageWorkflowProfile
): string | null {
  if (presets.length === 0) {
    return 'PLUS (high strength)';
  }
  if (profile === 'portrait_identity') {
    const facePreset = presets.find((p) =>
      p.toLowerCase().includes('plus face')
    );
    if (facePreset) {
      return facePreset;
    }
  }
  const plusPreset = presets.find((p) => p.toLowerCase().includes('plus'));
  if (plusPreset) {
    return plusPreset;
  }
  const stdPreset = presets.find((p) => p.toLowerCase().includes('standard'));
  return stdPreset ?? presets[0];
}

function pickChoice(choices: string[], preferred: string): string {
  if (choices.length === 0) {
    return preferred;
  }
  const exact = choices.find((c) => c === preferred);
  if (exact) {
    return exact;
  }
  const partial = choices.find((c) =>
    c.toLowerCase().includes(preferred.toLowerCase())
  );
  return partial ?? choices[0];
}

export function buildTxt2ImgWorkflow(params: {
  checkpoint: string;
  positivePrompt: string;
  negativePrompt: string;
  width: number;
  height: number;
  steps: number;
  cfgScale: number;
  seed: number;
  batchSize: number;
  samplerName?: string;
  scheduler?: string;
}): Record<string, unknown> {
  return {
    '3': {
      class_type: 'KSampler',
      inputs: {
        seed: params.seed,
        steps: params.steps,
        cfg: params.cfgScale,
        sampler_name: params.samplerName || 'dpmpp_2m',
        scheduler: params.scheduler || 'karras',
        denoise: 1,
        model: ['4', 0],
        positive: ['6', 0],
        negative: ['7', 0],
        latent_image: ['5', 0],
      },
    },
    '4': {
      class_type: 'CheckpointLoaderSimple',
      inputs: {
        ckpt_name: params.checkpoint,
      },
    },
    '5': {
      class_type: 'EmptyLatentImage',
      inputs: {
        width: params.width,
        height: params.height,
        batch_size: params.batchSize,
      },
    },
    '6': {
      class_type: 'CLIPTextEncode',
      inputs: {
        text: params.positivePrompt,
        clip: ['4', 1],
      },
    },
    '7': {
      class_type: 'CLIPTextEncode',
      inputs: {
        text: params.negativePrompt,
        clip: ['4', 1],
      },
    },
    '8': {
      class_type: 'VAEDecode',
      inputs: {
        samples: ['3', 0],
        vae: ['4', 2],
      },
    },
    '9': {
      class_type: 'SaveImage',
      inputs: {
        filename_prefix: 'ai_image_studio',
        images: ['8', 0],
      },
    },
  };
}

export interface BuildImg2ImgWorkflowParams {
  checkpoint: string;
  uploadedFilename: string;
  positivePrompt: string;
  negativePrompt: string;
  width: number;
  height: number;
  steps: number;
  cfgScale: number;
  denoise: number;
  seed: number;
  samplerName?: string;
  scheduler?: string;
  profile?: ImageWorkflowProfile;
  useIPAdapter?: boolean;
  ipAdapterStrength?: number;
  useControlNet?: boolean;
  controlNetType?: ControlNetType;
  controlNetStrength?: number;
  detectedCapabilities?: DetectedComfyCapabilities;
}

export function buildImg2ImgWorkflowDetailed(
  params: BuildImg2ImgWorkflowParams
): {
  workflow: Record<string, unknown>;
  modulesUsed: string[];
} {
  const modulesUsed: string[] = ['img2img proportionnel'];

  const workflow: Record<string, unknown> = {
    '1': {
      class_type: 'CheckpointLoaderSimple',
      inputs: {
        ckpt_name: params.checkpoint,
      },
    },
    '2': {
      class_type: 'LoadImage',
      inputs: {
        image: params.uploadedFilename,
      },
    },
    '9': {
      class_type: 'ImageScale',
      inputs: {
        image: ['2', 0],
        upscale_method: 'lanczos',
        width: params.width,
        height: params.height,
        crop: 'disabled',
      },
    },
    '3': {
      class_type: 'VAEEncode',
      inputs: {
        pixels: ['9', 0],
        vae: ['1', 2],
      },
    },
    '4': {
      class_type: 'CLIPTextEncode',
      inputs: {
        text: params.positivePrompt,
        clip: ['1', 1],
      },
    },
    '5': {
      class_type: 'CLIPTextEncode',
      inputs: {
        text: params.negativePrompt,
        clip: ['1', 1],
      },
    },
  };

  let modelRef: [string, number] = ['1', 0];
  let positiveRef: [string, number] = ['4', 0];
  let negativeRef: [string, number] = ['5', 0];

  const caps = params.detectedCapabilities;

  if (
    params.useIPAdapter &&
    caps?.ipAdapterUnifiedLoader &&
    caps?.ipAdapterAdvanced
  ) {
    const preset = chooseIPAdapterPreset(caps.ipAdapterPresets, params.profile);
    if (preset) {
      workflow['10'] = {
        class_type: 'IPAdapterUnifiedLoader',
        inputs: {
          model: modelRef,
          preset,
        },
      };
      workflow['11'] = {
        class_type: 'IPAdapterAdvanced',
        inputs: {
          model: ['10', 0],
          ipadapter: ['10', 1],
          image: ['9', 0],
          weight: Math.max(0.1, Math.min(1.2, params.ipAdapterStrength ?? 0.55)),
          weight_type: pickChoice(caps.ipAdapterWeightTypes, 'linear'),
          combine_embeds: pickChoice(caps.ipAdapterCombineEmbeds, 'concat'),
          start_at: 0,
          end_at: 1,
          embeds_scaling: pickChoice(caps.ipAdapterEmbedsScaling, 'V only'),
        },
      };
      modelRef = ['11', 0];
      modulesUsed.push(`IP-Adapter (${preset})`);
    }
  }

  const desiredCn: ControlNetType = params.controlNetType ?? 'canny';
  if (
    params.useControlNet &&
    desiredCn !== 'none' &&
    caps?.controlNetLoader &&
    caps?.controlNetApplyAdvanced
  ) {
    const wantsDepth = desiredCn === 'depth';
    const depthModel = wantsDepth
      ? caps.controlNetModels.find((m) => m.toLowerCase().includes('depth'))
      : undefined;
    const cannyModel = caps.controlNetModels.find((m) =>
      m.toLowerCase().includes('canny')
    );

    if (wantsDepth && depthModel && caps.depthNodeName) {
      const depthInputs: Record<string, unknown> = {
        image: ['9', 0],
      };
      if (caps.depthHasResolution) {
        depthInputs.resolution = Math.max(params.width, params.height);
      }
      workflow['12'] = {
        class_type: caps.depthNodeName,
        inputs: depthInputs,
      };
      workflow['13'] = {
        class_type: 'ControlNetLoader',
        inputs: {
          control_net_name: depthModel,
        },
      };
      workflow['14'] = {
        class_type: 'ControlNetApplyAdvanced',
        inputs: {
          positive: positiveRef,
          negative: negativeRef,
          control_net: ['13', 0],
          image: ['12', 0],
          strength: Math.max(
            0.1,
            Math.min(1.2, params.controlNetStrength ?? 0.65)
          ),
          start_percent: 0,
          end_percent: 1,
        },
      };
      positiveRef = ['14', 0];
      negativeRef = ['14', 1];
      modulesUsed.push('ControlNet Depth');
    } else if (cannyModel && caps.cannyNode) {
      workflow['12'] = {
        class_type: 'Canny',
        inputs: {
          image: ['9', 0],
          low_threshold: 0.2,
          high_threshold: 0.5,
        },
      };
      workflow['13'] = {
        class_type: 'ControlNetLoader',
        inputs: {
          control_net_name: cannyModel,
        },
      };
      workflow['14'] = {
        class_type: 'ControlNetApplyAdvanced',
        inputs: {
          positive: positiveRef,
          negative: negativeRef,
          control_net: ['13', 0],
          image: ['12', 0],
          strength: Math.max(
            0.1,
            Math.min(1.2, params.controlNetStrength ?? 0.65)
          ),
          start_percent: 0,
          end_percent: 1,
        },
      };
      positiveRef = ['14', 0];
      negativeRef = ['14', 1];
      modulesUsed.push('ControlNet Canny');
    }
  }

  workflow['6'] = {
    class_type: 'KSampler',
    inputs: {
      seed: params.seed,
      steps: params.steps,
      cfg: params.cfgScale,
      sampler_name: params.samplerName || 'dpmpp_2m',
      scheduler: params.scheduler || 'karras',
      denoise: params.denoise,
      model: modelRef,
      positive: positiveRef,
      negative: negativeRef,
      latent_image: ['3', 0],
    },
  };
  workflow['7'] = {
    class_type: 'VAEDecode',
    inputs: {
      samples: ['6', 0],
      vae: ['1', 2],
    },
  };
  workflow['8'] = {
    class_type: 'SaveImage',
    inputs: {
      filename_prefix: 'ai_image_studio_transform',
      images: ['7', 0],
    },
  };

  return { workflow, modulesUsed };
}

export function buildImg2ImgWorkflow(
  params: BuildImg2ImgWorkflowParams
): Record<string, unknown> {
  return buildImg2ImgWorkflowDetailed(params).workflow;
}

interface EndpointProbeResult {
  provider: ProviderInfo;
  detectedCapabilities?: DetectedComfyCapabilities;
  registry?: ModelRegistrySummary;
  nodeSchemas?: Record<string, ComfyObjectInfoNodeSchema | undefined>;
}

export class ComfyUIProvider implements AIProvider {
  readonly id = 'comfyui-local';

  private async fetchWithTimeout(
    url: string,
    init: RequestInit = {},
    timeoutMs = 4000
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const parentSignal = init.signal;

    const onParentAbort = () => controller.abort();
    if (parentSignal) {
      if (parentSignal.aborted) {
        controller.abort();
      } else {
        parentSignal.addEventListener('abort', onParentAbort, { once: true });
      }
    }

    try {
      return await fetch(url, {
        ...init,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
      if (parentSignal) {
        parentSignal.removeEventListener('abort', onParentAbort);
      }
    }
  }

  private async fetchObjectInfoNode(
    baseUrl: string,
    nodeClass: string
  ): Promise<ComfyObjectInfoNodeSchema | undefined> {
    try {
      const res = await this.fetchWithTimeout(
        `${baseUrl}/object_info/${encodeURIComponent(nodeClass)}`,
        {},
        5000
      );
      if (!res.ok) {
        return undefined;
      }
      const data = (await res.json()) as Record<
        string,
        ComfyObjectInfoNodeSchema
      >;
      return data[nodeClass];
    } catch {
      return undefined;
    }
  }

  private async probeEndpoint(
    rawUrl: string,
    role: 'gpu' | 'cpu',
    fallbackNote?: string
  ): Promise<EndpointProbeResult> {
    const baseUrl = rawUrl.replace(/\/+$/, '');
    const roleLabel =
      role === 'gpu' ? 'ComfyUI GPU T4 (0 FCFA)' : 'ComfyUI Local (0 FCFA)';

    try {
      const statsRes = await this.fetchWithTimeout(
        `${baseUrl}/system_stats`,
        {},
        6000
      );
      if (!statsRes.ok) {
        return {
          provider: {
            id: this.id,
            name: roleLabel,
            type: 'local',
            status: 'misconfigured',
            message: `ComfyUI (${role.toUpperCase()}) a répondu avec le code HTTP ${statsRes.status}.`,
            endpoint: baseUrl,
            activeEndpointRole: role,
            models: [],
            capabilities: {
              txt2img: false,
              img2img: false,
              referenceGuidance: false,
              inpaint: false,
            },
            costNotice: '0 FCFA — exécution sans frais API.',
          },
        };
      }

      const stats = (await statsRes.json()) as ComfySystemStats;
      const fetchedNodes = await Promise.all(
        INSPECTED_COMFY_NODES.map(async (name) => [
          name,
          await this.fetchObjectInfoNode(baseUrl, name),
        ] as const)
      );

      const nodeMap: Record<string, ComfyObjectInfoNodeSchema | undefined> = {};
      for (const [name, node] of fetchedNodes) {
        nodeMap[name] = node;
      }

      const inspected = buildModelRegistryFromObjectInfo({
        endpointUrl: baseUrl,
        endpointRole: role,
        nodeSchemas: nodeMap,
      });
      const registry = inspected.registry;
      const detectedCaps = parseComfyObjectInfoCapabilities(nodeMap);

      const primaryDevice = stats.devices?.[0];
      const hasCheckpoints = registry.checkpoints.length > 0;
      const ipAdapterDetected =
        registry.ipAdapterUnifiedNodeDetected &&
        registry.ipAdapterAdvancedNodeDetected;
      const faceIdDetected =
        registry.faceIdUnifiedNodeDetected &&
        registry.faceIdApplyNodeDetected &&
        registry.insightFaceDetected;
      const controlNetDetected =
        registry.controlNetLoaderDetected &&
        registry.controlNetApplyDetected &&
        registry.controlNetModels.length > 0;

      const baseMsg = hasCheckpoints
        ? `Connecté à ${role === 'gpu' ? 'ComfyUI GPU' : 'ComfyUI'} (${registry.checkpoints.length} modèle${registry.checkpoints.length > 1 ? 's' : ''} détecté${registry.checkpoints.length > 1 ? 's' : ''}).`
        : 'ComfyUI est démarré, mais aucun checkpoint (.safetensors/.ckpt) n’a été trouvé dans models/checkpoints.';

      return {
        detectedCapabilities: detectedCaps,
        registry,
        nodeSchemas: nodeMap,
        provider: {
          id: this.id,
          name: roleLabel,
          type: 'local',
          status: hasCheckpoints ? 'ready' : 'misconfigured',
          message: fallbackNote ? `${baseMsg} ${fallbackNote}` : baseMsg,
          endpoint: baseUrl,
          activeEndpointRole: role,
          models: registry.checkpoints,
          capabilities: {
            txt2img: hasCheckpoints,
            img2img: hasCheckpoints,
            referenceGuidance: hasCheckpoints,
            ipAdapterDetected,
            faceIdDetected,
            controlNetDetected,
            cannyDetected: registry.cannyPreprocessorDetected,
            depthPreprocessorDetected: registry.depthPreprocessorDetected,
            openPoseDetected: registry.openPosePreprocessorDetected,
            upscaleDetected: detectedCaps.upscaleDetected,
            sdxlReady: registry.sdxlStackReady,
            controlNetModels: registry.controlNetModels,
            ipAdapterPresets: registry.ipAdapterPresets,
            inpaint: false,
            registry,
          },
          costNotice:
            role === 'gpu'
              ? '0 FCFA — exécution distante sur votre GPU Colab / Kaggle.'
              : '0 FCFA — exécution locale sur votre matériel.',
          systemStats: {
            deviceName: primaryDevice?.name,
            vramTotalMb: primaryDevice?.vram_total
              ? Math.round(primaryDevice.vram_total / (1024 * 1024))
              : undefined,
            vramFreeMb: primaryDevice?.vram_free
              ? Math.round(primaryDevice.vram_free / (1024 * 1024))
              : undefined,
            ramTotalMb: stats.system?.ram_total
              ? Math.round(stats.system.ram_total / (1024 * 1024))
              : undefined,
            ramFreeMb: stats.system?.ram_free
              ? Math.round(stats.system.ram_free / (1024 * 1024))
              : undefined,
            comfyuiVersion: stats.system?.comfyui_version,
          },
        },
      };
    } catch {
      return {
        provider: {
          id: this.id,
          name: roleLabel,
          type: 'local',
          status: 'unavailable',
          message: `Serveur ComfyUI (${role.toUpperCase()}) non détecté sur ${baseUrl}.`,
          endpoint: baseUrl,
          activeEndpointRole: role,
          models: [],
          capabilities: {
            txt2img: false,
            img2img: false,
            referenceGuidance: false,
            inpaint: false,
          },
          costNotice: '0 FCFA — exécution sans frais API.',
        },
      };
    }
  }

  private async resolveActiveEndpoint(
    settings: StudioSettings
  ): Promise<EndpointProbeResult> {
    const gpuUrl = resolveGpuComfyEndpoint(settings);
    const localUrl = resolveLocalComfyEndpoint(settings);
    const preference = settings.preferredComfyEndpoint || 'auto';

    if (preference === 'gpu') {
      if (!gpuUrl) {
        return {
          provider: {
            id: this.id,
            name: 'ComfyUI GPU T4 (0 FCFA)',
            type: 'local',
            status: 'misconfigured',
            message:
              'Priorité réglée sur GPU uniquement, mais aucune URL GPU distante n’est renseignée dans Paramètres.',
            activeEndpointRole: 'gpu',
            models: [],
            capabilities: {
              txt2img: false,
              img2img: false,
              referenceGuidance: false,
              inpaint: false,
            },
            costNotice: '0 FCFA — exécution distante GPU.',
          },
        };
      }
      return this.probeEndpoint(gpuUrl, 'gpu');
    }

    if (preference === 'cpu') {
      return this.probeEndpoint(localUrl || settings.comfyuiUrl, 'cpu');
    }

    if (gpuUrl) {
      const gpuProbe = await this.probeEndpoint(gpuUrl, 'gpu');
      if (gpuProbe.provider.status === 'ready') {
        return gpuProbe;
      }
      const cpuProbe = await this.probeEndpoint(
        localUrl || settings.comfyuiUrl,
        'cpu',
        '(Repli automatique sur CPU car le GPU distant est hors ligne.)'
      );
      if (cpuProbe.provider.status === 'ready') {
        return cpuProbe;
      }
      return {
        provider: {
          ...cpuProbe.provider,
          message: `GPU (${gpuUrl}) et CPU local (${settings.comfyuiUrl}) sont actuellement hors ligne.`,
        },
      };
    }

    return this.probeEndpoint(localUrl || settings.comfyuiUrl, 'cpu');
  }

  async getStatus(settings: StudioSettings): Promise<ProviderInfo> {
    const resolved = await this.resolveActiveEndpoint(settings);
    return resolved.provider;
  }

  private async uploadImageToComfy(
    baseUrl: string,
    buffer: Buffer,
    mimeType: string,
    signal: AbortSignal
  ): Promise<string> {
    const ext =
      mimeType === 'image/png'
        ? 'png'
        : mimeType === 'image/webp'
          ? 'webp'
          : 'jpg';
    const safeName = `studio_ref_${crypto.randomUUID().slice(0, 12)}.${ext}`;
    const form = new FormData();
    form.append(
      'image',
      new Blob([new Uint8Array(buffer)], { type: mimeType }),
      safeName
    );
    form.append('overwrite', 'true');

    const res = await this.fetchWithTimeout(
      `${baseUrl}/upload/image`,
      {
        method: 'POST',
        body: form,
        signal,
      },
      60_000
    );

    if (!res.ok) {
      throw new Error(
        `Échec de l’envoi de l’image vers ComfyUI (HTTP ${res.status}).`
      );
    }

    const payload = (await res.json()) as { name?: string };
    if (!payload.name) {
      throw new Error('ComfyUI n’a pas renvoyé le nom du fichier importé.');
    }
    return payload.name;
  }

  async execute(
    context: ProviderExecutionContext
  ): Promise<ProviderExecutionResult> {
    const { job, settings, referenceImage, workflowDecision, onProgress, signal } =
      context;
    const resolved = await this.resolveActiveEndpoint(settings);
    const status = resolved.provider;
    if (status.status !== 'ready' || !status.endpoint) {
      throw new Error(status.message);
    }

    const baseUrl = status.endpoint;
    const chosenCheckpoint =
      (workflowDecision?.checkpoint &&
      status.models.includes(workflowDecision.checkpoint)
        ? workflowDecision.checkpoint
        : undefined) ??
      (job.modelName && status.models.includes(job.modelName)
        ? job.modelName
        : undefined) ??
      (settings.defaultCheckpoint &&
      status.models.includes(settings.defaultCheckpoint)
        ? settings.defaultCheckpoint
        : undefined) ??
      status.models[0];

    if (!chosenCheckpoint) {
      throw new Error(
        'Aucun modèle checkpoint valide trouvé dans ComfyUI/models/checkpoints.'
      );
    }

    let workflow: Record<string, unknown>;
    let engineModulesUsed: string[] = ['txt2img'];

    if (
      (job.mode === 'img2img' || job.mode === 'reference') &&
      referenceImage
    ) {
      await onProgress(15, 'Envoi de la photo vers ComfyUI...');
      const uploadedName = await this.uploadImageToComfy(
        baseUrl,
        referenceImage.buffer,
        referenceImage.record.mimeType,
        signal
      );

      if (workflowDecision) {
        const finalDecision = {
          ...workflowDecision,
          checkpoint: chosenCheckpoint,
        };
        const commonArgs = {
          decision: finalDecision,
          uploadedFilename: uploadedName,
          positivePrompt: job.compiledPrompt,
          negativePrompt: job.negativePrompt,
          seed: job.seed,
          registry: resolved.registry,
          nodeSchemas: resolved.nodeSchemas,
        };

        const built =
          finalDecision.workflowId === 'couple_family_sdxl'
            ? buildFamilyPortraitWorkflow(commonArgs)
            : finalDecision.workflowId === 'full_body_sdxl'
              ? buildFullBodyPortraitWorkflow(commonArgs)
              : finalDecision.workflowId === 'cpu_fallback_sd15'
                ? buildCpuFallbackWorkflow(commonArgs)
                : buildPortraitIdentityWorkflow(commonArgs);

        workflow = built.workflow;
        engineModulesUsed = built.modulesUsed;
      } else {
        const built = buildImg2ImgWorkflowDetailed({
          checkpoint: chosenCheckpoint,
          uploadedFilename: uploadedName,
          positivePrompt: job.compiledPrompt,
          negativePrompt: job.negativePrompt,
          width: job.width,
          height: job.height,
          steps: job.steps,
          cfgScale: job.cfgScale,
          denoise: job.denoiseStrength,
          seed: job.seed,
          samplerName: job.sampler,
          scheduler: job.scheduler,
          profile: job.profile,
          useIPAdapter: job.useIPAdapter,
          ipAdapterStrength: job.ipAdapterStrength,
          useControlNet: job.useControlNet,
          controlNetType: job.controlNetType,
          controlNetStrength: job.controlNetStrength,
          detectedCapabilities: resolved.detectedCapabilities,
        });
        workflow = built.workflow;
        engineModulesUsed = built.modulesUsed;
      }
    } else {
      workflow = buildTxt2ImgWorkflow({
        checkpoint: chosenCheckpoint,
        positivePrompt: job.compiledPrompt,
        negativePrompt: job.negativePrompt,
        width: job.width,
        height: job.height,
        steps: job.steps,
        cfgScale: job.cfgScale,
        seed: job.seed,
        batchSize: job.batchCount,
        samplerName: job.sampler,
        scheduler: job.scheduler,
      });
    }

    await onProgress(
      25,
      `Exécution (${engineModulesUsed.join(' + ')}) sur ${status.activeEndpointRole === 'gpu' ? 'GPU' : 'CPU'}...`
    );
    const clientId = crypto.randomUUID();
    const promptRes = await this.fetchWithTimeout(
      `${baseUrl}/prompt`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: workflow, client_id: clientId }),
        signal,
      },
      30_000
    );

    if (!promptRes.ok) {
      const errText = await promptRes.text().catch(() => '');
      throw new Error(
        `ComfyUI a refusé le workflow (HTTP ${promptRes.status}): ${errText.slice(0, 220)}`
      );
    }

    const promptPayload = (await promptRes.json()) as {
      prompt_id?: string;
      error?: unknown;
    };
    const promptId = promptPayload.prompt_id;
    if (!promptId) {
      throw new Error('Identifiant prompt_id manquant dans la réponse ComfyUI.');
    }

    await onProgress(35, 'En file d’attente ComfyUI...', promptId);

    const startedAt = Date.now();
    const timeoutMs = settings.timeoutMs || 600_000;
    let historyEntry: ComfyHistoryEntry | null = null;

    while (!historyEntry) {
      if (signal.aborted) {
        await this.cancelAtEndpoint(baseUrl, promptId);
        throw new Error('Tâche annulée par l’utilisateur.');
      }

      if (Date.now() - startedAt > timeoutMs) {
        await this.cancelAtEndpoint(baseUrl, promptId);
        throw new Error(
          `Délai maximal dépassé (${Math.round(timeoutMs / 1000)}s). Vérifiez la VRAM ou relancez sur GPU.`
        );
      }

      await new Promise((resolve) => setTimeout(resolve, 1500));

      try {
        const histRes = await this.fetchWithTimeout(
          `${baseUrl}/history/${encodeURIComponent(promptId)}`,
          { signal },
          12_000
        );

        if (histRes.ok) {
          const histJson = (await histRes.json()) as Record<
            string,
            ComfyHistoryEntry
          >;
          if (histJson[promptId]) {
            historyEntry = histJson[promptId];
            break;
          }
        }
      } catch (err) {
        if (signal.aborted) {
          throw err;
        }
      }

      try {
        const qRes = await this.fetchWithTimeout(
          `${baseUrl}/queue`,
          { signal },
          8000
        );
        if (qRes.ok) {
          const qData = (await qRes.json()) as {
            queue_running?: unknown[][];
            queue_pending?: unknown[][];
          };
          const running = (qData.queue_running ?? []).some(
            (item) => item[1] === promptId
          );
          const elapsedRatio = Math.min(
            0.55,
            ((Date.now() - startedAt) / Math.max(20_000, timeoutMs * 0.4)) * 0.55
          );
          if (running) {
            await onProgress(
              Math.round(40 + elapsedRatio * 100),
              `Transformation en cours (${engineModulesUsed.join(' + ')})...`,
              promptId
            );
          } else {
            await onProgress(35, 'En file d’attente ComfyUI...', promptId);
          }
        }
      } catch {
        // Ignore transient queue polling errors
      }
    }

    if (historyEntry.status?.status_str === 'error') {
      throw new Error(
        'ComfyUI a signalé une erreur pendant l’exécution du workflow.'
      );
    }

    const outputRefs: Array<{
      filename: string;
      subfolder: string;
      type: string;
    }> = [];

    for (const nodeOut of Object.values(historyEntry.outputs ?? {})) {
      if (Array.isArray(nodeOut.images)) {
        outputRefs.push(...nodeOut.images);
      }
    }

    if (outputRefs.length === 0) {
      throw new Error('ComfyUI a terminé sans produire d’image.');
    }

    await onProgress(90, 'Récupération du portrait numérique...', promptId);

    const images: ProviderGeneratedImage[] = [];
    for (const ref of outputRefs) {
      const qs = new URLSearchParams({
        filename: ref.filename,
        subfolder: ref.subfolder || '',
        type: ref.type || 'output',
      });
      const imgRes = await this.fetchWithTimeout(
        `${baseUrl}/view?${qs.toString()}`,
        { signal },
        60_000
      );
      if (!imgRes.ok) {
        continue;
      }
      const arr = await imgRes.arrayBuffer();
      const buffer = Buffer.from(arr);
      const lower = ref.filename.toLowerCase();
      const extension: 'png' | 'jpg' | 'webp' = lower.endsWith('.webp')
        ? 'webp'
        : lower.endsWith('.jpg') || lower.endsWith('.jpeg')
          ? 'jpg'
          : 'png';

      images.push({
        buffer,
        extension,
        width: job.width,
        height: job.height,
      });
    }

    if (images.length === 0) {
      throw new Error(
        'Impossible de récupérer les fichiers générés depuis ComfyUI.'
      );
    }

    return {
      images,
      modelUsed: chosenCheckpoint,
      engineModulesUsed,
      endpointUsed: baseUrl,
    };
  }

  private async cancelAtEndpoint(
    baseUrl: string,
    providerPromptId: string
  ): Promise<void> {
    try {
      await this.fetchWithTimeout(
        `${baseUrl}/queue`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ delete: [providerPromptId] }),
        },
        3000
      );
      await this.fetchWithTimeout(
        `${baseUrl}/interrupt`,
        { method: 'POST' },
        3000
      );
    } catch {
      // Best-effort cancellation
    }
  }

  async cancel(providerPromptId: string, settings: StudioSettings): Promise<void> {
    const targets = [settings.comfyuiGpuUrl, settings.comfyuiUrl]
      .map((u) => (u || '').trim().replace(/\/+$/, ''))
      .filter(Boolean);
    await Promise.all(
      targets.map((url) => this.cancelAtEndpoint(url, providerPromptId))
    );
  }
}
