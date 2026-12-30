'use client';

import { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { authFetch } from '@/utils/apiClient';
import { useModalFocus } from '@/utils/useModalFocus';
import { FEATURE_FLAGS } from '@/utils/featureFlags';
import {
  OdmlEntry,
  OdmlCategory,
  loadOdmlEntries,
  saveOdmlEntries,
  makeOdmlId,
  simulateAttendance,
  CoursePrediction,
  AttendanceInput,
  isValidYmd,
  todayYmd,
  ODML_HOURS_MAX,
  ODML_REASON_MAX,
} from '@/utils/odml';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface AttendancePredictProps {
  attendanceData: AttendanceInput[];
  courseData: unknown;
  timetable?: unknown;
}

export default function AttendancePredict({ attendanceData, courseData, timetable }: AttendancePredictProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalFocus(dialogRef, isOpen, () => setIsOpen(false));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [predictions, setPredictions] = useState<CoursePrediction[]>([]);

  const today = todayYmd();
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);

  const [calendarData, setCalendarData] = useState<unknown>(null);

  // Logged OD / ML entries + the add-entry form state.
  const [odml, setOdml] = useState<OdmlEntry[]>([]);
  const [formDate, setFormDate] = useState(today);
  const [formCategory, setFormCategory] = useState<OdmlCategory>('OD');
  const [formAllDay, setFormAllDay] = useState(true);
  const [formHours, setFormHours] = useState('1');
  const [formReason, setFormReason] = useState('');

  // Opening the modal reads the logged OD/ML list (it may have been synced since) and, the
  // first time, loads the academic calendar the predictor needs.
  const openModal = () => {
    setOdml(loadOdmlEntries());
    setIsOpen(true);
    if (calendarData || loading) return;
    setError('');
    setLoading(true);
    authFetch(`${API_URL}/api/v2/calendar`)
      .then((res) => res.json())
      .then((data) => setCalendarData(data.calendarJson || data.calendar_json || data))
      .catch(() => setError('Failed to fetch calendar data.'))
      .finally(() => setLoading(false));
  };

  const persist = (next: OdmlEntry[]) => {
    const sorted = [...next].sort((a, b) => a.date.localeCompare(b.date));
    setOdml(sorted);
    saveOdmlEntries(sorted);
  };

  const addEntry = () => {
    if (!isValidYmd(formDate)) return;
    // Replace any existing entry on the same date (one OD/ML record per day).
    const withoutDate = odml.filter((e) => e.date !== formDate);
    const hours = Math.min(ODML_HOURS_MAX, Math.max(1, parseInt(formHours, 10) || 1));
    const entry: OdmlEntry = {
      id: makeOdmlId(formDate, formCategory),
      date: formDate,
      category: formCategory,
      allDay: formAllDay,
      excludedHours: formAllDay ? undefined : hours,
      reason: formReason.trim().slice(0, ODML_REASON_MAX) || undefined,
    };
    persist([...withoutDate, entry]);
    setFormReason('');
  };

  const removeEntry = (id: string) => {
    persist(odml.filter((e) => e.id !== id));
  };

  const handlePredict = () => {
    setError('');
    setNote('');
    if (!calendarData || !attendanceData) {
      setError('Data not fully loaded.');
      return;
    }

    const { predictions: results, timetableMissing } = simulateAttendance(attendanceData, {
      leaveStart: startDate,
      leaveEnd: endDate,
      odml: FEATURE_FLAGS.odmlPredictor ? odml : [],
      calendarData,
      timetable,
      courseData,
    });

    if (results.length === 0) {
      setPredictions([]);
      setError('Your attendance is currently locked by the university — detailed stats are not available yet this semester.');
      return;
    }
    if (timetableMissing) {
      setNote('Timetable not synced yet — class counts per day are unavailable, so only logged OD/ML is applied. Refresh your timetable for full projections.');
    }
    setPredictions(results);
  };

  const dateLabel = (iso: string) => {
    const d = new Date(iso + 'T00:00:00');
    return isNaN(d.getTime())
      ? iso
      : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' });
  };

  return (
    <>
      <button
        onClick={openModal}
        data-tour="attendance-predict"
        className="flex items-center text-sm font-semibold bg-[#333] hover:bg-[#444] text-white px-4 py-1.5 rounded-full transition-all ml-4"
      >
        <span className="mr-1.5">✦</span> Predict
      </button>

      {isOpen && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[100]" onClick={() => setIsOpen(false)}>
          <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Attendance predictor" className="bg-[#1a1a1a]/95 border border-[#333] shadow-2xl rounded-2xl w-[600px] max-w-[95vw] max-h-[85vh] flex flex-col overflow-hidden transform transition-all outline-none" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center p-5 border-b border-[#333] bg-[#222]">
              <h3 className="font-bold text-xl text-white flex items-center">
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-3 stroke-brand-light">
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline>
                </svg>
                Attendance Predictor
              </h3>
              <button onClick={() => setIsOpen(false)} className="text-gray-400 hover:text-white bg-[#333] hover:bg-[#444] rounded-full w-8 h-8 flex items-center justify-center transition-colors">&times;</button>
            </div>

            <div className="p-6 overflow-y-auto flex-1 custom-scrollbar">
              {/* Leave range */}
              <div className="bg-[#2a2a2a] rounded-xl p-5 mb-5 border border-[#444] shadow-inner">
                <p className="text-sm text-gray-300 mb-4">Select a date range to see how many classes you might miss and the impact on your attendance.</p>
                <div className="grid grid-cols-2 gap-5">
                  <div>
                    <label className="block text-xs font-bold uppercase text-gray-400 mb-2 tracking-wider">Leave Start</label>
                    <input type="date" value={startDate} min={today} onChange={(e) => setStartDate(e.target.value)} className="w-full bg-[#1e1e1e] border border-[#555] focus:border-brand-light rounded-lg px-4 py-2.5 text-sm text-white outline-none transition-colors" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-gray-400 mb-2 tracking-wider">Leave End</label>
                    <input type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} className="w-full bg-[#1e1e1e] border border-[#555] focus:border-brand-light rounded-lg px-4 py-2.5 text-sm text-white outline-none transition-colors" />
                  </div>
                </div>
              </div>

              {/* Approved OD / ML */}
              {FEATURE_FLAGS.odmlPredictor && (
              <div className="bg-[#2a2a2a] rounded-xl p-5 mb-6 border border-[#444] shadow-inner">
                <div className="flex items-center justify-between mb-1">
                  <h4 className="text-sm font-bold text-white">Approved OD / ML</h4>
                  <span className="text-[11px] text-gray-500">Counts as present</span>
                </div>
                <p className="text-xs text-gray-400 mb-4">Log approved On Duty or Medical Leave days. These class-hours are credited back to your attendance in the projection.</p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-[10px] font-bold uppercase text-gray-400 mb-1.5 tracking-wider">Date</label>
                    <input type="date" value={formDate} onChange={(e) => setFormDate(e.target.value)} className="w-full bg-[#1e1e1e] border border-[#555] focus:border-brand-light rounded-lg px-3 py-2 text-sm text-white outline-none" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-gray-400 mb-1.5 tracking-wider">Type</label>
                    <div className="flex rounded-lg overflow-hidden border border-[#555]">
                      {(['OD', 'ML'] as OdmlCategory[]).map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setFormCategory(cat)}
                          className={`flex-1 py-2 text-xs font-bold transition-colors ${formCategory === cat ? 'bg-brand text-white' : 'bg-[#1e1e1e] text-gray-400 hover:text-white'}`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-gray-400 mb-1.5 tracking-wider">Coverage</label>
                    {formAllDay ? (
                      <button type="button" onClick={() => setFormAllDay(false)} className="w-full py-2 text-xs font-bold rounded-lg bg-[#1e1e1e] border border-[#555] text-[#81c784] hover:border-[#81c784] transition-colors">
                        Full day
                      </button>
                    ) : (
                      <div className="flex items-center gap-1">
                        <input type="number" min={1} max={ODML_HOURS_MAX} value={formHours} onChange={(e) => setFormHours(e.target.value)} className="w-14 bg-[#1e1e1e] border border-[#555] focus:border-brand-light rounded-lg px-2 py-2 text-sm text-white outline-none" />
                        <button type="button" onClick={() => setFormAllDay(true)} className="text-[10px] text-gray-400 hover:text-white underline">all</button>
                      </div>
                    )}
                  </div>
                  <div className="col-span-2 sm:col-span-4 flex gap-3 items-end">
                    <div className="flex-1">
                      <label className="block text-[10px] font-bold uppercase text-gray-400 mb-1.5 tracking-wider">Reason (optional)</label>
                      <input type="text" value={formReason} maxLength={ODML_REASON_MAX} placeholder="e.g. Hackathon, fever" onChange={(e) => setFormReason(e.target.value)} className="w-full bg-[#1e1e1e] border border-[#555] focus:border-brand-light rounded-lg px-3 py-2 text-sm text-white outline-none" />
                    </div>
                    <button type="button" onClick={addEntry} className="shrink-0 bg-[#333] hover:bg-brand text-white text-sm font-bold px-4 py-2 rounded-lg transition-colors">
                      + Add
                    </button>
                  </div>
                </div>

                {odml.length > 0 && (
                  <ul className="mt-4 space-y-2">
                    {odml.map((e) => (
                      <li key={e.id} className="flex items-center justify-between bg-[#1e1e1e] border border-[#333] rounded-lg px-3 py-2 text-sm">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${e.category === 'OD' ? 'bg-brand-light/15 text-brand-light' : 'bg-[#f5b041]/15 text-[#f5b041]'}`}>{e.category}</span>
                          <span className="text-white font-medium">{dateLabel(e.date)}</span>
                          <span className="text-[11px] text-gray-500 truncate">
                            {e.allDay ? 'Full day' : `${e.excludedHours ?? 1} hr`}
                            {e.reason ? ` · ${e.reason}` : ''}
                          </span>
                        </div>
                        <button onClick={() => removeEntry(e.id)} className="text-gray-500 hover:text-[#ff5252] text-lg leading-none shrink-0 ml-2" aria-label="Remove">&times;</button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              )}

              <button onClick={handlePredict} disabled={loading} className={`w-full font-bold py-3.5 rounded-xl transition-all shadow-lg ${loading ? 'bg-[#333] text-gray-400 cursor-not-allowed' : 'bg-gradient-to-r from-brand to-brand-dark text-white hover:from-brand-dark hover:to-[#0d47a1] hover:scale-[1.01]'}`}>
                {loading ? 'Initializing Calendar...' : 'Simulate Attendance'}
              </button>

              {error && <div className="mt-5 text-[#ff5252] bg-[#ff5252]/10 border border-[#ff5252]/30 p-4 rounded-xl text-sm font-medium text-center">{error}</div>}
              {note && <div className="mt-5 text-[#f5b041] bg-[#f5b041]/10 border border-[#f5b041]/30 p-3 rounded-xl text-xs font-medium text-center">{note}</div>}

              {predictions.length > 0 && (
                <div className="mt-6 space-y-3">
                  <h4 className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-3">Predicted Outcomes</h4>
                  {predictions.map((p, i) => (
                    <div key={i} className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-[#222] p-4 rounded-xl border border-[#333] hover:border-[#444] transition-colors gap-4">
                      <div className="flex-1">
                        <div className="text-xs font-mono text-brand-light mb-1 px-2 py-0.5 bg-brand-light/10 inline-block rounded">{p.courseCode}</div>
                        <div className="font-bold text-sm text-white truncate max-w-[280px]" title={p.courseTitle}>{p.courseTitle}</div>

                        <div className="flex flex-wrap items-center gap-2 mt-2">
                          {p.predictedPct >= 75 ? (
                            <span className="text-xs font-bold bg-[#81c784]/20 text-[#81c784] px-2 py-1 rounded border border-[#81c784]/30">Safe: {p.canSkip} buffer classes</span>
                          ) : (
                            <span className="text-xs font-bold bg-[#ff5252]/20 text-[#ff5252] px-2 py-1 rounded border border-[#ff5252]/30">Danger: Need {p.needToAttend} classes</span>
                          )}
                          <span className="text-[11px] text-gray-500">Misses: {p.classesSkipped}</span>
                          {p.odCreditHours > 0 && (
                            <span className="text-[11px] text-brand-light">OD/ML credit: +{p.odCreditHours} hr</span>
                          )}
                        </div>
                      </div>
                      <div className="text-right w-full sm:w-auto bg-[#1a1a1a] p-3 rounded-lg border border-[#333] flex sm:flex-col justify-between items-center sm:items-end">
                        <div className="text-xs text-gray-400 font-medium">Currently: <span className="text-white">{p.currentPct.toFixed(1)}%</span></div>
                        <div className={`text-xl font-black mt-1 ${p.predictedPct >= 75 ? 'text-[#81c784]' : 'text-[#ff5252]'}`}>
                          {p.predictedPct.toFixed(1)}%
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
