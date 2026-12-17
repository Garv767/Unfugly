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
 * Sync model:
 *  - The working copy is the `unfugly_odml_<netId>` localStorage key.
 *  - Every save is pushed to `POST /api/v2/sync/user-overrides`. Until that push
 *    succeeds the list is marked `pending` in `unfugly_odml_meta_<netId>`.
 *  - When a fresh `/api/v2/user/data` bundle arrives, `reconcileOdmlFromServer`
 *    adopts the server list (`userOverrides.manualOd`) unless there are local
 *    edits the server has not seen, in which case the local list is pushed again.
 *    That is what restores entries after a logout or on a second device.
 *  - Logout keeps a still-pending list (see utils/session.ts) so unsynced
 *    entries are not lost.
 */

import { getCachedUserEntry, notifyProfileUpdated } from './profileStorage';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

export const ODML_KEY_PREFIX = 'unfugly_odml_';
export const ODML_META_PREFIX = 'unfugly_odml_meta_';

type Dict = Record<string, unknown>;

function isDict(v: unknown): v is Dict {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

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

interface OdmlMeta {
  /** True while the local list has edits the server has not acknowledged. */
  pending: boolean;
  /** `Date.now()` of the last local edit. */
  editedAt: number;
}

/* ------------------------------------------------------------------ *
 * Entry normalization + persistence
 * ------------------------------------------------------------------ */

export const ODML_REASON_MAX = 80;
export const ODML_HOURS_MAX = 12;
const ODML_MAX_ENTRIES = 366;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function randomId(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function makeOdmlId(date: string, category: OdmlCategory): string {
  return `${date}-${category}-${randomId()}`;
}

/** True only for a real calendar date written as `YYYY-MM-DD`. */
export function isValidYmd(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d);
  return date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d;
}

/**
 * Entries come from localStorage and from the server, so treat them as
 * untrusted: drop anything without a real date and bound every field.
 */
function normalizeEntry(raw: unknown): OdmlEntry | null {
  if (!isDict(raw)) return null;
  const date = typeof raw.date === 'string' ? raw.date.slice(0, 10) : '';
  if (!isValidYmd(date)) return null;

  const rawCat = String(raw.category ?? raw.type ?? 'OD').toUpperCase();
  const category: OdmlCategory = rawCat === 'ML' ? 'ML' : 'OD';
  // Default to all-day coverage unless explicitly partial.
  const allDay = raw.allDay !== false;
  const hours = Number(raw.excludedHours);
  const excludedHours = allDay
    ? undefined
    : Number.isFinite(hours)
    ? Math.min(ODML_HOURS_MAX, Math.max(1, Math.floor(hours)))
    : 1;
  const reason =
    typeof raw.reason === 'string' && raw.reason.trim()
      ? raw.reason.trim().slice(0, ODML_REASON_MAX)
      : undefined;

  return {
    id: typeof raw.id === 'string' && ID_PATTERN.test(raw.id) ? raw.id : makeOdmlId(date, category),
    date,
    category,
    allDay,
    excludedHours,
    reason,
  };
}

/** Validates a raw list: one entry per date (the last one wins), sorted, bounded in size. */
export function normalizeOdmlEntries(raw: unknown): OdmlEntry[] {
  if (!Array.isArray(raw)) return [];
  const byDate = new Map<string, OdmlEntry>();
  for (const item of raw) {
    const entry = normalizeEntry(item);
    if (entry) byDate.set(entry.date, entry);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-ODML_MAX_ENTRIES);
}

function currentNetId(): string {
  return (getCachedUserEntry()?.netId || '').toLowerCase().trim();
}

function odmlKey(netId: string): string {
  return `${ODML_KEY_PREFIX}${netId || 'anon'}`;
}

function metaKey(netId: string): string {
  return `${ODML_META_PREFIX}${netId || 'anon'}`;
}

function readMeta(netId: string): OdmlMeta {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(metaKey(netId)) || 'null');
    if (isDict(parsed)) {
      return { pending: parsed.pending === true, editedAt: Number(parsed.editedAt) || 0 };
    }
  } catch {
    /* ignore */
  }
  return { pending: false, editedAt: 0 };
}

function writeMeta(netId: string, meta: OdmlMeta): void {
  try {
    localStorage.setItem(metaKey(netId), JSON.stringify(meta));
  } catch {
    /* ignore storage write errors (quota / private mode) */
  }
}

function readLocal(netId: string): OdmlEntry[] | null {
  try {
    const raw = localStorage.getItem(odmlKey(netId));
    if (raw) return normalizeOdmlEntries(JSON.parse(raw));
  } catch {
    /* treat a corrupt value as missing */
  }
  return null;
}

function serverListFrom(overrides: unknown): OdmlEntry[] | null {
  if (!isDict(overrides)) return null;
  const list = overrides.manualOd ?? overrides.od_ml;
  return Array.isArray(list) ? normalizeOdmlEntries(list) : null;
}

/**
 * Reads the student's logged OD/ML entries from the local working copy. On a
 * device that has no working copy yet, falls back to the cached server bundle.
 */
