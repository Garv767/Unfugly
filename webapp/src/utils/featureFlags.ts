/**
 * Centralized feature flags for the Unfugly Webapp.
 * All gated modules default to `false` (OFF) per docs/ARCHITECTURE.md Section 13.3.
 * Set the corresponding NEXT_PUBLIC_FLAG_* env var to 'true' to re-enable without code changes.
 */
export const FEATURE_FLAGS = {
  exams: process.env.NEXT_PUBLIC_FLAG_EXAMS === 'true',
  odmlPredictor: process.env.NEXT_PUBLIC_FLAG_ODML_PREDICTOR === 'true',
  calendarAdvanced: process.env.NEXT_PUBLIC_FLAG_CALENDAR_ADVANCED === 'true',
  mobileTutorial: process.env.NEXT_PUBLIC_FLAG_MOBILE_TUTORIAL === 'true',
  staffFinderWebapp: process.env.NEXT_PUBLIC_FLAG_STAFF_FINDER_WEBAPP === 'true',
} as const;

export type FeatureFlagKey = keyof typeof FEATURE_FLAGS;
