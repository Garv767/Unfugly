/**
 * Clearing the browser's copy of a signed-in session.
 *
 * Logout used to call `localStorage.clear()`, which also threw away things that
 * belong to the device rather than the session (accent theme, install-banner
 * choice) and any OD/ML entries that had not reached the server yet.
 */

import { ODML_KEY_PREFIX, ODML_META_PREFIX } from './odml';

/** Device preferences that are not tied to an account. */
const DEVICE_KEYS = ['unfugly_theme', 'unfugly_pwa_dismissed_at'];

function isPendingMeta(raw: string | null): boolean {
  try {
    return JSON.parse(raw || 'null')?.pending === true;
  } catch {
    return false;
  }
}

/**
 * Removes everything the session stored in this browser, except device
 * preferences and OD/ML lists that are still waiting to sync (those are keyed
 * by net id and are pushed the next time that student signs in here).
 */
export function clearLocalSession(): void {
  if (typeof window === 'undefined') return;

  const keep = new Map<string, string>();
  try {
    for (const key of DEVICE_KEYS) {
      const value = localStorage.getItem(key);
      if (value !== null) keep.set(key, value);
    }
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(ODML_META_PREFIX)) continue;
      const meta = localStorage.getItem(key);
      if (!isPendingMeta(meta)) continue;
      const listKey = ODML_KEY_PREFIX + key.slice(ODML_META_PREFIX.length);
      const list = localStorage.getItem(listKey);
      if (meta !== null && list !== null) {
        keep.set(key, meta);
        keep.set(listKey, list);
      }
    }
  } catch {
    /* storage unavailable: nothing to preserve */
  }

  try {
    localStorage.clear();
    keep.forEach((value, key) => localStorage.setItem(key, value));
  } catch {
    /* ignore */
  }
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
}
