import type {
  AspectRatioOption,
  ImageWorkflowProfile,
  StylePreset,
  WorkflowProfileSettings,
} from './types.ts';

export const WORKFLOW_PROFILES: Record<
  ImageWorkflowProfile,
  WorkflowProfileSettings
> = {
  cpu_fast: {
    id: 'cpu_fast',
    label: 'CPU rapide',
    subtitle: 'Test léger sans GPU externe',
    description:
      'Idéal sur PC sans carte NVIDIA : img2img rapide à faible denoise sans nœuds lourds.',
    width: 384,
    height: 512,
    steps: 16,
    cfg: 5.5,
    denoise: 0.25,
    sampler: 'dpmpp_2m',
    scheduler: 'karras',
    useIPAdapter: false,
    useControlNet: false,
    controlNetType: 'none',
    controlNetStrength: 0,
    ipAdapterStrength: 0,
  },
  portrait_identity: {
    id: 'portrait_identity',
    label: 'Portrait fidèle',
    subtitle: 'Identité & coiffure prioritaires',
    description:
      'Sépare identité (IP-Adapter), contours (ControlNet Canny) et style peinture douce.',
    width: 512,
    height: 640,
    steps: 26,
    cfg: 5.5,
    denoise: 0.35,
    sampler: 'dpmpp_2m',
    scheduler: 'karras',
    useIPAdapter: true,
    useControlNet: true,
    controlNetType: 'canny',
    controlNetStrength: 0.65,
    ipAdapterStrength: 0.55,
  },
  artistic_painting: {
    id: 'artistic_painting',
    label: 'Peinture artistique',
    subtitle: 'Rendu peinture numérique poussé',
    description:
      'Applique une stylisation peinture numérique plus marquée avec contrôle de volume Depth.',
    width: 512,
    height: 640,
    steps: 28,
    cfg: 6.0,
    denoise: 0.45,
    sampler: 'dpmpp_2m',
    scheduler: 'karras',
    useIPAdapter: true,
    useControlNet: true,
    controlNetType: 'depth',
    controlNetStrength: 0.65,
    ipAdapterStrength: 0.55,
  },
};

export const SDXL_REFERENCE_DEFAULTS = {
  width: 768,
  height: 1024,
  steps: 28,
  cfg: 5.0,
  sampler: 'dpmpp_2m_sde',
  scheduler: 'karras',
  denoise: 0.28,
  faceIdStrength: 0.75,
  controlNetCannyStrength: 0.45,
  artisticLoraStrength: 0.65,
};

export const RECOMMENDED_PORTRAIT_PROMPTS = {
  positive:
    'semi-realistic African digital portrait painting, smooth luminous skin shading, sculpted facial volume, expressive eyes, finely rendered natural hair, detailed original clothing, harmonious warm studio lighting, softly blurred background, polished digital illustration finish, preserve exact original identity',
  negative:
    'changed hairstyle, added braids, cornrows, dreadlocks, curly wig, altered face, different person, face swap artifact, plastic skin, extra fingers, deformed hands, blurry eyes, cropped head, missing person, low quality, watermark',
};

