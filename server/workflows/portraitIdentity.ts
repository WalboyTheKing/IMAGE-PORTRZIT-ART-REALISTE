import {
  buildSchemaSafeWorkflowGraph,
  type ModularWorkflowBuildOutput,
  type ModularWorkflowGraphInput,
} from './sharedGraphBuilder.ts';

export function buildPortraitIdentityWorkflow(
  input: ModularWorkflowGraphInput
): ModularWorkflowBuildOutput {
  return buildSchemaSafeWorkflowGraph(input);
}
