'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ChevronLeft, User, Award, BookOpen, Calendar, Layers, LogOut, ShieldCheck, KeyRound, Trash2 } from 'lucide-react';
import { authFetch } from '@/utils/apiClient';
import { getCachedUserEntry, getTutorialState, notifyProfileUpdated } from '@/utils/profileStorage';
import ThemePicker from '@/components/ThemePicker';
import { clearLocalSession } from '@/utils/session';
import { FEATURE_FLAGS } from '@/utils/featureFlags';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

export default function ProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [profileData, setProfileData] = useState<any>(null);
  const [calendarData, setCalendarData] = useState<any>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const stored = localStorage.getItem('unfuglyData_calendar');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });
  const [netId, setNetId] = useState<string>('');
  const [authProfile, setAuthProfile] = useState<any>(null);
  const [showPassModal, setShowPassModal] = useState(false);
  const [newPass, setNewPass] = useState('');
  const [passStatus, setPassStatus] = useState('');
  const [portalMsg, setPortalMsg] = useState('');

  useEffect(() => {
    // 1. Instant load from localStorage
    const entry = getCachedUserEntry();
    const cachedNetId = entry?.netId || '';
    if (entry) {
      if (entry.data?.profileData) setProfileData(entry.data.profileData);
      setNetId(entry.netId);
    }

    const cachedAuthStr = localStorage.getItem('unfugly_auth_profile');
    if (cachedAuthStr) {
      try {
        const parsedAuth = JSON.parse(cachedAuthStr);
        setAuthProfile(parsedAuth);
        if (!entry && parsedAuth?.userNetId) setNetId(parsedAuth.userNetId);
      } catch (e) {}
    }

    const cachedCal = localStorage.getItem('unfuglyData_calendar');
    if (cachedCal) {
      try {
        setCalendarData(JSON.parse(cachedCal));
      } catch (e) {}
    }

    // 2. Fetch fresh user data & auth status, and persist to localStorage
    authFetch(`${API_URL}/api/v2/user/data`)
      .then(res => res.ok ? res.json() : null)
      .then(d => {
        if (d && d.success && d.profileData) {
          setProfileData(d.profileData);
          const resolvedNetId = d.netId || cachedNetId;
          if (resolvedNetId) {
            setNetId(resolvedNetId);
            try {
              const targetKey = `unfuglyData_${resolvedNetId}`;
              const existingRaw = localStorage.getItem(targetKey);
              const existing = existingRaw ? JSON.parse(existingRaw) : {};
              const updated = { ...existing, ...d, tutorial: d.tutorial || existing.tutorial || getTutorialState() };
              delete updated.timetableHTML;
              localStorage.setItem(targetKey, JSON.stringify(updated));
              notifyProfileUpdated();
            } catch (e) {}
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));

    authFetch(`${API_URL}/api/v2/auth/me`)
      .then(res => res.ok ? res.json() : null)
      .then(d => {
        if (d && d.profile) {
          setAuthProfile(d.profile);
          try {
            localStorage.setItem('unfugly_auth_profile', JSON.stringify(d.profile));
          } catch (e) {}
          setProfileData((prev: any) => prev || {
            name: d.profile.name,
            registrationNo: d.profile.registrationNo,
            programmeBranch: d.profile.programmeBranch,
            section: d.profile.section,
            semester: d.profile.semester,
            batchYear: d.profile.batchYear,
            hasAcademiaAccess: d.profile.hasAcademiaAccess
          });
          if (d.profile.userNetId) setNetId(prev => prev || d.profile.userNetId);
        }
      })
      .catch(() => {});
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

  const rawDayOrder = getDayOrderForDate(new Date(), calendarData) || profileData?.dayOrder;
  const dayOrder = (rawDayOrder && rawDayOrder !== '-' && rawDayOrder !== 'N/A' && rawDayOrder !== 'NA' && String(rawDayOrder).toLowerCase() !== 'weekend')
    ? (String(rawDayOrder).toLowerCase().startsWith('day') ? rawDayOrder : `Day ${rawDayOrder}`)
    : '-';

  const handleDisconnect = async (portal: 'sp' | 'academia') => {
    if (!window.confirm(`Are you sure you want to delete and disconnect your ${portal === 'sp' ? 'Student Portal' : 'Academia'} credentials from the vault?`)) {
      return;
    }
    try {
      const res = await authFetch(`${API_URL}/api/v2/auth/disconnect-portal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ portal })
      });
      const d = await res.json();
      if (res.ok) {
        setPortalMsg(d.message || 'Credentials deleted from vault');
        setAuthProfile((prev: any) => ({
          ...prev,
          [portal === 'sp' ? 'hasSpConnected' : 'hasAcademiaConnected']: false,
          [portal === 'sp' ? 'has_sp_connected' : 'has_academia_connected']: false
        }));
      } else {
        setPortalMsg(d.error || 'Failed to disconnect');
      }
    } catch {
      setPortalMsg('Failed to disconnect portal');
    }
  };

  const handleSetSeparatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPass.length < 6) {
      setPassStatus('Password must be at least 6 characters');
      return;
    }
    try {
      const res = await authFetch(`${API_URL}/api/v2/auth/set-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: newPass })
      });
      const d = await res.json();
      if (res.ok) {
        setPassStatus('Separate password saved successfully!');
        setAuthProfile((prev: any) => ({ ...prev, hasSeparatePassword: true, has_separate_password: true }));
        setTimeout(() => {
          setShowPassModal(false);
          setPassStatus('');
          setNewPass('');
        }, 1200);
      } else {
        setPassStatus(d.error || 'Failed to save password');
      }
    } catch {
      setPassStatus('Failed to update password');
    }
  };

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

  return (
    <div className="w-full pb-36 lg:pb-12">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-[#1e1e1e]/80 backdrop-blur-xl border-b border-[#333] px-4 py-3 flex items-center justify-between">
        <button
          onClick={() => router.push('/dashboard')}
          className="flex items-center gap-2 text-sm text-gray-300 hover:text-white transition-colors bg-[#2a2a2a] px-3 py-1.5 rounded-lg border border-[#444] cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Dashboard</span>
        </button>
        <h1 className="text-base font-bold text-white flex items-center gap-2">
          <User className="w-4 h-4 text-gray-400" /> Student Profile
        </h1>
        <div className="w-20"></div>
      </header>

      {/* Main Container */}
      <main className="max-w-3xl w-full mx-auto px-4 mt-6 space-y-6 pb-8">
        {/* Profile Card Header */}
        <div className="bg-[#1e1e1e] border border-[#333] rounded-2xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
          <div className="absolute top-0 right-0 w-48 h-48 bg-gradient-to-bl from-white/5 to-transparent pointer-events-none rounded-bl-full"></div>

          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 relative z-10">
            {/* Student Photo */}
            <div className="relative shrink-0">
              <img
                src={`${API_URL}/api/v2/user/photo?token=${typeof window !== 'undefined' ? localStorage.getItem('unfugly_token') || '' : ''}`}
                alt="Profile"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                  (e.currentTarget.nextElementSibling as HTMLElement)?.classList.remove('hidden');
                }}
                className="w-28 h-28 rounded-2xl border-4 border-brand object-cover object-top shadow-xl"
              />
              <div className="hidden w-28 h-28 rounded-2xl border-4 border-brand bg-gradient-to-br from-brand/30 to-brand/10 flex items-center justify-center text-4xl font-bold text-brand shadow-xl select-none">
                {profileData?.name ? profileData.name.split(' ').map((n: string) => n[0]).slice(0, 2).join('').toUpperCase() : (netId.slice(0, 2).toUpperCase() || 'U')}
              </div>
            </div>

            {/* Basic Info */}
            <div className="flex-1 text-center sm:text-left space-y-2">
              <h2 className="text-2xl font-bold text-white tracking-tight">
                {profileData?.name || netId.toUpperCase() || '-'}
              </h2>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                {profileData?.registrationNo || profileData?.registration_no ? (
                  <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[#2a2a2a] text-gray-200 border border-[#444]">
                    Reg No: <span className="text-white font-mono">{profileData?.registrationNo || profileData?.registration_no}</span>
                  </span>
                ) : null}
              </div>
              <p className="text-sm text-gray-300 pt-1 font-medium">
                {profileData?.programmeBranch || profileData?.programme_branch || '-'}
              </p>
            </div>
          </div>
        </div>

        {/* The 3 Core Academic Metadata Cards: Semester, Section, Day Order */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-[#1e1e1e] border border-[#333] rounded-xl p-4 flex items-start gap-3.5 shadow-lg">
            <div className="p-2.5 rounded-lg bg-[#2a2a2a] text-gray-400">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-gray-400 font-medium uppercase tracking-wider">Semester</div>
              <div className="text-lg font-bold text-white mt-0.5">
                {profileData?.semester ? `Semester ${profileData.semester}` : '-'}
              </div>
            </div>
          </div>

          <div className="bg-[#1e1e1e] border border-[#333] rounded-xl p-4 flex items-start gap-3.5 shadow-lg">
            <div className="p-2.5 rounded-lg bg-[#2a2a2a] text-gray-400">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-gray-400 font-medium uppercase tracking-wider">Section</div>
              <div className="text-lg font-bold text-white mt-0.5">
                {profileData?.section || '-'}
              </div>
            </div>
          </div>

          <div className="bg-[#1e1e1e] border border-[#333] rounded-xl p-4 flex items-start gap-3.5 shadow-lg">
            <div className="p-2.5 rounded-lg bg-[#2a2a2a] text-gray-400">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-gray-400 font-medium uppercase tracking-wider">Today's Day Order</div>
              <div className="text-lg font-bold text-white mt-0.5">
                {dayOrder}
              </div>
            </div>
            </div>
          </div>

          {/* Appearance: accent color theme */}
          <ThemePicker />

          {/* Security & Credentials Vault Section */}
          <div className="bg-[#1e1e1e] border border-[#333] rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#333]">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-brand" />
                <h3 className="text-base font-bold text-white">Security & Portal Vault</h3>
              </div>
              {!authProfile?.hasSeparatePassword && (
                <button
                  onClick={() => setShowPassModal(true)}
                  className="text-xs text-brand hover:underline flex items-center gap-1 font-medium cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Opt for Separate Password</span>
                </button>
              )}
            </div>

            {portalMsg && (
              <p className="text-xs text-amber-400 bg-amber-500/10 border border-amber-500/20 p-2.5 rounded-lg">
                {portalMsg}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#2a2a2a] border border-[#3a3a3a] flex items-center justify-between">
                <div>
                  <div className="font-semibold text-white">Student Portal</div>
                  <div className="text-gray-400 text-[11px]">
                    {authProfile?.hasSpConnected || authProfile?.has_sp_connected ? 'Connected (AES-256 Vaulted)' : 'Not Connected'}
                  </div>
                </div>
                {(authProfile?.hasSpConnected || authProfile?.has_sp_connected) && (
                  <button
                    onClick={() => handleDisconnect('sp')}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                    title="Delete & Disconnect SP Credentials"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              {(authProfile?.hasAcademiaAccess || authProfile?.has_academia_access) && (
                <div className="p-3 rounded-xl bg-[#2a2a2a] border border-[#3a3a3a] flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-white">Academia Portal</div>
                    <div className="text-gray-400 text-[11px]">
                      {authProfile?.hasAcademiaConnected || authProfile?.has_academia_connected ? 'Connected (AES-256 Vaulted)' : 'Not Connected'}
                    </div>
                  </div>
                  {(authProfile?.hasAcademiaConnected || authProfile?.has_academia_connected) && (
                    <button
                      onClick={() => handleDisconnect('academia')}
                      className="p-1.5 rounded-lg text-gray-400 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                      title="Delete & Disconnect Academia Credentials"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

        {/* Account Actions */}
        <div className="pt-2 flex flex-col sm:flex-row gap-3">
          <button
            onClick={() => router.push('/gpa')}
            className="flex-1 py-3 px-4 bg-[#2a2a2a] hover:bg-[#333] border border-[#444] text-white font-semibold rounded-xl text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Award className="w-4 h-4 text-gray-400" />
            <span>SGPA & CGPA Calculator</span>
          </button>
          {FEATURE_FLAGS.exams && (
            <button
              onClick={() => router.push('/exams')}
              className="flex-1 py-3 px-4 bg-[#2a2a2a] hover:bg-[#333] border border-[#444] text-white font-semibold rounded-xl text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <BookOpen className="w-4 h-4 text-gray-400" />
              <span>Exam Schedule</span>
            </button>
          )}
          <button
            onClick={handleLogout}
            className="py-3 px-5 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-400 font-semibold rounded-xl text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-red-400" />
            <span>Logout</span>
          </button>
        </div>
      </main>

      {/* Separate Password Modal */}
      {showPassModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="bg-[#1e1e1e] border border-[#333] rounded-2xl p-6 w-full max-w-sm shadow-2xl relative space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#333]">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-gray-400" />
                <span>Separate Unfugly Password</span>
              </h3>
              <button
                onClick={() => {
                  setShowPassModal(false);
                  setPassStatus('');
                  setNewPass('');
                }}
                className="text-gray-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-gray-400">
              Set a dedicated password for Convoy & Marketplace, decoupled from your SRM Student Portal password.
            </p>
            {passStatus && (
              <p className="text-xs text-amber-400 bg-amber-500/10 p-2 rounded-lg border border-amber-500/20">
                {passStatus}
              </p>
            )}
            <form onSubmit={handleSetSeparatePassword} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-gray-400 mb-1">New Password</label>
                <input
                  type="password"
                  className="w-full bg-[#121212] border border-[#444] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-brand"
                  placeholder="At least 6 characters"
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  required
                  minLength={6}
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-brand hover:bg-brand-dark text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Save Separate Password
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
