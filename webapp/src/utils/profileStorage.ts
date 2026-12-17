export interface CachedUserEntry {
  key: string;
  netId: string;
  data: any;
}

/**
 * Finds the student's cached `unfuglyData_<netId>` entry in localStorage,
 * ignoring calendar cache keys (`unfuglyData_calendar`, `unfuglyData_calendar_meta`).
 */
export function getCachedUserEntry(): CachedUserEntry | null {
  if (typeof window === 'undefined') return null;

  const candidateKeys = Object.keys(localStorage).filter(
    (key) => key.startsWith('unfuglyData_') && !key.startsWith('unfuglyData_calendar')
  );

  for (const key of candidateKeys) {
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const netId = parsed.netId || key.replace('unfuglyData_', '');
        if (
          parsed.profileData ||
          parsed.attendanceData ||
          parsed.marksData ||
          parsed.timetableJSON ||
          netId
        ) {
          return { key, netId, data: parsed };
        }
      }
    } catch {
      // Ignore malformed cache entries
    }
  }

  return null;
}

/**
 * Reads cached `unfugly_auth_profile` as a fallback when full academic bundle
 * has not been cached yet.
 */
export function getCachedAuthProfile(): any | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem('unfugly_auth_profile');
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function notifyProfileUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('unfuglyProfileUpdated'));
  }
}

/** Fired on `window` whenever a tutorial status is saved. */
export const TUTORIAL_CHANGE_EVENT = 'unfuglyTutorialUpdated';

export type TutorialStatus = 'not_done' | 'completed' | 'skipped';
export type TutorialSurface = 'webapp' | 'extension_acad' | 'extension_sp';

export interface TutorialState {
  webapp: TutorialStatus;
  extension_acad: TutorialStatus;
  extension_sp: TutorialStatus;
}

const DEFAULT_TUTORIAL_STATE: TutorialState = {
  webapp: 'not_done',
  extension_acad: 'not_done',
  extension_sp: 'not_done',
};

export function getTutorialState(): TutorialState {
  if (typeof window === 'undefined') return { ...DEFAULT_TUTORIAL_STATE };
  const entry = getCachedUserEntry();
  const saved = entry?.data?.tutorial;
  return {
    webapp: saved?.webapp || 'not_done',
    extension_acad: saved?.extension_acad || 'not_done',
    extension_sp: saved?.extension_sp || 'not_done',
  };
}

export function setTutorialStatus(surface: TutorialSurface, status: TutorialStatus): void {
  if (typeof window === 'undefined') return;
  const entry = getCachedUserEntry();
  if (!entry?.key || !entry?.data) return;
  try {
    const current = getTutorialState();
    const updated = {
      ...entry.data,
      tutorial: {
        ...current,
        [surface]: status,
      },
    };
    localStorage.setItem(entry.key, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent(TUTORIAL_CHANGE_EVENT));
  } catch {
    // Ignore storage write errors
  }
}
