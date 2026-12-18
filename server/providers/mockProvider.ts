import type { ProviderInfo, StudioSettings } from '../../shared/types.ts';
import type {
  AIProvider,
  ProviderExecutionContext,
  ProviderExecutionResult,
} from './types.ts';

// 1x1 transparent PNG solely for automated unit tests — NEVER enabled in production.
const TEST_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

export class MockTestProvider implements AIProvider {
  readonly id = 'mock-test-only';

  async getStatus(_settings: StudioSettings): Promise<ProviderInfo> {
    return {
      id: this.id,
      name: 'MockProvider (Tests automatisés uniquement)',
      type: 'local',
      status: 'ready',
      message: 'Fournisseur réservé aux tests automatisés.',
      models: ['test-model-v1'],
      capabilities: {
        txt2img: true,
        img2img: true,
        referenceGuidance: true,
        inpaint: false,
      },
      costNotice: 'Tests unitaires uniquement.',
    };
  }

  async execute(
    context: ProviderExecutionContext
  ): Promise<ProviderExecutionResult> {
    await context.onProgress(50, 'Exécution test...');
    return {
      images: [
        {
          buffer: Buffer.from(TEST_PNG_BASE64, 'base64'),
          extension: 'png',
          width: context.job.width,
          height: context.job.height,
        },
      ],
      modelUsed: 'test-model-v1',
    };
  }

  async cancel(): Promise<void> {
    // No-op for tests
  }
}
