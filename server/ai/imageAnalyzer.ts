import { GoogleGenAI } from '@google/genai';
import type {
  ImageAnalysisResult,
  SubjectCustomization,
} from '../../shared/types.ts';
import { analyzeClothingDetails } from './clothingAnalyzer.ts';
import { analyzeComposition } from './compositionAnalyzer.ts';
import { analyzeHairstyleAndGuards } from './hairstyleAnalyzer.ts';
import {
  inferPersonCategory,
  normalizeDetectedPersons,
} from './personDetection.ts';

let cachedClient: GoogleGenAI | null = null;

function getVisionClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

export async function analyzeReferencePhoto(params: {
  buffer: Buffer;
  mimeType: string;
  recordedWidth?: number;
  recordedHeight?: number;
  userPrompt?: string;
  customization?: SubjectCustomization;
  allowAiVision?: boolean;
}): Promise<ImageAnalysisResult> {
  const comp = analyzeComposition({
    buffer: params.buffer,
    mimeType: params.mimeType,
    recordedWidth: params.recordedWidth,
    recordedHeight: params.recordedHeight,
  });

  const ai = params.allowAiVision === false ? null : getVisionClient();

  if (!ai) {
    const inferred = inferPersonCategory({
      customization: params.customization,
    });
    const hair = analyzeHairstyleAndGuards({
      customization: params.customization,
    });
    const clothing = analyzeClothingDetails({
      customization: params.customization,
    });

    return {
      analyzedWithAi: false,
      personCount: inferred.personCount,
      category: inferred.category,
      sourceWidth: comp.sourceWidth,
      sourceHeight: comp.sourceHeight,
      aspectRatioLabel: comp.aspectRatioLabel,
      hairstyleSummary: hair.hairstyleSummary,
      clothingSummary: clothing,
      compositionSummary: comp.compositionSummary,
      lightingSummary: params.customization?.lighting || 'éclairage doux de studio',
      forbiddenHallucinations: hair.forbiddenHallucinations,
      persons: normalizeDetectedPersons(undefined, inferred.personCount),
      faithfulDescriptionEn:
        params.userPrompt?.trim() ||
        'faithful portrait of the exact person(s) in the photo, exact original face, hairstyle, and clothing',
      notes: 'Analyse structurelle locale (sans clé vision serveur).',
    };
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction: [
        'Tu es un analyseur d’image spécialisé pour la préservation maximale d’identité avant portrait numérique.',
        'RÈGLE ABSOLUE : ne décris QUE ce qui est réellement visible sur la photo. N’invente JAMAIS de tresses, bijoux, lunettes, barbe ou vêtements absents.',
        'Identifie : le nombre exact de personnes, si c’est un cadrage individuel / couple / famille / plein pied (corps entier tête aux pieds), la coiffure exacte de chaque personne, les vêtements exacts et leurs couleurs, l’éclairage et la composition.',
        'Dans forbiddenHallucinations, liste en anglais les éléments absents à interdire dans le negative prompt (ex: si cheveux courts ou lisses sans tresses -> "braids, cornrows, dreadlocks"; si pas de lunettes -> "glasses").',
        'Rédige faithfulDescriptionEn en anglais concis et factuel.',
      ].join(' '),
      input: [
        {
          type: 'image',
          mime_type: params.mimeType,
          data: params.buffer.toString('base64'),
        },
        {
          type: 'text',
          text: params.userPrompt?.trim()
            ? `Note utilisateur facultative : ${params.userPrompt.trim()}`
            : 'Analyse fidèle complète de cette photographie.',
        },
      ],
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            personCount: { type: 'integer' },
            category: {
              type: 'string',
              enum: ['individual', 'couple', 'family', 'full_body'],
            },
            hairstyleSummary: { type: 'string' },
            clothingSummary: { type: 'string' },
            compositionSummary: { type: 'string' },
            lightingSummary: { type: 'string' },
            forbiddenHallucinations: {
              type: 'array',
              items: { type: 'string' },
            },
            persons: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  role: { type: 'string' },
                  hairDescription: { type: 'string' },
                  clothingDescription: { type: 'string' },
                  accessories: { type: 'string' },
                },
                required: ['role', 'hairDescription', 'clothingDescription'],
              },
            },
            faithfulDescriptionEn: { type: 'string' },
          },
          required: [
            'personCount',
            'category',
            'hairstyleSummary',
            'clothingSummary',
            'forbiddenHallucinations',
            'faithfulDescriptionEn',
          ],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as Record<
      string,
      unknown
    >;

    const inferred = inferPersonCategory({
      personCount:
        typeof parsed.personCount === 'number' ? parsed.personCount : undefined,
      category:
        typeof parsed.category === 'string' ? parsed.category : undefined,
      customization: params.customization,
    });

    const hair = analyzeHairstyleAndGuards({
      observedHairstyle:
        typeof parsed.hairstyleSummary === 'string'
          ? parsed.hairstyleSummary
          : undefined,
      customization: params.customization,
      extraForbidden: Array.isArray(parsed.forbiddenHallucinations)
        ? parsed.forbiddenHallucinations.filter(
            (v): v is string => typeof v === 'string'
          )
        : undefined,
    });

    const clothing = analyzeClothingDetails({
      observedClothing:
        typeof parsed.clothingSummary === 'string'
          ? parsed.clothingSummary
          : undefined,
      customization: params.customization,
    });

    return {
      analyzedWithAi: true,
      personCount: inferred.personCount,
      category: inferred.category,
      sourceWidth: comp.sourceWidth,
      sourceHeight: comp.sourceHeight,
      aspectRatioLabel: comp.aspectRatioLabel,
      hairstyleSummary: hair.hairstyleSummary,
      clothingSummary: clothing,
      compositionSummary:
        typeof parsed.compositionSummary === 'string' &&
        parsed.compositionSummary.trim()
          ? parsed.compositionSummary.trim()
          : comp.compositionSummary,
      lightingSummary:
        typeof parsed.lightingSummary === 'string' &&
        parsed.lightingSummary.trim()
          ? parsed.lightingSummary.trim()
          : 'soft studio lighting',
      forbiddenHallucinations: hair.forbiddenHallucinations,
      persons: normalizeDetectedPersons(parsed.persons, inferred.personCount),
      faithfulDescriptionEn:
        typeof parsed.faithfulDescriptionEn === 'string' &&
        parsed.faithfulDescriptionEn.trim()
          ? parsed.faithfulDescriptionEn.trim()
          : 'faithful portrait preserving exact face, hair and clothing',
    };
  } catch (err) {
    const inferred = inferPersonCategory({
      customization: params.customization,
    });
    const hair = analyzeHairstyleAndGuards({
      customization: params.customization,
    });
    const clothing = analyzeClothingDetails({
      customization: params.customization,
    });
    return {
      analyzedWithAi: false,
      personCount: inferred.personCount,
      category: inferred.category,
      sourceWidth: comp.sourceWidth,
      sourceHeight: comp.sourceHeight,
      aspectRatioLabel: comp.aspectRatioLabel,
      hairstyleSummary: hair.hairstyleSummary,
      clothingSummary: clothing,
      compositionSummary: comp.compositionSummary,
      lightingSummary: 'éclairage doux',
      forbiddenHallucinations: hair.forbiddenHallucinations,
      persons: normalizeDetectedPersons(undefined, inferred.personCount),
      faithfulDescriptionEn:
        params.userPrompt?.trim() ||
        'faithful portrait preserving exact face, hair and clothing',
      notes:
        err instanceof Error
          ? `Analyse locale utilisée (${err.message}).`
          : 'Analyse locale utilisée.',
    };
  }
}
