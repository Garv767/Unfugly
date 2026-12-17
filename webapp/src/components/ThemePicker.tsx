'use client';

import { useSyncExternalStore } from 'react';
import { Check, Palette } from 'lucide-react';
import { DEFAULT_THEME, THEMES, THEME_CHANGE_EVENT, getStoredTheme, setTheme, type ThemeId } from '@/utils/theme';

function subscribeTheme(onChange: () => void): () => void {
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, onChange);
  };
}
const serverTheme = (): ThemeId => DEFAULT_THEME;

/** Accent color chooser. Saved on this device and applied instantly. */
export default function ThemePicker() {
  const current = useSyncExternalStore(subscribeTheme, getStoredTheme, serverTheme);

  const choose = (id: ThemeId) => setTheme(id);

  return (
    <div className="bg-[#1e1e1e] border border-[#333] rounded-2xl p-5">
      <div className="flex items-center gap-2.5 mb-1">
        <Palette className="w-4 h-4 text-brand-light" strokeWidth={1.8} />
        <h3 className="text-sm font-bold text-white">Appearance</h3>
      </div>
      <p className="text-xs text-gray-400 mb-4">Pick an accent color. It is saved on this device.</p>

      <div role="radiogroup" aria-label="Accent color" className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {THEMES.map((t) => {
          const selected = current === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => choose(t.id)}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer active:scale-[0.98] ${
                selected
                  ? 'border-brand bg-brand/15 text-white'
                  : 'border-[#333] bg-[#252525] text-gray-300 hover:border-[#555] hover:text-white'
              }`}
            >
              <span
                className="w-5 h-5 rounded-full shrink-0 flex items-center justify-center border border-white/20"
                style={{ backgroundColor: t.swatch }}
              >
                {selected && <Check className="w-3 h-3 text-white" strokeWidth={3} />}
              </span>
              {t.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
