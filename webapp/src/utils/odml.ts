/**
 * Manual OD / ML (On Duty / Medical Leave) overrides + day-order-aware
 * attendance prediction.
 *
 * Seniors (batch <= 2029) do not see approved OD/ML reflected on the Student
 * Portal attendance table, so Unfugly lets them log approved OD/ML days locally.
 * Those logged days are credited as "present" when projecting attendance, and
 * the leave-range simulator counts the real number of class-hours that fall on
 * each day order (from the student's timetable) instead of a flat guess.
 *
 * Storage contract (unified `camelCase`, matches docs/NEW_ARCHITECTURE.md 2.2):
 *   user_academic_overrides.details_json.manualOd = OdmlEntry[]
 *
 * Locally the durable source of truth is a dedicated `unfugly_odml_<netId>` key.
 * We deliberately do NOT rely on `unfuglyData_<netId>.overrides` locally because
 * the dashboard rewrites that whole object on every bundle load / scrape, which
 * would wipe entries before the backend sync route is live. Entries are synced
 * best-effort to `POST /api/v2/sync/user-overrides` for cross-device durability,
 * and we still read `overrides.manualOd` as a fallback (e.g. a fresh device that
 * only has the server bundle).
 */

import { getCachedUserEntry, notifyProfileUpdated } from './profileStorage';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

export type OdmlCategory = 'OD' | 'ML';

export interface OdmlEntry {
  id: string;
  /** ISO calendar date, `YYYY-MM-DD`. */
  date: string;
  category: OdmlCategory;
  /** When true, every class on that day order is excused. */
  allDay: boolean;
  /** Number of class-hours excused when `allDay` is false. */
  excludedHours?: number;
  reason?: string;
}

/* ------------------------------------------------------------------ *
 * Entry normalization + persistence
 * ------------------------------------------------------------------ */

function randomId(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function makeOdmlId(date: string, category: OdmlCategory): string {
  return `${date}-${category}-${randomId()}`;
}

function normalizeEntry(raw: any): OdmlEntry | null {
  if (!raw || typeof raw !== 'object' || !raw.date) return null;
  const rawCat = String(raw.category ?? raw.type ?? 'OD').toUpperCase();
  const category: OdmlCategory = rawCat === 'ML' ? 'ML' : 'OD';
  // Default to all-day coverage unless explicitly partial.
  const allDay = raw.allDay !== false;
  const excludedHours =
    !allDay && Number.isFinite(Number(raw.excludedHours))
      ? Math.max(0, Math.floor(Number(raw.excludedHours)))
      : undefined;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeOdmlId(String(raw.date), category),
    date: String(raw.date),
    category,
    allDay,
    excludedHours,
    reason: typeof raw.reason === 'string' && raw.reason.trim() ? raw.reason.trim() : undefined,
  };
}

export function normalizeOdmlEntries(raw: any): OdmlEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(normalizeEntry)
    .filter((e): e is OdmlEntry => e !== null)
    .sort((a, b) => a.date.localeCompare(b.date));
}

function odmlKey(): string {
  const netId = (getCachedUserEntry()?.netId || '').toLowerCase().trim();
  return netId ? `unfugly_odml_${netId}` : 'unfugly_odml';
}

/**
 * Reads the student's logged OD/ML entries. Prefers the dedicated durable key;
 * falls back to the server bundle's `overrides.manualOd` (and seeds the key).
 */
export function loadOdmlEntries(): OdmlEntry[] {
  if (typeof window === 'undefined') return [];

  try {
    const raw = localStorage.getItem(odmlKey());
    if (raw) return normalizeOdmlEntries(JSON.parse(raw));
  } catch {
    /* fall through to bundle fallback */
  }

  const fromBundle = normalizeOdmlEntries(getCachedUserEntry()?.data?.overrides?.manualOd);
  if (fromBundle.length > 0) {
    try {
      localStorage.setItem(odmlKey(), JSON.stringify(fromBundle));
    } catch {
      /* ignore */
    }
  }
  return fromBundle;
}

