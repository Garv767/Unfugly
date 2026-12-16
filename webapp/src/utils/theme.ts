/**
 * Accent theme (dark background stays, only the accent color changes).
 * Colors live in globals.css under html[data-theme='...']; the swatches below are for the picker only.
 */
export type ThemeId = 'blue' | 'purple' | 'emerald' | 'amber';

export const THEME_STORAGE_KEY = 'unfugly_theme';
export const THEME_CHANGE_EVENT = 'unfuglyThemeChanged';
export const DEFAULT_THEME: ThemeId = 'blue';

export const THEMES: { id: ThemeId; label: string; swatch: string }[] = [
  { id: 'blue', label: 'Blue', swatch: '#1e88e5' },
  { id: 'purple', label: 'Purple', swatch: '#7c3aed' },
  { id: 'emerald', label: 'Emerald', swatch: '#059669' },
  { id: 'amber', label: 'Amber', swatch: '#d97706' },
];

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((t) => t.id === value);
}

export function getStoredTheme(): ThemeId {
  if (typeof window === 'undefined') return DEFAULT_THEME;
  try {
    const v = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeId(v) ? v : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function applyTheme(theme: ThemeId): void {
  if (typeof document === 'undefined') return;
  if (theme === DEFAULT_THEME) document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', theme);
}

/** Persists on this device and applies immediately. */
export function setTheme(theme: ThemeId): void {
  try {
    if (theme === DEFAULT_THEME) localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* storage unavailable: still apply for this session */
  }
  applyTheme(theme);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: theme }));
}

/**
 * Inline script for <head>: applies the saved theme before first paint so there is no flash
 * of the default color. Keep the allow-list in sync with THEMES.
 */
export const THEME_INIT_SCRIPT =
  "try{var t=localStorage.getItem('" +
  THEME_STORAGE_KEY +
  "');if(t==='purple'||t==='emerald'||t==='amber')document.documentElement.setAttribute('data-theme',t)}catch(e){}";
