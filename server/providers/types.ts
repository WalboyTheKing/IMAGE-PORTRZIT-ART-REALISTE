import type {
  GenerationJob,
  ProviderInfo,
  StudioSettings,
  UploadedReference,
  WorkflowSelectionDecision,
} from '../../shared/types.ts';

export interface ProviderExecutionContext {
  job: GenerationJob;
  settings: StudioSettings;
  referenceImage?: {
    record: UploadedReference;
    buffer: Buffer;
  };
  workflowDecision?: WorkflowSelectionDecision;
  onProgress: (progress: number, message: string, providerPromptId?: string) => Promise<void>;
  signal: AbortSignal;
}

export interface ProviderGeneratedImage {
  buffer: Buffer;
  extension: 'png' | 'jpg' | 'webp';
  width: number;
  height: number;
}

export interface ProviderExecutionResult {
  images: ProviderGeneratedImage[];
  modelUsed: string;
  engineModulesUsed?: string[];
  endpointUsed?: string;
}

export interface AIProvider {
  readonly id: string;
  getStatus(settings: StudioSettings): Promise<ProviderInfo>;
  execute(context: ProviderExecutionContext): Promise<ProviderExecutionResult>;
  cancel(providerPromptId: string, settings: StudioSettings): Promise<void>;
}