export const ASPECT_RATIOS: AspectRatioOption[] = [
  { id: '3:4', label: 'Portrait 3:4', width: 512, height: 680 },
  { id: '4:5', label: 'Instagram 4:5', width: 512, height: 640 },
  { id: '1:1', label: 'Carré 1:1', width: 512, height: 512 },
  { id: '4:3', label: 'Paysage 4:3', width: 680, height: 512 },
  { id: '16:9', label: 'Cinéma 16:9', width: 768, height: 432 },
  { id: '9:16', label: 'Mobile 9:16', width: 432, height: 768 },
];

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: 'african-semi-realistic',
    name: 'Portrait africain semi-réaliste',
    category: 'Portrait',
    description:
      'Rendu pictural numérique soigné avec peau lissée lumineuse, volumes sculptés, regard expressif et éclairage studio chaleureux.',
    promptPrefix:
      'semi-realistic digital portrait painting finish, smooth airbrushed skin shading, clean studio softbox lighting, subtle painterly brushwork, preserve exact original face, exact hairstyle, and exact clothing,',
    promptSuffix:
      'polished digital illustration shading, balanced warm highlights, crisp eyes and clean edges',
    negativePrompt:
      'blurry, deformed hands, extra fingers, distorted face, harsh noise, grainy skin, washed out colors, altered hairstyle, different person, watermark, signature, text overlay, lowres',
    recommendedSteps: 22,
    recommendedCfg: 5.5,
    recommendedDenoise: 0.28,
    recommendedAspectRatio: '3:4',
    supportsImg2Img: true,
    examplePrompt:
      'Portrait numérique semi-réaliste fidèle à la photo d’origine, peau lissée lumineuse, éclairage studio doux',
    accentColor: '#6366F1',
  },
  {
    id: 'photographic-portrait',
    name: 'Portrait photographique',
    category: 'Photographie',
    description:
      'Photographie réaliste au 85 mm avec texture de peau naturelle, profondeur de champ douce et lumière organique.',
    promptPrefix:
      'authentic portrait photography, 85mm prime lens f/1.8, natural skin texture, realistic catchlights in eyes,',
    promptSuffix:
      'subtle film grain, balanced dynamic range, natural color grading, shallow depth of field',
    negativePrompt:
      'plastic skin, cgi, 3d render, cartoon, deformed anatomy, overexposed, watermark, text',
    recommendedSteps: 30,
    recommendedCfg: 6.5,
    recommendedDenoise: 0.42,
    recommendedAspectRatio: '3:4',
    supportsImg2Img: true,
    examplePrompt:
      'Femme souriante près d’une fenêtre en fin d’après-midi, lumière dorée naturelle',
    accentColor: '#3B82F6',
  },
  {
    id: 'professional-portrait',
    name: 'Portrait professionnel',
    category: 'Photographie',
    description:
      'Cadrage corporate net, tenue soignée, éclairage trois points et arrière-plan de bureau moderne flouté.',
    promptPrefix:
      'executive corporate studio portrait, crisp tailored business attire, confident warm expression, clean softbox key light,',
    promptSuffix:
      'softly blurred modern architectural office background, sharp focus on eyes, editorial corporate quality',
    negativePrompt:
      'casual messy clothing, harsh shadows, distorted glasses, extra limbs, low resolution, watermark',
    recommendedSteps: 26,
    recommendedCfg: 7,
    recommendedDenoise: 0.4,
    recommendedAspectRatio: '4:5',
    supportsImg2Img: true,
    examplePrompt:
      'Homme avec lunettes et chemise blanche cravate bordeaux, bras croisés, bureau lumineux flouté',
    accentColor: '#0EA5E9',
  },
  {
    id: 'illustration-3d',
    name: 'Illustration 3D',
    category: 'Illustration',
    description:
      'Rendu 3D stylisé à la finition mate, éclairage global doux et matériaux réalistes.',
    promptPrefix:
      'stylized 3D character illustration, octane render aesthetic, soft subsurface scattering, clean rim lighting,',
    promptSuffix:
      'tactile fabric shaders, studio global illumination, crisp silhouettes, high detail',
    negativePrompt:
      'flat 2d, messy sketch, blurry textures, uncanny valley, deformed hands, watermark',
    recommendedSteps: 28,
    recommendedCfg: 7.5,
    recommendedDenoise: 0.55,
    recommendedAspectRatio: '1:1',
    supportsImg2Img: true,
    examplePrompt:
      'Jeune créatrice avec casque audio et veste colorée dans un atelier moderne',
    accentColor: '#8B5CF6',
  },
  {
    id: 'cartoon-3d',
    name: 'Cartoon 3D',
    category: 'Illustration',
    description:
      'Personnages expressifs façon film d’animation, proportions harmonieuses et couleurs vibrantes.',
    promptPrefix:
      'expressive 3D animated movie style character, charming stylized proportions, warm studio lighting, vibrant clean colors,',
    promptSuffix:
      'polished animation studio look, soft ambient occlusion, appealing facial expression',
    negativePrompt:
      'photorealistic, horror, gritty, low poly, broken geometry, harsh noise, text',
    recommendedSteps: 26,
    recommendedCfg: 7.5,
    recommendedDenoise: 0.58,
    recommendedAspectRatio: '3:4',
    supportsImg2Img: true,
    examplePrompt:
      'Petite fille joyeuse en robe blanche et rose avec nœud dans les cheveux, sourire radieux',
    accentColor: '#A855F7',
  },
  {
    id: 'anime',
    name: 'Anime',
    category: 'Illustration',
    description:
      'Trait net, ombrage cel-shading lumineux et composition dynamique inspirée de l’animation japonaise.',
    promptPrefix:
      'high quality anime key visual illustration, crisp clean lineart, expressive cel shading, atmospheric light,',
    promptSuffix:
      'rich background art, vibrant color harmony, detailed eyes and hair strands',
    negativePrompt:
      '3d render, photograph, blurry lines, western comic halftone, deformed hands, watermark',
    recommendedSteps: 28,
    recommendedCfg: 7.5,
    recommendedDenoise: 0.6,
    recommendedAspectRatio: '3:4',
    supportsImg2Img: true,
    examplePrompt:
      'Portrait d’un musicien sur un toit au coucher du soleil avec écouteurs',
    accentColor: '#6366F1',
  },
  {
    id: 'comic-book',
    name: 'Bande dessinée',
    category: 'Illustration',
    description:
      'Encrage net, hachures graphiques, aplats contrastés et esthétique roman graphique.',
    promptPrefix:
      'modern graphic novel comic book illustration, bold ink linework, dynamic shading, clean graphic colors,',
    promptSuffix:
      'subtle halftone texture, strong composition, expressive ink contours',
    negativePrompt:
      'blurry, photograph, soft airbrush without lines, messy smudges, watermark',
    recommendedSteps: 26,
    recommendedCfg: 8,
    recommendedDenoise: 0.58,
    recommendedAspectRatio: '3:4',
    supportsImg2Img: true,
    examplePrompt:
      'Héroïne urbaine en manteau long sous une pluie nocturne éclairée par des réverbères',
    accentColor: '#4F46E5',
  },
  {
    id: 'digital-painting',
    name: 'Peinture numérique',
    category: 'Artistique',
    description:
      'Coups de pinceau expressifs, contrastes riches et rendu illustration concept art.',
    promptPrefix:
      'masterful digital painting, expressive visible brushstrokes, rich color depth, dramatic chiaroscuro lighting,',
    promptSuffix:
      'painterly atmosphere, fine art concept illustration quality, cohesive palette',
    negativePrompt:
      'raw photograph, flat vector, plastic airbrush, noisy artifacts, watermark',
    recommendedSteps: 30,
    recommendedCfg: 7.5,
    recommendedDenoise: 0.55,
    recommendedAspectRatio: '4:5',
    supportsImg2Img: true,
    examplePrompt:
      'Portrait dramatique d’un conteur éclairé à la lueur chaude d’une lanterne',
    accentColor: '#7C3AED',
  },
  {
    id: 'watercolor',
    name: 'Aquarelle',
    category: 'Artistique',
    description:
      'Lavis transparents, grain de papier coton pressé à froid et transitions pigmentaires douces.',
    promptPrefix:
      'delicate watercolor painting on textured cold-press cotton paper, translucent pigment washes, soft bleeding edges,',
    promptSuffix:
      'airy light highlights, gentle ink accents, organic hand-painted feel',
    negativePrompt:
      '3d cgi, heavy oil impasto, dark muddy colors, digital neon, photograph',
    recommendedSteps: 26,
    recommendedCfg: 7,
    recommendedDenoise: 0.62,
    recommendedAspectRatio: '3:4',
    supportsImg2Img: true,
    examplePrompt:
      'Jeune femme portant un foulard coloré au milieu d’un jardin fleuri lumineux',
    accentColor: '#38BDF8',
  },
  {
    id: 'editorial-illustration',
    name: 'Illustration éditoriale',
    category: 'Illustration',
    description:
      'Esthétique presse et magazine contemporain, formes épurées et palette harmonieuse.',
    promptPrefix:
      'contemporary editorial magazine illustration, clean stylized geometry, curated muted and accent palette,',
    promptSuffix:
      'textured gouache grain, thoughtful negative space, sophisticated art direction',
    negativePrompt:
      'hyperrealistic photo, 3d glossy plastic, chaotic clutter, watermark',
    recommendedSteps: 25,
    recommendedCfg: 7.5,
    recommendedDenoise: 0.6,
    recommendedAspectRatio: '4:3',
    supportsImg2Img: true,
    examplePrompt:
      'Artisan travaillant dans un atelier baigné de soleil matinal, composition graphique',
    accentColor: '#818CF8',
  },
  {
    id: 'fashion-studio',
    name: 'Mode et photographie de studio',
    category: 'Photographie',
    description:
      'Direction artistique haute couture, silhouettes nettes, tissus texturés et fond cyclorama.',
    promptPrefix:
      'high-fashion editorial studio photography, sculpted key and rim lighting, crisp garment draping, clean cyclorama backdrop,',
    promptSuffix:
      'sharp tailoring details, medium format camera aesthetic, refined tonal contrast',
    negativePrompt:
      'amateur snapshot, cluttered room, flat flash, distorted hands, watermark',
    recommendedSteps: 30,
    recommendedCfg: 7,
    recommendedDenoise: 0.45,
    recommendedAspectRatio: '3:4',
    supportsImg2Img: true,
    examplePrompt:
      'Mannequin en costume blanc structuré devant un mur minimaliste chaud',
    accentColor: '#6366F1',
  },
  {
    id: 'fantasy',
    name: 'Fantaisie',
    category: 'Artistique',
    description:
      'Univers mythiques ou afrofuturistes, costumes ornés et lumière volumétrique.',
    promptPrefix:
      'rich fantasy portrait art, ornate ceremonial attire, atmospheric volumetric light rays, intricate craftsmanship,',
    promptSuffix:
      'epic painterly depth, cohesive mystical atmosphere, fine metallic and textile details',
    negativePrompt:
      'modern casual snapshot, flat lighting, blurry face, extra limbs, watermark',
    recommendedSteps: 32,
    recommendedCfg: 7.5,
    recommendedDenoise: 0.56,
    recommendedAspectRatio: '3:4',
    supportsImg2Img: true,
    examplePrompt:
      'Reine guerrière en armure dorée ciselée devant une citadelle au crépuscule',
    accentColor: '#8B5CF6',
  },
  {
    id: 'cinematic',
    name: 'Cinématique',
    category: 'Photographie',
    description:
      'Rendu film 35 mm anamorphique, étalonnage profond et contre-jour dramatique.',
    promptPrefix:
      'cinematic 35mm film still, anamorphic depth of field, moody atmospheric lighting, dramatic rim light,',
    promptSuffix:
      'rich filmic color grading, subtle halation, authentic cinema composition',
    negativePrompt:
      'flat smartphone photo, over-sharpened hdr, cartoon, text subtitles, watermark',
    recommendedSteps: 30,
    recommendedCfg: 6.5,
    recommendedDenoise: 0.48,
    recommendedAspectRatio: '16:9',
    supportsImg2Img: true,
    examplePrompt:
      'Couple marchant sous une arche dorée au coucher du soleil, contre-jour chaud',
    accentColor: '#2563EB',
  },
  {
    id: 'minimalist',
    name: 'Minimaliste',
    category: 'Artistique',
    description:
      'Composition épurée, grands espaces négatifs, lignes calmes et palette sobre.',
    promptPrefix:
      'minimalist fine art composition, generous negative space, restrained tonal palette, clean calm lighting,',
    promptSuffix:
      'subtle paper or matte finish, balanced geometry, timeless simplicity',
    negativePrompt:
      'busy background, visual clutter, neon chaos, excessive ornamentation, watermark',
    recommendedSteps: 24,
    recommendedCfg: 6.5,
    recommendedDenoise: 0.52,
    recommendedAspectRatio: '4:5',
    supportsImg2Img: true,
    examplePrompt:
      'Silhouette de profil sur fond beige doux avec ombre architecturale nette',
    accentColor: '#94A3B8',
  },
  {
    id: 'traditional-art',
    name: 'Art traditionnel',
    category: 'Artistique',
    description:
      'Peinture à l’huile ou acrylique sur toile, matière picturale visible et éclairage de galerie.',
    promptPrefix:
      'classical oil on canvas fine art portrait, subtle canvas weave texture, rich impasto highlights, museum lighting,',
    promptSuffix:
      'timeless academic brushwork, warm natural glazes, dignified composition',
    negativePrompt:
      '3d cgi, neon digital glow, vector flat art, blurry jpeg artifacts, watermark',
    recommendedSteps: 30,
    recommendedCfg: 7.5,
    recommendedDenoise: 0.56,
    recommendedAspectRatio: '3:4',
    supportsImg2Img: true,
    examplePrompt:
      'Portrait familial en tenue traditionnelle tissée kente peint à l’huile sur toile',
    accentColor: '#6366F1',
  },
];

export const SUBJECT_TYPE_LABELS: Record<
  'solo' | 'couple' | 'famille' | 'enfant' | 'plein-pied' | 'professionnel' | 'libre',
  { label: string; promptFragment: string }
> = {
  libre: { label: 'Libre', promptFragment: '' },
  solo: {
    label: 'Portrait individuel',
    promptFragment: 'solo portrait of one person, centered expressive gaze',
  },
  couple: {
    label: 'Couple',
    promptFragment: 'harmonious portrait of a couple standing closely together, warm connection',
  },
  famille: {
    label: 'Famille',
    promptFragment: 'warm family portrait together, affectionate natural poses',
  },
  enfant: {
    label: 'Enfant',
    promptFragment: 'joyful child portrait, gentle natural expression, bright friendly light',
  },
  'plein-pied': {
    label: 'Personnage en pied',
    promptFragment: 'full-body standing portrait showing complete outfit and shoes',
  },
  professionnel: {
    label: 'Portrait corporate',
    promptFragment: 'confident professional portrait from waist up, poised posture',
  },
};
