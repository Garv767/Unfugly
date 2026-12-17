# V3 Webapp UX — Temp Session Log

A running, per-prompt record of what was done in this working session so the owner
can track the changes. Newest entries at the bottom. Branch: `feature/v3-architecture`.

## Ground rules followed
- Never open PRs (branches only). Never push to `main`/`master`.
- No AI assistant, model or tool names anywhere in git history: commit messages,
  trailers, branch/tag names, or authored content. (Also recorded in the workspace rules file.)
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
  pushed it, and deleted the temporary auto-named work branch locally and on origin. All
  further work happens on `feature/v3-architecture`.
- Node.js is now installed (`v26.15.0` / npm `11.21.3`); running `npm install` to enable
  real typecheck/build verification. Opened a fresh node-ready terminal tab (the pre-existing
  user terminal keeps a stale PATH and must be restarted by the user).
- Started this `SESSION_LOG.md`.
- Audited the whole `feature/v3-architecture` history (all commits ahead of `main`):
  **clean** — no assistant-attribution mentions remain.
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

## Prompt 6 — Hide Student Portal password login (request from the backend session)
**Source:** cross-session message from the backend session (unfugly-backend, backend commit a5c26b5), relaying
Garv's instruction: SRM's Student Portal is Google-only now, so remove SP password login from the UI, but keep
the code behind a flag because SRM may revert. This is a UI gating change; it does not touch any anti-bot code.

**Changes (webapp)**
- `webapp/src/utils/authMethods.ts` (new): `fetchAuthMethods()` / `useAuthMethods()` read the public
  `GET /api/v2/auth/methods` (cached 10 min in sessionStorage). Safe default if the call fails or the backend
  is older: `spPassword: false`. Also `isSpPasswordRetired(res, data)` for HTTP 410 / `SP_PASSWORD_RETIRED`.
- `login/page.tsx`: Email OTP is now the default method. The "Student Portal" tab, its form and the
  "Connect Student Portal password" onboarding step only render when `methods.spPassword` is true. A 410 from
  `login-sp` switches the form to OTP with a plain explanation (not a generic error); a 410 from `connect-sp`
  closes the prompt and continues to the dashboard.
- Post-login routing now uses the backend's `needs` array (from `/login`, `/verify-otp`, `/auth/me`): only
  `academia_link` opens the Academia password step; `sp_link`/`sp_reconnect` open the SP password step only if
  the flag is on, otherwise the student goes on to the dashboard (the extension supplies the SP link).
  `has_academia_access` is typed `boolean | null` and checked with `=== true` (never defaulted to true) in the
  fallback for backends that do not send `needs`.
- `dashboard/page.tsx`: the red "Re-enter Password" banner and modal only show when the flag is on. Otherwise an
  amber banner says the portal session expired and links to the extension; a 410 from `connect-sp` closes the
  modal.
- Left alone on purpose: `profile/page.tsx` (its truthy check on `hasAcademiaAccess` already treats null as
  false), the backend routes and anything related to portal bot protection.

**Verification:** `tsc --noEmit` and `next build` pass. Browser-tested against a throwaway mock backend that
returns the new contract (script kept in the scratchpad, not committed): flag off shows only Email OTP and
Separate Pass with OTP selected; flag on shows the Student Portal tab again; a 410 from `login-sp` lands on
the OTP form with the message; `needs: [academia_link]` opens only the Academia step; batch unknown
(`has_academia_access: null`, `needs: [sp_link]`) goes straight to the dashboard with no prompts.

**Not done / needs another session:**
- The extension popup (separate repo, not in this worktree) may have its own SP password UI and should use
  `/auth/methods` and `probe-academia` the same way.
- Not run against the real backend or Supabase; the contract was taken from the backend's notes.
- The `gender` and `batch` needs are not prompted for in the webapp yet.
- Backend change #5 (`probe-academia`, live cookie verification) concerns the extension only.

## Prompt 7 — Theme selector (accent colors)
**Goal:** the `[ ]` "themes" item: a selector for custom accent colors (blue, purple, emerald, amber) on the dark background.

**Approach:** the accent was hardcoded all over (`#1E88E5`, `#64B5F6`, `#1976D2` in ~150 Tailwind classes plus a few
inline styles), so a selector alone could not have changed it. I turned it into three CSS variables and rewired the UI to them.

**Changes**
- `globals.css`: `--ac`, `--ac-light`, `--ac-dark` (default blue) plus `html[data-theme='purple'|'emerald'|'amber']`
  overrides; they also override the existing `--accent`/`--accent2` used by the login page. `@theme inline` exposes them
  as `brand`, `brand-light`, `brand-dark` colors (Tailwind v4, so `bg-brand/30` etc. work).
