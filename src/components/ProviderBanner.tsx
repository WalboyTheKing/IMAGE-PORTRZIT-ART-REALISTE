import { AlertCircle, CheckCircle2, RefreshCw, Settings2 } from 'lucide-react';
import type { ProviderInfo } from '../../shared/types.ts';

interface ProviderBannerProps {
  providers: ProviderInfo[];
  loading: boolean;
  onRefresh: () => void;
  onOpenSettings: () => void;
}

export function ProviderBanner({
  providers,
  loading,
  onRefresh,
  onOpenSettings,
}: ProviderBannerProps) {
  const comfy = providers.find((p) => p.id === 'comfyui-local');
  if (!comfy) {
    return null;
  }

  const isReady = comfy.status === 'ready';
  const extras: string[] = [];
  if (comfy.capabilities.sdxlReady) {
    extras.push('SDXL complet prêt');
  }
  if (comfy.capabilities.faceIdDetected) {
    extras.push('FaceID actif');
  } else if (comfy.capabilities.ipAdapterDetected) {
    extras.push('IP-Adapter actif');
  }
  if (comfy.capabilities.controlNetDetected) {
    extras.push('ControlNet actif');
  }

  return (
    <div
      className={`rounded-xl border px-4 py-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${
        isReady
          ? 'bg-emerald-950/20 border-emerald-500/25 text-zinc-200'
          : 'bg-[#141720] border-white/10 text-zinc-200'
      }`}
    >
      <div className="flex items-start gap-3 min-w-0">
        {isReady ? (
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
        ) : (
          <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-medium text-zinc-100">
            <span>{comfy.name}</span>
            <span className="text-zinc-500" aria-hidden="true">
              ·
            </span>
            <span className={isReady ? 'text-emerald-400' : 'text-amber-300'}>
              {isReady
                ? 'Prêt'
                : comfy.status === 'misconfigured'
                  ? 'Configuration incomplète'
                  : 'Hors ligne'}
            </span>
            {comfy.systemStats?.deviceName && (
              <>
                <span className="text-zinc-500" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs text-zinc-400 truncate max-w-xs">
                  {comfy.systemStats.deviceName}
                </span>
              </>
            )}
            {extras.length > 0 && (
              <>
                <span className="text-zinc-500" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs text-indigo-300">
                  {extras.join(' · ')}
                </span>
              </>
            )}
          </div>
          <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
            {comfy.message}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-white/10 bg-[#1B1F2B] text-zinc-200 hover:bg-[#232838] transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Tester</span>
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-white/10 bg-[#1B1F2B] text-zinc-200 hover:bg-[#232838] transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
        >
          <Settings2 className="w-3.5 h-3.5" />
          <span>Configurer</span>
        </button>
      </div>
    </div>
  );
}
