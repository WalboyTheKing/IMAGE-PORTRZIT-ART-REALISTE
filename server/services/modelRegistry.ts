import type { ModelRegistrySummary } from '../../shared/types.ts';

export interface ComfyObjectInfoNodeSchema {
  input?: {
    required?: Record<string, unknown>;
    optional?: Record<string, unknown>;
  };
}

export interface InspectedComfyServer {
  registry: ModelRegistrySummary;
  nodeSchemas: Record<string, ComfyObjectInfoNodeSchema | undefined>;
}

export const INSPECTED_COMFY_NODES = [
  'CheckpointLoaderSimple',
  'LoraLoader',
  'IPAdapterUnifiedLoaderFaceID',
  'IPAdapterFaceID',
  'IPAdapterUnifiedLoader',
  'IPAdapterAdvanced',
  'IPAdapterModelLoader',
  'IPAdapterInsightFaceLoader',
  'CLIPVisionLoader',
  'ControlNetLoader',
  'ControlNetApplyAdvanced',
  'Canny',
  'CannyEdgePreprocessor',
  'DepthAnythingPreprocessor',
  'MiDaS-DepthMapPreprocessor',
  'DWPreprocessor',
  'OpenposePreprocessor',
  'UpscaleModelLoader',
  'InstantIDModelLoader',
  'ApplyInstantID',
] as const;

export function extractEnumChoices(field: unknown): string[] {
  if (!Array.isArray(field) || !Array.isArray(field[0])) {
    return [];
  }
  return field[0].filter((item): item is string => typeof item === 'string');
}

export function isSdxlCheckpointName(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower.includes('sdxl') ||
    lower.includes('_xl') ||
    lower.includes('-xl') ||
    lower.includes('xl_') ||
    lower.includes('juggernaut') ||
    lower.includes('realvisxl') ||
    lower.includes('portrait-sdxl') ||
    lower.includes('proteus') ||
    lower.includes('pony') ||
    lower.includes('sd_xl_base')
  );
}

export function buildModelRegistryFromObjectInfo(params: {
  endpointUrl: string;
  endpointRole: 'gpu' | 'cpu';
  nodeSchemas: Record<string, ComfyObjectInfoNodeSchema | undefined>;
}): InspectedComfyServer {
  const nodes = params.nodeSchemas;

  const checkpoints = extractEnumChoices(
    nodes.CheckpointLoaderSimple?.input?.required?.ckpt_name
  );
  const sdxlCheckpoints = checkpoints.filter(isSdxlCheckpointName);
  const sd15Checkpoints = checkpoints.filter((c) => !isSdxlCheckpointName(c));

  const loras = extractEnumChoices(nodes.LoraLoader?.input?.required?.lora_name);
  const faceIdLoras = loras.filter((l) => l.toLowerCase().includes('faceid'));
  const artisticLoras = loras.filter((l) => !l.toLowerCase().includes('faceid'));

  const faceIdUnifiedPresets = extractEnumChoices(
    nodes.IPAdapterUnifiedLoaderFaceID?.input?.required?.preset
  );
  const ipAdapterPresets = extractEnumChoices(
    nodes.IPAdapterUnifiedLoader?.input?.required?.preset
  );
  const ipAdapterFiles = extractEnumChoices(
    nodes.IPAdapterModelLoader?.input?.required?.ipadapter_file
  );
  const faceIdModels = [
    ...faceIdUnifiedPresets,
    ...ipAdapterFiles.filter((f) => f.toLowerCase().includes('faceid')),
  ];

  const controlNetModels = extractEnumChoices(
    nodes.ControlNetLoader?.input?.required?.control_net_name
  );
  const clipVisionModels = extractEnumChoices(
    nodes.CLIPVisionLoader?.input?.required?.clip_name
  );

  const controlNetCannySdxl =
    controlNetModels.find((m) => {
      const l = m.toLowerCase();
      return (l.includes('canny') || l.includes('union')) && (l.includes('sdxl') || l.includes('xl'));
    }) ?? null;

  const controlNetDepthSdxl =
    controlNetModels.find((m) => {
      const l = m.toLowerCase();
      return (l.includes('depth') || l.includes('union')) && (l.includes('sdxl') || l.includes('xl'));
    }) ?? null;

  const controlNetCannySd15 =
    controlNetModels.find((m) => {
      const l = m.toLowerCase();
      return l.includes('canny') && !l.includes('sdxl') && !l.includes('xl');
    }) ?? null;

  const controlNetOpenPose =
    controlNetModels.find((m) => {
      const l = m.toLowerCase();
      return l.includes('openpose') || l.includes('pose');
    }) ?? null;

  const insightFaceDetected = Boolean(
    nodes.IPAdapterInsightFaceLoader || nodes.IPAdapterUnifiedLoaderFaceID
  );
  const instantIdDetected = Boolean(
    nodes.InstantIDModelLoader && nodes.ApplyInstantID
  );
  const cannyPreprocessorDetected = Boolean(
    nodes.Canny || nodes.CannyEdgePreprocessor
  );
  const depthPreprocessorDetected = Boolean(
    nodes.DepthAnythingPreprocessor || nodes['MiDaS-DepthMapPreprocessor']
  );
  const openPosePreprocessorDetected = Boolean(
    nodes.DWPreprocessor || nodes.OpenposePreprocessor
  );

  const faceIdUnifiedNodeDetected = Boolean(nodes.IPAdapterUnifiedLoaderFaceID);
  const faceIdApplyNodeDetected = Boolean(nodes.IPAdapterFaceID);
  const ipAdapterUnifiedNodeDetected = Boolean(nodes.IPAdapterUnifiedLoader);
  const ipAdapterAdvancedNodeDetected = Boolean(nodes.IPAdapterAdvanced);
  const controlNetLoaderDetected = Boolean(nodes.ControlNetLoader);
  const controlNetApplyDetected = Boolean(nodes.ControlNetApplyAdvanced);
  const loraLoaderDetected = Boolean(nodes.LoraLoader);

  const sdxlStackReady = Boolean(
    sdxlCheckpoints.length > 0 &&
      ((faceIdUnifiedNodeDetected && faceIdApplyNodeDetected && insightFaceDetected) ||
        (ipAdapterUnifiedNodeDetected && ipAdapterAdvancedNodeDetected)) &&
      controlNetLoaderDetected &&
      controlNetApplyDetected &&
      controlNetCannySdxl
  );

  return {
    nodeSchemas: nodes,
    registry: {
      endpointRole: params.endpointRole,
      endpointUrl: params.endpointUrl,
      checkpoints,
      sdxlCheckpoints,
      sd15Checkpoints,
      loras,
      faceIdModels,
      faceIdLoras,
      artisticLoras,
      ipAdapterPresets,
      controlNetModels,
      controlNetCannySdxl,
      controlNetDepthSdxl,
      controlNetCannySd15,
      controlNetOpenPose,
      clipVisionModels,
      insightFaceDetected,
      instantIdDetected,
      cannyPreprocessorDetected,
      depthPreprocessorDetected,
      openPosePreprocessorDetected,
      faceIdUnifiedNodeDetected,
      faceIdApplyNodeDetected,
      ipAdapterUnifiedNodeDetected,
      ipAdapterAdvancedNodeDetected,
      controlNetLoaderDetected,
      controlNetApplyDetected,
      loraLoaderDetected,
      sdxlStackReady,
    },
  };
}
