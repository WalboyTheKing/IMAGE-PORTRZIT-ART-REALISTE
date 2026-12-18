import type { StudioSettings } from '../../shared/types.ts';

export function resolveLocalComfyEndpoint(settings: StudioSettings): string | null {
  const localUrl = (settings.comfyuiUrl || '').trim().replace(/\/+$/, '');
  if (!localUrl || settings.preferredComfyEndpoint === 'gpu') {
    return null;
  }
  return localUrl;
}
