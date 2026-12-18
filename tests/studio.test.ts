import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { STYLE_PRESETS, WORKFLOW_PROFILES } from '../shared/styles.ts';
import type { ImageAnalysisResult } from '../shared/types.ts';
import { selectOptimalWorkflow } from '../server/ai/workflowSelector.ts';
import { createStudioApp } from '../server/app.ts';
import { compileStudioPrompt } from '../server/promptBuilder.ts';
import {
  buildImg2ImgWorkflow,
  buildImg2ImgWorkflowDetailed,
  buildTxt2ImgWorkflow,
  parseComfyObjectInfoCapabilities,
} from '../server/providers/comfyuiProvider.ts';
import { MockTestProvider } from '../server/providers/mockProvider.ts';
import {
  computeProportionalDimensions,
  detectImageMimeFromMagicBytes,
  LocalFileRepository,
  readImageDimensionsFromBuffer,
} from '../server/repository.ts';
import { buildModelRegistryFromObjectInfo } from '../server/services/modelRegistry.ts';
import { buildCpuFallbackWorkflow } from '../server/workflows/cpuFallback.ts';
import { buildFamilyPortraitWorkflow } from '../server/workflows/familyPortrait.ts';
import { buildPortraitIdentityWorkflow } from '../server/workflows/portraitIdentity.ts';

const VALID_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

test('compileStudioPrompt assemble style, personnalisation et negative prompt', () => {
  const result = compileStudioPrompt(
    'Femme souriante en studio',
    'african-semi-realistic',
    'extra fingers',
    {
      subjectType: 'couple',
      clothing: 'costume noir',
      hairstyle: 'tresses',
      pose: 'sourire naturel',
      framing: 'en pied',
      lighting: 'softbox',
      background: 'salon moderne',
    }
  );

  assert.equal(result.style.id, 'african-semi-realistic');
  assert.match(result.compiledPrompt, /semi-realistic digital portrait painting/);
  assert.match(result.compiledPrompt, /wearing costume noir/);
  assert.match(result.compiledPrompt, /Femme souriante en studio/);
  assert.match(result.negativePrompt, /extra fingers/);
  assert.equal(STYLE_PRESETS.length >= 15, true);
  assert.ok(WORKFLOW_PROFILES.cpu_fast);
  assert.ok(WORKFLOW_PROFILES.portrait_identity);
  assert.ok(WORKFLOW_PROFILES.artistic_painting);
});

test('readImageDimensionsFromBuffer et computeProportionalDimensions préservent les proportions', () => {
  const dims = readImageDimensionsFromBuffer(VALID_PNG, 'image/png');
  assert.deepEqual(dims, { width: 1, height: 1 });

  // Landscape family photo inside 512x640 budget stays landscape without crop
  const landscape = computeProportionalDimensions(1600, 1200, 512, 640);
  assert.equal(landscape.width, 640);
  assert.equal(landscape.height, 480);

  // Portrait photo inside 512x640 budget stays portrait
  const portrait = computeProportionalDimensions(1200, 1600, 512, 640);
  assert.equal(portrait.width, 480);
  assert.equal(portrait.height, 640);
});

