import { RECOMMENDED_PORTRAIT_PROMPTS, STYLE_PRESETS } from '../../shared/styles.ts';
import type {
  ImageAnalysisResult,
  StylePreset,
  SubjectCustomization,
} from '../../shared/types.ts';
import { compileStudioPrompt } from '../promptBuilder.ts';

export function buildOrchestratedPrompt(params: {
  styleId: string;
  userPrompt?: string;
  customNegative?: string;
  analysis?: ImageAnalysisResult;
  customization?: SubjectCustomization;
}): {
  positivePrompt: string;
  negativePrompt: string;
  style: StylePreset;
} {
  const style =
    STYLE_PRESETS.find((s) => s.id === params.styleId) ?? STYLE_PRESETS[0];

  const userNote = params.userPrompt?.trim() || '';

  if (!params.analysis) {
    const fallback = compileStudioPrompt(
      userNote || RECOMMENDED_PORTRAIT_PROMPTS.positive,
      style.id,
      params.customNegative,
      params.customization
    );
    return {
      positivePrompt: fallback.compiledPrompt,
      negativePrompt: fallback.negativePrompt,
      style: fallback.style,
    };
  }

  const { analysis } = params;
  const parts: string[] = [style.promptPrefix.trim()];

  if (analysis.category === 'couple') {
    parts.push(
      'exact couple of 2 distinct people side by side, preserve both faces separately, keep exact positions'
    );
  } else if (analysis.category === 'family') {
    parts.push(
      `exact family group of ${analysis.personCount} distinct people, preserve every single person and face, never merge or drop anyone`
    );
  } else if (analysis.category === 'full_body') {
    parts.push(
      'complete full-body portrait from head to feet, preserve exact posture, complete outfit and footwear'
    );
  } else {
    parts.push('exact solo portrait of one person, preserve exact facial geometry');
  }

  if (analysis.faithfulDescriptionEn) {
    parts.push(analysis.faithfulDescriptionEn);
  }

  if (userNote) {
    parts.push(userNote);
  }

  if (style.promptSuffix.trim()) {
    parts.push(style.promptSuffix.trim());
  }

  const negativeParts = [
    RECOMMENDED_PORTRAIT_PROMPTS.negative,
    style.negativePrompt,
    ...analysis.forbiddenHallucinations,
    params.customNegative?.trim() || '',
  ].filter(Boolean);

  // Deduplicate negative prompt tokens case-insensitively
  const seenNeg = new Set<string>();
  const dedupedNeg: string[] = [];
  for (const chunk of negativeParts.join(', ').split(',')) {
    const clean = chunk.trim();
    const key = clean.toLowerCase();
    if (clean && !seenNeg.has(key)) {
      seenNeg.add(key);
      dedupedNeg.push(clean);
    }
  }

  return {
    positivePrompt: parts.filter(Boolean).join(', '),
    negativePrompt: dedupedNeg.join(', '),
    style,
  };
}