- Codemod across `src/**/*.tsx`: `bg|text|border|from|to|ring...-[#1E88E5]` -> `-brand`, `[#64B5F6]`/`[#90CAF9]` ->
  `-brand-light`, `[#1976D2]`/`[#1565C0]` -> `-brand-dark` (151 classes); 8 `rgba(30,136,229,x)` glow shadows ->
  `color-mix(... var(--ac) ...)`; inline SVG strokes, the tutorial spotlight glow and the timetable Modify button use the
  variable. The dead `write_timetable.js` was left alone.
- `utils/theme.ts` (new): theme list, storage (`unfugly_theme` in localStorage, per device), `setTheme`, and the
  inline script that sets `data-theme` on `<html>` before first paint. Unknown stored values are ignored.
- `components/ThemePicker.tsx` (new): accessible radio group of 4 swatches (2 columns on phones, 4 from `sm`), shown as an
  "Appearance" card on the Profile page.
- `layout.tsx`: inline init script in `<head>`, `suppressHydrationWarning` on `<html>`.

**Verification:** `tsc --noEmit` and `next build` pass. In a production build in the browser: each swatch sets
`data-theme`, stores the choice and recolors the app (computed colors checked, e.g. emerald `rgb(5,150,105)`, amber
`rgb(217,119,6)`); an opacity-suffixed class (`bg-brand/15`) resolves with the right alpha; the choice survives a reload;
a junk stored value falls back to blue; the init script is in the served `<head>`; layout checked at desktop and 375px.

