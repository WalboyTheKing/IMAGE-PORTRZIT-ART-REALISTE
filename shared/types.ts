export type GenerationMode = 'txt2img' | 'img2img' | 'reference';

export type ImageWorkflowProfile =
  | 'cpu_fast'
  | 'portrait_identity'
  | 'artistic_painting';

export type ControlNetType = 'canny' | 'depth' | 'none';

export type ComfyEndpointPreference = 'auto' | 'gpu' | 'cpu';

export interface WorkflowProfileSettings {
  id: ImageWorkflowProfile;
  label: string;
  subtitle: string;
  description: string;
  width: number;
  height: number;
  steps: number;
  cfg: number;
  denoise: number;
  sampler: string;
  scheduler: string;
  useIPAdapter: boolean;
  useControlNet: boolean;
  controlNetType: ControlNetType;
  controlNetStrength: number;
  ipAdapterStrength: number;
}

export interface EvaluationChecklist {
  identityOk: boolean | null;
  hairOk: boolean | null;
  clothingOk: boolean | null;
  styleOk: boolean | null;
  notes?: string;
  updatedAt?: string;
}

export type JobStatus =
  | 'queued'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type ProviderStatusState =
  | 'ready'
  | 'unavailable'
  | 'starting'
  | 'misconfigured';

export interface StylePreset {
  id: string;
  name: string;
  category: 'Portrait' | 'Illustration' | 'Photographie' | 'Artistique';
  description: string;
  promptPrefix: string;
  promptSuffix: string;
  negativePrompt: string;
  recommendedSteps: number;
  recommendedCfg: number;
  recommendedDenoise: number;
  recommendedAspectRatio: AspectRatioId;
  supportsImg2Img: boolean;
  examplePrompt: string;
  accentColor: string;
}

export type AspectRatioId = '1:1' | '3:4' | '4:5' | '4:3' | '16:9' | '9:16';

export interface AspectRatioOption {
  id: AspectRatioId;
  label: string;
  width: number;
  height: number;
}

export interface SubjectCustomization {
  subjectType:
    | 'solo'
    | 'couple'
    | 'famille'
    | 'enfant'
    | 'plein-pied'
    | 'professionnel'
    | 'libre';
  clothing: string;
  hairstyle: string;
  pose: string;
  framing: string;
  lighting: string;
  background: string;
}

export interface UploadedReference {
  id: string;
  filename: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  createdAt: string;
  label: string;
  isCharacterReference: boolean;
  width?: number;
  height?: number;
}

export interface GeneratedOutputImage {
  id: string;
  filename: string;
  url: string;
  width: number;
  height: number;
}

export interface GenerationJob {
  id: string;
  ownerId: string;
  mode: GenerationMode;
  profile?: ImageWorkflowProfile;
  status: JobStatus;
  progress: number;
  statusMessage: string;
  providerId: string;
  providerPromptId?: string;
  modelName: string;
  prompt: string;
  compiledPrompt: string;
  negativePrompt: string;
  styleId: string;
  styleName: string;
  aspectRatio: AspectRatioId;
  width: number;
  height: number;
  steps: number;
  cfgScale: number;
  denoiseStrength: number;
  sampler?: string;
  scheduler?: string;
  useIPAdapter?: boolean;
  ipAdapterStrength?: number;
  useControlNet?: boolean;
  controlNetType?: ControlNetType;
  controlNetStrength?: number;
  engineModulesUsed?: string[];
  endpointUsed?: string;
  seed: number;
  batchCount: number;
  referenceImageId?: string;
  referenceImageUrl?: string;
  customization?: SubjectCustomization;
  evaluation?: EvaluationChecklist;
  outputImages: GeneratedOutputImage[];
  error?: string;
  consentExternalTransfer: boolean;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface ProviderCapabilities {
  txt2img: boolean;
  img2img: boolean;
  referenceGuidance: boolean;
  ipAdapterDetected?: boolean;
  controlNetDetected?: boolean;
  cannyDetected?: boolean;
  depthPreprocessorDetected?: boolean;
  upscaleDetected?: boolean;
  controlNetModels?: string[];
  ipAdapterPresets?: string[];
  inpaint: boolean;
}

export interface ProviderInfo {
  id: string;
  name: string;
  type: 'local' | 'external' | 'assistant';
  status: ProviderStatusState;
  message: string;
  endpoint?: string;
  activeEndpointRole?: 'gpu' | 'cpu';
  models: string[];
  capabilities: ProviderCapabilities;
  costNotice: string;
  systemStats?: {
    deviceName?: string;
    vramTotalMb?: number;
    vramFreeMb?: number;
    ramTotalMb?: number;
    ramFreeMb?: number;
    comfyuiVersion?: string;
  };
}

export interface StudioSettings {
  comfyuiUrl: string;
  comfyuiGpuUrl: string;
  preferredComfyEndpoint: ComfyEndpointPreference;
  defaultCheckpoint: string;
  timeoutMs: number;
  defaultStyleId: string;
  defaultSteps: number;
  defaultCfg: number;
  allowExternalProvider: boolean;
  externalConsentGiven: boolean;
}

export interface CreateGenerationInput {
  mode: GenerationMode;
  profile?: ImageWorkflowProfile;
  prompt: string;
  negativePrompt?: string;
  styleId: string;
  providerId?: string;
  checkpoint?: string;
  aspectRatio: AspectRatioId;
  width?: number;
  height?: number;
  steps?: number;
  cfgScale?: number;
  denoiseStrength?: number;
  sampler?: string;
  scheduler?: string;
  useIPAdapter?: boolean;
  ipAdapterStrength?: number;
  useControlNet?: boolean;
  controlNetType?: ControlNetType;
  controlNetStrength?: number;
  seed?: number;
  batchCount?: number;
  referenceImageId?: string;
  customization?: SubjectCustomization;
  consentExternalTransfer?: boolean;
}
