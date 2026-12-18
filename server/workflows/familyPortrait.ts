import {
  buildSchemaSafeWorkflowGraph,
  type ModularWorkflowBuildOutput,
  type ModularWorkflowGraphInput,
} from './sharedGraphBuilder.ts';

export function buildFamilyPortraitWorkflow(
  input: ModularWorkflowGraphInput
): ModularWorkflowBuildOutput {
  // Ensures group composition lock and avoids collapsing multiple faces into one FaceID vector
  return buildSchemaSafeWorkflowGraph({
    ...input,
    decision: {
      ...input.decision,
      useFaceId: false,
      denoise: Math.min(input.decision.denoise, 0.26),
    },
  });
}
