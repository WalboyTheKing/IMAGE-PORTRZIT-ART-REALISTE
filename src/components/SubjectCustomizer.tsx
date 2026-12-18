import { ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import { SUBJECT_TYPE_LABELS } from '../../shared/styles.ts';
import type { SubjectCustomization } from '../../shared/types.ts';

interface SubjectCustomizerProps {
  value: SubjectCustomization;
  onChange: (next: SubjectCustomization) => void;
}

const QUICK_CLOTHING = [
  'Costume noir élégant',
  'Robe blanche moderne',
  'Tenue traditionnelle kente',
  'Chemise blanche & cravate',
  'Tenue décontractée chic',
];

const QUICK_LIGHTING = [
  'Lumière studio douce (softbox)',
  'Heure dorée chaleureuse',
  'Éclairage naturel près d’une fenêtre',
  'Contre-jour cinématique',
];

const QUICK_BACKGROUNDS = [
  'Intérieur salon moderne flouté',
  'Bureau professionnel lumineux',
  'Fond studio neutre uni',
  'Terrasse extérieure au coucher du soleil',
];

export function SubjectCustomizer({ value, onChange }: SubjectCustomizerProps) {
  const [open, setOpen] = useState(true);

  function updateField<K extends keyof SubjectCustomization>(
    key: K,
    val: SubjectCustomization[K]
  ) {
    onChange({ ...value, [key]: val });
  }

  return (
    <div className="rounded-xl border border-white/8 bg-[#12141B] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-[#161923] transition-colors cursor-pointer"
      >
        <div>
          <div className="text-sm font-medium text-zinc-100">
            Personnalisation du portrait et de la scène
          </div>
          <div className="text-xs text-zinc-400">
            Sujet, vêtements, coiffure, pose, cadrage, éclairage et décor
          </div>
        </div>
        {open ? (
          <ChevronUp className="w-4 h-4 text-zinc-400 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
        )}
      </button>

      {open && (
        <div className="px-4 pb-4 pt-2 border-t border-white/8 space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-2">
              Type de sujet
            </label>
            <div className="flex flex-wrap gap-1.5">
              {(
                Object.keys(SUBJECT_TYPE_LABELS) as Array<
                  SubjectCustomization['subjectType']
                >
              ).map((key) => {
                const active = value.subjectType === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => updateField('subjectType', key)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-indigo-600 border-indigo-500 text-white'
                        : 'bg-[#181B24] border-white/8 text-zinc-300 hover:border-white/20'
                    }`}
                  >
                    {SUBJECT_TYPE_LABELS[key].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Vêtements
              </label>
              <input
                type="text"
                value={value.clothing}
                onChange={(e) => updateField('clothing', e.target.value)}
                placeholder="Ex. robe bordeaux, costume blanc..."
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
              />
              <div className="flex flex-wrap gap-1 mt-1.5">
                {QUICK_CLOTHING.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => updateField('clothing', item)}
                    className="text-[11px] text-zinc-400 hover:text-indigo-300 underline underline-offset-2 mr-2 cursor-pointer"
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Coiffure
              </label>
              <input
                type="text"
                value={value.hairstyle}
                onChange={(e) => updateField('hairstyle', e.target.value)}
                placeholder="Ex. tresses soignées, coupe courte nette, afro..."
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Pose et expression
              </label>
              <input
                type="text"
                value={value.pose}
                onChange={(e) => updateField('pose', e.target.value)}
                placeholder="Ex. sourire chaleureux, bras croisés, profil trois-quarts..."
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Cadrage
              </label>
              <input
                type="text"
                value={value.framing}
                onChange={(e) => updateField('framing', e.target.value)}
                placeholder="Ex. buste, gros plan visage, plan américain, plein pied..."
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Éclairage
              </label>
              <input
                type="text"
                value={value.lighting}
                onChange={(e) => updateField('lighting', e.target.value)}
                placeholder="Ex. softbox studio doux, lumière dorée..."
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
              />
              <div className="flex flex-wrap gap-1 mt-1.5">
                {QUICK_LIGHTING.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => updateField('lighting', item)}
                    className="text-[11px] text-zinc-400 hover:text-indigo-300 underline underline-offset-2 mr-2 cursor-pointer"
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Arrière-plan
              </label>
              <input
                type="text"
                value={value.background}
                onChange={(e) => updateField('background', e.target.value)}
                placeholder="Ex. salon moderne flouté, studio neutre, plage..."
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#0B0C10] border border-white/10 text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
              />
              <div className="flex flex-wrap gap-1 mt-1.5">
                {QUICK_BACKGROUNDS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => updateField('background', item)}
                    className="text-[11px] text-zinc-400 hover:text-indigo-300 underline underline-offset-2 mr-2 cursor-pointer"
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
