import path from 'node:path';

export interface ServerConfig {
  port: number;
  comfyuiUrl: string;
  comfyuiGpuUrl: string;
  comfyuiTimeoutMs: number;
  comfyuiDefaultCheckpoint: string;
  storageDir: string;
  externalProviderUrl: string;
  externalProviderKey: string;
  supabaseUrl: string;
  supabaseServiceKey: string;
  hasGeminiAssistantKey: boolean;
}

export function loadServerConfig(): ServerConfig {
  const isProd = process.env.NODE_ENV === 'production';
  const rawPort = isProd ? process.env.PORT : process.env.STUDIO_PORT;
  const port = Number.parseInt(rawPort ?? '3000', 10);
  const timeout = Number.parseInt(
    process.env.COMFYUI_TIMEOUT_MS ?? '600000',
    10
  );
  const storageDir = path.resolve(
    process.cwd(),
    process.env.STORAGE_DIR?.trim() || './storage'
  );

  return {
    port: Number.isFinite(port) && port > 0 ? port : 3000,
    comfyuiUrl: (process.env.COMFYUI_URL?.trim() || 'http://127.0.0.1:8188').replace(
      /\/+$/,
      ''
    ),
    comfyuiGpuUrl: (process.env.COMFYUI_GPU_URL?.trim() || '').replace(/\/+$/, ''),
    comfyuiTimeoutMs:
      Number.isFinite(timeout) && timeout >= 10_000 ? timeout : 600_000,
    comfyuiDefaultCheckpoint:
      process.env.COMFYUI_DEFAULT_CHECKPOINT?.trim() || '',
    storageDir,
    externalProviderUrl: (
      process.env.EXTERNAL_AI_PROVIDER_URL?.trim() || ''
    ).replace(/\/+$/, ''),
    externalProviderKey: process.env.EXTERNAL_AI_PROVIDER_KEY?.trim() || '',
    supabaseUrl: process.env.SUPABASE_URL?.trim() || '',
    supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '',
    hasGeminiAssistantKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
  };
}

export function validateComfyUiUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('URL ComfyUI invalide.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Le protocole ComfyUI doit être http ou https.');
  }
  return parsed.toString().replace(/\/+$/, '');
}
