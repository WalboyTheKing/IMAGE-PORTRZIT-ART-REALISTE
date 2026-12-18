import type {
  ControlNetType,
  ModelRegistrySummary,
  WorkflowSelectionDecision,
} from '../../shared/types.ts';
import {
  type ComfyObjectInfoNodeSchema,
  extractEnumChoices,
} from '../services/modelRegistry.ts';

export interface ModularWorkflowGraphInput {
  decision: WorkflowSelectionDecision;
  uploadedFilename: string;
  positivePrompt: string;
  negativePrompt: string;
  seed: number;
  registry?: ModelRegistrySummary;
  nodeSchemas?: Record<string, ComfyObjectInfoNodeSchema | undefined>;
}

export interface ModularWorkflowBuildOutput {
  workflow: Record<string, unknown>;
  modulesUsed: string[];
}

function pickEnumValue(
  schema: ComfyObjectInfoNodeSchema | undefined,
  fieldName: string,
  preferred: string[]
): string | undefined {
  const choices = extractEnumChoices(schema?.input?.required?.[fieldName]);
  if (choices.length === 0) {
    return preferred[0];
  }
  for (const cand of preferred) {
    const exact = choices.find((c) => c === cand);
    if (exact) {
      return exact;
    }
    const partial = choices.find((c) =>
      c.toLowerCase().includes(cand.toLowerCase())
    );
    if (partial) {
      return partial;
    }
  }
  return choices[0];
}

function hasField(
  schema: ComfyObjectInfoNodeSchema | undefined,
  fieldName: string
): boolean {
  return Boolean(
    schema?.input?.required?.[fieldName] || schema?.input?.optional?.[fieldName]
  );
}

