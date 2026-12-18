import {
  buildSchemaSafeWorkflowGraph,
  type ModularWorkflowBuildOutput,
  type ModularWorkflowGraphInput,
} from './sharedGraphBuilder.ts';

export function buildCpuFallbackWorkflow(
  input: ModularWorkflowGraphInput
): ModularWorkflowBuildOutput {
  return buildSchemaSafeWorkflowGraph({
    ...input,
    decision: {
      ...input.decision,
      architecture: 'sd15',
      useFaceId: false,
      useIPAdapter: false,
      useControlNet: false,
      controlNetType: 'none',
      artisticLoraName: null,
      denoise: Math.min(input.decision.denoise, 0.26),
      steps: Math.min(input.decision.steps, 18),
    },
  });
}