**Not done / notes:** not synced across devices (would need a field on the user's settings row, backend work); only accents
change, backgrounds stay dark (no light theme); a few non-accent hardcoded colors (greens, reds, the `#2a2a2a` greys) are
intentionally unchanged; I did not click through every page for visual regressions, only the profile page, shell and
tutorial/PWA components via their computed styles. The amber and emerald base colors are slightly darker than their usual
"500" shades to keep white button text readable.

## Prompt 8 — Code-splitting (mobile/desktop)
**Goal:** the `[ ]` item "separate mobile and desktop views (code-splitting)": send only what the active viewport needs.

**Changes**
- `utils/useIsDesktop.ts` (new): `matchMedia('(min-width: 1024px)')` hook; `null` until known.
- `components/AppShell.tsx`: `DesktopSidebar` and `BottomNav` are `next/dynamic` chunks loaded only for their viewport
  (a same-size placeholder holds the sidebar's space so nothing shifts); `MobileTutorial` loads after first paint.
- `components/TimetableView.tsx`: `html2canvas` is imported on demand when the student downloads the timetable image.
- Removed dead `BottomNav`/`DesktopSidebar`/`AttendancePredict` imports from four pages (they were not rendered there but
  would have pulled the components back into the main bundle).
- `public/sw.js` + `PwaManager.tsx`: the page reports the build assets it loaded to the service worker (`CACHE_URLS`),
  because split chunks are not listed in the HTML and would otherwise be missing offline on a fresh install.

**Measured (up-front JS referenced by each route's HTML, production build):**
| Route | Before | After |
|---|---|---|
| /dashboard | 854 KB (243 KB gzip) | 634 KB (193 KB gzip) |
| /login | 626 KB (187 KB) | 600 KB (180 KB) |
| other routes | ~595-613 KB (~183 KB) | ~569-587 KB (~177 KB) |

**Verification:** `tsc` and `next build` pass. In the browser on a production build: at 1024px the sidebar chunk loads and
the bottom-nav chunk does not; at 375px the reverse; `html2canvas` is not fetched on load; the tutorial still opens from
its event; after one visit the sidebar and tutorial chunks are in the worker cache and the sidebar renders with the server stopped.

**Mistake caught:** my first "after" measurement was wrong (it showed ~408 KB everywhere). Stopping a background task had
not killed its Node server on Windows, so the new server failed to bind and I measured a stale process. I found three such
leftover servers of mine (ports 3003-3005), confirmed by command line, killed them and re-measured; the table has the real numbers.

**Not done / notes:** the mobile and desktop halves inside `TimetableView` (52 KB source) and `CalendarView` (46 KB) are
still one file each; splitting them means extracting shared state into hooks, a larger refactor. The image download itself
was not clicked (no timetable data without a backend), only confirmed to compile and to no longer load up front. A device
that first visits on desktop and then goes offline at phone width will not have the bottom-nav chunk cached. Service worker
registration fails in the test browser on ad-hoc ports (unrelated to this change; it works on the launch-config server).

## Prompt 9 — Security and quality review of this session's code
**Goal:** check everything written in Prompts 1-8 (commits 51eac79..c5c17cd) for vulnerabilities and quality. Review
only; no application code was changed in this prompt.

**How:** read the session diff (35 files, about 2,170 added lines), ran ESLint on the touched files and attributed each
finding to changed vs untouched lines, ran `npm audit --omit=dev`, scanned for raw-HTML sinks and storage wipes, read the
backend merge logic for the overrides route, and re-tested two things in a production build (themed glow shadows,
in-app navigation while offline).

**Security findings**
- No injection or XSS path found in the new code: all user text is rendered by React, the only raw-HTML sink is the
  constant theme init script, the service worker caches only same-origin static files and validates the URLs it is asked
  to cache, and the Student Portal gating fails closed (the server enforces it).
- Not from this session, but the biggest risk: `npm audit` reports 7 advisories in production dependencies (1 critical,
  4 high, 2 moderate). The critical one is the pinned `next` 16.1.6; the fix is 16.5.2. Dependencies were not changed in
  this session. Exploitability for this app was not assessed.
- Not from this session: the site sends no security headers (no CSP, no frame protection, no nosniff), and the login
  page stores a `?token=` value from the URL before validating it.
- Low, from this session: the report modal and OD/ML sync cap input sizes only in the browser; the backend accepts and
  stores whatever is posted (up to its 5 MB body limit).

**Quality findings (from this session)**
1. OD/ML entries are lost on logout. Every logout path calls `localStorage.clear()`, which wipes the durable
   `unfugly_odml_<netId>` key, and the server copy is written but never read back (the fallback reads a local field that
   nothing populates). Same on a second device.
2. The same wipe resets the accent theme and the install-banner dismissal on every logout.
3. With the new auth contract, a student whose Student Portal link is missing or expired gets no prompt: login goes
   straight to the dashboard and the dashboard banner only reacts to the old scrape flags, not to `needs`.
4. ESLint: 24 errors on lines added this session (19 `any`, 4 setState-in-effect, 1 `<img>`), next to 203 on untouched
   lines of the same files. Lint is not enforced and had not been run before this prompt; an earlier note that the build
   runs ESLint was wrong for this Next version.
5. Smaller: the URL-token login path reads the auth-method flag before it loads (fails safe); the new modals do not trap
   focus; the service worker has no kill switch; the "installed" flag never resets after an uninstall; OD/ML sync is
   last-write-wins across devices; the navigation now appears only after JavaScript loads.
6. Rule compliance: this log named the assistant in four lines. Reworded in this commit; the earlier commits on the
   branch still contain the old wording.

**Verified in this review:** themed glow shadows resolve correctly for each theme; clicking a sidebar link while offline
loads the cached page (through a full page load); the backend merges overrides, so the OD/ML write does not clobber CGPA
or timetable edits.

## Prompt 10 — Note from the backend session: v3 extension sync contract (no code changed)
**Source:** message from the backend session (unfugly-backend `feature/v3-architecture`, backend commit 41b37d7). It asks
that, when the extension is picked up, it moves off the v1 endpoints. Nothing was started; this entry records the
request and corrects an earlier mistake.

**Correction to Prompt 6:** I wrote that the extension lives in a separate repo. That was wrong. It is in this repo under
`extension/` (`popup.html`, `popup.js`, `academia/`, `sp/`, `background.js`, ...).

**What the migration would touch (read-only survey):**
- `extension/academia/analytics.js:71` posts to `/api/v1/user/save` -> should become `POST /api/v2/sync/extension-push`.
- `extension/academia/content.js:1056` and `:3332` read `/api/v1/user/get/:netId` -> should become `GET /api/v2/sync/bundle`
  (404 with `code: 'NO_DATA'` until the first push).
- New error cases to handle: 401 `SESSION_EXPIRED`, 403 `PORTAL_ACCOUNT_MISMATCH`.
- Other v1 calls remain and are not covered by the new contract: `feedback/increment` (content.js:1664), `calendar`
  (api/calendar.js), and the webapp dashboard's own `/api/v1/user/save` call (dashboard/page.tsx:353).
- The popup has no Student Portal password form; the only password field found is an Academia one in `sp/sp_content.js`.

**Scope note:** `extension/background.js`, `offscreen.html`, `offscreen.js`, `lib/onnx/*` and `sp/sp_content.js` contain
portal bot-protection handling, which is outside this session's scope and would be left untouched. The endpoint changes
above are in `academia/analytics.js` and `academia/content.js`.

**Backend caveats passed on:** covers Academia (batch < 2030) students only; a database migration
(`migrations/20261217_user_academic_snapshots.sql`) still has to be applied before pushes persist.

**Contract:** `docs/EXTENSION_CONTRACT.md` in unfugly-backend.

## Prompt 11 — Fix the review findings
**Goal:** fix what the Prompt 9 review found in this session's code. Dependency upgrades, security headers and the
URL-token login path were not part of this (they predate the session and are listed under "Not done").

**OD/ML entries no longer lost on logout or missing on a second device**
- Root cause: logout wiped the only durable copy, and the read-back looked at `overrides.manualOd` while the server
  bundle actually returns `userOverrides.manualOd`.
- `webapp/src/utils/odml.ts`: every save is marked pending until the server acknowledges it. New
  `reconcileOdmlFromServer()` runs when the dashboard receives a fresh `/api/v2/user/data` bundle: it adopts the server
  list, unless there are local edits the server has not seen, in which case it pushes those again. A bundle that was
  requested before a local edit cannot overwrite that edit.
- Entries read from storage or the server are now validated: real `YYYY-MM-DD` dates only, one entry per date, hours
  clamped to 1-12, reason capped at 80 characters, ids restricted to safe characters, list capped at 366.
- Fixed while testing: the form's default date used the UTC date, so between midnight and 05:30 IST it showed
  yesterday. It now uses the device's local date.

**Logout keeps device preferences**
- New `webapp/src/utils/session.ts` with `clearLocalSession()`, used by all five logout paths (dashboard, login
  `?logout=true`, profile, sidebar, bottom nav) instead of `localStorage.clear()`. It keeps the accent theme, the
  install-banner dismissal, and any OD/ML list still waiting to sync (keyed by net id). Everything else, including
  tokens and cached academic data, is still removed.

**Student Portal prompt on the dashboard**
- `webapp/src/utils/authMethods.ts`: new `useAccountNeeds()` reads `needs` from `/api/v2/auth/me` (never redirects).
- `webapp/src/app/dashboard/page.tsx`: while password login is retired, an amber notice now also appears for
  `sp_link` ("not connected yet") and `sp_reconnect`, pointing to the extension. That softer variant has a "Not now"
  button (per browser session) and is hidden if the backend says the extension route is unavailable. The existing
  expired-session notice is unchanged and cannot be dismissed.
- `webapp/src/app/login/page.tsx`: the post-login check now awaits the auth-method flags instead of reading component
  state, so the token and magic-link paths that run on mount no longer race the first fetch.

**Lint: 0 errors on every line changed this session** (was 24)
- Replaced loose types in `odml.ts`, `AttendancePredict.tsx`, `authMethods.ts`.
- `ThemePicker.tsx` and `PwaManager.tsx` read browser state with `useSyncExternalStore` instead of setting state in
  effects. `PwaManager` no longer polls every 4 seconds: `setTutorialStatus()` now fires `unfuglyTutorialUpdated`.
- The install banner icon uses `next/image` with `unoptimized`, so it still resolves from the offline cache.
- The 203 findings on untouched lines of older files are unchanged; lint is still not enforced in the build.

**Smaller items**
- New `webapp/src/utils/useModalFocus.ts`: keeps Tab inside a dialog, closes on Escape, returns focus to the opener.
  Used by the report modal, the timetable slot editor and the attendance predictor (which also gained dialog roles).
- Service worker kill switch: deploying with `NEXT_PUBLIC_DISABLE_SW=1` unregisters the worker and deletes its caches
  on each browser's next online visit.
- The "installed" flag is gone. The banner now relies on the browser's install event, which fires again after an
  uninstall.

**Checks run**
- `npx tsc --noEmit`: pass. `npm run build`: pass. ESLint on the files created this session: 0 problems; on files
  modified this session: 0 problems on changed lines.
- Scripted test of the sync, validation and logout logic (27 assertions, fake storage and fetch): all pass.
- Browser, production build against a stand-in backend: notice shows for `sp_link`, fits a 375 px screen, "Not now"
  survives a reload; an OD entry reaches the server, is gone locally after logout and is restored on the next sign-in;
  a change made while the server was failing survives logout and syncs on the next sign-in; theme survives logout;
  Tab stays inside the predictor and report dialogs, Escape closes them and focus returns to the opener.
- Not checked: the real backend, the timetable slot editor's focus handling in a browser, a real install/uninstall
  cycle, the kill switch on a deployed build.

**Not done (need a decision or belong elsewhere)**
- `next` 16.1.6 critical advisory (fix is 16.5.2) and the other dependency advisories.
- Security headers (CSP, frame protection, nosniff) and the login page storing a `?token=` value before validating it.
- Backend-side size limits for `manualOd` and issue-report `meta` (other repo).
- Navigation still renders only after JavaScript loads (a trade-off of the code-splitting change).
- Earlier commits of this log still contain the old wording that named tooling; removing it needs a history rewrite of
  a shared branch, which is waiting on the owner's decision.
