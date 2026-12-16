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

## Prompt 5 — PWA install prompt + offline service worker
**Goal:** Finish the `[~]` "webapp install" item: custom install prompt and an offline service worker.

**Changes**
- `webapp/public/manifest.json`: added `id`, `scope`, `description`, categories, and real 192 / 512 /
  maskable-512 icons (only a 128px icon existed, so the app was not installable).
- `webapp/public/icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`
  (new): generated from the 128px original with a throwaway script, so they are upscaled and slightly
  soft. A hi-res source logo would improve them.
- `webapp/public/sw.js` (new): same-origin GET only. Navigations are network-first with a cached-shell
  fallback, then `/offline.html`; hashed `/_next/static` files are cache-first; other static files are
  stale-while-revalidate. Install warms `/`, `/dashboard`, `/calendar`, `/exams`, `/gpa`, `/profile` and the
  JS/CSS chunks those pages reference. It never handles `/api/` or cross-origin requests, so nothing
  user-specific is cached (shared-device safe). The cache version comes from `?v=<build id>`, so each
  deploy installs a new worker and deletes the old caches.
- `webapp/public/offline.html` (new): dark, responsive offline page with a retry button.
- `webapp/src/components/PwaManager.tsx` (new, mounted in `layout.tsx`): registers the worker (production
  only) and shows the install banner. Chromium: captures `beforeinstallprompt` and shows an Install
  button. iOS: shows "Share, Add to Home Screen" instructions. Shows 6s after load, not on `/login`, not
  while the tutorial is pending, never when installed/standalone; "Not now" suppresses it for 14 days.
  Responsive: full-width card above the floating bottom nav on mobile, 352px card bottom-right from `sm`.
- `layout.tsx`: Apple touch icon and `appleWebApp` metadata. `next.config.ts`: `NEXT_PUBLIC_BUILD_ID`
  and no-cache headers for `/sw.js`.

**Bugs found and fixed while testing**
1. The worker warmed page HTML but not the JS chunks, so a fresh install could not hydrate offline. It now
   precaches the chunks each warmed page references, and ignores `?dpl=` queries when matching them.
2. `sw.js` is identical between deploys, so browsers would never update it; versioned via `?v=<build id>`.
3. Precached icons were stored in a different cache than the asset handler searched, so the banner icon
   failed offline; the handler now searches all caches.

**Verification:** `tsc --noEmit` and `next build` pass. In a production build in the browser: worker
activates and controls the page, manifest icons resolve at their declared sizes, an upgrade replaces old
caches, and with the server stopped `/calendar` loads and hydrates from cache while a never-visited page
shows the offline page. Banner appears only after the delay, the native mini-infobar is suppressed,
Install calls `prompt()` once and records the install, "Not now" records the dismissal, and layout is
correct at 375x812 (clears the bottom nav by 40px) and 1024x768. Test worker, caches and storage were
removed from the browser afterwards.

**Not verified:** a real Chromium install flow (the prompt event was simulated), the iOS instructions on
a real device, and behaviour on Vercel (`?dpl=` skew-protection paths were handled but not exercised).
**Possible follow-up:** an "Install app" entry in the menus so a dismissed banner can be reopened.
