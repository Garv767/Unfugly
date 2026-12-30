'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useMemo } from 'react';
import { ChevronLeft, BookOpen, Calendar, Clock, MapPin, Hash, Sparkles, RefreshCw, Download, CalendarClock, Zap } from 'lucide-react';
import { authFetch } from '@/utils/apiClient';
import { getCachedUserEntry } from '@/utils/profileStorage';
import { FEATURE_FLAGS } from '@/utils/featureFlags';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface ExamItem {
  semester?: string;
  courseCode?: string;
  courseTitle?: string;
  dateSession?: string;
  hallNo?: string;
  seatNo?: string;
  // Aliases
  course_code?: string;
  course_title?: string;
  date_session?: string;
  hall_no?: string;
  seat_no?: string;
}

function parseExamDate(dateSessionStr?: string): Date | null {
  if (!dateSessionStr || dateSessionStr === '- -' || dateSessionStr === '-') return null;
  const clean = dateSessionStr.replace(/\b(FN|AN|FORENOON|AFTERNOON)\b/gi, '').trim();
  const dmy = clean.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (dmy) {
    return new Date(parseInt(dmy[3], 10), parseInt(dmy[2], 10) - 1, parseInt(dmy[1], 10));
  }
  const dMy = clean.match(/^(\d{1,2})[\/\-\s]+([A-Za-z]{3,})[\/\-\s]+(\d{4})/);
  if (dMy) {
    const months: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
    const m = months[dMy[2].slice(0, 3).toLowerCase()];
    if (m !== undefined) {
      return new Date(parseInt(dMy[3], 10), m, parseInt(dMy[1], 10));
    }
  }
  const d = new Date(clean);
  return isNaN(d.getTime()) ? null : d;
}

export default function ExamsPage() {
  const router = useRouter();
  if (!FEATURE_FLAGS.exams) {
    return (
      <main className="min-h-screen bg-[#121212] text-gray-200 flex items-center justify-center p-6">
        <div className="max-w-sm w-full rounded-2xl bg-[#1b1d24] border border-white/10 p-6 text-center space-y-4">
          <BookOpen className="w-8 h-8 text-gray-400 mx-auto" />
          <h1 className="text-lg font-bold text-white">Exams Unavailable</h1>
          <p className="text-sm text-gray-400">
            The exam schedule and hall ticket view is currently turned off.
          </p>
          <button
            type="button"
            onClick={() => router.push('/dashboard')}
            className="w-full py-2.5 px-4 rounded-xl bg-[#1E88E5] hover:bg-[#1976D2] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            Back to Dashboard
          </button>
        </div>
      </main>
    );
  }
  return <ExamsPageInner />;
}

