import type { SubjectCustomization } from '../../shared/types.ts';

const BRAID_KEYWORDS = [
  'braid',
  'braids',
  'tresse',
  'tresses',
  'cornrow',
  'cornrows',
  'nattes',
  'dread',
  'locs',
  'twist',
  'vanille',
];

export function analyzeHairstyleAndGuards(params: {
  observedHairstyle?: string;
  customization?: SubjectCustomization;
  extraForbidden?: string[];
}): {
  hairstyleSummary: string;
  forbiddenHallucinations: string[];
} {
  const observed =
    params.observedHairstyle?.trim() ||
    params.customization?.hairstyle?.trim() ||
    '';

  const summary = observed || 'coiffure d’origine strictement conservée';
  const lower = summary.toLowerCase();

  const forbidden = new Set<string>(
    (params.extraForbidden ?? [])
      .map((item) => item.trim())
      .filter(Boolean)
  );

  const hasBraidsObserved = BRAID_KEYWORDS.some((kw) => lower.includes(kw));
  if (!hasBraidsObserved) {
    forbidden.add('braids');
    forbidden.add('cornrows');
    forbidden.add('box braids');
    forbidden.add('dreadlocks');
  }

  if (!lower.includes('wig') && !lower.includes('perruque')) {
    forbidden.add('wig');
  }

  return {
    hairstyleSummary: summary,
    forbiddenHallucinations: Array.from(forbidden),
  };
}
