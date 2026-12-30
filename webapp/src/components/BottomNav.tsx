'use client';

import { useRouter, usePathname } from 'next/navigation';
import { CalendarDays, CheckSquare, BarChart2, CalendarRange, Rocket, User, Award, BookOpen, LogOut, ChevronRight, Sparkles, Bug } from 'lucide-react';
import { openReportIssue } from '@/components/ReportIssueModal';
import { useEffect, useState } from 'react';
import { UnfuglyLog } from '../utils/logger';
import { getCachedUserEntry, getCachedAuthProfile } from '../utils/profileStorage';
import { clearLocalSession } from '@/utils/session';
import { FEATURE_FLAGS } from '@/utils/featureFlags';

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
      clearLocalSession();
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
                  ? 'bg-brand text-white px-3.5 py-1 shadow-[0_2px_12px_color-mix(in_srgb,var(--ac)_50%,transparent)]'
                  : 'text-gray-500 px-2 py-1'
              }`}>
                <Icon size={isActive ? 18 : 20} strokeWidth={isActive ? 2.5 : 1.8} />
              </span>
              <span className={`text-[9px] font-bold uppercase tracking-wider transition-colors duration-200 ${
                isActive ? 'text-brand' : 'text-gray-600'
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
            className="h-14 w-14 outline-none transition-transform duration-200 overflow-hidden flex items-center justify-center bg-brand rounded-full hover:scale-[0.98] active:scale-[0.95] border-2 border-brand"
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
                     <span className="text-brand-light font-semibold bg-brand/15 px-1.5 py-0.5 rounded text-[10px]">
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

               {FEATURE_FLAGS.exams && (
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
               )}

               {FEATURE_FLAGS.mobileTutorial && (
                 <button
                   onClick={() => {
                     setIsMenuOpen(false);
                     window.dispatchEvent(new CustomEvent('unfuglyOpenTutorial'));
                   }}
                   className="w-full text-left px-3 py-2.5 text-xs font-semibold text-gray-200 hover:bg-white/10 hover:text-white rounded-xl transition-all flex items-center justify-between cursor-pointer active:scale-[0.98]"
                 >
                   <span className="flex items-center gap-3">
                     <Sparkles className="w-4 h-4 text-brand-light" strokeWidth={1.8} />
                     <span>App Tutorial</span>
                   </span>
                   <ChevronRight className="w-3.5 h-3.5 text-gray-500" />
                 </button>
               )}

               <button
                 onClick={() => { setIsMenuOpen(false); openReportIssue(); }}
                 className="w-full text-left px-3 py-2.5 text-xs font-semibold text-gray-200 hover:bg-white/10 hover:text-white rounded-xl transition-all flex items-center justify-between cursor-pointer active:scale-[0.98]"
               >
                 <span className="flex items-center gap-3">
                   <Bug className="w-4 h-4 text-gray-400" strokeWidth={1.8} />
                   <span>Report an issue</span>
                 </span>
                 <ChevronRight className="w-3.5 h-3.5 text-gray-500" />
               </button>

               <div className="flex gap-2 px-1 pt-1">
                 <a
                   href="https://extension.unfugly.app"
                   target="_blank"
                   rel="noopener noreferrer"
                   title="Chrome Extension"
                   className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-brand/10 hover:bg-brand/20 text-brand-light rounded-xl transition-colors border border-brand/20 text-[11px] font-semibold"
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
                   className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-[#25D366]/10 hover:bg-[#25D366]/20 text-[#25D366] rounded-xl transition-colors border border-[#25D366]/20 text-[11px] font-semibold"
                 >
                   <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="currentColor">
                     <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946C.06 5.348 5.397.01 12.008.01c3.202.001 6.212 1.246 8.477 3.514 2.266 2.268 3.507 5.28 3.505 8.484-.004 6.657-5.34 11.997-11.953 11.997-2.005-.001-3.973-.502-5.724-1.455L0 24zm6.59-4.846c1.6.95 3.188 1.449 4.825 1.451 5.436 0 9.86-4.37 9.864-9.799.002-2.63-1.023-5.101-2.885-6.963C16.588 2.019 14.12 1.01 11.52 1.01c-5.448 0-9.873 4.37-9.878 9.802-.002 1.743.46 3.447 1.34 4.954l-.99 3.614 3.655-.958zm12.335-5.464c-.302-.15-1.786-.882-2.07-.987-.282-.104-.489-.156-.694.15-.205.307-.795.987-.975 1.191-.18.205-.359.23-.66.08-1.597-.799-2.617-1.436-3.666-3.235-.278-.475.278-.44.795-1.474.086-.174.043-.326-.021-.475-.065-.15-.544-1.309-.745-1.792-.195-.47-.393-.406-.54-.413-.14-.007-.301-.008-.461-.008-.161 0-.422.06-.643.302-.221.241-.844.824-.844 2.01 0 1.185.864 2.33 1.025 2.502.161.171 1.7 2.593 4.12 3.633.576.248 1.025.395 1.376.507.579.183 1.106.157 1.522.095.464-.069 1.487-.607 1.695-1.191.208-.585.208-1.087.146-1.191-.063-.105-.23-.156-.53-.307z"/>
                   </svg>
                   <span>Community</span>
                 </a>
               </div>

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
