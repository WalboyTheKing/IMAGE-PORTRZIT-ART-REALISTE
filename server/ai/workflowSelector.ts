import { SDXL_REFERENCE_DEFAULTS, WORKFLOW_PROFILES } from '../../shared/styles.ts';
import type {
  ControlNetType,
  ImageAnalysisResult,
  ImageWorkflowProfile,
  ModelRegistrySummary,
  WorkflowSelectionDecision,
} from '../../shared/types.ts';
import { computeArchitectureTargetSize } from './compositionAnalyzer.ts';
import { buildIdentityPlan } from './faceIdentityEngine.ts';

export function selectOptimalWorkflow(params: {
  analysis: ImageAnalysisResult;
  registry: ModelRegistrySummary;
  preferredCheckpoint?: string;
  requestedProfile?: ImageWorkflowProfile;
  styleRecommendedDenoise?: number;
  retryAdjustment?: {
    lowerDenoise?: number;
    boostControlNet?: number;
  };
}): WorkflowSelectionDecision {
  const { analysis, registry, preferredCheckpoint, requestedProfile } = params;

  const explicitCpuProfile = requestedProfile === 'cpu_fast';
  const isCpuEndpoint = registry.endpointRole === 'cpu';

  // Resolve checkpoint architecture cleanly without ever mixing SDXL & SD1.5
  const hasSdxl = registry.sdxlCheckpoints.length > 0;
  const preferredIsValid =
    preferredCheckpoint && registry.checkpoints.includes(preferredCheckpoint);

  const useSdxl =
    !isCpuEndpoint &&
    !explicitCpuProfile &&
    (preferredIsValid
      ? registry.sdxlCheckpoints.includes(preferredCheckpoint!)
      : hasSdxl);

  const architecture: 'sdxl' | 'sd15' = useSdxl ? 'sdxl' : 'sd15';

  const checkpoint =
    (preferredIsValid ? preferredCheckpoint! : undefined) ??
    (architecture === 'sdxl'
      ? registry.sdxlCheckpoints[0]
      : registry.sd15Checkpoints[0] ?? registry.checkpoints[0]) ??
    'auto';

  const isCpuFallback = isCpuEndpoint || explicitCpuProfile || !registry.checkpoints.length;

  const targetSize = computeArchitectureTargetSize({
    sourceWidth: analysis.sourceWidth,
    sourceHeight: analysis.sourceHeight,
    architecture,
    isCpuFallback,
  });

  if (isCpuFallback) {
    const cpuCfg = WORKFLOW_PROFILES.cpu_fast;
    const baseDenoise = params.retryAdjustment?.lowerDenoise ?? cpuCfg.denoise;
    return {
      workflowId: 'cpu_fallback_sd15',
      workflowLabel: 'Workflow CPU de secours (SD 1.5 léger)',
      reason:
        registry.endpointRole === 'cpu'
          ? 'Serveur local sans GPU NVIDIA : exécution légère proportionnelle à faible denoise.'
          : 'Profil CPU léger sélectionné.',
      targetWidth: targetSize.width,
      targetHeight: targetSize.height,
      checkpoint,
      architecture: 'sd15',
      steps: cpuCfg.steps,
      cfg: cpuCfg.cfg,
      denoise: baseDenoise,
      sampler: cpuCfg.sampler,
      scheduler: cpuCfg.scheduler,
      useFaceId: false,
      faceIdStrength: 0,
      useIPAdapter: false,
      ipAdapterStrength: 0,
      useControlNet: false,
      controlNetType: 'none',
      controlNetStrength: 0,
      artisticLoraName: null,
      artisticLoraStrength: 0,
      faceIdLoraName: null,
      faceIdLoraStrength: 0,
    };
  }

  const identityPlan = buildIdentityPlan({
    analysis,
    registry,
    architecture,
  });

  // Pick compatible ControlNet model matching selected architecture
  const hasCanny =
    registry.controlNetLoaderDetected &&
    registry.controlNetApplyDetected &&
    registry.cannyPreprocessorDetected &&
    Boolean(
      architecture === 'sdxl'
        ? registry.controlNetCannySdxl
        : registry.controlNetCannySd15
    );

  const hasOpenPose =
    registry.controlNetLoaderDetected &&
    registry.controlNetApplyDetected &&
    registry.openPosePreprocessorDetected &&
    Boolean(registry.controlNetOpenPose);

  const artisticLoraName =
    architecture === 'sdxl'
      ? registry.artisticLoras.find((l) => !l.toLowerCase().includes('sd15')) ??
        null
      : registry.artisticLoras.find((l) => !l.toLowerCase().includes('sdxl')) ??
        null;

  // Determine workflow category A / B / C
  let workflowId: WorkflowSelectionDecision['workflowId'] =
    'portrait_individual_sdxl';
  let workflowLabel = 'Workflow A — Portrait individuel fidèle';
  let controlNetType: ControlNetType = hasCanny ? 'canny' : 'none';
  let controlNetStrength = SDXL_REFERENCE_DEFAULTS.controlNetCannyStrength;
  let denoise =
    architecture === 'sdxl'
      ? SDXL_REFERENCE_DEFAULTS.denoise
      : params.styleRecommendedDenoise ?? 0.28;

  if (analysis.category === 'couple' || analysis.category === 'family') {
    workflowId = 'couple_family_sdxl';
    workflowLabel = `Workflow B — ${analysis.category === 'couple' ? 'Couple' : 'Famille'} (${analysis.personCount} personnes)`;
    controlNetStrength = 0.55; // Stronger contour lock so multiple people stay intact
    denoise = Math.min(denoise, 0.26);
  } else if (analysis.category === 'full_body') {
    workflowId = 'full_body_sdxl';
    workflowLabel = 'Workflow C — Personnage en pied';
    if (hasOpenPose) {
      controlNetType = 'openpose';
      controlNetStrength = 0.55;
    } else if (hasCanny) {
      controlNetType = 'canny';
      controlNetStrength = 0.5;
    }
    denoise = Math.min(denoise, 0.27);
  }

  // If FaceID and ControlNet aren't installed yet on SD1.5/SDXL GPU, keep denoise conservative
  if (!identityPlan.useFaceId && !identityPlan.useIPAdapter && controlNetType === 'none') {
    denoise = Math.min(denoise, 0.26);
  }

  if (params.retryAdjustment?.lowerDenoise) {
    denoise = Math.min(denoise, params.retryAdjustment.lowerDenoise);
  }
  if (params.retryAdjustment?.boostControlNet && controlNetType !== 'none') {
    controlNetStrength = Math.min(0.75, params.retryAdjustment.boostControlNet);
  }

  const steps =
    architecture === 'sdxl' ? SDXL_REFERENCE_DEFAULTS.steps : 24;
  const cfg = architecture === 'sdxl' ? SDXL_REFERENCE_DEFAULTS.cfg : 5.5;
  const sampler =
    architecture === 'sdxl' ? SDXL_REFERENCE_DEFAULTS.sampler : 'dpmpp_2m';

  return {
    workflowId,
    workflowLabel,
    reason: `${workflowLabel} · ${architecture.toUpperCase()} (${checkpoint}) · ${identityPlan.note}`,
    targetWidth: targetSize.width,
    targetHeight: targetSize.height,
    checkpoint,
    architecture,
    steps,
    cfg,
    denoise,
    sampler,
    scheduler: SDXL_REFERENCE_DEFAULTS.scheduler,
    useFaceId: identityPlan.useFaceId,
    faceIdStrength: identityPlan.faceIdStrength,
    useIPAdapter: identityPlan.useIPAdapter,
    ipAdapterStrength: identityPlan.ipAdapterStrength,
    useControlNet: controlNetType !== 'none',
    controlNetType,
    controlNetStrength,
    artisticLoraName,
    artisticLoraStrength: artisticLoraName
      ? SDXL_REFERENCE_DEFAULTS.artisticLoraStrength
      : 0,
    faceIdLoraName: identityPlan.faceIdLoraName,
    faceIdLoraStrength: identityPlan.faceIdLoraStrength,
  };
}