test('buildTxt2ImgWorkflow et buildImg2ImgWorkflow utilisent crop:disabled et câblent IP-Adapter + ControlNet', () => {
  const txt = buildTxt2ImgWorkflow({
    checkpoint: 'model.safetensors',
    positivePrompt: 'pos',
    negativePrompt: 'neg',
    width: 512,
    height: 680,
    steps: 28,
    cfgScale: 7,
    seed: 123,
    batchSize: 1,
  });
  assert.equal((txt['4'] as { class_type: string }).class_type, 'CheckpointLoaderSimple');
  assert.equal((txt['3'] as { class_type: string }).class_type, 'KSampler');

  const imgFallback = buildImg2ImgWorkflow({
    checkpoint: 'model.safetensors',
    uploadedFilename: 'input.png',
    positivePrompt: 'pos',
    negativePrompt: 'neg',
    width: 384,
    height: 512,
    steps: 16,
    cfgScale: 5.5,
    denoise: 0.25,
    seed: 456,
  });
  assert.equal((imgFallback['2'] as { class_type: string }).class_type, 'LoadImage');
  assert.equal((imgFallback['9'] as { class_type: string }).class_type, 'ImageScale');
  assert.equal(
    (imgFallback['9'] as { inputs: { crop: string } }).inputs.crop,
    'disabled'
  );
  assert.equal((imgFallback['3'] as { class_type: string }).class_type, 'VAEEncode');

  const caps = parseComfyObjectInfoCapabilities({
    IPAdapterUnifiedLoader: {
      input: {
        required: {
          preset: [['STANDARD (medium strength)', 'PLUS FACE (portraits)']],
        },
      },
    },
    IPAdapterAdvanced: {
      input: {
        required: {
          weight_type: [['linear', 'style transfer']],
          combine_embeds: [['concat']],
          embeds_scaling: [['V only']],
        },
      },
    },
    ControlNetLoader: {
      input: {
        required: {
          control_net_name: [['control_v11p_sd15_canny.safetensors']],
        },
      },
    },
    ControlNetApplyAdvanced: { input: { required: {} } },
    Canny: { input: { required: {} } },
  });

  const detailed = buildImg2ImgWorkflowDetailed({
    checkpoint: 'DreamShaper_8_pruned.safetensors',
    uploadedFilename: 'input.png',
    positivePrompt: 'pos',
    negativePrompt: 'neg',
    width: 512,
    height: 640,
    steps: 26,
    cfgScale: 5.5,
    denoise: 0.35,
    seed: 99,
    profile: 'portrait_identity',
    useIPAdapter: true,
    ipAdapterStrength: 0.55,
    useControlNet: true,
    controlNetType: 'canny',
    controlNetStrength: 0.65,
    detectedCapabilities: caps,
  });

  assert.equal(
    (detailed.workflow['10'] as { class_type: string }).class_type,
    'IPAdapterUnifiedLoader'
  );
  assert.equal(
    (detailed.workflow['11'] as { class_type: string }).class_type,
    'IPAdapterAdvanced'
  );
  assert.equal(
    (detailed.workflow['12'] as { class_type: string }).class_type,
    'Canny'
  );
  assert.equal(
    (detailed.workflow['13'] as { class_type: string }).class_type,
    'ControlNetLoader'
  );
  assert.equal(
    (detailed.workflow['14'] as { class_type: string }).class_type,
    'ControlNetApplyAdvanced'
  );
  assert.deepEqual(
    (detailed.workflow['6'] as { inputs: { model: unknown; positive: unknown } }).inputs.model,
    ['11', 0]
  );
  assert.deepEqual(
    (detailed.workflow['6'] as { inputs: { model: unknown; positive: unknown } }).inputs.positive,
    ['14', 0]
  );
  assert.equal(detailed.modulesUsed.includes('ControlNet Canny'), true);
});

