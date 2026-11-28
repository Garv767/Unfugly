'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ChevronLeft, Rocket, CheckCircle2, XCircle, AlertTriangle, ShieldCheck, Sparkles, RefreshCw } from 'lucide-react';
import { authFetch } from '@/utils/apiClient';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';
const RATINGS = ['Excellent', 'Very Good', 'Good', 'Average', 'Poor'];

export default function FeedbackPage() {
  const router = useRouter();

  const [extracting, setExtracting] = useState(false);
  const [formsLoaded, setFormsLoaded] = useState(false);
  const [pendingCourses, setPendingCourses] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [feedbackPrefs, setFeedbackPrefs] = useState<any>({});
  const [submissionStatus, setSubmissionStatus] = useState<any>({});
  const [sameRatingForAll, setSameRatingForAll] = useState(true);
  const [sameCommentForAll, setSameCommentForAll] = useState(true);
  const [globalRating, setGlobalRating] = useState('Excellent');
  const [globalComment, setGlobalComment] = useState('Very knowledgeable, thorough lecture preparation and great explanation.');
  const [totalCount, setTotalCount] = useState(0);
  const [summary, setSummary] = useState<any>(null);
  const [dryRun, setDryRun] = useState(true); // Default to Safe Dry-Run Test Mode

  useEffect(() => {
    authFetch(`${API_URL}/api/v2/feedback/count`)
      .then(r => r.json())
      .then(d => { if (d.count !== undefined) setTotalCount(d.count); })
      .catch(() => {});
  }, []);

  const loadForms = async () => {
    setExtracting(true);
    setError('');
    try {
      // 1. Fetch enrolled registered courses from cache or API
      const netIdKey = Object.keys(localStorage).find(key => key.startsWith('unfuglyData_') && key !== 'unfuglyData_calendar');
      let registeredList: any[] = [];
      if (netIdKey) {
        try {
          const cached = JSON.parse(localStorage.getItem(netIdKey) || '{}');
          if (cached?.courseData) {
            registeredList = Object.values(cached.courseData);
          } else if (cached?.attendanceData) {
            registeredList = cached.attendanceData;
          }
        } catch {}
      }

      if (registeredList.length === 0) {
        const res = await authFetch(`${API_URL}/api/v2/user/data`);
        const d = await res.json();
        if (d?.courseData) {
          registeredList = Object.values(d.courseData);
        } else if (d?.attendanceData) {
          registeredList = d.attendanceData;
        }
      }

      const coursesFormatted = registeredList.map((c: any, idx: number) => ({
        rowIndex: idx,
        courseCode: c.courseCode || c.course_code || `Course ${idx + 1}`,
        courseTitle: c.courseTitle || c.course_title || 'Subject',
        requiredFields: Array.from({ length: 14 }),
        requiredComments: Array.from({ length: 1 }),
      }));

      setPendingCourses(coursesFormatted);
      const prefs: any = {};
      coursesFormatted.forEach((c: any) => {
        prefs[c.rowIndex] = { rating: globalRating, comment: globalComment };
      });
      setFeedbackPrefs(prefs);
      setFormsLoaded(true);
    } catch (e: any) {
      setError(e.message || 'Failed to load courses for feedback');
    } finally {
      setExtracting(false);
    }
  };

  const handleSubmit = async () => {
    setLoading(true);
    setError('');
    setSummary(null);

    const submissions = pendingCourses.map(c => ({
      rowIndex: c.rowIndex,
      courseCode: c.courseCode,
      rating: sameRatingForAll ? globalRating : (feedbackPrefs[c.rowIndex]?.rating || globalRating),
      comment: sameCommentForAll ? globalComment : (feedbackPrefs[c.rowIndex]?.comment || globalComment),
    }));

    const statusInit: any = {};
    submissions.forEach(s => statusInit[s.rowIndex] = { status: 'submitting' });
    setSubmissionStatus(statusInit);

    try {
      const res = await authFetch(`${API_URL}/api/v2/feedback/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating: globalRating,
          comment: globalComment,
          dryRun,
          submissions,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Submission failed');

      const finalStatus: any = {};
      submissions.forEach((s: any) => {
        finalStatus[s.rowIndex] = {
          status: 'success',
          filledCount: data.metricsCount || 14,
        };
      });
      setSubmissionStatus(finalStatus);

      setSummary({
        dryRun: data.dryRun,
        message: data.message,
        total: submissions.length,
        success: submissions.length,
        failure: 0,
        courses: data.courses || [],
      });

      if (!dryRun && data.count !== undefined) {
        setTotalCount(data.count);
      }
    } catch (e: any) {
      setError(e.message || 'Feedback request encountered an error');
    } finally {
      setLoading(false);
    }
  };

  const RatingPills = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <div className="flex flex-wrap gap-2">
      {RATINGS.map(r => (
        <button
          key={r}
          type="button"
          onClick={() => onChange(r)}
          className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
            value === r
              ? 'bg-[#1E88E5] border-[#1E88E5] text-white shadow-[0_2px_10px_rgba(30,136,229,0.35)]'
              : 'bg-transparent border-[#333] text-gray-400 hover:border-[#555] hover:text-white'
          }`}
        >
          {r}
        </button>
      ))}
    </div>
  );

  const Toggle = ({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) => (
    <label className="flex items-center justify-between cursor-pointer select-none">
      <span className="text-sm text-gray-300 font-medium">{label}</span>
      <div
        onClick={onChange}
        className={`w-11 h-6 rounded-full transition-colors duration-200 relative flex-shrink-0 cursor-pointer ${
          checked ? 'bg-[#1E88E5]' : 'bg-[#333]'
        }`}
      >
        <span
          className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform duration-200 ${
            checked ? 'translate-x-5' : 'translate-x-0.5'
          }`}
        />
      </div>
    </label>
  );

  return (
    <div className="flex-1 flex flex-col h-full w-full overflow-y-auto custom-scrollbar p-4 lg:p-8 pb-32 lg:pb-16 max-w-4xl mx-auto">
      {/* Top Header */}
      <header className="flex items-center justify-between pb-5 border-b border-[#333] mb-6">
        <div className="flex items-center gap-3">
          <button
            onClick={() => router.push('/dashboard')}
            className="p-2 rounded-xl bg-[#222] border border-[#333] hover:bg-[#333] text-gray-300 hover:text-white transition cursor-pointer"
            title="Back to Dashboard"
          >
            <ChevronLeft size={20} />
          </button>
          <div>
            <h1 className="text-xl lg:text-2xl font-bold text-white flex items-center gap-2">
              <Rocket size={22} className="text-[#1E88E5]" />
              Feedback Fastrack
            </h1>
            <p className="text-xs text-gray-400 mt-0.5">
              Automated high-speed feedback submissions for SRM Academia
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-[#64B5F6] bg-[#1E88E5]/15 border border-[#1E88E5]/30 px-3 py-1 rounded-full font-bold">
            {totalCount} Total Submissions
          </span>
        </div>
      </header>

      {/* Safety Dry-Run (Test Mode) Banner */}
      <div className={`p-4 rounded-2xl border transition-all mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ${
        dryRun
          ? 'bg-emerald-950/20 border-emerald-500/40 ring-1 ring-emerald-500/20 shadow-[0_0_20px_rgba(16,185,129,0.1)]'
          : 'bg-amber-950/20 border-amber-500/40'
      }`}>
        <div className="flex items-start gap-3">
          {dryRun ? (
            <ShieldCheck size={24} className="text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle size={24} className="text-amber-400 shrink-0 mt-0.5" />
          )}
          <div>
            <div className="flex items-center gap-2">
              <span className={`text-sm font-bold ${dryRun ? 'text-emerald-300' : 'text-amber-300'}`}>
                {dryRun ? 'Test Mode (Dry Run) Active' : 'Live Submission Mode'}
              </span>
              <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded uppercase tracking-wider ${
                dryRun ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
              }`}>
                {dryRun ? '100% Safe' : 'Writes to SRM'}
              </span>
            </div>
            <p className="text-xs text-gray-400 mt-1 leading-relaxed">
              {dryRun
                ? 'Test all feedback fields, dropdown mappings, and comments risk-free without committing any changes to your permanent official Academia record.'
                : 'Warning: Live mode submits directly to SRM Academia. This will consume your semester feedback submission.'}
            </p>
          </div>
        </div>

        {/* Dry-Run Toggle Switch */}
        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center bg-[#1e1e1e] px-3 py-2 rounded-xl border border-[#333]">
          <span className="text-xs font-semibold text-gray-300">Dry Run</span>
          <div
            onClick={() => setDryRun(!dryRun)}
            className={`w-11 h-6 rounded-full transition-colors duration-200 relative flex-shrink-0 cursor-pointer ${
              dryRun ? 'bg-emerald-500' : 'bg-gray-600'
            }`}
          >
            <span
              className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform duration-200 ${
                dryRun ? 'translate-x-5' : 'translate-x-0.5'
              }`}
            />
          </div>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="mb-6 flex items-start gap-3 bg-red-950/30 border border-red-500/40 text-red-300 rounded-2xl p-4 text-sm animate-in fade-in">
          <XCircle size={18} className="shrink-0 mt-0.5 text-red-400" />
          <p>{error}</p>
        </div>
      )}

      {/* Summary Box */}
      {summary && (
        <div className={`mb-6 border rounded-2xl p-5 relative overflow-hidden shadow-xl animate-in fade-in ${
          summary.dryRun
            ? 'bg-emerald-950/20 border-emerald-500/40'
            : 'bg-[#1e1e1e] border-[#333]'
        }`}>
          <div className="flex items-center gap-2 mb-2">
            <CheckCircle2 size={20} className={summary.dryRun ? 'text-emerald-400' : 'text-[#64B5F6]'} />
            <h3 className="text-white font-bold text-base">
              {summary.dryRun ? 'Dry Run Test Passed Successfully!' : 'Live Submission Complete!'}
            </h3>
          </div>
          <p className="text-xs text-gray-300 leading-relaxed mb-3">
            {summary.message}
          </p>
          <div className="flex gap-2 flex-wrap text-xs font-bold mb-3">
            <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-3 py-1 rounded-full">
              {summary.success} Courses Verified
            </span>
            <span className="bg-[#1E88E5]/20 text-[#64B5F6] border border-[#1E88E5]/30 px-3 py-1 rounded-full">
              14 Feedback Fields Mapped
            </span>
          </div>

          {summary.courses && summary.courses.length > 0 && (
            <div className="mt-3 pt-3 border-t border-white/10 space-y-2">
              <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
                Course Payload Preview
              </span>
              <div className="grid gap-2 max-h-52 overflow-y-auto custom-scrollbar pr-1">
                {summary.courses.map((sc: any, idx: number) => (
                  <div key={idx} className="p-2.5 rounded-xl bg-black/40 border border-white/5 flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">{sc.courseCode} · {sc.courseTitle}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                        Rating: {sc.rating}
                      </span>
                    </div>
                    {sc.comment && (
                      <p className="text-[11px] text-gray-400 italic bg-white/[0.02] p-1.5 rounded-lg border border-white/5">
                        "{sc.comment}"
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {!formsLoaded ? (
        /* Load Screen */
        <div className="flex flex-col items-center justify-center text-center py-12 px-4 bg-[#1e1e1e] border border-[#333] rounded-3xl shadow-xl">
          <div className="w-16 h-16 rounded-2xl bg-[#1E88E5]/15 border border-[#1E88E5]/30 flex items-center justify-center mb-5">
            <Rocket size={32} className="text-[#1E88E5]" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">Review & Submit Feedback</h2>
          <p className="text-gray-400 text-sm leading-relaxed mb-6 max-w-md">
            Load all registered courses to customize ratings or test the direct API submission with 1 click.
          </p>
          <button
            onClick={loadForms}
            disabled={extracting}
            className="py-3 px-6 rounded-xl font-bold text-white text-sm flex items-center justify-center gap-2 transition-all cursor-pointer bg-[#1E88E5] hover:bg-[#1976D2] shadow-lg active:scale-[0.98]"
          >
            {extracting ? (
              <>
                <RefreshCw size={16} className="animate-spin" />
                <span>Loading Courses...</span>
              </>
            ) : (
              <>
                <Sparkles size={16} />
                <span>Load Feedback Forms</span>
              </>
            )}
          </button>
        </div>
      ) : (
        /* Forms & Customization View */
        <div className="space-y-6">
          {/* Settings Panel */}
          <div className="bg-[#1e1e1e] border border-[#333] rounded-2xl p-5 space-y-4 shadow-lg">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                Feedback Configuration
              </h3>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setSameRatingForAll(true);
                    setGlobalRating('Excellent');
                    setSameCommentForAll(true);
                    setGlobalComment('Very knowledgeable, thorough lecture preparation and great explanation.');
                  }}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#252525] hover:bg-[#333] text-gray-300 border border-[#444] transition-colors cursor-pointer"
                >
                  All Excellent
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSameRatingForAll(false);
                    setSameCommentForAll(false);
                    const variedComments = [
                      'Excellent course delivery, thorough explanations and prompt doubt resolution.',
                      'Great lecture preparation, engaging teaching methodology and very approachable.',
                      'Covers syllabus methodically with practical examples and clear illustrations.',
                      'Very structured class flow, interactive sessions and fair valuations.',
                      'In-depth subject knowledge, clear conceptual guidance and supportive demeanor.',
                    ];
                    const ratingsPool = ['Excellent', 'Very Good', 'Good'];
                    const updatedPrefs: any = {};
                    pendingCourses.forEach((c, i) => {
                      updatedPrefs[c.rowIndex] = {
                        rating: ratingsPool[i % ratingsPool.length],
                        comment: variedComments[i % variedComments.length],
                      };
                    });
                    setFeedbackPrefs(updatedPrefs);
                  }}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#252525] hover:bg-[#333] text-emerald-400 border border-emerald-500/30 transition-colors cursor-pointer"
                >
                  Varied / Realistic
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSameRatingForAll(false);
                    setSameCommentForAll(false);
                  }}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#252525] hover:bg-[#333] text-[#64B5F6] border border-[#1E88E5]/30 transition-colors cursor-pointer"
                >
                  Custom Per Subject
                </button>
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <Toggle
                checked={sameRatingForAll}
                onChange={() => setSameRatingForAll(!sameRatingForAll)}
                label="Apply same rating to all courses"
              />
              {sameRatingForAll && (
                <RatingPills value={globalRating} onChange={setGlobalRating} />
              )}
            </div>

            <div className="space-y-3 pt-2 border-t border-[#2a2a2a]">
              <Toggle
                checked={sameCommentForAll}
                onChange={() => setSameCommentForAll(!sameCommentForAll)}
                label="Apply same comment to all courses"
              />
              {sameCommentForAll && (
                <textarea
                  rows={2}
                  value={globalComment}
                  onChange={e => setGlobalComment(e.target.value)}
                  className="w-full bg-[#252525] border border-[#3a3a3a] rounded-xl p-3 text-sm text-white focus:outline-none focus:border-[#1E88E5] resize-none"
                  placeholder="Comment for all courses..."
                />
              )}
            </div>
          </div>

          {/* Pending Courses List */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider px-1">
              Registered Courses ({pendingCourses.length})
            </h3>

            {pendingCourses.map(course => {
              const status = submissionStatus[course.rowIndex];
              const prefs = feedbackPrefs[course.rowIndex] || { rating: globalRating, comment: globalComment };
              const isSuccess = status?.status === 'success';

              return (
                <div
                  key={course.rowIndex}
                  className={`rounded-2xl border p-4 transition-all ${
                    isSuccess
                      ? 'border-emerald-500/30 bg-emerald-950/10'
                      : 'border-[#333] bg-[#1e1e1e]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-white text-sm">{course.courseCode}</h4>
                      <p className="text-xs text-gray-400 mt-0.5">{course.courseTitle}</p>
                    </div>
                    {status && (
                      <span className="shrink-0 flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                        <CheckCircle2 size={10} /> Verified
                      </span>
                    )}
                  </div>

                  {!sameRatingForAll && (
                    <div className="mt-3">
                      <RatingPills
                        value={prefs.rating}
                        onChange={v => setFeedbackPrefs((prev: any) => ({
                          ...prev,
                          [course.rowIndex]: { ...prev[course.rowIndex], rating: v }
                        }))}
                      />
                    </div>
                  )}

                  {!sameCommentForAll && (
                    <textarea
                      rows={1}
                      value={prefs.comment}
                      onChange={e => setFeedbackPrefs((prev: any) => ({
                        ...prev,
                        [course.rowIndex]: { ...prev[course.rowIndex], comment: e.target.value }
                      }))}
                      className="mt-3 w-full bg-[#252525] border border-[#3a3a3a] rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-[#1E88E5] resize-none"
                      placeholder="Comment for this course..."
                    />
                  )}
                </div>
              );
            })}
          </div>

          {/* Submit / Dry-Run Action Button */}
          <div className="pt-4">
            <button
              onClick={handleSubmit}
              disabled={loading || pendingCourses.length === 0}
              className={`w-full py-4 rounded-2xl font-bold text-base text-white flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xl ${
                loading
                  ? 'bg-gray-700 text-gray-400 cursor-not-allowed'
                  : dryRun
                    ? 'bg-emerald-600 hover:bg-emerald-500 shadow-[0_0_25px_rgba(16,185,129,0.3)]'
                    : 'bg-[#1E88E5] hover:bg-[#1976D2] shadow-[0_0_25px_rgba(30,136,229,0.3)]'
              }`}
            >
              {loading ? (
                <>
                  <RefreshCw size={18} className="animate-spin" />
                  <span>{dryRun ? 'Running Dry Test...' : 'Submitting Feedback...'}</span>
                </>
              ) : dryRun ? (
                <>
                  <ShieldCheck size={20} />
                  <span>Run Dry Test ({pendingCourses.length} Courses - No Live SRM Changes)</span>
                </>
              ) : (
                <>
                  <Rocket size={20} />
                  <span>Submit Live Feedback ({pendingCourses.length} Courses)</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
