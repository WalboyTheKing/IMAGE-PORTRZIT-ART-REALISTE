import {
  ArrowRight,
  FolderHeart,
  ImagePlus,
  Layers,
  SlidersHorizontal,
  Wand2,
} from 'lucide-react';
import type {
  GenerationJob,
  ProviderInfo,
  StylePreset,
  UploadedReference,
} from '../../shared/types.ts';

export type StudioTab =
  | 'dashboard'
  | 'generate'
  | 'transform'
  | 'gallery'
  | 'history'
  | 'settings';

interface DashboardViewProps {
  providers: ProviderInfo[];
  styles: StylePreset[];
  gallery: GenerationJob[];
  uploads: UploadedReference[];
  onNavigate: (tab: StudioTab) => void;
  onApplyPreset: (preset: {
    tab: 'generate' | 'transform';
    styleId: string;
    prompt: string;
    subjectType?: 'solo' | 'couple' | 'famille' | 'enfant' | 'plein-pied' | 'professionnel' | 'libre';
  }) => void;
}

const REFERENCE_BOARDS = [
  {
    src: '/assets/aistudio/WhatsApp_Image_2026-12-18_at_08.49.20__1__f6751372.jpeg',
    title: 'Portraits couples, enfants et tenues de studio',
    caption:
      'Exemples de référence visuelle : peinture numérique africaine semi-réaliste, peau lumineuse et décor intérieur doux.',
    presetPrompt:
      'Couple élégant en tenue de soirée noire dans un salon moderne lumineux, sourires chaleureux, portrait en pied',
    subjectType: 'couple' as const,
  },
  {
    src: '/assets/aistudio/WhatsApp_Image_2026-12-18_at_08.49.20__2__f7161309.jpeg',
    title: 'Gros plans visage et portraits artistiques',
    caption:
      'Exemples de référence visuelle : modelé du visage lissé, lunettes teintées, mèches nettes et éclairage doux.',
    presetPrompt:
      'Portrait rapproché d’une jeune femme souriante avec lunettes teintées, peau lumineuse lissée, lumière studio douce',
    subjectType: 'solo' as const,
  },
  {
    src: '/assets/aistudio/WhatsApp_Image_2026-12-18_at_08.49.20_f9e9abad.jpeg',
    title: 'Tenues traditionnelles, corporate et en pied',
    caption:
      'Exemples de référence visuelle : pagne tissé, chemise blanche, robe de cérémonie et lumière dorée.',
    presetPrompt:
      'Couple en tenue traditionnelle tissée kente s’enlaçant dans un salon lumineux, peinture numérique semi-réaliste',
    subjectType: 'plein-pied' as const,
  },
];