function ExamsPageInner() {
  const router = useRouter();
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [hallTicket, setHallTicket] = useState<any>(null);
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
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const scheduledExams = useMemo(() => {
    return exams.filter(e => {
      const ds = (e.dateSession || e.date_session || '').trim();
      return ds && ds !== '- -' && ds !== '-';
    });
  }, [exams]);

  const nextExamInfo = useMemo(() => {
    if (!scheduledExams.length) return null;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const upcomingWithDates = scheduledExams
      .map(e => ({ exam: e, parsedDate: parseExamDate(e.dateSession || e.date_session) }))
      .filter((item): item is { exam: ExamItem; parsedDate: Date } => item.parsedDate !== null && item.parsedDate >= today)
      .sort((a, b) => a.parsedDate.getTime() - b.parsedDate.getTime());

    if (!upcomingWithDates.length) return null;

    const next = upcomingWithDates[0];
    const diffDays = Math.ceil((next.parsedDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    let text = '';
    if (diffDays === 0) text = 'Today!';
    else if (diffDays === 1) text = 'Tomorrow';
    else text = `in ${diffDays} days`;

    return {
      nextExam: next.exam,
      diffDays,
      text,
      targetDate: next.parsedDate
    };
  }, [scheduledExams]);

  const handleDownloadHallTicket = async () => {
    try {
      setDownloadingPdf(true);
      const res = await authFetch(`${API_URL}/api/v2/sync/hall-ticket/download`);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        alert(errJson.error || 'Failed to download official hall ticket PDF');
        return;
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;

      let filename = `HallTicket_${(netId || 'student').toUpperCase()}.pdf`;
      const cd = res.headers.get('Content-Disposition') || res.headers.get('content-disposition');
      if (cd) {
        const m = cd.match(/filename=["']?([^"';]+)["']?/i);
        if (m && m[1]) filename = m[1].trim();
      }
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(err.message || 'Error downloading hall ticket');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const mergeExamsWithSavedSeats = (incoming: ExamItem[]) => {
    try {
      const savedSeatsRaw = localStorage.getItem('unfugly_cached_exam_seats');
      const savedSeats: Record<string, { hallNo?: string; seatNo?: string }> = savedSeatsRaw ? JSON.parse(savedSeatsRaw) : {};
      
      // Update savedSeats with any valid seats present in incoming
      incoming.forEach(ex => {
        const code = (ex.courseCode || ex.course_code || '').trim().toUpperCase();
        const date = (ex.dateSession || ex.date_session || '').trim();
        const key = `${code}_${date}`;
        const seat = (ex.seatNo || ex.seat_no || '').trim();
        const hall = (ex.hallNo || ex.hall_no || '').trim();
        if (seat && seat !== 'TBA' && seat !== '-') {
          savedSeats[key] = { seatNo: seat, hallNo: hall };
        }
      });
      localStorage.setItem('unfugly_cached_exam_seats', JSON.stringify(savedSeats));

      // Enrich incoming exams from savedSeats
      return incoming.map(ex => {
        const code = (ex.courseCode || ex.course_code || '').trim().toUpperCase();
        const date = (ex.dateSession || ex.date_session || '').trim();
        const key = `${code}_${date}`;
        const saved = savedSeats[key];
        const curSeat = (ex.seatNo || ex.seat_no || '').trim();
        const curHall = (ex.hallNo || ex.hall_no || '').trim();

        const effectiveSeat = (curSeat && curSeat !== 'TBA' && curSeat !== '-') ? curSeat : (saved?.seatNo || curSeat || 'TBA');
        const effectiveHall = (curHall && curHall !== 'TBA' && curHall !== '-') ? curHall : (saved?.hallNo || curHall || 'TBA');

        return {
          ...ex,
          seatNo: effectiveSeat,
          seat_no: effectiveSeat,
          hallNo: effectiveHall,
          hall_no: effectiveHall,
        };
      });
    } catch {
      return incoming;
    }
  };

  const loadExamsFromCache = () => {
    const entry = getCachedUserEntry();
    if (entry?.data) {
      const parsed = entry.data;
      const list = parsed?.examTimetable || parsed?.exam_timetable || [];
      if (Array.isArray(list) && list.length > 0) {
        setExams(mergeExamsWithSavedSeats(list));
        setLoading(false);
      }
      if (parsed?.profileData) setProfileData(parsed.profileData);
      if (parsed?.hallTicket || parsed?.hall_ticket) setHallTicket(parsed.hallTicket || parsed.hall_ticket);
      if (parsed?.netId || entry.netId) setNetId(parsed?.netId || entry.netId);
    }

    const cachedCal = localStorage.getItem('unfuglyData_calendar');
    if (cachedCal) {
      try {
        setCalendarData(JSON.parse(cachedCal));
      } catch (e) {}
    }
  };

  const fetchFreshExams = async (isManualRefresh = false) => {
    try {
      setRefreshing(true);
      let data: any = null;
      if (isManualRefresh) {
        // Scoped sync: Only scrape and refresh exams & hall ticket from Student Portal
        try {
          const syncRes = await authFetch(`${API_URL}/api/v2/sync/all?scope=exams`, { method: 'POST' });
          if (syncRes.ok) {
            data = await syncRes.json();
          }
        } catch (_) {}
      }

      if (!data) {
        const res = await authFetch(`${API_URL}/api/v2/user/data`);
        data = await res.json();
      }

      if (data && (data.success || data.attendanceData || data.examTimetable)) {
        const list = data.examTimetable || data.exam_timetable || [];
        const merged = mergeExamsWithSavedSeats(list);
        setExams(merged);
        if (data.profileData) setProfileData(data.profileData);
        if (data.hallTicket || data.hall_ticket) setHallTicket(data.hallTicket || data.hall_ticket);
        if (data.netId) setNetId(data.netId);

        // Update local student cache with merged exams
        const entry = getCachedUserEntry();
        if (entry?.key && entry?.data) {
          try {
            const parsed = { ...entry.data, examTimetable: merged, exam_timetable: merged };
            localStorage.setItem(entry.key, JSON.stringify(parsed));
          } catch (_) {}
        }
      }
    } catch (e) {
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadExamsFromCache();
    fetchFreshExams(false);
  }, []);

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
          <BookOpen className="w-4 h-4 text-gray-400" /> Exam Timetable
        </h1>
        <button
          onClick={() => fetchFreshExams(true)}
          disabled={refreshing}
          className="p-2 text-gray-400 hover:text-white rounded-lg hover:bg-[#2a2a2a] transition-colors cursor-pointer"
          title="Refresh exams"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-white' : ''}`} />
        </button>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl w-full mx-auto px-4 mt-6 space-y-6 pb-8">
        {/* Top Hall Ticket Status Banner */}
        <div className={`p-4 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-md ${
          hallTicket?.isIssued 
            ? 'bg-emerald-500/10 border-emerald-500/30' 
            : 'bg-[#1e1e1e] border-[#333]'
        }`}>
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-lg ${hallTicket?.isIssued ? 'bg-emerald-500/20 text-emerald-400' : 'bg-[#2a2a2a] text-gray-400'}`}>
              <BookOpen className="w-5 h-5 text-gray-300" />
            </div>
              <div>
                <div className="text-sm font-bold text-white flex items-center gap-2">
                  <span>University Exam Hall Ticket</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    hallTicket?.isIssued ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-gray-800 text-gray-400 border border-gray-700'
                  }`}>
                    {hallTicket?.isIssued ? 'Released' : 'Not Released'}
                  </span>
                </div>
                <p className="text-xs text-gray-400 mt-0.5">
                  {hallTicket?.isIssued 
                    ? 'Your official SRMIST exam hall ticket has been released and is available for download.' 
                    : 'Official hall ticket will be made available here once released by the Controller of Examinations.'}
                </p>
              </div>
            </div>
            {hallTicket?.isIssued ? (
              <button
                onClick={handleDownloadHallTicket}
                disabled={downloadingPdf}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold rounded-lg text-xs transition-colors flex items-center gap-2 shrink-0 cursor-pointer shadow-lg"
              >
                <Download className={`w-4 h-4 ${downloadingPdf ? 'animate-bounce' : ''}`} />
                <span>{downloadingPdf ? 'Generating PDF...' : 'Download Official PDF (1-Click)'}</span>
              </button>
            ) : (
              <button
                onClick={handleDownloadHallTicket}
                disabled={downloadingPdf}
                className="px-3 py-1.5 bg-[#2a2a2a] hover:bg-[#333] border border-[#444] text-gray-300 hover:text-white rounded-lg text-xs transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
                title="Check & Download official PDF if available on portal"
              >
                <Download className="w-3.5 h-3.5 text-gray-400" />
                <span>Check & Download PDF</span>
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-white tracking-tight">University Examinations</h2>
              <p className="text-xs text-gray-400 mt-0.5">
                Official schedule published by Controller of Examinations (SRMIST)
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {nextExamInfo && (
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-gray-300" />
                  <span>Next exam: {nextExamInfo.text}</span>
                </span>
              )}
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-brand/20 text-brand-light border border-brand/30">
                {scheduledExams.length} {scheduledExams.length === 1 ? 'Paper' : 'Papers'} Scheduled
              </span>
            </div>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map(i => (
                <div key={i} className="h-28 rounded-xl bg-[#1e1e1e] border border-[#333] animate-pulse"></div>
              ))}
            </div>
          ) : exams.length > 0 ? (
            <div className="grid grid-cols-1 gap-4">
              {exams.map((exam, idx) => {
                const code = exam.courseCode || exam.course_code || 'COURSE';
                const title = exam.courseTitle || exam.course_title || 'University Course';
                const dateSession = exam.dateSession || exam.date_session || '';
                const hall = exam.hallNo || exam.hall_no || 'TBA';
                const seat = exam.seatNo || exam.seat_no || 'TBA';
                const sem = exam.semester || '';

                const isFullyInternal = dateSession === '- -' || dateSession === '-' || !dateSession ||
                  code.toUpperCase().endsWith('P') || code.toUpperCase().endsWith('L') || code.toUpperCase().includes('LEM') || code.toUpperCase().includes('GNM') || title.toUpperCase().includes('ART');

                const isNextUpcoming = !isFullyInternal && nextExamInfo?.nextExam &&
                  ((code === (nextExamInfo.nextExam.courseCode || nextExamInfo.nextExam.course_code)) &&
                   (dateSession === (nextExamInfo.nextExam.dateSession || nextExamInfo.nextExam.date_session)));

                return (
                  <div
                    key={idx}
                    className={`rounded-xl p-5 shadow-lg transition-all duration-200 relative overflow-hidden ${
                      isNextUpcoming
                        ? 'bg-gradient-to-br from-[#1e2535] to-[#1e1e1e] border-2 border-brand ring-2 ring-brand/30 shadow-[0_0_25px_color-mix(in_srgb,var(--ac)_20%,transparent)]'
                        : 'bg-[#1e1e1e] border border-[#333] hover:border-[#444]'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-[#2d2d2d] pb-3 mb-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-brand-light font-mono">{code}</span>
                          {sem && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#2a2a2a] text-gray-300 border border-[#3a3a3a]">
                              Sem {sem}
                            </span>
                          )}
                          {isNextUpcoming && (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-brand text-white flex items-center gap-1 shadow-sm">
                              <Zap className="w-3 h-3 fill-white" /> Next Exam ({nextExamInfo.text})
                            </span>
                          )}
                          {isFullyInternal && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-400/10 text-amber-400 border border-amber-400/30">
                              Fully Internal
                            </span>
                          )}
                        </div>
                        <h3 className="text-base font-semibold text-white mt-1">{title}</h3>
                      </div>

                      {!isFullyInternal && (
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#252525] border border-[#3a3a3a]">
                          <Clock className="w-4 h-4 text-amber-400" />
                          <span className="text-xs font-semibold text-white">{dateSession}</span>
                        </div>
                      )}
                    </div>

                    {isFullyInternal ? (
                      <div className="text-xs text-gray-400 italic py-1">
                        Continuous internal assessment / practical evaluation. No written end-semester hall examination.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                        <div>
                          <span className="text-gray-400 block">Hall No.</span>
                          <span className="font-bold text-white text-sm flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3.5 h-3.5 text-brand" /> {hall}
                          </span>
                        </div>
                        <div>
                          <span className="text-gray-400 block">Seat No.</span>
                          <span className="font-bold text-white text-sm flex items-center gap-1 mt-0.5">
                            <Hash className="w-3.5 h-3.5 text-purple-400" /> {seat}
                          </span>
                        </div>
                        <div>
                          <span className="text-gray-400 block">Reporting Time</span>
                          <span className="font-semibold text-gray-200 mt-0.5 block">
                            {dateSession.includes('AN') ? '01:00 PM' : '09:00 AM'}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-[#1e1e1e] border border-[#333] rounded-2xl p-10 text-center space-y-4 shadow-xl">
              <div className="w-16 h-16 rounded-full bg-[#2a2a2a] border border-[#444] mx-auto flex items-center justify-center text-gray-400">
                <Sparkles className="w-8 h-8 text-brand" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-white">No Upcoming Exams Scheduled</h3>
                <p className="text-sm text-gray-400 max-w-md mx-auto">
                  No end-semester or mid-term examination timetable has been published on Student Portal by the Controller of Examinations for this cycle yet.
                </p>
              </div>
              <div className="pt-2">
                <button
                  onClick={() => router.push('/dashboard')}
                  className="px-5 py-2.5 bg-brand hover:bg-brand-dark text-white font-semibold rounded-xl text-sm transition-colors cursor-pointer"
                >
                  Back to Dashboard
                </button>
              </div>
            </div>
          )}
        </main>
    </div>
  );
}
