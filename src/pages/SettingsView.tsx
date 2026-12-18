import { useEffect, useState } from 'react';
import { Check, Copy, Cpu, RefreshCw, Save, ShieldCheck } from 'lucide-react';
import type {
  ComfyEndpointPreference,
  ProviderInfo,
  StudioSettings,
} from '../../shared/types.ts';
import { studioApi } from '../api.ts';

interface SettingsViewProps {
  providers: ProviderInfo[];
  onRefreshProviders: () => Promise<void> | void;
}

const COLAB_T4_SNIPPET = `# Notebook Google Colab T4 (0 FCFA) — ComfyUI + DreamShaper 8 + IP-Adapter + ControlNet Canny + Tunnel
!git clone https://github.com/comfyanonymous/ComfyUI.git /content/ComfyUI
%cd /content/ComfyUI
!pip install -q -r requirements.txt

# 1. Extension IP-Adapter Plus
!git clone https://github.com/cubiq/ComfyUI_IPAdapter_plus.git custom_nodes/ComfyUI_IPAdapter_plus

# 2. Modèles SD 1.5 recommandés (DreamShaper 8 + IP-Adapter Plus Face + CLIP ViT-H + ControlNet Canny)
!mkdir -p models/checkpoints models/ipadapter models/clip_vision models/controlnet
!wget -q -O models/checkpoints/DreamShaper_8_pruned.safetensors "https://huggingface.co/Lykon/DreamShaper/resolve/main/DreamShaper_8_pruned.safetensors"
!wget -q -O models/ipadapter/ip-adapter-plus-face_sd15.safetensors "https://huggingface.co/h94/IP-Adapter/resolve/main/models/ip-adapter-plus-face_sd15.safetensors"
!wget -q -O models/ipadapter/ip-adapter-plus_sd15.safetensors "https://huggingface.co/h94/IP-Adapter/resolve/main/models/ip-adapter-plus_sd15.safetensors"
!wget -q -O models/clip_vision/CLIP-ViT-H-14-laion2B-s32B-b79K.safetensors "https://huggingface.co/h94/IP-Adapter/resolve/main/models/image_encoder/model.safetensors"
!wget -q -O models/controlnet/control_v11p_sd15_canny.safetensors "https://huggingface.co/lllyasviel/ControlNet-v1-1/resolve/main/control_v11p_sd15_canny.safetensors"

# 3. Démarrer ComfyUI + Tunnel Cloudflare (copier l'URL https://...trycloudflare.com dans Paramètres)
!wget -q -O /usr/local/bin/cloudflared https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64
!chmod +x /usr/local/bin/cloudflared
!python main.py --listen 127.0.0.1 --port 8188 & sleep 5 && cloudflared tunnel --url http://127.0.0.1:8188`;