test('buildModelRegistryFromObjectInfo, selectOptimalWorkflow et les builders modulaires SDXL / Famille / CPU', () => {
  const inspected = buildModelRegistryFromObjectInfo({
    endpointUrl: 'https://colab-gpu.trycloudflare.com',
    endpointRole: 'gpu',
    nodeSchemas: {
      CheckpointLoaderSimple: {
        input: {
          required: {
            ckpt_name: [['sd_xl_base_1.0.safetensors', 'DreamShaper_8_pruned.safetensors']],
          },
        },
      },
      LoraLoader: {
        input: {
          required: {
            lora_name: [['ip-adapter-faceid-plusv2_sdxl_lora.safetensors', 'african_painterly_sdxl.safetensors']],
          },
        },
      },
      IPAdapterUnifiedLoaderFaceID: {
        input: {
          required: {
            preset: [['FACEID PLUS V2', 'FACEID']],
            provider: [['CUDA', 'CPU']],
          },
        },
      },
      IPAdapterFaceID: {
        input: {
          required: {
            weight_faceidv2: ['FLOAT', {}],
            weight_type: [['linear']],
            combine_embeds: [['concat']],
            embeds_scaling: [['V only']],
          },
        },
      },
      IPAdapterInsightFaceLoader: { input: { required: {} } },
      ControlNetLoader: {
        input: {
          required: {
            control_net_name: [['diffusers_xl_canny_full.safetensors', 'thibaud_xl_openpose.safetensors']],
          },
        },
      },
      ControlNetApplyAdvanced: { input: { required: {} } },
      Canny: { input: { required: {} } },
      DWPreprocessor: { input: { required: {} } },
    },
  });

  assert.equal(inspected.registry.sdxlStackReady, true);
  assert.equal(inspected.registry.sdxlCheckpoints[0], 'sd_xl_base_1.0.safetensors');
  assert.equal(inspected.registry.sd15Checkpoints[0], 'DreamShaper_8_pruned.safetensors');
  assert.equal(inspected.registry.controlNetCannySdxl, 'diffusers_xl_canny_full.safetensors');
  assert.equal(inspected.registry.artisticLoras[0], 'african_painterly_sdxl.safetensors');

  const soloAnalysis: ImageAnalysisResult = {
    analyzedWithAi: true,
    personCount: 1,
    category: 'individual',
    sourceWidth: 1200,
    sourceHeight: 1600,
    aspectRatioLabel: '3:4',
    hairstyleSummary: 'short natural afro hair',
    clothingSummary: 'white shirt',
    compositionSummary: 'portrait',
    lightingSummary: 'soft light',
    forbiddenHallucinations: ['braids'],
    persons: [],
    faithfulDescriptionEn: 'a man with short natural hair wearing a white shirt',
  };

  const soloDecision = selectOptimalWorkflow({
    analysis: soloAnalysis,
    registry: inspected.registry,
  });
  assert.equal(soloDecision.workflowId, 'portrait_individual_sdxl');
  assert.equal(soloDecision.architecture, 'sdxl');
  assert.equal(soloDecision.useFaceId, true);
  assert.equal(soloDecision.useControlNet, true);
  assert.equal(soloDecision.controlNetType, 'canny');
  assert.equal(soloDecision.artisticLoraName, 'african_painterly_sdxl.safetensors');

  const soloGraph = buildPortraitIdentityWorkflow({
    decision: soloDecision,
    registry: inspected.registry,
    nodeSchemas: inspected.nodeSchemas,
    uploadedFilename: 'solo.jpg',
    positivePrompt: 'pos',
    negativePrompt: 'neg',
    seed: 42,
  });
  assert.equal(
    soloGraph.modulesUsed.some((m) => {
      const lower = m.toLowerCase();
      return lower.includes('faceid') && lower.includes('plus v2');
    }),
    true
  );
  assert.equal(soloGraph.modulesUsed.some((m) => m.includes('ControlNet Canny')), true);
  assert.equal(soloGraph.modulesUsed.some((m) => m.includes('LoRA')), true);
  assert.equal(
    (soloGraph.workflow['9'] as { inputs: { crop: string } }).inputs.crop,
    'disabled'
  );

  // Family photo must choose Workflow B and disable single-face FaceID collapse
  const familyAnalysis: ImageAnalysisResult = {
    ...soloAnalysis,
    personCount: 3,
    category: 'family',
    sourceWidth: 1600,
    sourceHeight: 1200,
    aspectRatioLabel: '4:3',
  };
  const familyDecision = selectOptimalWorkflow({
    analysis: familyAnalysis,
    registry: inspected.registry,
  });
  assert.equal(familyDecision.workflowId, 'couple_family_sdxl');
  const familyGraph = buildFamilyPortraitWorkflow({
    decision: familyDecision,
    registry: inspected.registry,
    nodeSchemas: inspected.nodeSchemas,
    uploadedFilename: 'family.jpg',
    positivePrompt: 'pos',
    negativePrompt: 'neg',
    seed: 43,
  });
  assert.equal(familyGraph.modulesUsed.some((m) => m.includes('FaceID')), false);
  assert.equal(familyGraph.modulesUsed.some((m) => m.includes('ControlNet Canny')), true);

  // Full body photo must select OpenPose when available
  const fullBodyAnalysis: ImageAnalysisResult = {
    ...soloAnalysis,
    category: 'full_body',
  };
  const fullBodyDecision = selectOptimalWorkflow({
    analysis: fullBodyAnalysis,
    registry: inspected.registry,
  });
  assert.equal(fullBodyDecision.workflowId, 'full_body_sdxl');
  assert.equal(fullBodyDecision.controlNetType, 'openpose');

  // CPU endpoint forces cpu_fallback_sd15
  const cpuInspected = buildModelRegistryFromObjectInfo({
    endpointUrl: 'http://127.0.0.1:8188',
    endpointRole: 'cpu',
    nodeSchemas: {
      CheckpointLoaderSimple: {
        input: { required: { ckpt_name: [['DreamShaper_8_pruned.safetensors']] } },
      },
    },
  });
  const cpuDecision = selectOptimalWorkflow({
    analysis: soloAnalysis,
    registry: cpuInspected.registry,
  });
  assert.equal(cpuDecision.workflowId, 'cpu_fallback_sd15');
  assert.equal(cpuDecision.architecture, 'sd15');
  const cpuGraph = buildCpuFallbackWorkflow({
    decision: cpuDecision,
    registry: cpuInspected.registry,
    nodeSchemas: cpuInspected.nodeSchemas,
    uploadedFilename: 'cpu.jpg',
    positivePrompt: 'pos',
    negativePrompt: 'neg',
    seed: 44,
  });
  assert.equal(cpuGraph.modulesUsed.length, 1);
  assert.equal(cpuGraph.modulesUsed[0], 'SD15 (384×512)');
  assert.equal(
    (cpuGraph.workflow['9'] as { inputs: { crop: string } }).inputs.crop,
    'disabled'
  );
});

