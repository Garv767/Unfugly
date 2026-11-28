'use client';

import { usePathname } from 'next/navigation';
import DesktopSidebar from '@/components/DesktopSidebar';
import BottomNav from '@/components/BottomNav';

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLoginPage = pathname === '/login';

  if (isLoginPage) {
    return <>{children}</>;
  }

  const activePage = pathname.replace(/^\//, '') || 'dashboard';

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-[#121212] flex overflow-x-hidden text-gray-200 font-sans">
      <DesktopSidebar activePage={activePage} />
      <div className="flex-1 flex flex-col min-w-0 lg:h-screen lg:overflow-y-auto custom-scrollbar">
        {children}
      </div>
      <BottomNav />
    </div>
  );
}
