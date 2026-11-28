'use client';

import { useRouter } from 'next/navigation';
import { User, Award, BookOpen, CalendarRange, Rocket, LogOut, CalendarDays } from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface DesktopSidebarProps {
  profileData?: any;
  calendarData?: any;
  netId?: string;
  activePage?: string;
}

export default function DesktopSidebar({ profileData, calendarData, netId, activePage }: DesktopSidebarProps) {
  const router = useRouter();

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
    <aside className="hidden lg:flex w-[260px] xl:w-[280px] bg-[#2a2a2a] m-4 mr-2 rounded-2xl p-6 flex-col flex-shrink-0 h-[calc(100vh-32px)] overflow-y-auto custom-scrollbar select-none">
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
      <div className="flex justify-center mt-6 mb-2">
        <img
          src={`${API_URL}/api/v2/user/photo?token=${typeof window !== 'undefined' ? localStorage.getItem('unfugly_token') || '' : ''}`}
          alt="Profile"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
            (e.currentTarget.nextElementSibling as HTMLElement)?.classList.remove('hidden');
          }}
          className="w-[90px] h-[90px] rounded-full border-4 border-[#1E88E5] object-cover object-top shadow-lg"
        />
        <div className="hidden w-[90px] h-[90px] rounded-full border-4 border-[#1E88E5] bg-gradient-to-br from-[#1E88E5]/30 to-[#1E88E5]/10 flex items-center justify-center text-3xl font-bold text-[#1E88E5] shadow-lg tracking-wide select-none">
          {profileData?.name ? profileData.name.split(' ').map((n: string) => n[0]).slice(0, 2).join('').toUpperCase() : (netId ? netId.slice(0, 2).toUpperCase() : 'U')}
        </div>
      </div>

      {/* Vertical Navigation Links Directly Under Profile Picture */}
      <nav className="mt-4 flex-1 flex flex-col gap-1.5">
        <button
          onClick={() => router.push('/dashboard')}
          className={`w-full text-left px-3.5 py-2 text-sm font-medium rounded-xl transition-all flex items-center gap-3 cursor-pointer ${
            activePage === 'dashboard'
              ? 'bg-[#1E88E5] text-white shadow-md'
              : 'text-gray-300 hover:bg-[#333] hover:text-white'
          }`}
        >
          <CalendarDays className={`w-4 h-4 ${activePage === 'dashboard' ? 'text-white' : 'text-emerald-400'}`} />
          <span>Dashboard</span>
        </button>

        <button
          onClick={() => router.push('/profile')}
          className={`w-full text-left px-3.5 py-2 text-sm font-medium rounded-xl transition-all flex items-center gap-3 cursor-pointer ${
            activePage === 'profile'
              ? 'bg-[#1E88E5] text-white shadow-md'
              : 'text-gray-300 hover:bg-[#333] hover:text-white'
          }`}
        >
          <User className={`w-4 h-4 ${activePage === 'profile' ? 'text-white' : 'text-[#64B5F6]'}`} />
          <span>Profile</span>
        </button>

        <button
          onClick={() => router.push('/gpa')}
          className={`w-full text-left px-3.5 py-2 text-sm font-medium rounded-xl transition-all flex items-center gap-3 cursor-pointer ${
            activePage === 'gpa'
              ? 'bg-[#1E88E5] text-white shadow-md'
              : 'text-gray-300 hover:bg-[#333] hover:text-white'
          }`}
        >
          <Award className={`w-4 h-4 ${activePage === 'gpa' ? 'text-white' : 'text-amber-400'}`} />
          <span>SGPA & CGPA</span>
        </button>

        <button
          onClick={() => router.push('/exams')}
          className={`w-full text-left px-3.5 py-2 text-sm font-medium rounded-xl transition-all flex items-center gap-3 cursor-pointer ${
            activePage === 'exams'
              ? 'bg-[#1E88E5] text-white shadow-md'
              : 'text-gray-300 hover:bg-[#333] hover:text-white'
          }`}
        >
          <BookOpen className={`w-4 h-4 ${activePage === 'exams' ? 'text-white' : 'text-purple-400'}`} />
          <span>Exam Timetable</span>
        </button>

        <button
          onClick={() => router.push('/calendar')}
          className={`w-full text-left px-3.5 py-2 text-sm font-medium rounded-xl transition-all flex items-center gap-3 cursor-pointer ${
            activePage === 'calendar'
              ? 'bg-[#1E88E5] text-white shadow-md'
              : 'text-gray-300 hover:bg-[#333] hover:text-white'
          }`}
        >
          <CalendarRange className={`w-4 h-4 ${activePage === 'calendar' ? 'text-white' : 'text-[#81C784]'}`} />
          <span>Academic Calendar</span>
        </button>

        <button
          onClick={() => router.push('/feedback')}
          className={`w-full text-left px-3.5 py-2 text-sm font-medium rounded-xl transition-all flex items-center gap-3 cursor-pointer ${
            activePage === 'feedback'
              ? 'bg-[#1E88E5] text-white shadow-md'
              : 'text-gray-300 hover:bg-[#333] hover:text-white'
          }`}
        >
          <Rocket className={`w-4 h-4 ${activePage === 'feedback' ? 'text-white' : 'text-rose-400'}`} />
          <span>Feedback</span>
        </button>

        <div className="mt-auto pt-3 border-t border-[#3a3a3a]">
          <button
            onClick={handleLogout}
            className="w-full text-left px-3.5 py-2 text-sm font-medium text-red-400 hover:bg-red-500/10 hover:text-red-300 rounded-xl transition-all flex items-center gap-3 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Logout</span>
          </button>
        </div>
      </nav>
    </aside>
  );
}
