'use client';

import React, { useState, useEffect, useRef } from 'react';
import { UnfuglyLog } from '../utils/logger';
import { authFetch } from '@/utils/apiClient';
import { FEATURE_FLAGS } from '@/utils/featureFlags';

interface CalendarViewProps {
  profileData?: any;
  onBack?: () => void;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';
const DEFAULT_SEMESTERS = ['2024_25_EVEN', '2025_26_ODD', '2025_26_EVEN', '2026_27_ODD', '2026_27_EVEN'];

const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function parseMonthKey(str: string): number {
  if (!str || typeof str !== 'string') return 0;
  const parts = str.trim().split(/\s+/);
  const mIdx = MONTH_NAMES.indexOf(parts[0].slice(0, 3).toLowerCase());
  const yr = parseInt(parts[1]?.replace("'", "") || '0', 10) + 2000;
  return yr * 12 + (mIdx >= 0 ? mIdx : 0);
}

function sortSemestersChronologically(list: string[]): string[] {
  return [...new Set(list)].sort((a, b) => {
    const parse = (s: string) => {
      const parts = s.split('_');
      const startYr = parseInt(parts[0], 10) || 2020;
      const isEven = parts[2] === 'EVEN';
      return startYr + (isEven ? 0.5 : 0);
    };
    return parse(a) - parse(b);
  });
}

function formatSemesterLabel(sem: string): string {
  if (!sem) return '';
  const parts = sem.split('_');
  if (parts.length >= 3) {
    return `${parts[0]}-${parts[1]} ${parts[2]}`;
  }
  return sem.replace(/_/g, '-');
}

const CALENDAR_CACHE_KEY = 'unfuglyData_calendar';
const CALENDAR_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function isCacheFresh(lastUpdated?: string): boolean {
  if (!lastUpdated) return false;
  const age = Date.now() - new Date(lastUpdated).getTime();
  return age >= 0 && age < CALENDAR_CACHE_TTL_MS;
}

function saveCalendarToStorage(semKey: string, calendarJson: any, availableSemesters?: string[]) {
  try {
    const nowIso = new Date().toISOString();
    const existingStr = localStorage.getItem(CALENDAR_CACHE_KEY);
    let unified: any = {};
    try {
      const parsed = existingStr ? JSON.parse(existingStr) : {};
      unified = parsed.semesters ? parsed : {};
    } catch (_) {}
    unified.activeSem = semKey;
    unified.lastUpdated = nowIso;
    if (availableSemesters && Array.isArray(availableSemesters)) {
      unified.availableSemesters = availableSemesters;
    }
    unified.semesters = unified.semesters || {};
    unified.semesters[semKey] = {
      lastUpdated: nowIso,
      data: calendarJson
    };
    localStorage.setItem(CALENDAR_CACHE_KEY, JSON.stringify(unified));
    localStorage.removeItem('unfuglyData_calendar_meta');
  } catch (_) {}
}

export default function CalendarView({ profileData, onBack }: CalendarViewProps) {
  const [semesters, setSemesters] = useState<string[]>(DEFAULT_SEMESTERS);
  const [selectedSemester, setSelectedSemester] = useState<string>('2026_27_ODD');
  const [semesterDataCache, setSemesterDataCache] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);

