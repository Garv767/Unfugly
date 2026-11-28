'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { User, Award, BookOpen, CalendarRange, Rocket, LogOut, CalendarDays } from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface DesktopSidebarProps {
  profileData?: any;
  calendarData?: any;
  netId?: string;
  activePage?: string;
}

const navItems = [
  { id: 'dashboard', label: 'Dashboard', icon: CalendarDays, route: '/dashboard' },
  { id: 'profile',   label: 'Profile',   icon: User,         route: '/profile' },
  { id: 'gpa',       label: 'GPA',       icon: Award,        route: '/gpa' },
  { id: 'exams',     label: 'Exams',     icon: BookOpen,     route: '/exams' },
  { id: 'calendar',  label: 'Calendar',  icon: CalendarRange,route: '/calendar' },
  { id: 'feedback',  label: 'Feedback',  icon: Rocket,       route: '/feedback' },
];

export default function DesktopSidebar({ profileData: propProfileData, calendarData, netId: propNetId, activePage }: DesktopSidebarProps) {
  const router = useRouter();
  const [photoUrl, setPhotoUrl] = useState<string>('');
  const [profileData, setProfileData] = useState<any>(propProfileData || null);
  const [netId, setNetId] = useState<string>(propNetId || '');

  useEffect(() => {
    const t = localStorage.getItem('unfugly_token') || '';
    setPhotoUrl(`${API_URL}/api/v2/user/photo?token=${t}`);

    const loadLocalProfile = () => {
      const netIdKey = Object.keys(localStorage).find(key => key.startsWith('unfuglyData_') && key !== 'unfuglyData_calendar');
      if (netIdKey) {
        const cleanNetId = netIdKey.replace('unfuglyData_', '');
        setNetId(cleanNetId);
        const cachedStr = localStorage.getItem(netIdKey);
        if (cachedStr) {
          try {
            const parsed = JSON.parse(cachedStr);
            if (parsed?.profileData) {
              setProfileData(parsed.profileData);
            }
          } catch {}
        }
      }
    };

    if (!propProfileData) {
      loadLocalProfile();
    } else {
      setProfileData(propProfileData);
    }

    const handleUpdate = () => loadLocalProfile();
    window.addEventListener('unfuglyProfileUpdated', handleUpdate);
    return () => window.removeEventListener('unfuglyProfileUpdated', handleUpdate);
  }, [propProfileData]);

  const getDayOrderForDate = (date: Date, cal: any) => {
    if (!cal) return null;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const year = String(date.getFullYear()).slice(2);
    const monthKey = `${months[date.getMonth()]} '${year}`;
    const dayKey = String(date.getDate());
    const dayData = cal[monthKey]?.[dayKey];
    if (!dayData || dayData.dayOrder === '-') return null;
    return dayData.dayOrder;
  };

  const effectiveCalendar = calendarData || (() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('unfuglyData_calendar');
        return stored ? JSON.parse(stored) : null;
      } catch {}
    }
    return null;
  })();

  const today = new Date();
  const rawDayOrder = getDayOrderForDate(today, effectiveCalendar) || profileData?.dayOrder;
  const isWeekend = !rawDayOrder || rawDayOrder === '-' || rawDayOrder === 'N/A' || rawDayOrder === 'NA' || String(rawDayOrder).toLowerCase() === 'weekend';
  const cleanDayNum = isWeekend ? 'Weekend' : String(rawDayOrder).replace(/day/i, '').trim();

  const handleLogout = async () => {
    try {
      await fetch(`${API_URL}/api/v2/auth/logout`, { method: 'POST', credentials: 'include' });
      localStorage.clear();
      router.push('/login');
    } catch {
      localStorage.clear();
      router.push('/login');
    }
  };

  const regNo = profileData?.registrationNo || profileData?.registration_no;
  const program = profileData?.programmeBranch || profileData?.programme_branch;
  const section = profileData?.section;
  const semester = profileData?.semester;
  const cleanSemester = semester ? String(semester).replace(/semester/i, '').trim() : '5';

  return (
    <aside className="hidden lg:flex w-[260px] xl:w-[280px] bg-[#2a2a2a] m-4 mr-2 rounded-2xl p-6 flex-col flex-shrink-0 h-[calc(100vh-32px)] lg:sticky lg:top-4 overflow-y-auto custom-scrollbar select-none z-30">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-white text-2xl font-bold tracking-tight">Profile</h2>
        {activePage && activePage !== 'dashboard' && (
          <button
            onClick={() => router.push('/dashboard')}
            className="text-xs text-[#64B5F6] hover:text-white transition-colors px-2.5 py-1 rounded-lg bg-[#333] border border-[#444] cursor-pointer"
          >
            Dashboard
          </button>
        )}
      </div>

      <div className="space-y-3.5 text-[14px] text-gray-300 font-medium">
        {profileData ? (
          <>
            <div><span className="font-bold text-white">Name:</span> {profileData.name}</div>
            {regNo && <div><span className="font-bold text-white">Reg No:</span> {regNo}</div>}
            {program && <div><span className="font-bold text-white">Program:</span> {program}</div>}
            <div><span className="font-bold text-white">Section:</span> {section || 'L1'}</div>
            <div><span className="font-bold text-white">Semester:</span> {cleanSemester}</div>
            <div>
              <span className="font-bold text-white">Day Order:</span>{' '}
              <span className={isWeekend ? 'text-gray-400' : 'text-emerald-400 font-bold'}>
                {cleanDayNum}
              </span>
            </div>
          </>
        ) : (
          <div className="text-gray-400 font-medium animate-pulse">
            Loading student profile...
          </div>
        )}
      </div>

      {/* Student Avatar */}
      <div className="flex justify-center mt-6 mb-4">
        {photoUrl ? (
          <img
            src={photoUrl}
            alt="Profile"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
              (e.currentTarget.nextElementSibling as HTMLElement)?.classList.remove('hidden');
            }}
            className="w-[90px] h-[90px] rounded-full border-4 border-[#1E88E5] object-cover object-top shadow-lg"
          />
        ) : null}
        <div className={`${photoUrl ? 'hidden' : 'flex'} w-[90px] h-[90px] rounded-full border-4 border-[#1E88E5] bg-gradient-to-br from-[#1E88E5]/30 to-[#1E88E5]/10 items-center justify-center text-3xl font-bold text-[#1E88E5] shadow-lg tracking-wide select-none`}>
          {profileData?.name ? profileData.name.split(' ').map((n: string) => n[0]).slice(0, 2).join('').toUpperCase() : (netId ? netId.slice(0, 2).toUpperCase() : 'U')}
        </div>
      </div>

      {/* Spacer to anchor options to bottom */}
      <div className="flex-1" />

      {/* Navigation Options anchored to bottom */}
      <div className="mt-auto pt-3 border-t border-[#3a3a3a]">
        <div className="grid grid-cols-3 gap-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => router.push(item.route)}
                title={item.label}
                className={`group flex flex-col items-center justify-center py-2 px-1 rounded-xl transition-all duration-200 cursor-pointer ${
                  isActive
                    ? 'bg-[#1E88E5] text-white shadow-md'
                    : 'bg-[#242424] hover:bg-[#333] text-gray-400 hover:text-white border border-[#333]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 mb-1 transition-colors ${
                    isActive ? 'text-white' : 'text-gray-400 group-hover:text-white'
                  }`}
                  strokeWidth={isActive ? 2.5 : 1.8}
                />
                <span
                  className={`text-[10px] font-semibold tracking-wide truncate max-w-full ${
                    isActive ? 'text-white' : 'text-gray-400 group-hover:text-gray-200'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Dedicated Red Logout Button */}
        <div className="mt-2.5">
          <button
            onClick={handleLogout}
            className="w-full text-center py-2 px-3 text-xs font-semibold text-red-400 hover:bg-red-500/10 hover:text-red-300 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer border border-red-500/20"
          >
            <LogOut className="w-3.5 h-3.5 text-red-400" />
            <span>Logout</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
