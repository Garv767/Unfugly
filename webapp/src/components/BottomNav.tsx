'use client';

import { useRouter, usePathname } from 'next/navigation';
import { CalendarDays, CheckSquare, BarChart2, CalendarRange, Rocket, User, Award, BookOpen, LogOut, ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { UnfuglyLog } from '../utils/logger';
import { getCachedUserEntry, getCachedAuthProfile } from '../utils/profileStorage';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface BottomNavProps {
  activeTab?: string;
  onTabChange?: (tab: string) => void;
  calendarData?: any;
}

const tabs = [
  { id: 'Timetable',  icon: CalendarDays,  route: null },
  { id: 'Attendance', icon: CheckSquare,   route: null },
  { id: 'Marks',      icon: BarChart2,     route: null },
  { id: 'Calendar',   icon: CalendarRange, route: '/calendar' },
  { id: 'Feedback',   icon: Rocket,        route: '/feedback' },
];

export default function BottomNav({ activeTab, onTabChange, calendarData }: BottomNavProps) {
  const router = useRouter();
  const [profileData, setProfileData] = useState<any>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string>('');

  useEffect(() => {
    const t = localStorage.getItem('unfugly_token') || '';
    setPhotoUrl(`${API_URL}/api/v2/user/photo?token=${t}`);

    const loadProfile = () => {
      const entry = getCachedUserEntry();
      if (entry?.data?.profileData) {
        setProfileData(entry.data.profileData);
        return;
      }
      const authProfile = getCachedAuthProfile();
      if (authProfile) {
        setProfileData(authProfile);
      }
    };

    loadProfile();
    window.addEventListener('unfuglyProfileUpdated', loadProfile);
    return () => window.removeEventListener('unfuglyProfileUpdated', loadProfile);
  }, []);

  const [activeNavTab, setActiveNavTab] = useState<string>('Timetable');

  useEffect(() => {
    const saved = localStorage.getItem('dashboardActiveTab') || localStorage.getItem('dashboard_active_tab');
    if (saved) setActiveNavTab(saved);

    const handleActiveTab = (e: any) => {
      if (e.detail) setActiveNavTab(e.detail);
    };
    window.addEventListener('unfuglyActiveTab', handleActiveTab);
    return () => window.removeEventListener('unfuglyActiveTab', handleActiveTab);
  }, []);

  const getDayOrderForDate = (date: Date, calData: any) => {
      if (!calData) return null;
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const year = String(date.getFullYear()).slice(2);
      const monthKey = `${months[date.getMonth()]} '${year}`;
      const dayKey = String(date.getDate());
      const dayData = calData[monthKey]?.[dayKey];
      if (!dayData || dayData.dayOrder === '-') return null;
      return dayData.dayOrder;
  };

  const handleLogout = async () => {
    try {
      await fetch(`${API_URL}/api/v2/auth/logout`, { method: 'POST', credentials: 'include' });
      localStorage.clear();
      router.push('/login');
    } catch (err: any) {
      UnfuglyLog.error('SYS_02', `Failed to log out: ${err.message}`);
    }
  };
  const pathname = usePathname();

  // Determine active tab from route if not passed explicitly
  const isDedicatedPage = pathname === '/profile' || pathname === '/gpa' || pathname === '/exams';
  const resolvedActive = activeTab ||
    (pathname === '/calendar' ? 'Calendar' :
     pathname === '/feedback' ? 'Feedback' : 
     (isDedicatedPage ? null : activeNavTab));

  const handleClick = (tab: typeof tabs[0]) => {
    setIsMenuOpen(false);
    if (tab.route) {
      router.push(tab.route);
    } else {
      setActiveNavTab(tab.id);
      localStorage.setItem('dashboardActiveTab', tab.id);
      window.dispatchEvent(new CustomEvent('unfuglyTabChange', { detail: tab.id }));
      if (onTabChange) {
        onTabChange(tab.id);
      } else if (pathname !== '/dashboard') {
        router.push(`/dashboard?tab=${tab.id}`);
      } else {
        window.history.replaceState(null, '', `/dashboard?tab=${tab.id}`);
      }
    }
  };

  return (
    <nav className="lg:hidden fixed bottom-6 left-1/2 -translate-x-1/2 w-[95%] max-w-sm z-[60]">
      <div className="flex items-center justify-between bg-[#1c1c1e]/80 backdrop-blur-xl rounded-full border border-white/10 shadow-[0_10px_40px_rgba(0,0,0,0.6)] pl-2 pr-0 py-0 h-14">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = resolvedActive === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => handleClick(tab)}
              className="flex flex-col items-center justify-center flex-1 gap-1 py-0.5 transition-all duration-200"
            >
              <span className={`flex items-center justify-center rounded-full transition-all duration-200 ${
                isActive
                  ? 'bg-[#1E88E5] text-white px-3.5 py-1 shadow-[0_2px_12px_rgba(30,136,229,0.5)]'
                  : 'text-gray-500 px-2 py-1'
              }`}>
                <Icon size={isActive ? 18 : 20} strokeWidth={isActive ? 2.5 : 1.8} />
              </span>
              <span className={`text-[9px] font-bold uppercase tracking-wider transition-colors duration-200 ${
                isActive ? 'text-[#1E88E5]' : 'text-gray-600'
              }`}>
                {tab.id}
              </span>
            </button>
          );
        })}

        {/* Avatar Profile */}
        <div className="relative h-full">
          <button 
            onClick={() => setIsMenuOpen(!isMenuOpen)} 
            className="h-14 w-14 outline-none transition-transform duration-200 overflow-hidden flex items-center justify-center bg-[#1E88E5] rounded-full hover:scale-[0.98] active:scale-[0.95] border-2 border-[#1E88E5]"
          >
            {photoUrl ? (
              <img 
                 src={photoUrl} 
                 alt="Profile" 
                 onError={(e) => { e.currentTarget.style.display = 'none'; (e.currentTarget.nextElementSibling as HTMLElement)?.classList.remove('hidden'); }} 
                 className="w-full h-full object-cover object-top" 
              />
            ) : null}
            <span className={`text-white font-bold text-[13px] tracking-wide ${photoUrl ? 'hidden' : 'block'}`}>
               {profileData?.name ? profileData.name.split(' ').map((n: string) => n[0]).slice(0, 2).join('').toUpperCase() : '?'}
            </span>
          </button>
          
          {isMenuOpen && (
            <div className="absolute right-0 bottom-20 bg-[#1c1c1e]/95 backdrop-blur-2xl border border-white/10 rounded-2xl shadow-2xl w-[250px] p-2.5 text-left z-50 flex flex-col gap-1 animate-in fade-in slide-in-from-bottom-2 duration-150">
               {/* User Info Header */}
               <div className="px-3 py-2 border-b border-white/10 mb-1">
                 <div className="text-white font-bold text-sm truncate">{profileData?.name || 'Student'}</div>
                 <div className="text-[11px] text-gray-400 font-mono flex items-center justify-between mt-0.5">
                   <span>{profileData?.registration_no || profileData?.registrationNo || 'SRMIST'}</span>
                   {profileData?.section && (
                     <span className="text-[#64B5F6] font-semibold bg-[#1E88E5]/15 px-1.5 py-0.5 rounded text-[10px]">
                       Sec {profileData.section}
                     </span>
                   )}
                 </div>
               </div>

               {/* Dedicated Section Links */}
               <button 
                 onClick={() => { setIsMenuOpen(false); router.push('/profile'); }} 
                 className="w-full text-left px-3 py-2.5 text-xs font-semibold text-gray-200 hover:bg-white/10 hover:text-white rounded-xl transition-all flex items-center justify-between cursor-pointer active:scale-[0.98]"
               >
                 <span className="flex items-center gap-3">
                   <User className="w-4 h-4 text-gray-400" strokeWidth={1.8} />
                   <span>Profile</span>
                 </span>
                 <ChevronRight className="w-3.5 h-3.5 text-gray-500" />
               </button>

               <button 
                 onClick={() => { setIsMenuOpen(false); router.push('/gpa'); }} 
                 className="w-full text-left px-3 py-2.5 text-xs font-semibold text-gray-200 hover:bg-white/10 hover:text-white rounded-xl transition-all flex items-center justify-between cursor-pointer active:scale-[0.98]"
               >
                 <span className="flex items-center gap-3">
                   <Award className="w-4 h-4 text-gray-400" strokeWidth={1.8} />
                   <span>SGPA & CGPA</span>
                 </span>
                 <ChevronRight className="w-3.5 h-3.5 text-gray-500" />
               </button>

               <button 
                 onClick={() => { setIsMenuOpen(false); router.push('/exams'); }} 
                 className="w-full text-left px-3 py-2.5 text-xs font-semibold text-gray-200 hover:bg-white/10 hover:text-white rounded-xl transition-all flex items-center justify-between cursor-pointer active:scale-[0.98]"
               >
                 <span className="flex items-center gap-3">
                   <BookOpen className="w-4 h-4 text-gray-400" strokeWidth={1.8} />
                   <span>Exam Timetable</span>
                 </span>
                 <ChevronRight className="w-3.5 h-3.5 text-gray-500" />
               </button>

               <div className="h-[1px] bg-white/10 my-1"></div>

               <button 
                 onClick={handleLogout} 
                 className="w-full text-left px-3 py-2.5 text-xs font-semibold text-red-400 hover:bg-red-500/15 rounded-xl transition-all flex items-center gap-3 cursor-pointer active:scale-[0.98]"
               >
                 <LogOut className="w-4 h-4 text-red-400" strokeWidth={1.8} />
                 <span>Logout</span>
               </button>
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}
