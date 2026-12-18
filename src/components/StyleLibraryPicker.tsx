import { useState } from 'react';
import { Check } from 'lucide-react';
import type { StylePreset } from '../../shared/types.ts';

interface StyleLibraryPickerProps {
  styles: StylePreset[];
  selectedStyleId: string;
  onSelect: (style: StylePreset) => void;
}

const CATEGORIES: Array<'Tous' | StylePreset['category']> = [
  'Tous',
  'Portrait',
  'Photographie',
  'Illustration',
  'Artistique',
];

export function StyleLibraryPicker({
  styles,
  selectedStyleId,
  onSelect,
}: StyleLibraryPickerProps) {
  const [category, setCategory] = useState<'Tous' | StylePreset['category']>('Tous');

  const visibleStyles =
    category === 'Tous'
      ? styles
      : styles.filter((item) => item.category === category);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-sm font-medium text-zinc-200">
          Style artistique
        </label>
        <div
          className="flex items-center gap-1 p-1 rounded-lg bg-[#12141B] border border-white/8 overflow-x-auto max-w-full"
          role="tablist"
          aria-label="Filtrer les styles par catégorie"
        >
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={category === cat}
              onClick={() => setCategory(cat)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                category === cat
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[320px] overflow-y-auto pr-1">
        {visibleStyles.map((style) => {
          const active = style.id === selectedStyleId;
          return (
            <button
              key={style.id}
              type="button"
              onClick={() => onSelect(style)}
              className={`text-left p-3 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
                active
                  ? 'bg-indigo-950/35 border-indigo-500/70 text-zinc-100'
                  : 'bg-[#12141B] border-white/8 text-zinc-300 hover:border-white/20 hover:bg-[#161923]'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm font-semibold leading-snug text-zinc-100">
                    {style.name}
                  </span>
                  {active && (
                    <Check className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                  )}
                </div>
                <div className="text-[11px] text-zinc-500 mt-0.5">
                  {style.category} · {style.recommendedSteps} steps · CFG{' '}
                  {style.recommendedCfg}
                </div>
              </div>
              <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                {style.description}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
