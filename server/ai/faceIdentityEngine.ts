import type {
  ImageAnalysisResult,
  ModelRegistrySummary,
} from '../../shared/types.ts';

export interface IdentityEnginePlan {
  strategy: 'faceid-plusv2-sdxl' | 'ipadapter-plus' | 'img2img-low-denoise';
  useFaceId: boolean;
  faceIdStrength: number;
  faceIdLoraName: string | null;
  faceIdLoraStrength: number;
  useIPAdapter: boolean;
  ipAdapterStrength: number;
  ipAdapterPresetHint: string;
  note: string;
}

export function buildIdentityPlan(params: {
  analysis: ImageAnalysisResult;
  registry: ModelRegistrySummary;
  architecture: 'sdxl' | 'sd15';
}): IdentityEnginePlan {
  const { analysis, registry, architecture } = params;

  // Rule: FaceID Plus V2 requires matching architecture + InsightFace + FaceID nodes
  const canRunFaceId =
    registry.faceIdUnifiedNodeDetected &&
    registry.faceIdApplyNodeDetected &&
    registry.insightFaceDetected &&
    (architecture === 'sdxl'
      ? registry.faceIdLoras.some((l) => l.toLowerCase().includes('sdxl')) ||
        registry.faceIdModels.some((m) => m.toLowerCase().includes('faceid'))
      : registry.faceIdModels.some((m) => m.toLowerCase().includes('faceid')));

  // For individual portraits (or single full-body), FaceID Plus V2 is primary when ready
  if (analysis.personCount === 1 && canRunFaceId) {
    const matchingLora =
      architecture === 'sdxl'
        ? registry.faceIdLoras.find((l) => l.toLowerCase().includes('sdxl')) ??
          null
        : registry.faceIdLoras.find((l) => !l.toLowerCase().includes('sdxl')) ??
          null;

    return {
      strategy: 'faceid-plusv2-sdxl',
      useFaceId: true,
      faceIdStrength: 0.75,
      faceIdLoraName: matchingLora,
      faceIdLoraStrength: matchingLora ? 0.6 : 0,
      useIPAdapter: false,
      ipAdapterStrength: 0,
      ipAdapterPresetHint: 'FACEID PLUS V2',
      note: 'IP-Adapter FaceID Plus V2 activé pour la fidélité faciale individuelle.',
    };
  }

  // For couples/families or when FaceID isn't installed, use IP-Adapter Plus if available
  if (
    registry.ipAdapterUnifiedNodeDetected &&
    registry.ipAdapterAdvancedNodeDetected
  ) {
    const isGroup = analysis.personCount > 1;
    return {
      strategy: 'ipadapter-plus',
      useFaceId: false,
      faceIdStrength: 0,
      faceIdLoraName: null,
      faceIdLoraStrength: 0,
      useIPAdapter: true,
      ipAdapterStrength: isGroup ? 0.5 : 0.6,
      ipAdapterPresetHint: isGroup
        ? 'PLUS (high strength)'
        : 'PLUS FACE (portraits)',
      note: isGroup
        ? 'Mode groupe : IP-Adapter global + préservation multi-personnes (sans fusionner les visages).'
        : 'IP-Adapter Plus Face activé pour préserver l’apparence.',
    };
  }

  return {
    strategy: 'img2img-low-denoise',
    useFaceId: false,
    faceIdStrength: 0,
    faceIdLoraName: null,
    faceIdLoraStrength: 0,
    useIPAdapter: false,
    ipAdapterStrength: 0,
    ipAdapterPresetHint: '',
    note: 'Repli img2img à faible denoise (FaceID/IP-Adapter non installés sur ce serveur).',
  };
}