export function loadOdmlEntries(): OdmlEntry[] {
  if (typeof window === 'undefined') return [];
  const netId = currentNetId();

  const local = readLocal(netId);
  if (local) return local;

  const data: unknown = getCachedUserEntry()?.data;
  const fromBundle = isDict(data) ? serverListFrom(data.userOverrides) ?? serverListFrom(data.overrides) : null;
  if (fromBundle && fromBundle.length > 0) {
    try {
      localStorage.setItem(odmlKey(netId), JSON.stringify(fromBundle));
    } catch {
      /* ignore */
    }
  }
  return fromBundle || [];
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
 * Pushes the list to the backend and clears the `pending` mark once the server
 * has it. Deliberately a plain fetch (not authFetch): a 401/404 on this
 * background write must never bounce the student to /login. A failed push
 * stays pending and is retried by `reconcileOdmlFromServer`.
 */
function pushOdml(netId: string, entries: OdmlEntry[], editedAt: number): void {
  try {
    const token = localStorage.getItem('unfugly_token');
    fetch(`${API_URL}/api/v2/sync/user-overrides`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      credentials: 'include',
      body: JSON.stringify({ manualOd: entries, lastEdited: istStamp() }),
    })
      .then((res) => {
        // Only clear the mark if nothing was edited while the request was in flight.
        if (res.ok && readMeta(netId).editedAt === editedAt) writeMeta(netId, { pending: false, editedAt });
      })
      .catch(() => {});
  } catch {
    /* network layer unavailable: stays pending */
  }
}

/** Persists the full OD/ML list locally, then syncs it to the backend. */
export function saveOdmlEntries(entries: OdmlEntry[]): void {
  if (typeof window === 'undefined') return;
  const netId = currentNetId();
  const clean = normalizeOdmlEntries(entries);
  const editedAt = Date.now();

  try {
    localStorage.setItem(odmlKey(netId), JSON.stringify(clean));
    notifyProfileUpdated();
  } catch {
    /* ignore storage write errors (quota / private mode) */
  }
  writeMeta(netId, { pending: true, editedAt });
  pushOdml(netId, clean, editedAt);
}

/**
 * Call when a fresh `/api/v2/user/data` bundle arrives.
 *
 * @param netId         the bundle's net id
 * @param userOverrides the bundle's `userOverrides` object
 * @param requestedAt   `Date.now()` taken just before the bundle was requested
 *
 * The server list replaces the local one unless the local list was edited after
 * the bundle was requested or still has an unacknowledged push; in that case
 * the local list is pushed again instead.
 */
export function reconcileOdmlFromServer(netId: unknown, userOverrides: unknown, requestedAt: number): void {
  if (typeof window === 'undefined') return;
  const id = String(netId || '').toLowerCase().trim();
  if (!id) return;

  const meta = readMeta(id);
  const local = readLocal(id);

  if (local && meta.pending) {
    pushOdml(id, local, meta.editedAt);
    return;
  }
  if (meta.editedAt >= requestedAt) return;

  const server = serverListFrom(userOverrides);
  if (!server) return;
  // An empty server list must not erase a local list that never reached the server.
  if (server.length === 0 && local && local.length > 0 && meta.editedAt === 0) {
    const editedAt = Date.now();
    writeMeta(id, { pending: true, editedAt });
    pushOdml(id, local, editedAt);
    return;
  }
  if (JSON.stringify(server) === JSON.stringify(local)) return;
  try {
    localStorage.setItem(odmlKey(id), JSON.stringify(server));
    notifyProfileUpdated();
  } catch {
    /* ignore */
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
export function getDayOrderForDate(date: Date, calendarData: unknown): string | null {
  if (!isDict(calendarData) || !date || isNaN(date.getTime())) return null;
  const monthKey = `${MONTHS[date.getMonth()]} '${String(date.getFullYear()).slice(2)}`;
  const month = calendarData[monthKey];
  const dayData = isDict(month) ? month[String(date.getDate())] : null;
  const dayOrder = isDict(dayData) ? dayData.dayOrder : null;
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

/** Today's date in the device's own time zone (`toISOString` would give the UTC date). */
export function todayYmd(): string {
  return toYmd(new Date());
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function toNum(v: unknown): number {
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

function parseDayOrder(dayName: unknown): string | null {
  const m = String(dayName ?? '').trim().match(/(\d+)/);
  return m ? m[1] : null;
}

/**
 * Maps a timetable slot (e.g. title "A", "A / X", "P6") to the course code it
 * belongs to, preferring a code the student is actually tracking in attendance.
 */
function resolveSlotCourseCode(
  slot: unknown,
  courseBySlot: Dict,
  attendanceCodes: Set<string>
): string | null {
  if (!isDict(slot)) return null;
  const title = String(slot.title ?? slot.slot ?? slot.active_slot ?? '')
    .replace(/^Slot:\s*/i, '')
    .trim();
  const candidates: string[] = [];

  const pushCode = (mapped: unknown) => {
    if (!isDict(mapped)) return;
    const cc = String(mapped['Course Code'] ?? mapped.courseCode ?? '').trim().toUpperCase();
    if (cc) candidates.push(cc);
  };

  if (slot.courseCode) candidates.push(String(slot.courseCode).trim().toUpperCase());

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
  timetable: unknown,
  courseData: unknown,
  attendanceCodes: Set<string>
): DayOrderCourseHours {
  const result: DayOrderCourseHours = {};
  const days = isDict(timetable) ? timetable.days : null;
  if (!Array.isArray(days)) return result;

  const courseBySlot: Dict = isDict(courseData)
    ? isDict(courseData.slotToCourse)
      ? courseData.slotToCourse
      : courseData
    : {};

  days.forEach((day: unknown, idx: number) => {
    const dayOrder = parseDayOrder(isDict(day) ? day.dayName : null) || String(idx + 1);
    const slots: unknown[] = isDict(day) && Array.isArray(day.slots) ? day.slots : [];
    slots.forEach((slot) => {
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
  calendarData: unknown;
  timetable: unknown;
  courseData: unknown;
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
