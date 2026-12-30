'use client';

import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import ReportIssueModal from '@/components/ReportIssueModal';
import { useIsDesktop } from '@/utils/useIsDesktop';
import { FEATURE_FLAGS } from '@/utils/featureFlags';

// Same footprint as the real sidebar, so the page does not shift when it loads.
function SidebarPlaceholder() {
  return (
    <div
      aria-hidden
      className="hidden lg:block w-[260px] xl:w-[280px] bg-[#2a2a2a] m-4 mr-2 rounded-2xl flex-shrink-0 h-[calc(100vh-32px)]"
    />
  );
}

// Viewport-specific chrome is code-split: a phone never downloads the desktop sidebar,
// and a desktop never downloads the bottom nav.
const DesktopSidebar = dynamic(() => import('@/components/DesktopSidebar'), {
  ssr: false,
  loading: SidebarPlaceholder,
});
const BottomNav = dynamic(() => import('@/components/BottomNav'), { ssr: false });
// Needed on both layouts (it listens for the "open tutorial" event) but never for first paint.
const MobileTutorial = dynamic(() => import('@/components/MobileTutorial'), { ssr: false });

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isDesktop = useIsDesktop();
  const isChromeHidden = pathname === '/login' || pathname === '/extension/changelog' || pathname === '/report';

  if (isChromeHidden) {
    return (
      <>
        {children}
        <ReportIssueModal />
      </>
    );
  }

  const activePage = pathname.replace(/^\//, '') || 'dashboard';

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#121212] flex text-gray-200 font-sans">
      {isDesktop === true ? <DesktopSidebar activePage={activePage} /> : <SidebarPlaceholder />}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto custom-scrollbar relative">
        {children}
      </div>
      {isDesktop === false && <BottomNav />}
      {FEATURE_FLAGS.mobileTutorial && isDesktop !== null && <MobileTutorial />}
      <ReportIssueModal />
    </div>
  );
}
