# V3 Webapp UX — Temp Session Log

A running, per-prompt record of what was done in this working session so the owner
can track the changes. Newest entries at the bottom. Branch: `feature/v3-architecture`.

## Ground rules followed
- Never open PRs (branches only). Never push to `main`/`master`.
- No "Claude"/"Anthropic"/AI/tool name anywhere in git history: commit messages,
  trailers, branch/tag names, or authored content. (Also recorded in D:\Cooking\CLAUDE.md.)
- Do NOT touch the portal's bot-protection code (captcha solver, telemetry/fingerprint
  spoofing, anti-bot form tokens, proxy/edge relays). Webapp UX only.
- New UI must be responsive across all screen sizes.

---

## Prompt 1 — Manual OD/ML entry + attendance predictor
**Goal:** Implement the pending "od/ml for 2030 (manual OD/ML UI entry)" item — let
students log approved On Duty / Medical Leave days and fold them into attendance
predictions.

**Changes**
- `webapp/src/utils/odml.ts` (new): `OdmlEntry` types; durable local storage under
  `unfugly_odml_<netId>` (survives dashboard cache rewrites); best-effort sync to
  `POST /api/v2/sync/user-overrides` (`details_json.manualOd`) via plain `fetch` so a
  401/404 can't trigger logout; pure predictor — `buildDayOrderCourseHours()` counts
  real per-day-order class-hours from the timetable, `simulateAttendance()` projects
  attendance over a leave range and credits logged OD/ML as present (past OD capped at
  recorded absences). Replaces the old flat `skipDays * 0.4` mock.
- `webapp/src/components/AttendancePredict.tsx`: added an "Approved OD / ML" section
  (add / list / remove entries) and wired it to the new predictor.
- `webapp/src/components/AttendanceView.tsx`: passes `timetable={safeData.timetableJSON}`.
- `plans.md`: OD/ML item marked done.

**Backend coordination:** the `/api/v2/sync/user-overrides` route lives in the backend
session's branch, not yet on backend `main`. Webapp is local-first so it works anyway.

## Prompt 2 — Verify the OD/ML math
- No Node toolchain was available at the time, so verified the pure predictor by running
  a faithful plain-JS port against the real mock timetable + hand-computed expectations
  in the browser's JS engine. **21/21 assertions passed** (day-order matrix incl.
  electives/labs, leave-range misses, in-range/past/partial OD credit, attended cap,
  locked-attendance filter).

## Prompt 3 — Git hygiene, branch move, tooling, and timetable edit modal (in progress)
- Removed an AI-attribution trailer from the OD/ML commit (amended) per the no-AI-in-history rule.
- **Branch migration:** moved the commit onto `feature/v3-architecture` (fast-forward),
  pushed it, and deleted the `claude/v3-work-c6485b` branch locally and on origin. All
  further work happens on `feature/v3-architecture`.
- Node.js is now installed (`v26.15.0` / npm `11.21.3`); running `npm install` to enable
  real typecheck/build verification. Opened a fresh node-ready terminal tab (the pre-existing
  user terminal keeps a stale PATH and must be restarted by the user).
- Started this `SESSION_LOG.md`.
- Audited the whole `feature/v3-architecture` history (all commits ahead of `main`):
  **clean** — no "claude"/"anthropic"/co-authored/generated-with mentions remain.
- **Timetable edit modal — done:** `webapp/src/components/TimetableView.tsx` now opens a
  responsive in-app modal instead of `window.prompt`. Refactored the slot-edit handlers
  into `persistEdits` / `clearEdit` / `saveSlotEdit`; `handleSlotClick` opens the modal
  (prefilled title + room). The modal is a bottom-sheet on mobile (`items-end`,
  `rounded-t-2xl`, slide-up) and a centered dialog on `sm+` (`zoom-in`, `max-w-sm`),
  with Enter-to-save, Esc-to-close, a Remove action when an override exists, and
  blank-name-to-revert. Legacy `write_timetable.js` is dead code (not imported), left as-is.
- **Verified:** `npm install` done; `npx tsc --noEmit` passes (exit 0, no errors) and
  `npm run build` (Next.js 16) compiles successfully and generates all 12 pages — both
  the OD/ML feature and the timetable modal build cleanly. Committed on `feature/v3-architecture`.

## Prompt 4 — Report-an-issue modal
**Goal:** Implement the pending "report an issue/bug" item with pre-filled route/device context and error traces.

**Changes**
- `webapp/src/components/ReportIssueModal.tsx` (new): category chips + description (5–1000 chars).
  Auto-attaches route, viewport/screen, user agent, standalone (PWA) flag, language, online state,
  NetID (from the local cache) and the last 5 runtime errors (buffered via `window` `error` /
  `unhandledrejection` listeners). Sends an `issue_report` event to the existing
  `POST /api/v2/analytics/track` (plain `fetch`, so a failure can never trigger the 401 logout
  flow). If sending fails, shows a "Copy report" fallback. Opened through a `unfuglyOpenReport`
  window event (`openReportIssue()` helper), same pattern as the tutorial.
- `AppShell.tsx`: mounts the modal once for all pages.
- `DesktopSidebar.tsx` (button above Logout) and `BottomNav.tsx` (entry in the mobile avatar menu)
  launch it.
- `plans.md`: item moved to `[~]`.

**Responsiveness:** bottom sheet on mobile, centered `max-w-md` dialog from `sm`, `max-h-[92dvh]`
with an internally scrolling body so it fits short landscape screens.

**Verification (Node is now available):** `tsc --noEmit` and `next build` pass. Ran the dev server and
checked in the browser: bottom-aligned sheet at 375x812; fits and scrolls at 667x375 landscape with
Send reachable; centered 448px dialog at 1024x768; Esc closes; Send enables after typing; failure path
shows Copy report; success path (stubbed fetch) posted the expected payload and showed the thank-you state.

**Not done / notes:** screenshot attachments (analytics rows are a small event stream, not blob
storage) and an admin view of `issue_report` events. No backend change was needed.
