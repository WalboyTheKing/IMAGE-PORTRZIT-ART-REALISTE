export type GenerationMode = 'txt2img' | 'img2img' | 'reference';

export type ImageWorkflowProfile =
  | 'cpu_fast'
  | 'portrait_identity'
  | 'artistic_painting';

export type InternalWorkflowId =
  | 'portrait_individual_sdxl'
  | 'couple_family_sdxl'
  | 'full_body_sdxl'
  | 'cpu_fallback_sd15';

export type ControlNetType = 'canny' | 'depth' | 'openpose' | 'none';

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

export interface DetectedPersonInfo {
  role: string;
  hairDescription: string;
  clothingDescription: string;
  accessories: string;
}

export interface ImageAnalysisResult {
  analyzedWithAi: boolean;
  personCount: number;
  category: 'individual' | 'couple' | 'family' | 'full_body';
  sourceWidth: number;
  sourceHeight: number;
  aspectRatioLabel: string;
  hairstyleSummary: string;
  clothingSummary: string;
  compositionSummary: string;
  lightingSummary: string;
  forbiddenHallucinations: string[];
  persons: DetectedPersonInfo[];
  faithfulDescriptionEn: string;
  notes?: string;
}

export interface ModelRegistrySummary {
  endpointRole: 'gpu' | 'cpu';
  endpointUrl: string;
  checkpoints: string[];
  sdxlCheckpoints: string[];
  sd15Checkpoints: string[];
  loras: string[];
  faceIdModels: string[];
  faceIdLoras: string[];
  artisticLoras: string[];
  ipAdapterPresets: string[];
  controlNetModels: string[];
  controlNetCannySdxl: string | null;
  controlNetDepthSdxl: string | null;
  controlNetCannySd15: string | null;
  controlNetOpenPose: string | null;
  clipVisionModels: string[];
  insightFaceDetected: boolean;
  instantIdDetected: boolean;
  cannyPreprocessorDetected: boolean;
  depthPreprocessorDetected: boolean;
  openPosePreprocessorDetected: boolean;
  faceIdUnifiedNodeDetected: boolean;
  faceIdApplyNodeDetected: boolean;
  ipAdapterUnifiedNodeDetected: boolean;
  ipAdapterAdvancedNodeDetected: boolean;
  controlNetLoaderDetected: boolean;
  controlNetApplyDetected: boolean;
  loraLoaderDetected: boolean;
  sdxlStackReady: boolean;
}

export interface WorkflowSelectionDecision {
  workflowId: InternalWorkflowId;
  workflowLabel: string;
  reason: string;
  targetWidth: number;
  targetHeight: number;
  checkpoint: string;
  architecture: 'sdxl' | 'sd15';
  steps: number;
  cfg: number;
  denoise: number;
  sampler: string;
  scheduler: string;
  useFaceId: boolean;
  faceIdStrength: number;
  useIPAdapter: boolean;
  ipAdapterStrength: number;
  useControlNet: boolean;
  controlNetType: ControlNetType;
  controlNetStrength: number;
  artisticLoraName: string | null;
  artisticLoraStrength: number;
  faceIdLoraName: string | null;
  faceIdLoraStrength: number;
}

export interface QualityEvaluationReport {
  evaluatedBy: 'gemini-vision' | 'structural-only';
  identityPreserved: boolean | null;
  hairPreserved: boolean | null;
  clothingPreserved: boolean | null;
  personCountPreserved: boolean | null;
  compositionPreserved: boolean | null;
  artisticFinishOk: boolean | null;
  issuesDetected: string[];
  shouldRetry: boolean;
  retryAdjustmentNote?: string;
  summary: string;
  checkedAt: string;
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
  internalWorkflow?: InternalWorkflowId;
  workflowReason?: string;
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
  autoRetryCount?: number;
  imageAnalysis?: ImageAnalysisResult;
  qualityReport?: QualityEvaluationReport;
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
  faceIdDetected?: boolean;
  controlNetDetected?: boolean;
  cannyDetected?: boolean;
  depthPreprocessorDetected?: boolean;
  openPoseDetected?: boolean;
  upscaleDetected?: boolean;
  sdxlReady?: boolean;
  controlNetModels?: string[];
  ipAdapterPresets?: string[];
  inpaint: boolean;
  registry?: ModelRegistrySummary;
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
  autoOrchestrate?: boolean;
  prompt?: string;
  negativePrompt?: string;
  styleId: string;
  providerId?: string;
  checkpoint?: string;
  aspectRatio?: AspectRatioId;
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
