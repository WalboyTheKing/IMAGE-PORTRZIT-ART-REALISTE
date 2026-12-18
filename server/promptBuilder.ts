import { GoogleGenAI } from '@google/genai';
import { STYLE_PRESETS, SUBJECT_TYPE_LABELS } from '../shared/styles.ts';
import type { StylePreset, SubjectCustomization } from '../shared/types.ts';

export interface CompiledPromptResult {
  compiledPrompt: string;
  negativePrompt: string;
  style: StylePreset;
}

export function compileStudioPrompt(
  userPrompt: string,
  styleId: string,
  customNegative?: string,
  customization?: SubjectCustomization
): CompiledPromptResult {
  const style =
    STYLE_PRESETS.find((item) => item.id === styleId) ?? STYLE_PRESETS[0];

  const parts: string[] = [style.promptPrefix.trim()];

  if (customization) {
    const subjectMeta = SUBJECT_TYPE_LABELS[customization.subjectType];
    if (subjectMeta?.promptFragment) {
      parts.push(subjectMeta.promptFragment);
    }
    if (customization.clothing?.trim()) {
      parts.push(`wearing ${customization.clothing.trim()}`);
    }
    if (customization.hairstyle?.trim()) {
      parts.push(`hairstyle: ${customization.hairstyle.trim()}`);
    }
    if (customization.pose?.trim()) {
      parts.push(`pose: ${customization.pose.trim()}`);
    }
    if (customization.framing?.trim()) {
      parts.push(`framing: ${customization.framing.trim()}`);
    }
    if (customization.lighting?.trim()) {
      parts.push(`lighting: ${customization.lighting.trim()}`);
    }
    if (customization.background?.trim()) {
      parts.push(`background: ${customization.background.trim()}`);
    }
  }

  const trimmedUser = userPrompt.trim();
  if (trimmedUser) {
    parts.push(trimmedUser);
  }

  if (style.promptSuffix.trim()) {
    parts.push(style.promptSuffix.trim());
  }

  const compiledPrompt = parts.filter(Boolean).join(', ');
  const negativePrompt = [style.negativePrompt, customNegative?.trim()]
    .filter(Boolean)
    .join(', ');

  return {
    compiledPrompt,
    negativePrompt,
    style,
  };
}

let cachedAiClient: GoogleGenAI | null = null;

function getAssistantClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAiClient;
}

export interface EnhancePromptOutput {
  enhancedPrompt: string;
  suggestedNegative: string;
  usedAi: boolean;
  note?: string;
}

export async function enhancePromptWithAssistant(params: {
  prompt: string;
  styleId: string;
  customization?: SubjectCustomization;
  referenceImageBase64?: string;
  referenceImageMimeType?: string;
}): Promise<EnhancePromptOutput> {
  const style =
    STYLE_PRESETS.find((item) => item.id === params.styleId) ?? STYLE_PRESETS[0];

  const deterministic = compileStudioPrompt(
    params.prompt,
    params.styleId,
    undefined,
    params.customization
  );

  const ai = getAssistantClient();
  if (!ai) {
    return {
      enhancedPrompt: deterministic.compiledPrompt,
      suggestedNegative: deterministic.negativePrompt,
      usedAi: false,
      note: 'Amélioration locale par règles appliquée (GEMINI_API_KEY non configurée pour l’assistant texte).',
    };
  }

  try {
    const hasRefImage = Boolean(
      params.referenceImageBase64 && params.referenceImageMimeType
    );

    const instruction = hasRefImage
      ? [
          'Tu es un directeur artistique expert en transformation photo (img2img) pour Stable Diffusion / ComfyUI.',
          `Style artistique demandé : ${style.name} (${style.description}).`,
          'RÈGLE CRITIQUE : Observe attentivement la photo jointe. Décris avec une fidélité stricte la ou les personnes réelles présentes : nombre de personnes, genre, âge approximatif, COIFFURE EXACTE (par exemple : cheveux courts rasés, cheveux lisses, afro, chignon, ou tresses uniquement si elles sont réellement visibles sur la photo), lunettes, barbe, VÊTEMENTS EXACTS et couleurs, pose et arrière-plan.',
          'N’invente JAMAIS de tresses, de bijoux, ni d’autres vêtements absents de la photo.',
          'Dans suggestedNegative, ajoute explicitement ce qu’il faut éviter par rapport à la photo (ex: si la personne n’a pas de tresses, ajoute "braids, cornrows, dreadlocks"; si elle n’a pas de barbe, ajoute "beard").',
          'Retourne uniquement du JSON valide avec les clés enhancedPrompt (en anglais concis pour ComfyUI) et suggestedNegative (en anglais).',
        ].join(' ')
      : [
          'Tu es un directeur artistique expert en génération d’images Stable Diffusion / ComfyUI.',
          `Style cible : ${style.name} (${style.description}).`,
          'Transforme la description utilisateur en un prompt anglais concis, précis et visuel optimisé pour ComfyUI, plus un negative prompt.',
          'Retourne uniquement du JSON valide avec les clés enhancedPrompt et suggestedNegative.',
        ].join(' ');

    const textInput = [
      `Description utilisateur : ${params.prompt || 'Portrait studio harmonieux'}`,
      params.customization
        ? `Personnalisation : sujet=${params.customization.subjectType}, tenue=${params.customization.clothing}, coiffure=${params.customization.hairstyle}, pose=${params.customization.pose}, cadrage=${params.customization.framing}, lumière=${params.customization.lighting}, décor=${params.customization.background}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    const inputContent =
      params.referenceImageBase64 && params.referenceImageMimeType
        ? [
            {
              type: 'image' as const,
              mime_type: params.referenceImageMimeType,
              data: params.referenceImageBase64,
            },
            {
              type: 'text' as const,
              text: textInput,
            },
          ]
        : textInput;

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction: instruction,
      input: inputContent,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            enhancedPrompt: { type: 'string' },
            suggestedNegative: { type: 'string' },
          },
          required: ['enhancedPrompt', 'suggestedNegative'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
      enhancedPrompt?: string;
      suggestedNegative?: string;
    };

    if (!parsed.enhancedPrompt) {
      return {
        enhancedPrompt: deterministic.compiledPrompt,
        suggestedNegative: deterministic.negativePrompt,
        usedAi: false,
        note: 'Réponse assistant vide, version locale conservée.',
      };
    }

    return {
      enhancedPrompt: parsed.enhancedPrompt.trim(),
      suggestedNegative:
        parsed.suggestedNegative?.trim() || deterministic.negativePrompt,
      usedAi: true,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Assistant indisponible';
    return {
      enhancedPrompt: deterministic.compiledPrompt,
      suggestedNegative: deterministic.negativePrompt,
      usedAi: false,
      note: `Amélioration locale utilisée (${message}).`,
    };
  }
}
