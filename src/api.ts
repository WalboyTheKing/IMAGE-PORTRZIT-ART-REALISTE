import type {
  AspectRatioOption,
  CreateGenerationInput,
  EvaluationChecklist,
  GenerationJob,
  ProviderInfo,
  StudioSettings,
  StylePreset,
  SubjectCustomization,
  UploadedReference,
} from '../shared/types.ts';

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Réponse serveur invalide (${res.status})`);
  }
  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Erreur HTTP ${res.status}`;
    throw new Error(errMsg);
  }
  return data as T;
}

export interface StylesResponse {
  styles: StylePreset[];
  aspectRatios: AspectRatioOption[];
  subjectTypes: Record<
    SubjectCustomization['subjectType'],
    { label: string; promptFragment: string }
  >;
}

export interface SettingsResponse {
  settings: StudioSettings;
  environment: {
    hasGeminiAssistantKey: boolean;
    hasExternalProviderEnv: boolean;
    hasSupabaseEnv: boolean;
  };
}

export const studioApi = {
  getProvidersStatus: () =>
    apiFetch<{ providers: ProviderInfo[] }>('/api/providers/status'),

  getStyles: () => apiFetch<StylesResponse>('/api/styles'),

  getSettings: () => apiFetch<SettingsResponse>('/api/settings'),

  updateSettings: (settings: Partial<StudioSettings>) =>
    apiFetch<{ settings: StudioSettings }>('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    }),

  enhancePrompt: (payload: {
    prompt: string;
    styleId: string;
    referenceImageId?: string;
    customization?: SubjectCustomization;
  }) =>
    apiFetch<{
      enhancedPrompt: string;
      suggestedNegative: string;
      usedAi: boolean;
      note?: string;
    }>('/api/prompts/enhance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  uploadImage: async (
    file: File,
    options?: { label?: string; isCharacterReference?: boolean }
  ): Promise<UploadedReference> => {
    const form = new FormData();
    form.append('file', file);
    if (options?.label) {
      form.append('label', options.label);
    }
    if (options?.isCharacterReference) {
      form.append('isCharacterReference', 'true');
    }
    const res = await apiFetch<{ upload: UploadedReference }>('/api/uploads', {
      method: 'POST',
      body: form,
    });
    return res.upload;
  },

  listUploads: () => apiFetch<{ uploads: UploadedReference[] }>('/api/uploads'),

  updateUpload: (
    id: string,
    patch: { isCharacterReference?: boolean; label?: string }
  ) =>
    apiFetch<{ upload: UploadedReference }>(`/api/uploads/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),

  deleteUpload: (id: string) =>
    apiFetch<{ deleted: boolean }>(`/api/uploads/${id}`, {
      method: 'DELETE',
    }),

  createGeneration: (input: CreateGenerationInput) =>
    apiFetch<{ job: GenerationJob }>('/api/generations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }),

  listGenerations: () => apiFetch<{ jobs: GenerationJob[] }>('/api/generations'),

  getGeneration: (id: string) =>
    apiFetch<{ job: GenerationJob }>(`/api/generations/${id}`),

  cancelGeneration: (id: string) =>
    apiFetch<{ job: GenerationJob }>(`/api/generations/${id}/cancel`, {
      method: 'POST',
    }),

  retryGeneration: (id: string) =>
    apiFetch<{ job: GenerationJob }>(`/api/generations/${id}/retry`, {
      method: 'POST',
    }),

  listGallery: (params?: {
    styleId?: string;
    favoriteOnly?: boolean;
    search?: string;
    dateFrom?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.styleId && params.styleId !== 'all') {
      qs.set('styleId', params.styleId);
    }
    if (params?.favoriteOnly) {
      qs.set('favoriteOnly', 'true');
    }
    if (params?.search) {
      qs.set('search', params.search);
    }
    if (params?.dateFrom) {
      qs.set('dateFrom', params.dateFrom);
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<{ items: GenerationJob[] }>(`/api/gallery${suffix}`);
  },

  deleteGalleryItem: (id: string) =>
    apiFetch<{ deleted: boolean }>(`/api/gallery/${id}`, {
      method: 'DELETE',
    }),

  evaluateGalleryItem: (id: string, evaluation: EvaluationChecklist) =>
    apiFetch<{ item: GenerationJob }>(`/api/gallery/${id}/evaluation`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(evaluation),
    }),

  toggleFavorite: (jobId: string, isFavorite: boolean) =>
    apiFetch<{ item: GenerationJob }>('/api/favorites', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId, isFavorite }),
    }),
};
