'use client';

import { usePathname } from 'next/navigation';
import DesktopSidebar from '@/components/DesktopSidebar';
import BottomNav from '@/components/BottomNav';
import MobileTutorial from '@/components/MobileTutorial';
import ReportIssueModal from '@/components/ReportIssueModal';

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLoginPage = pathname === '/login';

  if (isLoginPage) {
    return <>{children}</>;
  }

  const activePage = pathname.replace(/^\//, '') || 'dashboard';

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#121212] flex text-gray-200 font-sans">
      <DesktopSidebar activePage={activePage} />
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto custom-scrollbar relative">
        {children}
      </div>
      <BottomNav />
      <MobileTutorial />
      <ReportIssueModal />
    </div>
  );
}
