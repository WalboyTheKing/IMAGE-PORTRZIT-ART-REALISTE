import type { StudioSettings } from '../../shared/types.ts';

export function resolveGpuComfyEndpoint(settings: StudioSettings): string | null {
  const gpuUrl = (settings.comfyuiGpuUrl || '').trim().replace(/\/+$/, '');
  if (!gpuUrl || settings.preferredComfyEndpoint === 'cpu') {
    return null;
  }
  return gpuUrl;
}
