import { STYLE_PRESETS } from '../shared/styles.ts';
import { GenerationOrchestrator } from './services/generationOrchestrator.ts';

export class GenerationJobManager extends GenerationOrchestrator {}

export function getStyleById(id: string) {
  return STYLE_PRESETS.find((s) => s.id === id) ?? STYLE_PRESETS[0];
}
