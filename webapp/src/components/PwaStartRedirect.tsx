'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/**
 * When an installed PWA cold-starts on `/`, redirect once per session
 * to the Timetable tab if the user is already authenticated.
 * Using sessionStorage prevents redirect loops when the user manually visits `/`.
 */
export default function PwaStartRedirect() {
  const router = useRouter();

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as { standalone?: boolean }).standalone === true;

    if (!isStandalone) return;
    if (sessionStorage.getItem('pwa_start_redirected')) return;

    const hasToken = !!localStorage.getItem('unfugly_token');
    if (!hasToken) return;

    sessionStorage.setItem('pwa_start_redirected', '1');
    localStorage.setItem('dashboardActiveTab', 'Timetable');
    router.replace('/dashboard?tab=Timetable');
  }, [router]);

  return null;
}