export function DashboardView({
  providers,
  styles,
  gallery,
  uploads,
  onNavigate,
  onApplyPreset,
}: DashboardViewProps) {
  const comfy = providers.find((p) => p.id === 'comfyui-local');
  const charRefs = uploads.filter((u) => u.isCharacterReference);

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-white/10 bg-[#12141B] p-6 sm:p-8">
        <div className="max-w-3xl space-y-4">
          <div className="text-xs font-medium text-indigo-300">
            Studio de création local · Budget 0 FCFA
          </div>
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-zinc-50 leading-tight">
            Créez et transformez vos portraits avec l’intelligence artificielle
          </h1>
          <p className="text-sm sm:text-base text-zinc-400 leading-relaxed max-w-2xl">
            Générez des visuels à partir d’une description, transformez une photo
            réelle vers un portrait numérique semi-réaliste, organisez vos
            références de personnages et gardez toutes vos créations sur votre
            machine.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('transform')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl bg-indigo-600 text-white hover:bg-indigo-500 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ImagePlus className="w-4 h-4" />
              <span>Transformer une photo</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('generate')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border border-white/12 bg-[#1A1E29] text-zinc-100 hover:bg-[#222736] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Wand2 className="w-4 h-4" />
              <span>Créer depuis un texte</span>
            </button>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-white/8 bg-[#12141B] p-4">
          <div className="text-xs text-zinc-400">Créations locales</div>
          <div className="text-2xl font-bold text-zinc-100 mt-1 tabular-nums">
            {gallery.length}
          </div>
          <div className="text-xs text-zinc-500 mt-1">
            Enregistrées dans la galerie
          </div>
        </div>
        <div className="rounded-xl border border-white/8 bg-[#12141B] p-4">
          <div className="text-xs text-zinc-400">Références personnages</div>
          <div className="text-2xl font-bold text-zinc-100 mt-1 tabular-nums">
            {charRefs.length}
          </div>
          <div className="text-xs text-zinc-500 mt-1">
            Images réutilisables ({uploads.length} importées)
          </div>
        </div>
        <div className="rounded-xl border border-white/8 bg-[#12141B] p-4">
          <div className="text-xs text-zinc-400">Bibliothèque de styles</div>
          <div className="text-2xl font-bold text-zinc-100 mt-1 tabular-nums">
            {styles.length}
          </div>
          <div className="text-xs text-zinc-500 mt-1">
            Configurations prêtes pour ComfyUI
          </div>
        </div>
        <div className="rounded-xl border border-white/8 bg-[#12141B] p-4">
          <div className="text-xs text-zinc-400">Moteur principal</div>
          <div className="text-base font-semibold text-zinc-100 mt-1.5 truncate">
            {comfy?.status === 'ready' ? 'ComfyUI connecté' : 'ComfyUI hors ligne'}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="text-xs text-indigo-400 hover:text-indigo-300 mt-1 cursor-pointer"
          >
            Voir l’état technique
          </button>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">
              Références visuelles cibles — Portrait africain semi-réaliste
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Planches d’inspiration fournies pour guider la transformation de vos
              photos réelles. Cliquez sur un exemple pour charger le style et les
              réglages correspondants.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {REFERENCE_BOARDS.map((board) => (
            <div
              key={board.src}
              className="rounded-xl border border-white/8 bg-[#12141B] overflow-hidden flex flex-col"
            >
              <div className="aspect-[3/4] bg-[#0B0C10] overflow-hidden">
                <img
                  src={board.src}
                  alt={board.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100">
                    {board.title}
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                    {board.caption}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onApplyPreset({
                        tab: 'transform',
                        styleId: 'african-semi-realistic',
                        prompt:
                          'Reproduire fidèlement la personne, sa coiffure et ses vêtements de la photo d’origine avec un rendu portrait numérique semi-réaliste lissé et lumineux',
                        subjectType: 'libre',
                      })
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-indigo-600/20 border border-indigo-500/40 text-indigo-200 hover:bg-indigo-600/30 transition-colors cursor-pointer"
                  >
                    <span>Utiliser en transformation</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-zinc-100">
            Dernières créations générées
          </h2>
          {gallery.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('gallery')}
              className="text-xs font-medium text-indigo-400 hover:text-indigo-300 cursor-pointer"
            >
              Tout voir dans la galerie
            </button>
          )}
        </div>

        {gallery.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 bg-[#12141B] p-8 text-center space-y-3">
            <FolderHeart className="w-8 h-8 text-zinc-500 mx-auto" />
            <div className="text-sm font-medium text-zinc-200">
              Aucune image générée pour le moment
            </div>
            <p className="text-xs text-zinc-400 max-w-md mx-auto leading-relaxed">
              Votre galerie reste vide tant qu’aucune génération réelle n’a abouti.
              Connectez ComfyUI en local dans Paramètres puis lancez votre
              premier portrait ou transformation.
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('generate')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#1C202C] border border-white/10 text-zinc-100 hover:bg-[#252A3A] cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Ouvrir le studio</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#1C202C] border border-white/10 text-zinc-100 hover:bg-[#252A3A] cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Configurer ComfyUI</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {gallery.slice(0, 4).map((item) => {
              const firstImg = item.outputImages[0];
              if (!firstImg) {
                return null;
              }
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate('gallery')}
                  className="group text-left rounded-xl border border-white/8 bg-[#12141B] overflow-hidden hover:border-white/25 transition-colors cursor-pointer"
                >
                  <div className="aspect-[3/4] bg-[#0B0C10] overflow-hidden">
                    <img
                      src={firstImg.url}
                      alt={item.prompt}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                    />
                  </div>
                  <div className="p-2.5">
                    <div className="text-xs font-medium text-zinc-200 truncate">
                      {item.prompt}
                    </div>
                    <div className="text-[11px] text-zinc-500 mt-0.5 truncate">
                      {item.styleName}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