  const touchStartRef = useRef<{ x: number, y: number } | null>(null);
  const transitionDirectionRef = useRef<'next' | 'prev' | null>(null);

  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [minimapOpen, setMinimapOpen] = useState(false);
  const [semesterDropdownOpen, setSemesterDropdownOpen] = useState(false);
  const [months, setMonths] = useState<string[]>([]);
  const [monthGridCollapsed, setMonthGridCollapsed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [copiedFeed, setCopiedFeed] = useState(false);
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [syncStatusMsg, setSyncStatusMsg] = useState('');
  const [cachedFeedData, setCachedFeedData] = useState<{ icsUrl: string, webcalUrl: string, feedToken: string } | null>(null);
  const [prunePastClasses, setPrunePastClasses] = useState(false);

  const fetchFeedUrls = async () => {
    if (cachedFeedData) return cachedFeedData;
    const res = await authFetch(`${API_URL}/api/v2/calendar/feed-url`);
    const data = await res.json();
    if (data?.success) {
      setCachedFeedData(data);
      return data;
    }
    return null;
  };

  const handleSubscribeCalendar = async () => {
    try {
      const data = await fetchFeedUrls();
      if (data?.webcalUrl) {
        const finalUrl = prunePastClasses ? `${data.webcalUrl}?prunePast=true` : data.webcalUrl;
        if (navigator.clipboard) {
          await navigator.clipboard.writeText(finalUrl);
          setCopiedFeed(true);
          setTimeout(() => setCopiedFeed(false), 3000);
        }
        window.open(finalUrl, '_blank');
      }
    } catch (_) {}
  };

  const handleResetFeedToken = async () => {
    try {
      setSyncStatusMsg('Resetting feed token...');
      const res = await authFetch(`${API_URL}/api/v2/calendar/feed-token/reset`, { method: 'POST' });
      const data = await res.json();
      if (data?.success) {
        setCachedFeedData(data);
        setSyncStatusMsg('Feed token reset! Previous link has been revoked.');
        setTimeout(() => setSyncStatusMsg(''), 4000);
      }
    } catch (_) {
      setSyncStatusMsg('Error resetting feed token');
      setTimeout(() => setSyncStatusMsg(''), 3500);
    }
  };

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const listContainerRef = useRef<HTMLDivElement>(null);

  const now = new Date();
  const todayDateStr = String(now.getDate());
  const nowShort = MONTH_NAMES[now.getMonth()];
  const nowYr = now.getFullYear().toString().slice(-2);
  const isCurrentMonth = Boolean(selectedMonth && selectedMonth.toLowerCase().includes(nowShort) && selectedMonth.toLowerCase().includes(nowYr));

  const handleRefreshCalendar = async () => {
    try {
      setRefreshing(true);
      await authFetch(`${API_URL}/api/v2/sync/all?scope=calendar`, { method: 'POST' });
      const res = await authFetch(`${API_URL}/api/v2/calendar?semester=${selectedSemester}`);
      const data = await res.json();
      const calendarJson = data.calendarJson || data.calendar_json || data;
      setSemesterDataCache(prev => ({ ...prev, [selectedSemester]: calendarJson }));
      saveCalendarToStorage(selectedSemester, calendarJson, semesters);
    } catch (_) {}
    finally {
      setRefreshing(false);
    }
  };

  // 1. Initial Load: Check 24hr cache first; only fetch from backend if cache is absent or older than 24 hours
  useEffect(() => {
    let loadedFromCache = false;

    try {
      const metaStr = localStorage.getItem(CALENDAR_CACHE_KEY) || localStorage.getItem('unfuglyData_calendar_meta');
      const calStr = localStorage.getItem(CALENDAR_CACHE_KEY);

      if (metaStr) {
        const meta = JSON.parse(metaStr);
        if (meta && isCacheFresh(meta.lastUpdated)) {
          if (meta.availableSemesters && Array.isArray(meta.availableSemesters)) {
            setSemesters(sortSemestersChronologically(meta.availableSemesters));
          }

          const activeSem = meta.activeSem || '2026_27_ODD';
          setSelectedSemester(activeSem);

          const semData = meta.semesters?.[activeSem]?.data || (calStr ? JSON.parse(calStr) : null);
          if (semData && typeof semData === 'object') {
            setSemesterDataCache(prev => ({ ...prev, [activeSem]: semData }));
            setLoading(false);
            loadedFromCache = true;
          }
        }
      } else if (calStr) {
        // Fallback check for raw cached calendar
        const rawCal = JSON.parse(calStr);
        if (rawCal && typeof rawCal === 'object') {
          setSelectedSemester('2026_27_ODD');
          setSemesterDataCache(prev => ({ ...prev, ['2026_27_ODD']: rawCal }));
          setLoading(false);
          loadedFromCache = true;
        }
      }
    } catch (_) {}

    // Only fetch over network when cache is absent or older than 24 hours
    if (!loadedFromCache) {
      authFetch(`${API_URL}/api/v2/calendar`)
        .then(res => res.json())
        .then(data => {
          const sorted = data.availableSemesters && Array.isArray(data.availableSemesters)
            ? sortSemestersChronologically(data.availableSemesters)
            : DEFAULT_SEMESTERS;
          setSemesters(sorted);

          const activeSem = data.semester || '2026_27_ODD';
          setSelectedSemester(activeSem);

          const calendarJson = data.calendarJson || data.calendar_json || data;
          if (calendarJson) {
            setSemesterDataCache(prev => ({ ...prev, [activeSem]: calendarJson }));
            saveCalendarToStorage(activeSem, calendarJson, sorted);
          }
          setLoading(false);
        })
        .catch(err => {
          UnfuglyLog.error('CAL_INIT', `Failed to load initial calendar: ${err.message}`);
          setLoading(false);
        });
    }
  }, []);

  // 2. Semester selection: Use cached data if available and fresh (< 24h); fetch only if older than 24h
  useEffect(() => {
    if (!selectedSemester) return;
    const semKey = selectedSemester;

    // Check memory state cache
    if (semesterDataCache[semKey]) {
      setLoading(false);
      return;
    }

    // Check localStorage cache with 24h freshness check
    try {
      const metaStr = localStorage.getItem(CALENDAR_CACHE_KEY) || localStorage.getItem('unfuglyData_calendar_meta');
      if (metaStr) {
        const meta = JSON.parse(metaStr);
        const cachedSem = meta.semesters?.[semKey];
        if (cachedSem && cachedSem.data && isCacheFresh(cachedSem.lastUpdated)) {
          setSemesterDataCache(prev => ({ ...prev, [semKey]: cachedSem.data }));
          setLoading(false);
          return;
        }
      }
    } catch (e: any) {
      UnfuglyLog.error('SYNC_03', `Failed to parse calendar from localStorage: ${e.message}`);
    }

    // Cache missed or older than 24 hours: fetch over network
    setLoading(true);
    authFetch(`${API_URL}/api/v2/calendar?semester=${semKey}`)
      .then(res => res.json())
      .then(data => {
        const calendarJson = data.calendarJson || data.calendar_json || data;
        setSemesterDataCache(prev => ({ ...prev, [semKey]: calendarJson }));

        const sorted = data.availableSemesters && Array.isArray(data.availableSemesters)
          ? sortSemestersChronologically(data.availableSemesters)
          : semesters;
        setSemesters(sorted);

        saveCalendarToStorage(semKey, calendarJson, sorted);
        setLoading(false);
      })
      .catch(err => {
        UnfuglyLog.error('CAL_01', `Failed to fetch calendar: ${err.message}`);
        setLoading(false);
      });
  }, [selectedSemester]);

  // 3. Process months & auto-select Current Month when semester or data updates
  useEffect(() => {
    const calendarData = semesterDataCache[selectedSemester];
    if (!calendarData || typeof calendarData !== 'object') return;

    const rawMonthKeys = Object.keys(calendarData);
    if (rawMonthKeys.length === 0) return;

    // Mathematical chronological sort
    const sortedMonths = rawMonthKeys.sort((a, b) => parseMonthKey(a) - parseMonthKey(b));
    setMonths(sortedMonths);

    // Current real-world month detection
    const now = new Date();
    const nowShort = MONTH_NAMES[now.getMonth()]; // e.g. 'nov'
    const nowYr = now.getFullYear().toString().slice(-2); // e.g. '26'

    const matchingCurrentMonth = sortedMonths.find(m => {
      const clean = m.toLowerCase();
      return clean.includes(nowShort) && clean.includes(nowYr);
    });

    if (transitionDirectionRef.current === 'next') {
      setSelectedMonth(matchingCurrentMonth || sortedMonths[0]);
      transitionDirectionRef.current = null;
    } else if (transitionDirectionRef.current === 'prev') {
      setSelectedMonth(matchingCurrentMonth || sortedMonths[sortedMonths.length - 1]);
      transitionDirectionRef.current = null;
    } else {
      // Primary default: ALWAYS load on current month if present in this semester, otherwise first month
      setSelectedMonth(matchingCurrentMonth || sortedMonths[0]);
    }
  }, [selectedSemester, semesterDataCache]);

  useEffect(() => {
    if (scrollContainerRef.current && window.innerWidth >= 1024) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
    // Auto-scroll to Today's date in the independent list on mobile so the top grid remains visible
    if (isCurrentMonth) {
      const timer = setTimeout(() => {
        const listEl = listContainerRef.current;
        const targetEl = document.getElementById(`evt-${todayDateStr}`);
        if (listEl && targetEl) {
          const listRect = listEl.getBoundingClientRect();
          const targetRect = targetEl.getBoundingClientRect();
          const offset = targetRect.top - listRect.top + listEl.scrollTop - 12;
          listEl.scrollTo({ top: Math.max(0, offset), behavior: 'smooth' });
        }
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [selectedMonth, isCurrentMonth, todayDateStr]);

  const handleListScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const scrollTop = e.currentTarget.scrollTop;
    if (scrollTop > 35 && !monthGridCollapsed) {
      setMonthGridCollapsed(true);
    } else if (scrollTop <= 8 && monthGridCollapsed) {
      setMonthGridCollapsed(false);
    }
  };

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    // Desktop main scroll handler
  };

  const calendarData = semesterDataCache[selectedSemester];
  const currentSemesterIndex = semesters.indexOf(selectedSemester);

  const handlePrevSemester = () => {
    if (currentSemesterIndex > 0) {
      transitionDirectionRef.current = 'prev';
      setSelectedSemester(semesters[currentSemesterIndex - 1]);
    }
  };

  const handleNextSemester = () => {
    if (currentSemesterIndex < semesters.length - 1) {
      transitionDirectionRef.current = 'next';
      setSelectedSemester(semesters[currentSemesterIndex + 1]);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const touchEndX = e.changedTouches[0].clientX;
    const touchEndY = e.changedTouches[0].clientY;
    const dx = touchStartRef.current.x - touchEndX;
    const dy = touchStartRef.current.y - touchEndY;

    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 50) {
      const currentMonthIndex = months.indexOf(selectedMonth);
      if (dx > 0) {
        // Swiped left (Next Month)
        if (currentMonthIndex < months.length - 1) {
          setSelectedMonth(months[currentMonthIndex + 1]);
        } else if (currentSemesterIndex < semesters.length - 1) {
          handleNextSemester();
        }
      } else {
        // Swiped right (Previous Month)
        if (currentMonthIndex > 0) {
          setSelectedMonth(months[currentMonthIndex - 1]);
        } else if (currentSemesterIndex > 0) {
          handlePrevSemester();
        }
      }
    }
    touchStartRef.current = null;
  };

  useEffect(() => {
    const handleTourMinimap = (e: any) => {
      setMinimapOpen(Boolean(e?.detail?.open));
    };
    window.addEventListener('unfuglyTourCalendarMinimap', handleTourMinimap);
    return () => window.removeEventListener('unfuglyTourCalendarMinimap', handleTourMinimap);
  }, []);

  return (
    <>
      {/* Mobile Toggle Button */}
      <div className="lg:hidden flex items-center justify-between p-4 border-b border-[#333] w-full bg-[#181818]">
        <div>
          <h1 className="m-0 text-brand text-xl font-bold">{selectedMonth}</h1>
          <span className="text-[11px] text-gray-400">{formatSemesterLabel(selectedSemester)}</span>
        </div>
        <div className="flex items-center gap-2">
          {FEATURE_FLAGS.calendarAdvanced && (
            <button
              onClick={() => setShowSyncModal(true)}
              className="p-2 text-gray-400 hover:text-white rounded-lg bg-[#2a2a2a] border border-[#444] transition-colors cursor-pointer"
              title="Sync & Download Calendar (.ics)"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={copiedFeed ? 'text-emerald-400' : ''}>
                <rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
                <line x1="16" x2="16" y1="2" y2="6" />
                <line x1="8" x2="8" y1="2" y2="6" />
                <line x1="3" x2="21" y1="10" y2="10" />
              </svg>
            </button>
          )}
          <button
            onClick={handleRefreshCalendar}
            disabled={refreshing}
            className="p-2 text-gray-400 hover:text-white rounded-lg bg-[#2a2a2a] border border-[#444] transition-colors cursor-pointer"
            title="Refresh academic calendar"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className={refreshing ? 'animate-spin text-brand' : ''}
            >
              <polyline points="23 4 23 10 17 10"></polyline>
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
            </svg>
          </button>
          <button
            data-tour="calendar-months-btn"
            className="bg-brand text-white border-none px-4 py-2 rounded-md font-bold cursor-pointer text-sm"
            onClick={() => setMinimapOpen(!minimapOpen)}
          >
            {minimapOpen ? 'Close' : 'Months'}
          </button>
        </div>
      </div>

      {/* Minimap (Months List + Pagination) - Desktop Sidebar */}
      <aside
        data-tour="calendar-semester-month"
        className={`
          ${minimapOpen ? 'flex absolute top-[60px] left-0 w-[250px] shadow-[2px_0_10px_rgba(0,0,0,0.5)] z-50 h-[calc(100vh-60px)] bg-[#2a2a2a]' : 'hidden'} 
          lg:flex lg:static lg:w-[170px] xl:w-[190px] lg:bg-[#2a2a2a] lg:m-4 lg:mr-2 lg:rounded-2xl lg:p-4 lg:h-[calc(100vh-32px)]
          flex-col flex-shrink-0 overflow-y-auto custom-scrollbar border-r border-[#333] lg:border-none
        `}
      >
        <div className="relative p-4 lg:p-0 lg:mb-6 lg:pb-4 lg:border-b lg:border-white border-b border-[#333]">
          <div className="flex items-center justify-between">
            <button
              onClick={handlePrevSemester}
              disabled={currentSemesterIndex <= 0}
              title="Previous Semester"
              className={`bg-transparent border-none flex items-center justify-center p-2 rounded-full transition ${currentSemesterIndex <= 0 ? 'opacity-20 cursor-not-allowed text-gray-500' : 'text-white cursor-pointer hover:bg-[#444] hover:text-brand'}`}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
            </button>

            <button
              onClick={() => setSemesterDropdownOpen(!semesterDropdownOpen)}
              className="bg-transparent border border-[#555] px-2.5 py-1 rounded-md text-white font-semibold text-xs hover:border-brand transition flex items-center gap-1.5 cursor-pointer"
            >
              <span>{formatSemesterLabel(selectedSemester)}</span>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
            </button>

            <button
              onClick={handleNextSemester}
              disabled={currentSemesterIndex >= semesters.length - 1}
              title="Next Semester"
              className={`bg-transparent border-none flex items-center justify-center p-2 rounded-full transition ${currentSemesterIndex >= semesters.length - 1 ? 'opacity-20 cursor-not-allowed text-gray-500' : 'text-white cursor-pointer hover:bg-[#444] hover:text-brand'}`}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
            </button>
          </div>

          {/* Dynamic Semester Selection Dropdown */}
          {semesterDropdownOpen && (
            <div className="absolute left-0 right-0 top-14 bg-[#222] border border-[#555] rounded-xl shadow-2xl p-2 z-50 space-y-1">
              {semesters.map((s) => (
                <button
                  key={s}
                  onClick={() => {
                    setSelectedSemester(s);
                    setSemesterDropdownOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold transition ${selectedSemester === s ? 'bg-brand text-white' : 'text-gray-300 hover:bg-[#333]'}`}
                >
                  {formatSemesterLabel(s)}
                </button>
              ))}
            </div>
          )}
        </div>

        {loading ? (
          <div className="flex flex-col p-2.5 gap-2 animate-pulse">
            {[1, 2, 3, 4, 5, 6].map(i => <div key={i} className="w-full h-10 bg-gray-800 rounded-md"></div>)}
          </div>
        ) : months.length === 0 ? (
          <div className="p-4 text-center text-sm text-[#aaa]">No data for this semester</div>
        ) : (
          <div className="flex flex-col p-2.5 gap-1.5">
            {months.map(month => (
              <button
                key={month}
                className={`
                  w-full text-left py-3 px-4 border-none text-[1em] transition-all cursor-pointer relative rounded-t-md flex items-center justify-between
                  ${selectedMonth === month ? 'bg-brand text-white font-bold border-b-2 border-white' : 'bg-transparent text-[#ccc] hover:bg-[#444] border-b-2 border-transparent'}
                `}
                onClick={() => {
                  setSelectedMonth(month);
                  if (window.innerWidth < 768) {
                    setMinimapOpen(false);
                  }
                }}
              >
                <span>{month}</span>
              </button>
            ))}
          </div>
        )}
      </aside>

      {/* Main View - matches Desktop Main Content */}
      <main
        ref={scrollContainerRef}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onScroll={handleScroll}
        className="flex-1 p-2 sm:p-4 lg:p-6 lg:m-4 lg:ml-2 lg:bg-[#1e1e1e] lg:rounded-2xl h-[calc(100dvh-64px)] lg:h-[calc(100vh-32px)] overflow-hidden lg:overflow-y-auto w-full relative custom-scrollbar flex flex-col min-w-0"
      >
        {loading ? (
          <div className="w-full flex-grow flex flex-col gap-4 animate-pulse mt-4">
            <div className="hidden md:flex justify-between items-center mb-1">
              <div className="w-48 h-10 bg-gray-800 rounded-xl"></div>
            </div>
            <div className="hidden md:grid grid-cols-7 gap-2.5 w-full flex-grow">
              {Array.from({ length: 35 }).map((_, i) => (
                <div key={i} className="bg-[#1e1e1e] rounded-xl p-3 h-[100px] border border-[#333]"></div>
              ))}
            </div>
            <div className="md:hidden flex flex-col gap-3">
              {Array.from({ length: 7 }).map((_, i) => (
                <div key={i} className="w-full h-24 bg-[#1e1e1e] rounded-xl border border-[#333]"></div>
              ))}
            </div>
          </div>
        ) : selectedMonth && calendarData && calendarData[selectedMonth] ? (
          <>
            <div className="hidden md:flex justify-between items-center mb-5">
              <div className="flex items-center gap-3">
                <h1 className="m-0 text-brand text-3xl font-bold">{selectedMonth}</h1>
                <span className="text-xs bg-[#222] border border-[#444] text-gray-300 px-2 py-1 rounded-md font-semibold">
                  {formatSemesterLabel(selectedSemester)}
                </span>
                {isCurrentMonth && (
                  <span className="text-xs bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-2.5 py-0.5 rounded-full font-bold flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                    Today: {todayDateStr} {nowShort.toUpperCase()}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {FEATURE_FLAGS.calendarAdvanced && (
                  <button
                    onClick={() => setShowSyncModal(true)}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#1e1e1e] hover:bg-[#252525] border border-[#333] text-gray-300 hover:text-white text-xs font-semibold transition-colors cursor-pointer"
                    title="Subscribe to Calendar (WebCal)"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={copiedFeed ? 'text-emerald-400' : ''}>
                      <rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
                      <line x1="16" x2="16" y1="2" y2="6" />
                      <line x1="8" x2="8" y1="2" y2="6" />
                      <line x1="3" x2="21" y1="10" y2="10" />
                    </svg>
                    <span>Subscribe to Calendar</span>
                  </button>
                )}
                <button
                  onClick={handleRefreshCalendar}
                  disabled={refreshing}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#1e1e1e] hover:bg-[#252525] border border-[#333] text-gray-300 hover:text-white text-xs font-semibold transition-colors cursor-pointer"
                  title="Refresh academic calendar"
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className={refreshing ? 'animate-spin text-brand' : ''}
                  >
                    <polyline points="23 4 23 10 17 10"></polyline>
                    <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
                  </svg>
                  <span>{refreshing ? 'Refreshing...' : 'Refresh Calendar'}</span>
                </button>
              </div>
            </div>

            {/* Desktop Grid View */}
            <div className="hidden md:grid grid-cols-7 gap-2.5 w-full flex-grow">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => (
                <div key={d} className="text-center font-bold p-2.5 bg-[#1e1e1e] rounded-lg text-[#aaa]">
                  {d}
                </div>
              ))}

              {(() => {
                let startDayIndex = 0;
                if (calendarData[selectedMonth]['1'] && calendarData[selectedMonth]['1'].day) {
                  startDayIndex = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(calendarData[selectedMonth]['1'].day);
                  if (startDayIndex === -1) startDayIndex = 0;
                }
                return Array.from({ length: startDayIndex }).map((_, i) => (
                  <div key={`empty-${i}`} className="bg-transparent rounded-lg"></div>
                ));
              })()}

              {Array.from({ length: 31 }).map((_, i) => {
                const dateStr = (i + 1).toString();
                if (!calendarData[selectedMonth][dateStr]) return null;

                const dayInfo = calendarData[selectedMonth][dateStr];
                const isHoliday = dayInfo.dayOrder === '-' || dayInfo.dayOrder?.toLowerCase() === 'holiday' || dayInfo.event?.toLowerCase().includes('holiday');
                const isToday = isCurrentMonth && dateStr === todayDateStr;
                const borderColor = isToday ? '#10b981' : (isHoliday ? '#d32f2f' : '#444');
                const bg = isToday ? 'rgba(16, 185, 129, 0.12)' : (isHoliday ? 'rgba(211, 47, 47, 0.1)' : '#1e1e1e');

                return (
                  <div
                    key={dateStr}
                    className={`flex flex-col min-h-[100px] rounded-lg p-2.5 transition-all hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(0,0,0,0.5)] ${
                      isToday ? 'ring-2 ring-emerald-500 shadow-[0_0_15px_rgba(16,185,129,0.25)]' : ''
                    }`}
                    style={{ backgroundColor: bg, border: `1px solid ${borderColor}` }}
                  >
                    <div className="flex justify-between items-center mb-1">
                      <span className={`text-2xl font-bold ${isToday ? 'text-emerald-400' : (isHoliday ? 'text-[#ef5350]' : 'text-white')}`}>
                        {dateStr}
                      </span>
                      <span className={`w-6 h-6 flex items-center justify-center shrink-0 rounded-full text-xs font-bold text-white ${isHoliday ? 'bg-[#d32f2f]' : (isToday ? 'bg-emerald-600' : 'bg-brand')}`}>
                        {dayInfo.dayOrder}
                      </span>
                    </div>
                    {isToday && (
                      <div className="flex justify-center mb-1">
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-500 text-black uppercase tracking-wider shadow-sm">
                          Today
                        </span>
                      </div>
                    )}
                    <div className="text-xs text-[#bbb] flex-grow overflow-y-auto leading-snug custom-scrollbar max-h-[50px]">
                      {(() => {
                        const isRegularDay = dayInfo.event && /regular\s+academi(a|c)\s+working\s+day/i.test(dayInfo.event);
                        return (!isRegularDay && dayInfo.event !== '-') ? dayInfo.event : '';
                      })()}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Mobile View with Top Collapsible Accordion Month Grid and Independent Scrolling List */}
            <div className="md:hidden flex flex-col flex-1 min-h-0 w-full overflow-hidden">
              {/* Accordion Container on Top - Grid lives INSIDE this single card */}
              <div className="flex-shrink-0 mb-2">
                <div className="rounded-xl border border-[#333] bg-[#1e1e1e] overflow-hidden shadow-lg transition-all duration-300">
                  <div
                    onClick={() => setMonthGridCollapsed(!monthGridCollapsed)}
                    className="flex items-center justify-between p-3 cursor-pointer hover:bg-white/[0.04] transition-colors select-none"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white">{selectedMonth}</span>
                      {isCurrentMonth && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                          Today: {todayDateStr}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-gray-400 font-medium">
                      <span>{monthGridCollapsed ? 'View Calendar Grid' : 'Fold'}</span>
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        className={`transition-transform duration-300 ${monthGridCollapsed ? '' : 'rotate-180'}`}
                      >
                        <polyline points="6 9 12 15 18 9"></polyline>
                      </svg>
                    </div>
                  </div>

                  {/* Collapsible Grid Body that folds directly inside this accordion */}
                  <div className={`overflow-hidden transition-all duration-300 ease-in-out ${
                    monthGridCollapsed ? 'max-h-0 opacity-0 pointer-events-none' : 'max-h-[380px] opacity-100 border-t border-[#2a2a2a] p-2 bg-[#181818]'
                  }`}>
                    <div className="grid grid-cols-7 gap-1 w-full">
                      {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
                        <div key={i} className="text-center font-bold text-xs text-[#aaa] pb-1">
                          {d}
                        </div>
                      ))}

                      {(() => {
                        let startDayIndex = 0;
                        if (calendarData[selectedMonth]['1'] && calendarData[selectedMonth]['1'].day) {
                          startDayIndex = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(calendarData[selectedMonth]['1'].day);
                          if (startDayIndex === -1) startDayIndex = 0;
                        }
                        return Array.from({ length: startDayIndex }).map((_, i) => (
                          <div key={`empty-mob-${i}`} className=""></div>
                        ));
                      })()}

                      {Array.from({ length: 31 }).map((_, i) => {
                        const dateStr = (i + 1).toString();
                        if (!calendarData[selectedMonth][dateStr]) return null;

                        const dayInfo = calendarData[selectedMonth][dateStr];
                        const isHoliday = dayInfo.dayOrder === '-' || dayInfo.dayOrder?.toLowerCase() === 'holiday' || dayInfo.event?.toLowerCase().includes('holiday');
                        const isRegularDay = dayInfo.event && /regular\s+academi(a|c)\s+working\s+day/i.test(dayInfo.event);
                        const hasEvent = Boolean(!isRegularDay && dayInfo.event && dayInfo.event !== '-');
                        const isToday = isCurrentMonth && dateStr === todayDateStr;

                        return (
                          <div
                            key={`mob-${dateStr}`}
                            className="flex flex-col items-center justify-center aspect-square p-0.5 cursor-pointer hover:scale-110 transition-transform"
                            onClick={() => {
                              const listEl = listContainerRef.current;
                              const targetEl = document.getElementById(`evt-${dateStr}`);
                              if (listEl && targetEl) {
                                const listRect = listEl.getBoundingClientRect();
                                const targetRect = targetEl.getBoundingClientRect();
                                const offset = targetRect.top - listRect.top + listEl.scrollTop - 12;
                                listEl.scrollTo({ top: Math.max(0, offset), behavior: 'smooth' });
                              }
                            }}
                          >
                            <div className={`w-full h-full flex items-center justify-center rounded-full text-xs font-semibold relative ${
                              isToday
                                ? 'bg-emerald-500 text-black font-extrabold ring-2 ring-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.5)]'
                                : (isHoliday ? 'text-[#ef5350] bg-red-900/20' : 'text-white')
                            }`}>
                              {dateStr}
                              {hasEvent && !isToday && <div className="absolute bottom-0.5 w-1 h-1 rounded-full bg-brand"></div>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Independently Scrollable Bottom Event List */}
              <div
                ref={listContainerRef}
                onScroll={handleListScroll}
                className="flex-1 min-h-0 overflow-y-auto custom-scrollbar flex flex-col space-y-2.5 pb-24 pr-0.5 relative"
              >
                <div className="flex items-center justify-between pt-1">
                  <h3 className="text-white font-bold text-sm">Schedule & Events</h3>
                  {isCurrentMonth && (
                    <button
                      onClick={() => {
                        const listEl = listContainerRef.current;
                        const targetEl = document.getElementById(`evt-${todayDateStr}`);
                        if (listEl && targetEl) {
                          const listRect = listEl.getBoundingClientRect();
                          const targetRect = targetEl.getBoundingClientRect();
                          const offset = targetRect.top - listRect.top + listEl.scrollTop - 12;
                          listEl.scrollTo({ top: Math.max(0, offset), behavior: 'smooth' });
                        }
                      }}
                      className="text-[11px] font-bold text-emerald-400 hover:text-emerald-300 transition-colors cursor-pointer"
                    >
                      Jump to Today
                    </button>
                  )}
                </div>

                {Array.from({ length: 31 }).map((_, i) => {
                  const dateStr = (i + 1).toString();
                  if (!calendarData[selectedMonth][dateStr]) return null;
                  const dayInfo = calendarData[selectedMonth][dateStr];
                  const isRegularDay = dayInfo.event && /regular\s+academi(a|c)\s+working\s+day/i.test(dayInfo.event);
                  const cleanEvent = (!isRegularDay && dayInfo.event && dayInfo.event !== '-') ? dayInfo.event : null;
                  const hasEvent = Boolean(cleanEvent);
                  const isHoliday = dayInfo.dayOrder === '-' || dayInfo.dayOrder?.toLowerCase() === 'holiday' || dayInfo.event?.toLowerCase().includes('holiday');
                  const isToday = isCurrentMonth && dateStr === todayDateStr;

                  // Never skip Today even if there is no special event!
                  if (!hasEvent && !isHoliday && dayInfo.dayOrder === 'No Day Order' && !isToday) return null;

                  return (
                    <div
                      id={`evt-${dateStr}`}
                      key={`evt-${dateStr}`}
                      className={`flex items-start gap-3.5 p-3 rounded-xl border transition-all ${
                        isToday
                          ? 'border-2 border-emerald-500 bg-gradient-to-r from-[#1e1e1e] to-emerald-950/20 shadow-[0_0_20px_rgba(16,185,129,0.15)] ring-1 ring-emerald-500/40'
                          : 'bg-[#1e1e1e] border-[#333]'
                      }`}
                    >
                      <div className="flex flex-col items-center min-w-[42px]">
                        <span className="text-[11px] text-[#aaa]">{dayInfo.day}</span>
                        <span className={`text-xl font-bold ${isToday ? 'text-emerald-400' : (isHoliday ? 'text-[#ef5350]' : 'text-white')}`}>
                          {dateStr}
                        </span>
                        {isToday && (
                          <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-emerald-500 text-black uppercase tracking-wider mt-0.5 shadow-sm">
                            Today
                          </span>
                        )}
                      </div>
                      <div className="flex flex-col flex-grow">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <span className={`text-xs font-bold w-fit px-2 py-0.5 rounded-sm ${
                            isHoliday ? 'bg-[#d32f2f]/20 text-[#ef5350]' : (isToday ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-brand/20 text-brand')
                          }`}>
                            {dayInfo.dayOrder}
                          </span>
                        </div>
                        {cleanEvent ? (
                          <span className="text-sm text-gray-200">{cleanEvent}</span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        ) : null}
      </main>

      {/* Sync Calendar & 1-Click Download Modal */}
      {FEATURE_FLAGS.calendarAdvanced && showSyncModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in">
          <div className="bg-[#1e1e1e] border border-[#333] rounded-2xl w-full max-w-md p-6 shadow-2xl relative">
            <div className="flex items-center justify-between pb-3 border-b border-[#333] mb-4">
              <h3 className="text-white text-base font-bold flex items-center gap-2">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-emerald-400">
                  <rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
                  <line x1="16" x2="16" y1="2" y2="6" />
                  <line x1="8" x2="8" y1="2" y2="6" />
                  <line x1="3" x2="21" y1="10" y2="10" />
                </svg>
                Live Calendar Subscription (WebCal)
              </h3>
              <button
                onClick={() => setShowSyncModal(false)}
                className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
              </button>
            </div>

            {syncStatusMsg && (
              <div className="mb-4 p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-semibold text-center animate-in fade-in">
                {syncStatusMsg}
              </div>
            )}

            <div className="space-y-4">
              {/* Private Subscription Card */}
              <div className="p-4 rounded-xl bg-[#252525] border border-[#333] flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-white text-sm font-bold">Personal Timetable Feed</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    Auto-Syncing
                  </span>
                </div>
                <p className="text-xs text-gray-400 leading-relaxed">
                  Subscribes your device to live classes, timetable changes, and SRM holidays. Compatible with Google Calendar, Apple Calendar, and Outlook.
                </p>

                {/* Fast Sync Option: Prune past classes */}
                <label className="flex items-center gap-2.5 p-2 rounded-lg bg-[#1e1e1e] border border-[#333] cursor-pointer hover:border-gray-600 transition-colors">
                  <input
                    type="checkbox"
                    checked={prunePastClasses}
                    onChange={(e) => setPrunePastClasses(e.target.checked)}
                    className="w-3.5 h-3.5 rounded bg-[#121212] border-gray-600 text-blue-500 focus:ring-0 cursor-pointer"
                  />
                  <div className="flex flex-col">
                    <span className="text-xs font-semibold text-gray-200">Fast Sync (Omit past completed classes)</span>
                    <span className="text-[10px] text-gray-400">Syncs in 1s by including only active and upcoming semester classes</span>
                  </div>
                </label>

                <button
                  onClick={handleSubscribeCalendar}
                  className="w-full mt-1 py-2.5 px-3 bg-brand hover:bg-brand-dark text-white font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-md"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect width="18" height="18" x="3" y="4" rx="2" ry="2" /><line x1="16" x2="16" y1="2" y2="6" /><line x1="8" x2="8" y1="2" y2="6" /><line x1="3" x2="21" y1="10" y2="10" /></svg>
                  <span>{copiedFeed ? 'Subscription Link Copied!' : 'Copy WebCal Subscription URL'}</span>
                </button>
              </div>

              {/* Security & Access Protection Notice */}
              <div className="p-3 rounded-xl bg-[#181818] border border-[#2a2a2a] text-xs text-gray-400 flex items-start gap-2.5">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-amber-400 shrink-0 mt-0.5">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                </svg>
                <div className="flex flex-col gap-1 leading-snug">
                  <span className="text-gray-300 font-medium">Private Subscription & Device Protection</span>
                  <span>Personal URL with token. Limited to 10 syncs/day per token to prevent multi-device piracy. Never share link publicly.</span>
                </div>
              </div>

              {/* Reset Private Token */}
              <div className="pt-2 border-t border-[#333] flex items-center justify-between">
                <span className="text-xs text-gray-400">Need to revoke a shared link?</span>
                <button
                  onClick={handleResetFeedToken}
                  className="text-xs font-semibold text-red-400 hover:text-red-300 hover:underline cursor-pointer"
                >
                  Reset Private Token
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