/** IST timestamp as `dd/mm/yyyy hh:mm:ss:ms` (last-write-wins sync marker). */
function istStamp(): string {
  const now = new Date();
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const p = (n: number, l = 2) => String(n).padStart(l, '0');
  return `${p(ist.getDate())}/${p(ist.getMonth() + 1)}/${ist.getFullYear()} ${p(ist.getHours())}:${p(
    ist.getMinutes()
  )}:${p(ist.getSeconds())}:${p(ist.getMilliseconds(), 3)}`;
}

/**
 * Persists the full OD/ML list. Local-first (so the feature works even before
 * the backend route is deployed); the backend sync is best-effort and silent.
 */
export function saveOdmlEntries(entries: OdmlEntry[]): void {
  if (typeof window === 'undefined') return;
  const lastEdited = istStamp();

  // Durable local source of truth (survives dashboard cache rewrites).
  try {
    localStorage.setItem(odmlKey(), JSON.stringify(entries));
    notifyProfileUpdated();
  } catch {
    /* ignore storage write errors (quota / private mode) */
  }

  // Best-effort remote sync. Deliberately uses a plain fetch (not authFetch) so
  // a 401/404 on this non-critical write can never trigger a session refresh or
  // bounce the student to /login — the local copy is the source of truth.
  try {
    const token = localStorage.getItem('unfugly_token');
    fetch(`${API_URL}/api/v2/sync/user-overrides`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      credentials: 'include',
      body: JSON.stringify({ manualOd: entries, lastEdited }),
    }).catch(() => {});
  } catch {
    /* network layer unavailable — local copy already saved */
  }
}

/* ------------------------------------------------------------------ *
 * Day-order / date helpers
 * ------------------------------------------------------------------ */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Resolves the Day Order ('1'..'5') for a date from the cached academic
 * calendar (`{ "Nov '26": { "15": { dayOrder } } }`). Returns null for
 * holidays / weekends / unknown dates.
 */
export function getDayOrderForDate(date: Date, calendarData: any): string | null {
  if (!calendarData || !date || isNaN(date.getTime())) return null;
  const monthKey = `${MONTHS[date.getMonth()]} '${String(date.getFullYear()).slice(2)}`;
  const dayData = calendarData[monthKey]?.[String(date.getDate())];
  const dayOrder = dayData?.dayOrder;
  if (!dayOrder || dayOrder === '-') return null;
  return String(dayOrder);
}

/** Parses `YYYY-MM-DD` into a local-midnight Date. */
function parseDate(ymd: string): Date | null {
  if (!ymd) return null;
  const m = String(ymd).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return isNaN(d.getTime()) ? null : d;
}

