'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { User, Award, BookOpen, CalendarRange, Rocket, LogOut, CalendarDays, Bug } from 'lucide-react';
import { openReportIssue } from '@/components/ReportIssueModal';
import { getCachedUserEntry, getCachedAuthProfile } from '@/utils/profileStorage';
import { clearLocalSession } from '@/utils/session';
import { FEATURE_FLAGS } from '@/utils/featureFlags';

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
].filter((item) => item.id !== 'exams' || FEATURE_FLAGS.exams);

export default function DesktopSidebar({ profileData: propProfileData, calendarData, netId: propNetId, activePage }: DesktopSidebarProps) {
  const router = useRouter();
  const [photoUrl, setPhotoUrl] = useState<string>('');
  const [profileData, setProfileData] = useState<any>(propProfileData || null);
  const [netId, setNetId] = useState<string>(propNetId || '');

  useEffect(() => {
    const t = localStorage.getItem('unfugly_token') || '';
    setPhotoUrl(`${API_URL}/api/v2/user/photo?token=${t}`);

    const loadLocalProfile = () => {
      const entry = getCachedUserEntry();
      if (entry) {
        setNetId(entry.netId);
        if (entry.data?.profileData) {
          setProfileData(entry.data.profileData);
          return;
        }
      }

      const authProfile = getCachedAuthProfile();
      if (authProfile) {
        if (authProfile.userNetId) setNetId(authProfile.userNetId);
        setProfileData(authProfile);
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
      clearLocalSession();
      router.push('/login');
    } catch {
      clearLocalSession();
      router.push('/login');
    }
  };

  const regNo = profileData?.registrationNo || profileData?.registration_no;
  const program = profileData?.programmeBranch || profileData?.programme_branch;
  const section = profileData?.section;
  const semester = profileData?.semester;
  const cleanSemester = semester ? String(semester).replace(/semester/i, '').trim() : '—';

  return (
    <aside className="hidden lg:flex w-[260px] xl:w-[280px] bg-[#2a2a2a] m-4 mr-2 rounded-2xl p-6 flex-col flex-shrink-0 h-[calc(100vh-32px)] lg:sticky lg:top-4 overflow-y-auto custom-scrollbar select-none z-30">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-white text-2xl font-bold tracking-tight">Profile</h2>
        {activePage && activePage !== 'dashboard' && (
          <button
            onClick={() => router.push('/dashboard')}
            className="text-xs text-brand-light hover:text-white transition-colors px-2.5 py-1 rounded-lg bg-[#333] border border-[#444] cursor-pointer"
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
            <div><span className="font-bold text-white">Section:</span> {section || '—'}</div>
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
            className="w-[90px] h-[90px] rounded-full border-4 border-brand object-cover object-top shadow-lg"
          />
        ) : null}
        <div className={`${photoUrl ? 'hidden' : 'flex'} w-[90px] h-[90px] rounded-full border-4 border-brand bg-gradient-to-br from-brand/30 to-brand/10 items-center justify-center text-3xl font-bold text-brand shadow-lg tracking-wide select-none`}>
          {profileData?.name ? profileData.name.split(' ').map((n: string) => n[0]).slice(0, 2).join('').toUpperCase() : (netId ? netId.slice(0, 2).toUpperCase() : 'U')}
        </div>
      </div>

      {/* Extension & WhatsApp Community Links */}
      <div className="flex gap-2 mb-4">
        <a
          href="https://extension.unfugly.app"
          target="_blank"
          rel="noopener noreferrer"
          title="Chrome Extension"
          className="flex-1 flex items-center justify-center gap-1.5 py-2 px-2 bg-brand/10 hover:bg-brand/20 text-brand-light rounded-xl transition-colors border border-brand/25 text-[11px] font-semibold"
        >
          <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <circle cx="12" cy="12" r="4"></circle>
            <line x1="12" y1="2" x2="12" y2="8"></line>
            <line x1="12" y1="16" x2="12" y2="22"></line>
          </svg>
          <span>Extension</span>
        </a>
        <a
          href="https://chat.whatsapp.com/GlmnZ3g0Zb8IXFTa3tOImT"
          target="_blank"
          rel="noopener noreferrer"
          title="WhatsApp Community"
          className="flex-1 flex items-center justify-center gap-1.5 py-2 px-2 bg-[#25D366]/10 hover:bg-[#25D366]/20 text-[#25D366] rounded-xl transition-colors border border-[#25D366]/25 text-[11px] font-semibold"
        >
          <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="currentColor">
            <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946C.06 5.348 5.397.01 12.008.01c3.202.001 6.212 1.246 8.477 3.514 2.266 2.268 3.507 5.28 3.505 8.484-.004 6.657-5.34 11.997-11.953 11.997-2.005-.001-3.973-.502-5.724-1.455L0 24zm6.59-4.846c1.6.95 3.188 1.449 4.825 1.451 5.436 0 9.86-4.37 9.864-9.799.002-2.63-1.023-5.101-2.885-6.963C16.588 2.019 14.12 1.01 11.52 1.01c-5.448 0-9.873 4.37-9.878 9.802-.002 1.743.46 3.447 1.34 4.954l-.99 3.614 3.655-.958zm12.335-5.464c-.302-.15-1.786-.882-2.07-.987-.282-.104-.489-.156-.694.15-.205.307-.795.987-.975 1.191-.18.205-.359.23-.66.08-1.597-.799-2.617-1.436-3.666-3.235-.278-.475.278-.44.795-1.474.086-.174.043-.326-.021-.475-.065-.15-.544-1.309-.745-1.792-.195-.47-.393-.406-.54-.413-.14-.007-.301-.008-.461-.008-.161 0-.422.06-.643.302-.221.241-.844.824-.844 2.01 0 1.185.864 2.33 1.025 2.502.161.171 1.7 2.593 4.12 3.633.576.248 1.025.395 1.376.507.579.183 1.106.157 1.522.095.464-.069 1.487-.607 1.695-1.191.208-.585.208-1.087.146-1.191-.063-.105-.23-.156-.53-.307z"/>
          </svg>
          <span>Community</span>
        </a>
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
                    ? 'bg-brand text-white shadow-md'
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

        <button
          onClick={openReportIssue}
          className="mt-2.5 w-full text-center py-2 px-3 text-xs font-semibold text-gray-300 hover:bg-white/5 hover:text-white rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer border border-white/10"
        >
          <Bug className="w-3.5 h-3.5 text-brand-light" />
          <span>Report an issue</span>
        </button>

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
