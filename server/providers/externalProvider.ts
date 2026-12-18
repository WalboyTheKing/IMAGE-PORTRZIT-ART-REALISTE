import type { ProviderInfo, StudioSettings } from '../../shared/types.ts';
import type {
  AIProvider,
  ProviderExecutionContext,
  ProviderExecutionResult,
} from './types.ts';

export class ExternalProvider implements AIProvider {
  readonly id = 'external-remote';
  private readonly endpointUrl: string;
  private readonly apiKey: string;

  constructor(endpointUrl: string, apiKey: string) {
    this.endpointUrl = endpointUrl;
    this.apiKey = apiKey;
  }

  async getStatus(settings: StudioSettings): Promise<ProviderInfo> {
    if (!this.endpointUrl || !this.apiKey) {
      return {
        id: this.id,
        name: 'Fournisseur distant (optionnel)',
        type: 'external',
        status: 'unavailable',
        message:
          'Non configuré. Ajoutez EXTERNAL_AI_PROVIDER_URL et EXTERNAL_AI_PROVIDER_KEY dans .env uniquement si vous souhaitez utiliser un service cloud externe.',
        models: [],
        capabilities: {
          txt2img: false,
          img2img: false,
          referenceGuidance: false,
          inpaint: false,
        },
        costNotice:
          'Optionnel — soumis aux quotas et conditions du fournisseur externe choisi.',
      };
    }

    if (!settings.allowExternalProvider) {
      return {
        id: this.id,
        name: 'Fournisseur distant (optionnel)',
        type: 'external',
        status: 'misconfigured',
        message:
          'Désactivé dans les paramètres de confidentialité du studio.',
        endpoint: this.endpointUrl,
        models: ['external-configured-model'],
        capabilities: {
          txt2img: true,
          img2img: true,
          referenceGuidance: false,
          inpaint: false,
        },
        costNotice:
          'Optionnel — soumis aux quotas et conditions du fournisseur externe choisi.',
      };
    }

    return {
      id: this.id,
      name: 'Fournisseur distant (optionnel)',
      type: 'external',
      status: 'ready',
      message: 'Fournisseur distant configuré et autorisé.',
      endpoint: this.endpointUrl,
      models: ['external-configured-model'],
      capabilities: {
        txt2img: true,
        img2img: true,
        referenceGuidance: false,
        inpaint: false,
      },
      costNotice:
        'Optionnel — soumis aux quotas et conditions du fournisseur externe choisi.',
    };
  }

  async execute(
    context: ProviderExecutionContext
  ): Promise<ProviderExecutionResult> {
    if (!this.endpointUrl || !this.apiKey) {
      throw new Error(
        'Aucun fournisseur distant configuré. Utilisez ComfyUI en local (0 FCFA) ou configurez EXTERNAL_AI_PROVIDER_URL côté serveur.'
      );
    }

    if (!context.settings.allowExternalProvider) {
      throw new Error(
        'Transfert externe désactivé dans les paramètres de confidentialité.'
      );
    }

    if (context.referenceImage && !context.job.consentExternalTransfer) {
      throw new Error(
        'Consentement explicite requis avant d’envoyer une photo personnelle vers un fournisseur externe.'
      );
    }

    await context.onProgress(30, 'Envoi de la requête au fournisseur distant...');

    const res = await fetch(`${this.endpointUrl}/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        prompt: context.job.compiledPrompt,
        negative_prompt: context.job.negativePrompt,
        width: context.job.width,
        height: context.job.height,
        steps: context.job.steps,
        cfg_scale: context.job.cfgScale,
        seed: context.job.seed,
        image_base64: context.referenceImage
          ? context.referenceImage.buffer.toString('base64')
          : undefined,
        denoise: context.job.denoiseStrength,
      }),
      signal: context.signal,
    });

    if (!res.ok) {
      throw new Error(`Le fournisseur distant a répondu HTTP ${res.status}.`);
    }

    const data = (await res.json()) as {
      image_base64?: string;
      model?: string;
    };

    if (!data.image_base64) {
      throw new Error('Réponse invalide du fournisseur distant (image manquante).');
    }

    return {
      images: [
        {
          buffer: Buffer.from(data.image_base64, 'base64'),
          extension: 'png',
          width: context.job.width,
          height: context.job.height,
        },
      ],
      modelUsed: data.model || 'external-remote',
    };
  }

  async cancel(): Promise<void> {
    // Standard HTTP generation requests cancel via AbortSignal
  }
}