export function SettingsView({
  providers,
  onRefreshProviders,
}: SettingsViewProps) {
  const [settings, setSettings] = useState<StudioSettings | null>(null);
  const [envFlags, setEnvFlags] = useState<{
    hasGeminiAssistantKey: boolean;
    hasExternalProviderEnv: boolean;
    hasSupabaseEnv: boolean;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedColab, setCopiedColab] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await studioApi.getSettings();
        setSettings(res.settings);
        setEnvFlags(res.environment);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Impossible de charger les paramètres.'
        );
      }
    })();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) {
      return;
    }
    setError(null);
    setSavedNotice(false);
    setSaving(true);
    try {
      const res = await studioApi.updateSettings(settings);
      setSettings(res.settings);
      setSavedNotice(true);
      await onRefreshProviders();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyColab() {
    try {
      await navigator.clipboard.writeText(COLAB_T4_SNIPPET);
      setCopiedColab(true);
      window.setTimeout(() => setCopiedColab(false), 2500);
    } catch {
      // Clipboard blocked
    }
  }

  const comfy = providers.find((p) => p.id === 'comfyui-local');

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="rounded-xl border border-white/8 bg-[#12141B] p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              État des moteurs d’intelligence artificielle
            </h2>
            <p className="text-xs text-zinc-400">
              Vérification en direct des serveurs ComfyUI (CPU local / GPU distant) et des modules installés.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onRefreshProviders()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-white/10 bg-[#1B1F2B] text-zinc-200 hover:bg-[#232838] cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Re-tester</span>
          </button>
        </div>

        <div className="space-y-3">
          {providers.map((provider) => (
            <div
              key={provider.id}
              className="rounded-xl border border-white/8 bg-[#0B0C10] p-4 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-semibold text-zinc-100">
                  {provider.name}
                </div>
                <div
                  className={`text-xs font-medium ${
                    provider.status === 'ready'
                      ? 'text-emerald-400'
                      : provider.status === 'misconfigured'
                        ? 'text-amber-300'
                        : 'text-zinc-400'
                  }`}
                >
                  {provider.status === 'ready'
                    ? 'Prêt'
                    : provider.status === 'misconfigured'
                      ? 'Configuration requise'
                      : 'Indisponible'}
                </div>
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed">
                {provider.message}
              </p>
              <div className="text-[11px] text-zinc-500">
                {provider.costNotice}
                {provider.endpoint ? ` · Endpoint : ${provider.endpoint}` : ''}
              </div>
              {provider.models.length > 0 && (
                <div className="text-[11px] text-zinc-400 font-mono pt-1">
                  Checkpoints : {provider.models.join(', ')}
                </div>
              )}
              {provider.id === 'comfyui-local' && provider.status === 'ready' && (
                <div className="text-[11px] text-zinc-400 font-mono space-y-0.5">
                  <div>
                    IP-Adapter :{' '}
                    {provider.capabilities.ipAdapterDetected
                      ? `Détecté (${provider.capabilities.ipAdapterPresets?.length ?? 0} presets)`
                      : 'Non installé (repli img2img)'}{' '}
                    · ControlNet :{' '}
                    {provider.capabilities.controlNetDetected
                      ? `Détecté (${provider.capabilities.controlNetModels?.join(', ')})`
                      : 'Non installé'}
                  </div>
                </div>
              )}
              {provider.systemStats && (
                <div className="text-[11px] text-zinc-400 font-mono">
                  Matériel ComfyUI : {provider.systemStats.deviceName || 'CPU'}{' '}
                  {provider.systemStats.vramTotalMb
                    ? `· VRAM ${provider.systemStats.vramFreeMb}/${provider.systemStats.vramTotalMb} Mo`
                    : ''}
                  {provider.systemStats.ramTotalMb
                    ? ` · RAM ${provider.systemStats.ramTotalMb} Mo`
                    : ''}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {settings && (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="rounded-xl border border-white/8 bg-[#12141B] p-5 space-y-4"
        >
          <h2 className="text-base font-semibold text-zinc-100">
            Double connexion ComfyUI (GPU T4 + CPU local) et paramètres
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Adresse ComfyUI GPU distant (Colab T4 / Kaggle, optionnel)
              </label>
              <input
                type="url"
                value={settings.comfyuiGpuUrl}
                onChange={(e) =>
                  setSettings({ ...settings, comfyuiGpuUrl: e.target.value })
                }
                placeholder="https://xxxx.trycloudflare.com"
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Adresse ComfyUI CPU local (repli)
              </label>
              <input
                type="url"
                value={settings.comfyuiUrl}
                onChange={(e) =>
                  setSettings({ ...settings, comfyuiUrl: e.target.value })
                }
                placeholder="http://127.0.0.1:8188"
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Priorité de connexion
              </label>
              <select
                value={settings.preferredComfyEndpoint}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    preferredComfyEndpoint: e.target
                      .value as ComfyEndpointPreference,
                  })
                }
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="auto">
                  Auto (GPU prioritaire, sinon repli CPU local)
                </option>
                <option value="gpu">GPU distant uniquement</option>
                <option value="cpu">CPU local uniquement</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Modèle checkpoint par défaut (optionnel)
              </label>
              {comfy && comfy.models.length > 0 ? (
                <select
                  value={settings.defaultCheckpoint}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      defaultCheckpoint: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100 focus:outline-none focus:border-indigo-500"
                >
                  <option value="">Premier modèle détecté automatiquement</option>
                  {comfy.models.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={settings.defaultCheckpoint}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      defaultCheckpoint: e.target.value,
                    })
                  }
                  placeholder="Ex. DreamShaper_8_pruned.safetensors"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100 focus:outline-none focus:border-indigo-500"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Délai maximal d’attente (secondes)
              </label>
              <input
                type="number"
                min={15}
                max={1800}
                value={Math.round(settings.timeoutMs / 1000)}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    timeoutMs:
                      Math.max(15, Number.parseInt(e.target.value || '600', 10)) *
                      1000,
                  })
                }
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Étapes (Steps) par défaut
              </label>
              <input
                type="number"
                min={8}
                max={60}
                value={settings.defaultSteps}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    defaultSteps: Number.parseInt(e.target.value || '26', 10),
                  })
                }
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-white/8 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
              <ShieldCheck className="w-4 h-4 text-indigo-400" />
              <span>Confidentialité et transferts externes</span>
            </div>
            <label className="flex items-start gap-2.5 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.allowExternalProvider}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    allowExternalProvider: e.target.checked,
                  })
                }
                className="mt-0.5 accent-indigo-500"
              />
              <span>
                Autoriser l’adaptateur distant optionnel (désactivé par défaut —
                aucune photo privée n’est envoyée hors de votre machine tant que
                cette option reste décochée).
              </span>
            </label>
          </div>

          {error && (
            <div className="text-xs text-red-300 bg-red-950/25 border border-red-500/25 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-500 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Enregistrement...' : 'Enregistrer'}</span>
            </button>
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                <Check className="w-3.5 h-3.5" />
                Paramètres enregistrés
              </span>
            )}
          </div>
        </form>
      )}

      <div className="rounded-xl border border-white/8 bg-[#12141B] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <Cpu className="w-4 h-4 text-indigo-400" />
            <span>Démarrer un moteur GPU gratuit sur Google Colab T4 (Workflow B)</span>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyColab()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/10 bg-[#1B1F2B] text-zinc-200 hover:bg-[#232838] cursor-pointer whitespace-nowrap"
          >
            {copiedColab ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copiedColab ? 'Script copié' : 'Copier le script Colab'}</span>
          </button>
        </div>
        <p className="text-xs text-zinc-300 leading-relaxed">
          Si votre PC Windows n’a pas de carte NVIDIA, collez ces commandes dans un notebook Google Colab (Exécution → Modifier le type d’exécution → <strong>GPU T4</strong>), puis collez l’URL{' '}
          <span className="font-mono text-indigo-300">trycloudflare.com</span> affichée dans le champ <strong>Adresse ComfyUI GPU distant</strong> ci-dessus.
        </p>
        <pre className="rounded-lg border border-white/8 bg-[#0B0C10] p-3 text-[11px] font-mono text-zinc-300 overflow-x-auto leading-relaxed">
          {COLAB_T4_SNIPPET}
        </pre>
        {envFlags && (
          <p className="text-zinc-400 font-mono text-[11px] pt-1">
            Stockage actif : dossier local ./storage · Supabase :{' '}
            {envFlags.hasSupabaseEnv ? 'configuré' : 'non requis (local)'}
          </p>
        )}
      </div>
    </div>
  );
}
