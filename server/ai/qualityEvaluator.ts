import { GoogleGenAI } from '@google/genai';
import type {
  ImageAnalysisResult,
  QualityEvaluationReport,
} from '../../shared/types.ts';
import { readImageDimensionsFromBuffer } from '../repository.ts';

let cachedClient: GoogleGenAI | null = null;

function getQaVisionClient(): GoogleGenAI | null {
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

export async function evaluateGeneratedPortrait(params: {
  originalBuffer: Buffer;
  originalMimeType: string;
  generatedBuffer: Buffer;
  generatedExtension: 'png' | 'jpg' | 'webp';
  expectedWidth: number;
  expectedHeight: number;
  analysis?: ImageAnalysisResult;
  allowAutoRetry: boolean;
  allowAiVision?: boolean;
}): Promise<QualityEvaluationReport> {
  const now = new Date().toISOString();
  const genMime =
    params.generatedExtension === 'jpg'
      ? 'image/jpeg'
      : params.generatedExtension === 'webp'
        ? 'image/webp'
        : 'image/png';

  const genDims = readImageDimensionsFromBuffer(params.generatedBuffer, genMime);
  const ratioOk =
    genDims && genDims.width > 0 && genDims.height > 0
      ? Math.abs(
          genDims.width / genDims.height -
            params.expectedWidth / params.expectedHeight
        ) < 0.12
      : params.generatedBuffer.length > 500;

  const ai = params.allowAiVision === false ? null : getQaVisionClient();
  if (!ai) {
    return {
      evaluatedBy: 'structural-only',
      identityPreserved: null,
      hairPreserved: null,
      clothingPreserved: null,
      personCountPreserved: null,
      compositionPreserved: Boolean(ratioOk),
      artisticFinishOk: null,
      issuesDetected: ratioOk
        ? []
        : ['Dimensions ou proportions générées différentes du cadrage attendu.'],
      shouldRetry: false,
      summary: ratioOk
        ? 'Vérification structurelle effectuée (format et proportions conformes). Comparez visuellement l’identité ci-contre.'
        : 'Proportions inhabituelles détectées lors de la vérification structurelle.',
      checkedAt: now,
    };
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction: [
        'Tu es le contrôleur qualité d’un studio de portrait numérique.',
        'Tu reçois DEUX images : Image 1 = photo réelle d’origine, Image 2 = portrait numérique généré.',
        'Compare objectivement Image 2 par rapport à Image 1 sur : identité faciale, coiffure (vérifie surtout qu’aucune tresse non présente n’a été ajoutée), vêtements, nombre exact de personnes, cadrage/composition, et rendu peinture numérique.',
        'Ne donne AUCUN pourcentage ni note chiffrée inventée. Réponds uniquement par des booléens honnêtes et des observations concrètes.',
        'Mets shouldRetry à true UNIQUEMENT s’il existe un défaut majeur corrigeable (visage très différent, coiffure inventée, personne disparue ou fusionnée).',
      ].join(' '),
      input: [
        {
          type: 'image',
          mime_type: params.originalMimeType,
          data: params.originalBuffer.toString('base64'),
        },
        {
          type: 'image',
          mime_type: genMime,
          data: params.generatedBuffer.toString('base64'),
        },
        {
          type: 'text',
          text: params.analysis
            ? `Contexte attendu : ${params.analysis.personCount} personne(s), coiffure="${params.analysis.hairstyleSummary}", tenue="${params.analysis.clothingSummary}".`
            : 'Compare ces deux images et signale toute dérive d’identité, coiffure ou tenue.',
        },
      ],
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            identityPreserved: { type: 'boolean' },
            hairPreserved: { type: 'boolean' },
            clothingPreserved: { type: 'boolean' },
            personCountPreserved: { type: 'boolean' },
            compositionPreserved: { type: 'boolean' },
            artisticFinishOk: { type: 'boolean' },
            issuesDetected: {
              type: 'array',
              items: { type: 'string' },
            },
            shouldRetry: { type: 'boolean' },
            retryAdjustmentNote: { type: 'string' },
            summary: { type: 'string' },
          },
          required: [
            'identityPreserved',
            'hairPreserved',
            'clothingPreserved',
            'personCountPreserved',
            'compositionPreserved',
            'artisticFinishOk',
            'issuesDetected',
            'shouldRetry',
            'summary',
          ],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as Record<
      string,
      unknown
    >;

    const shouldRetry =
      params.allowAutoRetry && Boolean(parsed.shouldRetry);

    return {
      evaluatedBy: 'gemini-vision',
      identityPreserved:
        typeof parsed.identityPreserved === 'boolean'
          ? parsed.identityPreserved
          : null,
      hairPreserved:
        typeof parsed.hairPreserved === 'boolean' ? parsed.hairPreserved : null,
      clothingPreserved:
        typeof parsed.clothingPreserved === 'boolean'
          ? parsed.clothingPreserved
          : null,
      personCountPreserved:
        typeof parsed.personCountPreserved === 'boolean'
          ? parsed.personCountPreserved
          : null,
      compositionPreserved:
        typeof parsed.compositionPreserved === 'boolean'
          ? parsed.compositionPreserved
          : Boolean(ratioOk),
      artisticFinishOk:
        typeof parsed.artisticFinishOk === 'boolean'
          ? parsed.artisticFinishOk
          : null,
      issuesDetected: Array.isArray(parsed.issuesDetected)
        ? parsed.issuesDetected.filter(
            (v): v is string => typeof v === 'string' && v.trim().length > 0
          )
        : [],
      shouldRetry,
      retryAdjustmentNote:
        typeof parsed.retryAdjustmentNote === 'string'
          ? parsed.retryAdjustmentNote.trim()
          : undefined,
      summary:
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim()
          : 'Contrôle visuel effectué.',
      checkedAt: now,
    };
  } catch {
    return {
      evaluatedBy: 'structural-only',
      identityPreserved: null,
      hairPreserved: null,
      clothingPreserved: null,
      personCountPreserved: null,
      compositionPreserved: Boolean(ratioOk),
      artisticFinishOk: null,
      issuesDetected: [],
      shouldRetry: false,
      summary:
        'Vérification structurelle effectuée (comparaison visuelle indisponible sur cette requête).',
      checkedAt: now,
    };
  }
}
