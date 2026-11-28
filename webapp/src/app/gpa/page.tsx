'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useMemo } from 'react';
import { ChevronLeft, Award, TrendingUp, Calculator, Plus, Trash2, RotateCcw, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react';
import BottomNav from '@/components/BottomNav';
import DesktopSidebar from '@/components/DesktopSidebar';
import { authFetch } from '@/utils/apiClient';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

const GRADE_POINTS: Record<string, number> = {
  'O': 10,
  'A+': 9,
  'A': 8,
  'B+': 7,
  'B': 6,
  'C': 5,
  'P': 4,
  'F': 0,
};

interface CourseItem {
  id: string;
  code: string;
  title: string;
  credit: number;
  grade: string;
  obtainedMarks?: number;
  maxMarks?: number;
  isFullyInternal?: boolean;
}

function getHighestPossibleGrade(obtained: number, maxUploaded: number): string {
  if (maxUploaded <= 0) return 'O';
  const marksLost = Math.max(0, maxUploaded - obtained);
  const maxPossible = 100 - marksLost;

  if (maxPossible >= 91) return 'O';
  if (maxPossible >= 81) return 'A+';
  if (maxPossible >= 71) return 'A';
  if (maxPossible >= 61) return 'B+';
  if (maxPossible >= 56) return 'B';
  if (maxPossible >= 50) return 'C';
  return 'F';
}

function inferCourseCredit(courseCode: string, explicitCredit?: number | string | null): number {
  // 1. If explicit credit is provided from live Academia data, use it directly (no assuming)
  if (explicitCredit !== undefined && explicitCredit !== null && !isNaN(Number(explicitCredit))) {
    const num = Number(explicitCredit);
    if (num >= 0) return num;
  }

  const code = (courseCode || '').toUpperCase();
  // 2. Fallback only when explicit credit is absent
  if (code.includes('LEM') || code.includes('ART') || code.includes('VALUE EDUCATION') || code.includes('YOGA')) {
    return 0;
  }
  if (code.endsWith('J')) return 4;
  if (code.startsWith('21MAB') || code.startsWith('18MAB')) return 4;
  if (code.endsWith('T') || code.endsWith('P')) return 3;
  if (code.endsWith('L')) return 1;
  return 3;
}

function buildCourseItems(rawAttendance: any[], rawMarks: any[]): CourseItem[] {
  const marksMap = new Map<string, any>();
  if (Array.isArray(rawMarks)) {
    rawMarks.forEach(m => {
      const code = String(m.courseCode || m.CourseCode || '').trim().toUpperCase();
      if (code) marksMap.set(code, m);
    });
  }

  const items: CourseItem[] = [];
  const seen = new Set<string>();
  const sourceList = Array.isArray(rawAttendance) && rawAttendance.length > 0 ? rawAttendance : rawMarks;

  if (Array.isArray(sourceList)) {
    sourceList.forEach((c: any, idx: number) => {
      const rawCode = String(c.courseCode || c.course_code || `COURSE_${idx + 1}`).trim();
      const upperCode = rawCode.toUpperCase();
      if (seen.has(upperCode)) return;
      seen.add(upperCode);

      const markObj = marksMap.get(upperCode) || (rawMarks ? rawMarks.find((m: any) => String(m.courseCode || m.CourseCode || '').trim().toUpperCase() === upperCode) : null);
      
      const totalMaxMarks = Number(markObj?.totalMaxMarks ?? markObj?.TotalMaxMarks ?? 0);
      const totalObtainedMarks = Number(markObj?.totalObtainedMarks ?? markObj?.TotalObtainedMarks ?? 0);

      const courseTitle = c.courseTitle || c.course_title || markObj?.courseTitle || markObj?.CourseTitle || rawCode;
      const upperTitle = courseTitle.toUpperCase();
      const creditRaw = inferCourseCredit(upperCode, c.credit);

      const isFullyInternal = creditRaw === 0 || 
                              upperCode.startsWith('21LEM') || 
                              upperCode.includes('LEM') || 
                              upperCode.includes('GNP') ||
                              upperCode.endsWith('P') || 
                              upperCode.endsWith('L') || 
                              upperTitle.includes('ART') || 
                              upperTitle.includes('COMMUNITY') || 
                              upperTitle.includes('YOGA') ||
                              totalMaxMarks > 60;

      const initialGrade = totalMaxMarks > 0 ? getHighestPossibleGrade(totalObtainedMarks, totalMaxMarks) : 'O';

      items.push({
        id: `course-${idx}`,
        code: rawCode,
        title: courseTitle,
        credit: creditRaw,
        grade: initialGrade,
        obtainedMarks: totalMaxMarks > 0 ? totalObtainedMarks : undefined,
        maxMarks: totalMaxMarks > 0 ? totalMaxMarks : undefined,
        isFullyInternal
      });
    });
  }

  return items;
}

interface PastSemester {
  semester: number;
  sgpa: string;
  credits: string;
  officialCredits?: string;
}

export default function GpaPage() {
  const router = useRouter();
  const [netId, setNetId] = useState<string>('');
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
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [isPastRecordOpen, setIsPastRecordOpen] = useState(false);
  const [pastSemesters, setPastSemesters] = useState<PastSemester[]>([
    { semester: 1, sgpa: '', credits: '', officialCredits: '' },
    { semester: 2, sgpa: '', credits: '', officialCredits: '' },
    { semester: 3, sgpa: '', credits: '', officialCredits: '' },
    { semester: 4, sgpa: '', credits: '', officialCredits: '' },
  ]);

  const applyGpaRecord = (gpaRecord: any, cgpaOverrides: Record<string, number> = {}) => {
    if (!gpaRecord) return;
    if (Array.isArray(gpaRecord.semesters) && gpaRecord.semesters.length > 0) {
      const semList: PastSemester[] = gpaRecord.semesters.map((m: any) => {
        const semNum = Number(m.semester);
        const officialCr = String(m.credits ?? m.totalCredits ?? '');
        const delta = cgpaOverrides[String(semNum)] ?? 0;
        const baseNum = Number(officialCr) || 0;
        const effectiveCr = String(Math.max(0, baseNum + delta));
        return {
          semester: semNum,
          sgpa: String(m.sgpa || ''),
          credits: effectiveCr,
          officialCredits: officialCr
        };
      });
      setPastSemesters(semList);
    }
  };

  const handleSemesterCreditChange = async (semNum: number, newCreditsStr: string) => {
    const newCredNum = parseFloat(newCreditsStr) || 0;
    setPastSemesters(prev => prev.map(s => {
      if (s.semester === semNum) {
        return { ...s, credits: newCreditsStr };
      }
      return s;
    }));

    const targetSem = pastSemesters.find(s => s.semester === semNum);
    const baseCredits = parseFloat(targetSem?.officialCredits || targetSem?.credits || '0');
    const delta = newCredNum - baseCredits;

    try {
      await authFetch(`${API_URL}/api/v2/sync/user-overrides`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cgpa: { [String(semNum)]: delta }
        })
      });
    } catch (_) {}
  };

  const handleRefreshGpa = async () => {
    try {
      setRefreshing(true);
      const res = await authFetch(`${API_URL}/api/v2/sync/all?scope=gpa`, { method: 'POST' });
      if (res.ok) {
        const d = await res.json();
        if (d.gpaRecord || d.gpa_record) {
          applyGpaRecord(d.gpaRecord || d.gpa_record, d.userOverrides?.cgpa);
        }
        const freshList = buildCourseItems(d.attendanceData || [], d.marksData || []);
        if (freshList.length > 0) setCourses(freshList);
      }
    } catch (_) {}
    finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    // 1. Load user data from localStorage
    const netIdKey = Object.keys(localStorage).find(key => key.startsWith('unfuglyData_') && key !== 'unfuglyData_calendar');
    let loadedCourses: CourseItem[] = [];
    let currentNetId = '';

    if (netIdKey) {
      const cachedStr = localStorage.getItem(netIdKey);
      if (cachedStr) {
        try {
          const parsed = JSON.parse(cachedStr);
          currentNetId = parsed?.netId || '';
          setNetId(currentNetId);
          if (parsed?.profileData) setProfileData(parsed.profileData);

          if (parsed?.gpaRecord || parsed?.gpa_record) {
            applyGpaRecord(parsed.gpaRecord || parsed.gpa_record, parsed?.userOverrides?.cgpa);
          }

          loadedCourses = buildCourseItems(parsed?.attendanceData || [], parsed?.marksData || []);
        } catch (e) {}
      }
    }

    const cachedCal = localStorage.getItem('unfuglyData_calendar');
    if (cachedCal) {
      try {
        setCalendarData(JSON.parse(cachedCal));
      } catch (e) {}
    }

    if (loadedCourses.length > 0) {
      setCourses(loadedCourses);
    }

    // 2. Fresh bundle fetch from API
    authFetch(`${API_URL}/api/v2/user/data`)
      .then(res => res.json())
      .then(d => {
        if (d.success) {
          if (d.profileData) setProfileData(d.profileData);
          if (d.netId) setNetId(d.netId);
          if (d.gpaRecord || d.gpa_record) {
            applyGpaRecord(d.gpaRecord || d.gpa_record, d.userOverrides?.cgpa);
          }

          const freshList = buildCourseItems(d.attendanceData || [], d.marksData || []);
          if (freshList.length > 0) {
            setCourses(freshList);
          }
        }
      })
      .catch(() => {});
  }, []);

  // Save GPA pastSemesters to localStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem(`unfugly_gpa_${netId || 'default'}`, JSON.stringify(pastSemesters));
    }
  }, [pastSemesters, netId]);

  // Current semester SGPA calculation
  const { currentSgpa, currentCredits, totalGradePoints } = useMemo(() => {
    let credSum = 0;
    let gpSum = 0;
    courses.forEach(c => {
      const cred = Number(c.credit) || 0;
      const gp = GRADE_POINTS[c.grade] ?? 0;
      credSum += cred;
      gpSum += cred * gp;
    });
    const sgpa = credSum > 0 ? (gpSum / credSum) : 0;
    return {
      currentSgpa: Number(sgpa.toFixed(2)),
      currentCredits: credSum,
      totalGradePoints: gpSum
    };
  }, [courses]);

  // Unified past summary (uneditable header calculated from past semesters)
  const computedPastSummary = useMemo(() => {
    let totCreds = 0;
    let totPoints = 0;
    let filledCount = 0;
    pastSemesters.forEach(s => {
      const sg = parseFloat(s.sgpa);
      const cr = parseFloat(s.credits);
      if (!isNaN(sg) && !isNaN(cr) && cr > 0) {
        totCreds += cr;
        totPoints += sg * cr;
        filledCount++;
      }
    });
    const cg = totCreds > 0 ? (totPoints / totCreds).toFixed(2) : '0.00';
    return { totCreds, cg, filledCount };
  }, [pastSemesters]);

  // Completed semesters only (skip empty future semesters)
  const completedSemesters = useMemo(() => {
    const list = pastSemesters.filter(s => s.sgpa && parseFloat(s.sgpa) > 0);
    return list.length > 0 ? list : pastSemesters.slice(0, 1);
  }, [pastSemesters]);

  // Cumulative CGPA calculation
  const predictedCgpa = useMemo(() => {
    const pCgpa = parseFloat(computedPastSummary.cg);
    const pCreds = computedPastSummary.totCreds;

    if (isNaN(pCgpa) || pCreds <= 0) {
      return currentSgpa;
    }

    const prevPoints = pCgpa * pCreds;
    const totalPoints = prevPoints + totalGradePoints;
    const totalCreditsSum = pCreds + currentCredits;

    if (totalCreditsSum <= 0) return null;
    const result = totalPoints / totalCreditsSum;
    return Number(result.toFixed(2));
  }, [computedPastSummary, totalGradePoints, currentCredits, currentSgpa]);

  // Handle grade change
  const handleGradeChange = (id: string, newGrade: string) => {
    setCourses(prev => prev.map(c => c.id === id ? { ...c, grade: newGrade } : c));
  };

  // Handle credit change
  const handleCreditChange = (id: string, newCredit: number) => {
    setCourses(prev => prev.map(c => c.id === id ? { ...c, credit: newCredit } : c));
  };

  // Add course
  const addCourse = () => {
    const newId = `custom-${Date.now()}`;
    setCourses(prev => [
      ...prev,
      { id: newId, code: 'NEW_COURSE', title: 'Custom Elective / Course', credit: 3, grade: 'A+' }
    ]);
  };

  // Remove course
  const removeCourse = (id: string) => {
    setCourses(prev => prev.filter(c => c.id !== id));
  };

  return (
    <div className="min-h-screen bg-[#121212] text-white flex flex-col lg:flex-row font-sans overflow-hidden">
      {/* Desktop Sidebar on Laptop/Desktop View */}
      <DesktopSidebar
        profileData={profileData}
        calendarData={calendarData}
        netId={netId}
        activePage="gpa"
      />

      <div className="flex-1 flex flex-col h-screen overflow-y-auto custom-scrollbar pb-24 lg:pb-12">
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
            <Award className="w-4 h-4 text-amber-400" /> SGPA & CGPA Simulator
          </h1>
          <button
            onClick={handleRefreshGpa}
            disabled={refreshing}
            className="p-2 text-gray-400 hover:text-white rounded-lg hover:bg-[#2a2a2a] transition-colors cursor-pointer"
            title="Refresh grades, credits & GPA records"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-amber-400' : ''}`} />
          </button>
        </header>

        {/* Main Content */}
        <main className="max-w-4xl w-full mx-auto px-4 mt-6 space-y-6">
          {/* Metric Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Current Predicted SGPA */}
            <div className="bg-gradient-to-br from-[#1e1e1e] to-[#252525] border border-[#333] rounded-2xl p-6 shadow-xl relative overflow-hidden">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Current Semester SGPA</span>
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-[#1E88E5]/20 text-[#64B5F6] border border-[#1E88E5]/30">
                  {currentCredits} Credits
                </span>
              </div>
              <div className="flex items-baseline gap-3 mt-3">
                <span className="text-4xl sm:text-5xl font-black text-transparent bg-clip-text bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-200">
                  {currentSgpa.toFixed(2)}
                </span>
                <span className="text-sm text-gray-400 font-medium">/ 10.00</span>
              </div>
              <div className="text-xs text-gray-400 mt-2 flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                <span>Based on {courses.length} enrolled subjects</span>
              </div>
            </div>

            {/* Cumulative CGPA Simulator */}
            <div className="bg-gradient-to-br from-[#1e1e1e] to-[#252525] border border-[#333] rounded-2xl p-6 shadow-xl relative overflow-hidden">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Projected Cumulative CGPA</span>
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                  Overall
                </span>
              </div>
              <div className="flex items-baseline gap-3 mt-3">
                <span className="text-4xl sm:text-5xl font-black text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-teal-200">
                  {predictedCgpa !== null ? predictedCgpa.toFixed(2) : currentSgpa.toFixed(2)}
                </span>
                <span className="text-sm text-gray-400 font-medium">/ 10.00</span>
              </div>
              <div className="text-xs text-gray-400 mt-2">
                {predictedCgpa !== null && parseFloat(computedPastSummary.cg) > 0 ? (
                  <span className="text-emerald-400 font-semibold">
                    Shift: {computedPastSummary.cg} → {predictedCgpa.toFixed(2)} ({predictedCgpa >= parseFloat(computedPastSummary.cg) ? `+${(predictedCgpa - parseFloat(computedPastSummary.cg)).toFixed(2)}` : (predictedCgpa - parseFloat(computedPastSummary.cg)).toFixed(2)})
                  </span>
                ) : (
                  <span>Auto-computed from completed semesters below</span>
                )}
              </div>
            </div>
          </div>

          {/* Unified Previous Cumulative & Completed Semesters Record Accordion (Closed by default) */}
          <div className="bg-[#1e1e1e] border border-[#333] rounded-xl overflow-hidden shadow-lg transition-all duration-200">
            <button
              type="button"
              onClick={() => setIsPastRecordOpen(!isPastRecordOpen)}
              className="w-full p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-left hover:bg-[#252525]/50 transition-colors cursor-pointer select-none"
            >
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-[#1E88E5]/10 text-[#64B5F6] border border-[#1E88E5]/20 shrink-0">
                  <Calculator className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-white uppercase tracking-wider">
                      Previous Cumulative Record {completedSemesters.length > 0 ? `(Semesters 1–${completedSemesters.length})` : ''}
                    </h2>
                    {isPastRecordOpen ? (
                      <ChevronUp className="w-4 h-4 text-gray-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-gray-400" />
                    )}
                  </div>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {isPastRecordOpen 
                      ? 'Cumulative values are auto-computed. Adjust individual semester credits below if any non-CGPA courses are excluded.' 
                      : 'Click to expand and adjust individual semester credits'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                <div className="px-3 py-1.5 rounded-lg bg-[#252525] border border-[#3a3a3a] text-right">
                  <span className="text-[10px] text-gray-400 block font-semibold uppercase">Cumulative CGPA</span>
                  <span className="text-sm font-bold text-emerald-400 font-mono">{computedPastSummary.cg} / 10.00</span>
                </div>
                <div className="px-3 py-1.5 rounded-lg bg-[#252525] border border-[#3a3a3a] text-right">
                  <span className="text-[10px] text-gray-400 block font-semibold uppercase">Total Credits</span>
                  <span className="text-sm font-bold text-[#64B5F6] font-mono">{computedPastSummary.totCreds}</span>
                </div>
              </div>
            </button>

            {/* Grid of completed semesters only (shown when accordion is open) */}
            {isPastRecordOpen && (
              <div className="p-4 sm:p-5 pt-0 border-t border-[#2d2d2d] space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 pt-3">
                  {completedSemesters.map((sem) => (
                    <div key={sem.semester} className="p-3.5 rounded-xl bg-[#252525] border border-[#3a3a3a] space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">Semester {sem.semester}</span>
                        <span className="text-xs font-mono font-bold text-amber-400 px-2 py-0.5 rounded bg-amber-400/10 border border-amber-400/20">
                          {sem.sgpa ? `${sem.sgpa} SGPA` : 'N/A'}
                        </span>
                      </div>
                      <div>
                        <label className="block text-[11px] text-gray-400 mb-1 font-medium">Credits Earned (Editable):</label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={sem.credits}
                          onChange={(e) => handleSemesterCreditChange(sem.semester, e.target.value)}
                          placeholder="Credits"
                          className="w-full bg-[#121212] border border-[#444] rounded-lg px-2.5 py-1.5 text-xs text-white font-bold focus:outline-none focus:border-[#1E88E5]"
                          title="Tweak credit count if any courses are not accounted in CGPA calculation"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

        {/* Current Semester Course List & Grade Selectors */}
        <div className="bg-[#1e1e1e] border border-[#333] rounded-xl p-5 shadow-lg space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-white">Current Semester Courses</h2>
              <p className="text-xs text-gray-400 mt-0.5">Select your expected or target grade for each subject</p>
            </div>
            <button
              onClick={addCourse}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#2a2a2a] hover:bg-[#333] border border-[#444] rounded-lg text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#1E88E5]" /> Add Subject
            </button>
          </div>

          <div className="space-y-2.5">
            {courses.map((c) => (
              <div
                key={c.id}
                className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-3.5 rounded-xl bg-[#252525] border border-[#3a3a3a] gap-3"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-[#64B5F6]">{c.code}</span>
                    <span className="text-[11px] text-gray-400 px-2 py-0.5 rounded bg-[#1e1e1e] border border-[#444]">
                      {c.credit} {c.credit === 1 ? 'Credit' : 'Credits'}
                    </span>
                    {c.isFullyInternal && (
                      <span className="text-[10px] font-bold text-amber-400 px-2 py-0.5 rounded bg-amber-400/10 border border-amber-400/30">
                        Fully Internal
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-semibold text-white truncate mt-0.5">{c.title}</div>
                  <div className="text-xs text-gray-400 mt-1 flex items-center gap-2">
                    {c.maxMarks !== undefined && c.maxMarks > 0 ? (
                      <span>Marks Uploaded: <b className="text-emerald-400 font-medium">{c.obtainedMarks}</b> / {c.maxMarks}</span>
                    ) : (
                      <span className="text-gray-500">Marks Uploaded: <span className="italic">Not yet uploaded</span></span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                  {/* Credit Selector */}
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-gray-400 hidden sm:inline">Cr:</span>
                    <select
                      value={c.credit}
                      onChange={(e) => handleCreditChange(c.id, Number(e.target.value))}
                      className="bg-[#121212] border border-[#444] text-white text-xs rounded-lg px-2 py-1.5 focus:outline-none focus:border-[#1E88E5]"
                    >
                      {[0, 1, 2, 3, 4, 5].map(cr => (
                        <option key={cr} value={cr}>{cr}</option>
                      ))}
                    </select>
                  </div>

                  {/* Grade Selector */}
                  <select
                    value={c.grade}
                    onChange={(e) => handleGradeChange(c.id, e.target.value)}
                    className="bg-[#121212] border border-[#444] text-amber-400 font-bold text-sm rounded-lg px-3 py-1.5 focus:outline-none focus:border-amber-400"
                  >
                    {Object.keys(GRADE_POINTS).map(g => (
                      <option key={g} value={g}>
                        {g} ({GRADE_POINTS[g]} pts)
                      </option>
                    ))}
                  </select>

                  <button
                    onClick={() => removeCourse(c.id)}
                    className="p-1.5 text-gray-500 hover:text-red-400 transition-colors cursor-pointer"
                    title="Remove subject"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>

      <BottomNav />
      </div>
    </div>
  );
}