test('detectImageMimeFromMagicBytes et confinement de chemin bloquent les fichiers invalides', async () => {
  assert.equal(detectImageMimeFromMagicBytes(VALID_PNG), 'image/png');
  assert.equal(
    detectImageMimeFromMagicBytes(Buffer.from('not-an-image-payload')),
    null
  );

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ai-studio-repo-'));
  try {
    const repo = new LocalFileRepository(tmpDir);
    await repo.init();
    assert.throws(() => repo.resolveSafeFilePath('uploads', '../secret.txt'));
    assert.throws(() => repo.resolveSafeFilePath('generations', 'bad.exe'));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('API Express : upload sécurisé, génération autonome sans prompt obligatoire, évaluation 4 critères et suppression', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ai-studio-api-'));
  const { app } = await createStudioApp({
    config: {
      port: 0,
      comfyuiUrl: 'http://127.0.0.1:8188',
      comfyuiGpuUrl: '',
      comfyuiTimeoutMs: 30_000,
      comfyuiDefaultCheckpoint: '',
      storageDir: tmpDir,
      externalProviderUrl: '',
      externalProviderKey: '',
      supabaseUrl: '',
      supabaseServiceKey: '',
      hasGeminiAssistantKey: false,
    },
    providers: [new MockTestProvider()],
  });

  const server = app.listen(0);
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Health & styles
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { ok: boolean };
    assert.equal(healthJson.ok, true);

    const stylesRes = await fetch(`${baseUrl}/api/styles`);
    assert.equal(stylesRes.status, 200);
    const stylesJson = (await stylesRes.json()) as { styles: unknown[] };
    assert.equal(stylesJson.styles.length >= 15, true);

    // 2. Dual endpoint settings update
    const settingsRes = await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        comfyuiGpuUrl: 'https://demo-gpu.trycloudflare.com',
        preferredComfyEndpoint: 'auto',
      }),
    });
    assert.equal(settingsRes.status, 200);
    const settingsJson = (await settingsRes.json()) as {
      settings: { comfyuiGpuUrl: string; preferredComfyEndpoint: string };
    };
    assert.equal(
      settingsJson.settings.comfyuiGpuUrl,
      'https://demo-gpu.trycloudflare.com'
    );
    assert.equal(settingsJson.settings.preferredComfyEndpoint, 'auto');

    // 3. Reject spoofed image upload
    const badForm = new FormData();
    badForm.append(
      'file',
      new Blob([Buffer.from('<script>alert(1)</script>')], {
        type: 'image/png',
      }),
      'fake.png'
    );
    const badUploadRes = await fetch(`${baseUrl}/api/uploads`, {
      method: 'POST',
      body: badForm,
    });
    assert.equal(badUploadRes.status, 400);

    // 4. Valid PNG upload
    const goodForm = new FormData();
    goodForm.append(
      'file',
      new Blob([VALID_PNG], { type: 'image/png' }),
      'portrait.png'
    );
    goodForm.append('isCharacterReference', 'true');
    const goodUploadRes = await fetch(`${baseUrl}/api/uploads`, {
      method: 'POST',
      body: goodForm,
    });
    assert.equal(goodUploadRes.status, 201);
    const uploadJson = (await goodUploadRes.json()) as {
      upload: { id: string; url: string; width?: number; height?: number };
    };
    assert.ok(uploadJson.upload.id);
    assert.equal(uploadJson.upload.width, 1);
    assert.equal(uploadJson.upload.height, 1);

    // 5. Enqueue autonomous img2img generation with optional empty prompt
    const genRes = await fetch(`${baseUrl}/api/generations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'img2img',
        autoOrchestrate: true,
        prompt: '',
        styleId: 'african-semi-realistic',
        providerId: 'mock-test-only',
        referenceImageId: uploadJson.upload.id,
        seed: 777,
      }),
    });
    assert.equal(genRes.status, 201);
    const genJson = (await genRes.json()) as {
      job: { id: string; seed: number };
    };
    assert.equal(genJson.job.seed, 777);

    // Poll until completed and verify orchestration reports exist
    let completedJob: {
      status: string;
      outputImages: Array<{ url: string }>;
      internalWorkflow?: string;
      imageAnalysis?: { personCount: number };
      qualityReport?: { summary: string };
    } | null = null;
    for (let i = 0; i < 20; i += 1) {
      await new Promise((r) => setTimeout(r, 40));
      const pollRes = await fetch(
        `${baseUrl}/api/generations/${genJson.job.id}`
      );
      const pollJson = (await pollRes.json()) as {
        job: {
          status: string;
          outputImages: Array<{ url: string }>;
          internalWorkflow?: string;
          imageAnalysis?: { personCount: number };
          qualityReport?: { summary: string };
        };
      };
      if (pollJson.job.status === 'completed') {
        completedJob = pollJson.job;
        break;
      }
    }
    assert.ok(completedJob);
    assert.equal(completedJob.outputImages.length, 1);
    assert.ok(completedJob.internalWorkflow);
    assert.ok(completedJob.imageAnalysis);
    assert.ok(completedJob.qualityReport?.summary);

    // 6. Verify 4-criteria evaluation endpoint
    const evalRes = await fetch(
      `${baseUrl}/api/gallery/${genJson.job.id}/evaluation`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identityOk: true,
          hairOk: true,
          clothingOk: true,
          styleOk: false,
          notes: 'Rendu à accentuer légèrement',
        }),
      }
    );
    assert.equal(evalRes.status, 200);
    const evalJson = (await evalRes.json()) as {
      item: { evaluation?: { identityOk: boolean | null; hairOk: boolean | null } };
    };
    assert.equal(evalJson.item.evaluation?.identityOk, true);
    assert.equal(evalJson.item.evaluation?.hairOk, true);

    // 7. Verify gallery & favorite toggle & delete
    const galRes = await fetch(`${baseUrl}/api/gallery`);
    const galJson = (await galRes.json()) as { items: Array<{ id: string }> };
    assert.equal(galJson.items.length, 1);

    const favRes = await fetch(`${baseUrl}/api/favorites`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId: genJson.job.id, isFavorite: true }),
    });
    assert.equal(favRes.status, 200);

    const delRes = await fetch(`${baseUrl}/api/gallery/${genJson.job.id}`, {
      method: 'DELETE',
    });
    assert.equal(delRes.status, 200);
  } finally {
    server.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
