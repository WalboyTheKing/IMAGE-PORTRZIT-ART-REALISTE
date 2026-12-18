import type { SubjectCustomization } from '../../shared/types.ts';

export function analyzeClothingDetails(params: {
  observedClothing?: string;
  customization?: SubjectCustomization;
}): string {
  const observed = params.observedClothing?.trim();
  const custom = params.customization?.clothing?.trim();

  if (observed && custom) {
    return `${observed}, ${custom}`;
  }
  return observed || custom || 'vêtements et couleurs d’origine conservés';
}
