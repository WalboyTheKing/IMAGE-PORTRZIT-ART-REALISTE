import type {
  DetectedPersonInfo,
  ImageAnalysisResult,
  SubjectCustomization,
} from '../../shared/types.ts';

export function inferPersonCategory(params: {
  personCount?: number;
  category?: string;
  customization?: SubjectCustomization;
}): {
  personCount: number;
  category: ImageAnalysisResult['category'];
} {
  const custType = params.customization?.subjectType;

  if (params.category === 'full_body' || custType === 'plein-pied') {
    return {
      personCount: Math.max(1, params.personCount ?? 1),
      category: 'full_body',
    };
  }

  const count =
    typeof params.personCount === 'number' && params.personCount > 0
      ? Math.round(params.personCount)
      : custType === 'couple'
        ? 2
        : custType === 'famille'
          ? 3
          : 1;

  if (count >= 3 || custType === 'famille') {
    return { personCount: Math.max(2, count), category: 'family' };
  }
  if (count === 2 || custType === 'couple') {
    return { personCount: 2, category: 'couple' };
  }
  return { personCount: 1, category: 'individual' };
}

export function normalizeDetectedPersons(
  rawPersons: unknown,
  fallbackCount: number
): DetectedPersonInfo[] {
  if (Array.isArray(rawPersons) && rawPersons.length > 0) {
    return rawPersons.slice(0, 8).map((p, index) => {
      const rec = typeof p === 'object' && p ? (p as Record<string, unknown>) : {};
      return {
        role:
          typeof rec.role === 'string' && rec.role.trim()
            ? rec.role.trim()
            : `Personne ${index + 1}`,
        hairDescription:
          typeof rec.hairDescription === 'string'
            ? rec.hairDescription.trim()
            : '',
        clothingDescription:
          typeof rec.clothingDescription === 'string'
            ? rec.clothingDescription.trim()
            : '',
        accessories:
          typeof rec.accessories === 'string' ? rec.accessories.trim() : '',
      };
    });
  }

  const list: DetectedPersonInfo[] = [];
  for (let i = 0; i < Math.min(4, Math.max(1, fallbackCount)); i += 1) {
    list.push({
      role: fallbackCount === 1 ? 'Sujet principal' : `Personne ${i + 1}`,
      hairDescription: '',
      clothingDescription: '',
      accessories: '',
    });
  }
  return list;
}
