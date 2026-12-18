import {
  buildSchemaSafeWorkflowGraph,
  type ModularWorkflowBuildOutput,
  type ModularWorkflowGraphInput,
} from './sharedGraphBuilder.ts';

export function buildFullBodyPortraitWorkflow(
  input: ModularWorkflowGraphInput
): ModularWorkflowBuildOutput {
  return buildSchemaSafeWorkflowGraph({
    ...input,
    decision: {
      ...input.decision,
      denoise: Math.min(input.decision.denoise, 0.27),
    },
  });
}