export function buildSchemaSafeWorkflowGraph(
  input: ModularWorkflowGraphInput
): ModularWorkflowBuildOutput {
  const { decision, registry, nodeSchemas } = input;
  const modulesUsed: string[] = [
    `${decision.architecture.toUpperCase()} (${decision.targetWidth}×${decision.targetHeight})`,
  ];

  const workflow: Record<string, unknown> = {
    '1': {
      class_type: 'CheckpointLoaderSimple',
      inputs: {
        ckpt_name: decision.checkpoint,
      },
    },
    '2': {
      class_type: 'LoadImage',
      inputs: {
        image: input.uploadedFilename,
      },
    },
    '9': {
      class_type: 'ImageScale',
      inputs: {
        image: ['2', 0],
        upscale_method: 'lanczos',
        width: decision.targetWidth,
        height: decision.targetHeight,
        crop: 'disabled',
      },
    },
  };

  let modelRef: [string, number] = ['1', 0];
  let clipRef: [string, number] = ['1', 1];

  // Optional artistic LoRA (matching architecture, verified via /object_info)
  if (
    decision.artisticLoraName &&
    registry?.loraLoaderDetected &&
    decision.artisticLoraStrength > 0
  ) {
    workflow['20'] = {
      class_type: 'LoraLoader',
      inputs: {
        model: modelRef,
        clip: clipRef,
        lora_name: decision.artisticLoraName,
        strength_model: decision.artisticLoraStrength,
        strength_clip: decision.artisticLoraStrength,
      },
    };
    modelRef = ['20', 0];
    clipRef = ['20', 1];
    modulesUsed.push(`LoRA (${decision.artisticLoraName})`);
  }

  workflow['3'] = {
    class_type: 'VAEEncode',
    inputs: {
      pixels: ['9', 0],
      vae: ['1', 2],
    },
  };
  workflow['4'] = {
    class_type: 'CLIPTextEncode',
    inputs: {
      text: input.positivePrompt,
      clip: clipRef,
    },
  };
  workflow['5'] = {
    class_type: 'CLIPTextEncode',
    inputs: {
      text: input.negativePrompt,
      clip: clipRef,
    },
  };

  let positiveRef: [string, number] = ['4', 0];
  let negativeRef: [string, number] = ['5', 0];

  // Identity branch A: IP-Adapter FaceID Plus V2 (schema-verified against /object_info)
  const faceIdUnifiedSchema = nodeSchemas?.IPAdapterUnifiedLoaderFaceID;
  const faceIdApplySchema = nodeSchemas?.IPAdapterFaceID;
  if (
    decision.useFaceId &&
    registry?.faceIdUnifiedNodeDetected &&
    registry?.faceIdApplyNodeDetected &&
    registry?.insightFaceDetected
  ) {
    const preset = pickEnumValue(faceIdUnifiedSchema, 'preset', [
      'FACEID PLUS V2',
      'FACEID PLUS - SD1.5 only',
      'FACEID',
    ]);
    const provider = pickEnumValue(
      faceIdUnifiedSchema,
      'provider',
      registry.endpointRole === 'gpu' ? ['CUDA', 'CPU'] : ['CPU', 'CUDA']
    );

    const loaderInputs: Record<string, unknown> = {
      model: modelRef,
      preset: preset || 'FACEID PLUS V2',
      lora_strength: decision.faceIdLoraStrength || 0.6,
    };
    if (hasField(faceIdUnifiedSchema, 'provider') && provider) {
      loaderInputs.provider = provider;
    }

    workflow['10'] = {
      class_type: 'IPAdapterUnifiedLoaderFaceID',
      inputs: loaderInputs,
    };

    const applyInputs: Record<string, unknown> = {
      model: ['10', 0],
      ipadapter: ['10', 1],
      image: ['9', 0],
      weight: decision.faceIdStrength,
    };

    if (hasField(faceIdApplySchema, 'weight_faceidv2')) {
      applyInputs.weight_faceidv2 = decision.faceIdStrength;
    }
    if (hasField(faceIdApplySchema, 'weight_type')) {
      applyInputs.weight_type =
        pickEnumValue(faceIdApplySchema, 'weight_type', ['linear']) ?? 'linear';
    }
    if (hasField(faceIdApplySchema, 'combine_embeds')) {
      applyInputs.combine_embeds =
        pickEnumValue(faceIdApplySchema, 'combine_embeds', ['concat']) ??
        'concat';
    }
    if (hasField(faceIdApplySchema, 'start_at')) {
      applyInputs.start_at = 0;
    }
    if (hasField(faceIdApplySchema, 'end_at')) {
      applyInputs.end_at = 1;
    }
    if (hasField(faceIdApplySchema, 'embeds_scaling')) {
      applyInputs.embeds_scaling =
        pickEnumValue(faceIdApplySchema, 'embeds_scaling', ['V only']) ??
        'V only';
    }

    workflow['11'] = {
      class_type: 'IPAdapterFaceID',
      inputs: applyInputs,
    };
    modelRef = ['11', 0];
    modulesUsed.push(`FaceID (${preset || 'Plus V2'})`);
  } else if (
    decision.useIPAdapter &&
    registry?.ipAdapterUnifiedNodeDetected &&
    registry?.ipAdapterAdvancedNodeDetected
  ) {
    // Identity branch B: IP-Adapter Plus / Plus Face
    const ipUnifiedSchema = nodeSchemas?.IPAdapterUnifiedLoader;
    const ipAdvSchema = nodeSchemas?.IPAdapterAdvanced;
    const preset = pickEnumValue(
      ipUnifiedSchema,
      'preset',
      decision.workflowId === 'couple_family_sdxl'
        ? ['PLUS (high strength)', 'STANDARD (medium strength)']
        : ['PLUS FACE (portraits)', 'PLUS (high strength)', 'STANDARD (medium strength)']
    );
    workflow['10'] = {
      class_type: 'IPAdapterUnifiedLoader',
      inputs: {
        model: modelRef,
        preset: preset || 'PLUS (high strength)',
      },
    };
    workflow['11'] = {
      class_type: 'IPAdapterAdvanced',
      inputs: {
        model: ['10', 0],
        ipadapter: ['10', 1],
        image: ['9', 0],
        weight: decision.ipAdapterStrength || 0.55,
        weight_type:
          pickEnumValue(ipAdvSchema, 'weight_type', ['linear']) ?? 'linear',
        combine_embeds:
          pickEnumValue(ipAdvSchema, 'combine_embeds', ['concat']) ?? 'concat',
        start_at: 0,
        end_at: 1,
        embeds_scaling:
          pickEnumValue(ipAdvSchema, 'embeds_scaling', ['V only']) ?? 'V only',
      },
    };
    modelRef = ['11', 0];
    modulesUsed.push(`IP-Adapter (${preset || 'Plus'})`);
  }

  // Structure branch: ControlNet matching architecture (Canny / Depth / OpenPose)
  const cnType: ControlNetType = decision.controlNetType;
  if (
    decision.useControlNet &&
    cnType !== 'none' &&
    registry?.controlNetLoaderDetected &&
    registry?.controlNetApplyDetected
  ) {
    let matchedCnModel: string | null = null;
    let preprocessorNode: { class_type: string; inputs: Record<string, unknown> } | null =
      null;
    let label = '';

    if (cnType === 'openpose' && registry.controlNetOpenPose) {
      if (nodeSchemas?.DWPreprocessor) {
        preprocessorNode = {
          class_type: 'DWPreprocessor',
          inputs: {
            image: ['9', 0],
            ...(hasField(nodeSchemas.DWPreprocessor, 'resolution')
              ? { resolution: Math.max(decision.targetWidth, decision.targetHeight) }
              : {}),
          },
        };
        matchedCnModel = registry.controlNetOpenPose;
        label = 'ControlNet OpenPose';
      } else if (nodeSchemas?.OpenposePreprocessor) {
        preprocessorNode = {
          class_type: 'OpenposePreprocessor',
          inputs: {
            image: ['9', 0],
            ...(hasField(nodeSchemas.OpenposePreprocessor, 'resolution')
              ? { resolution: Math.max(decision.targetWidth, decision.targetHeight) }
              : {}),
          },
        };
        matchedCnModel = registry.controlNetOpenPose;
        label = 'ControlNet OpenPose';
      }
    }

    if (!preprocessorNode && cnType === 'depth') {
      const depthModel =
        decision.architecture === 'sdxl'
          ? registry.controlNetDepthSdxl
          : registry.controlNetModels.find((m) =>
              m.toLowerCase().includes('depth')
            ) ?? null;
      const depthNodeName = nodeSchemas?.DepthAnythingPreprocessor
        ? 'DepthAnythingPreprocessor'
        : nodeSchemas?.['MiDaS-DepthMapPreprocessor']
          ? 'MiDaS-DepthMapPreprocessor'
          : null;

      if (depthModel && depthNodeName) {
        const schema = nodeSchemas?.[depthNodeName];
        preprocessorNode = {
          class_type: depthNodeName,
          inputs: {
            image: ['9', 0],
            ...(hasField(schema, 'resolution')
              ? { resolution: Math.max(decision.targetWidth, decision.targetHeight) }
              : {}),
          },
        };
        matchedCnModel = depthModel;
        label = 'ControlNet Depth';
      }
    }

    if (!preprocessorNode) {
      const cannyModel =
        decision.architecture === 'sdxl'
          ? registry.controlNetCannySdxl
          : registry.controlNetCannySd15;
      if (cannyModel && nodeSchemas?.Canny) {
        preprocessorNode = {
          class_type: 'Canny',
          inputs: {
            image: ['9', 0],
            low_threshold: 0.2,
            high_threshold: 0.5,
          },
        };
        matchedCnModel = cannyModel;
        label = 'ControlNet Canny';
      } else if (cannyModel && nodeSchemas?.CannyEdgePreprocessor) {
        preprocessorNode = {
          class_type: 'CannyEdgePreprocessor',
          inputs: {
            image: ['9', 0],
            low_threshold: 100,
            high_threshold: 200,
            ...(hasField(nodeSchemas.CannyEdgePreprocessor, 'resolution')
              ? { resolution: Math.max(decision.targetWidth, decision.targetHeight) }
              : {}),
          },
        };
        matchedCnModel = cannyModel;
        label = 'ControlNet Canny';
      }
    }

    if (preprocessorNode && matchedCnModel) {
      workflow['12'] = preprocessorNode;
      workflow['13'] = {
        class_type: 'ControlNetLoader',
        inputs: {
          control_net_name: matchedCnModel,
        },
      };
      workflow['14'] = {
        class_type: 'ControlNetApplyAdvanced',
        inputs: {
          positive: positiveRef,
          negative: negativeRef,
          control_net: ['13', 0],
          image: ['12', 0],
          strength: decision.controlNetStrength,
          start_percent: 0,
          end_percent: 1,
        },
      };
      positiveRef = ['14', 0];
      negativeRef = ['14', 1];
      modulesUsed.push(label);
    }
  }

  workflow['6'] = {
    class_type: 'KSampler',
    inputs: {
      seed: input.seed,
      steps: decision.steps,
      cfg: decision.cfg,
      sampler_name: decision.sampler,
      scheduler: decision.scheduler,
      denoise: decision.denoise,
      model: modelRef,
      positive: positiveRef,
      negative: negativeRef,
      latent_image: ['3', 0],
    },
  };
  workflow['7'] = {
    class_type: 'VAEDecode',
    inputs: {
      samples: ['6', 0],
      vae: ['1', 2],
    },
  };
  workflow['8'] = {
    class_type: 'SaveImage',
    inputs: {
      filename_prefix: 'ai_image_studio_portrait',
      images: ['7', 0],
    },
  };

  return { workflow, modulesUsed };
}