function toYmd(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function toNum(v: any): number {
  const n = typeof v === 'number' ? v : parseInt(String(v), 10);
  return isNaN(n) ? 0 : n;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/* ------------------------------------------------------------------ *
 * Timetable -> per-day-order class-hour matrix
 * ------------------------------------------------------------------ */

export type DayOrderCourseHours = Record<string, Record<string, number>>;

function parseDayOrder(dayName: any): string | null {
  const m = String(dayName ?? '').trim().match(/(\d+)/);
  return m ? m[1] : null;
}

/**
 * Maps a timetable slot (e.g. title "A", "A / X", "P6") to the course code it
 * belongs to, preferring a code the student is actually tracking in attendance.
 */
function resolveSlotCourseCode(
  slot: any,
  courseBySlot: Record<string, any>,
  attendanceCodes: Set<string>
): string | null {
  const title = String(slot?.title ?? slot?.slot ?? slot?.active_slot ?? '')
    .replace(/^Slot:\s*/i, '')
    .trim();
  const candidates: string[] = [];

  const pushCode = (mapped: any) => {
    if (!mapped) return;
    const cc = String(mapped['Course Code'] ?? mapped.courseCode ?? '').trim().toUpperCase();
    if (cc) candidates.push(cc);
  };

  if (slot?.courseCode) candidates.push(String(slot.courseCode).trim().toUpperCase());

  const tokens = title.split(/[/+,\s]+/).map((t) => t.trim().toUpperCase()).filter(Boolean);
  for (const tk of tokens) pushCode(courseBySlot[tk]);
  // Some course maps are keyed by the (cleaned) title too.
  pushCode(courseBySlot[title.toUpperCase()]);

  for (const c of candidates) if (attendanceCodes.has(c)) return c;
  return candidates[0] || null;
}

/**
 * Counts, per day order, how many class-hours each tracked course has.
 * One occupied period cell == one class-hour (a 2-period lab counts as 2).
 */
export function buildDayOrderCourseHours(
  timetable: any,
  courseData: any,
  attendanceCodes: Set<string>
): DayOrderCourseHours {
  const result: DayOrderCourseHours = {};
  const days = timetable?.days;
  if (!Array.isArray(days)) return result;

  const courseBySlot = (courseData && courseData.slotToCourse) || courseData || {};

  days.forEach((day: any, idx: number) => {
    const dayOrder = parseDayOrder(day?.dayName) || String(idx + 1);
    const slots = Array.isArray(day?.slots) ? day.slots : [];
    slots.forEach((slot: any) => {
      const code = resolveSlotCourseCode(slot, courseBySlot, attendanceCodes);
      if (!code || !attendanceCodes.has(code)) return;
      (result[dayOrder] ||= {})[code] = (result[dayOrder][code] || 0) + 1;
    });
  });

  return result;
}

/* ------------------------------------------------------------------ *
 * Prediction
 * ------------------------------------------------------------------ */

export interface AttendanceInput {
  courseCode: string;
  courseTitle?: string;
  hoursConducted?: number | string;
  totalClasses?: number | string;
  absentHours?: number | string;
  attendedClasses?: number | string;
  percentage?: number | string;
  isLocked?: boolean;
}

export interface CoursePrediction {
  courseCode: string;
  courseTitle: string;
  currentPct: number;
  predictedPct: number;
  /** Class-hours missed inside the leave range (not excused). */
  classesSkipped: number;
  /** Class-hours credited back as present from logged OD/ML. */
  odCreditHours: number;
  canSkip: number;
  needToAttend: number;
}

export interface SimulateOptions {
  leaveStart?: string | null;
  leaveEnd?: string | null;
  odml: OdmlEntry[];
  calendarData: any;
  timetable: any;
  courseData: any;
  /** Attendance threshold as a fraction. Defaults to 0.75 (75%). */
  threshold?: number;
}

export interface SimulateResult {
  predictions: CoursePrediction[];
  /** True when no timetable matrix could be built (predictions degrade to OD-only). */
  timetableMissing: boolean;
}

const MAX_RANGE_DAYS = 400;

function creditDay(
  entry: OdmlEntry,
  dayMap: Record<string, number>,
  creditMap: Record<string, number>
): void {
  if (entry.allDay) {
    for (const [code, h] of Object.entries(dayMap)) {
      creditMap[code] = (creditMap[code] || 0) + h;
    }
    return;
  }
  let budget = entry.excludedHours && entry.excludedHours > 0 ? entry.excludedHours : 0;
  for (const [code, h] of Object.entries(dayMap)) {
    if (budget <= 0) break;
    const take = Math.min(budget, h);
    creditMap[code] = (creditMap[code] || 0) + take;
    budget -= take;
  }
}

/**
 * Projects attendance given a planned leave range and logged OD/ML days.
 *
 *  - Classes inside the leave range always add to *conducted*.
 *  - On an excused (OD/ML) day they also add to *attended* (present).
 *  - OD/ML logged on dates already in the past credit attended hours back,
 *    capped at the course's recorded absences so attended never exceeds
 *    conducted.
 */
export function simulateAttendance(
  courses: AttendanceInput[],
  opts: SimulateOptions
): SimulateResult {
  const threshold = opts.threshold ?? 0.75;

  const active = (courses || []).filter((c) => {
    if (!c || !c.courseCode) return false;
    if (c.isLocked) return false;
    const base = c.hoursConducted ?? c.totalClasses;
    return base !== undefined && String(base) !== 'N/A';
  });
  if (active.length === 0) return { predictions: [], timetableMissing: false };

  const attendanceCodes = new Set(active.map((c) => String(c.courseCode).toUpperCase()));
  const matrix = buildDayOrderCourseHours(opts.timetable, opts.courseData, attendanceCodes);
  const timetableMissing = Object.keys(matrix).length === 0;

  const odByDate = new Map<string, OdmlEntry>();
  (opts.odml || []).forEach((e) => {
    if (e?.date) odByDate.set(e.date, e);
  });

  const today = startOfDay(new Date());
  const odCredit: Record<string, number> = {};
  const rangeConducted: Record<string, number> = {};
  const rangeAttended: Record<string, number> = {};

  // 1) Past OD/ML -> credit attended (those absences are already in the portal counts).
  odByDate.forEach((entry, dateStr) => {
    const d = parseDate(dateStr);
    if (!d || d.getTime() >= today.getTime()) return;
    const dayOrder = getDayOrderForDate(d, opts.calendarData);
    if (!dayOrder) return;
    creditDay(entry, matrix[dayOrder] || {}, odCredit);
  });

  // 2) Leave-range simulation.
  const start = opts.leaveStart ? parseDate(opts.leaveStart) : null;
  const end = opts.leaveEnd ? parseDate(opts.leaveEnd) : null;
  if (start && end && end.getTime() >= start.getTime()) {
    let guard = 0;
    for (
      const d = new Date(start);
      d.getTime() <= end.getTime() && guard < MAX_RANGE_DAYS;
      d.setDate(d.getDate() + 1), guard++
    ) {
      const dayOrder = getDayOrderForDate(d, opts.calendarData);
      if (!dayOrder) continue;
      const dayMap = matrix[dayOrder];
      if (!dayMap) continue;

      for (const [code, h] of Object.entries(dayMap)) {
        rangeConducted[code] = (rangeConducted[code] || 0) + h;
      }
      const od = odByDate.get(toYmd(d));
      if (od) creditDay(od, dayMap, rangeAttended);
    }
  }

  const predictions = active.map((c) => {
    const code = String(c.courseCode).toUpperCase();
    const baseConducted = toNum(c.hoursConducted ?? c.totalClasses);
    const absent = toNum(c.absentHours ?? 0);
    const attendedRaw =
      c.attendedClasses !== undefined && !isNaN(toNum(c.attendedClasses))
        ? toNum(c.attendedClasses)
        : Math.max(0, baseConducted - absent);
    const baseAttended = Math.min(attendedRaw, baseConducted);

    const portalPct =
      c.percentage !== undefined && String(c.percentage) !== '' ? parseFloat(String(c.percentage)) : NaN;
    const currentPct = !isNaN(portalPct)
      ? portalPct
      : baseConducted > 0
      ? (baseAttended / baseConducted) * 100
      : 0;

    // Past OD credit can only reclaim recorded absences.
    const credit = Math.min(odCredit[code] || 0, Math.max(0, baseConducted - baseAttended));

    const addConducted = rangeConducted[code] || 0;
    const addAttended = Math.min(rangeAttended[code] || 0, addConducted);

    const finalConducted = baseConducted + addConducted;
    const finalAttended = baseAttended + credit + addAttended;
    const predictedPct = finalConducted > 0 ? (finalAttended / finalConducted) * 100 : 0;

    let canSkip = 0;
    let needToAttend = 0;
    if (predictedPct >= threshold * 100) {
      canSkip = Math.max(0, Math.floor(finalAttended / threshold - finalConducted));
    } else {
      needToAttend = Math.max(
        0,
        Math.ceil((threshold * finalConducted - finalAttended) / (1 - threshold))
      );
    }

    return {
      courseCode: c.courseCode,
      courseTitle: c.courseTitle || c.courseCode,
      currentPct: round2(currentPct),
      predictedPct: round2(predictedPct),
      classesSkipped: addConducted - addAttended,
      odCreditHours: credit,
      canSkip,
      needToAttend,
    };
  });

  return { predictions, timetableMissing };
}
