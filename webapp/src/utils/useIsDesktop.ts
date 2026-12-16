'use client';

import { useEffect, useState } from 'react';

/** Matches Tailwind's `lg` breakpoint, where the app switches from bottom nav to sidebar. */
const DESKTOP_QUERY = '(min-width: 1024px)';

/**
 * true = desktop layout, false = mobile layout, null = not known yet (server render and
 * first client render), so callers can show a neutral placeholder and avoid hydration mismatches.
 */
export function useIsDesktop(): boolean | null {
  const [isDesktop, setIsDesktop] = useState<boolean | null>(null);

  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY);
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  return isDesktop;
}
