# Plans & Feature Checklist

Authoritative feature tracker for Unfugly across Webapp, Backend, Extension, and Ecosystem services (Convoy, Campus Marketplace).
Status legend:
- `[x]` **Completed**: Fully implemented and verified in code.
- `[~]` **Partially Implemented**: Partial functionality exists or needs UX/architectural refinement.
- `[ ]` **Pending / Backlog**: Planned feature, not yet implemented.

---

## 1. Webapp & Core Features

### Timetable & Schedule
- [x] dialog box for editing timetable
  > *Status:* Implemented (`[x]`). In-place slot editing in Modify mode now opens a polished, responsive in-app modal (`TimetableView.tsx`) instead of native `window.prompt` dialogs — title + room inputs, Enter-to-save, Esc-to-close, a Remove-override action, and blank-name-to-revert. Renders as a bottom sheet on mobile and a centered dialog on larger screens. Persistence unchanged (`PUT /api/v2/user/slots`). Verified with `tsc --noEmit` and `next build` (both pass).
- [x] timetable default to current Day Order
  > *Status:* Completed (`[x]`). Auto-resolves current Day Order from cached academic calendar; mobile view defaults directly to the active day index on mount.
- [x] empty slots rendered in grey
  > *Status:* Completed (`[x]`). Unscheduled/empty slots rendered in `#585b5b` grey background with muted text.
- [x] hover shows slot code without brackets
  > *Status:* Completed (`[x]`). Hover tooltip cleanly displays slot code (e.g. `Slot: A`, `Slot: P31-P32`) without parenthetical duplication.
- [x] subject length truncation limit
  > *Status:* Completed (`[x]`). Truncates long course titles to 50 characters (first 47 characters + '...').
- [x] timetable subject cell background colors
  > *Status:* Completed (`[x]`). Course slots assigned distinctive palette backgrounds (light green for labs, dodger blue for mandatory non-CGPA, pastel tones for theory).
- [x] edits sync
  > *Status:* Completed (`[x]`). Custom timetable slot overrides persisted to backend `/api/v2/user/slots` and stored in `user_academic_overrides.timetable_edits`.
- [x] timetable header formatting
  > *Status:* Completed (`[x]`). Cleaned up to `Semester - 5` and `Day Order - 5` with emerald styling; redundant "Semester - Semester 5" and "Day Order - Day 5" stripped.
- [ ] minor timetable support
  > *Status:* Pending (`[ ]`). Support for minor degree and specialization elective slot mapping, allowing students enrolled in Honors/Minor degree programs to layer their minor course timetable over their primary major schedule.
- [ ] srm staff finder 1-click lookup
  > *Status:* In Progress (`[~]`). 1-click faculty name lookup linking to `https://www.srmist.edu.in/staff-finder/?unfugly_faculty=<FacultyName>` with automatic faculty search and details retrieval across Webapp timetable, marks, and attendance views.
- [ ] timetable edits - hide/show doesn't work
  > *Status:* Pending (`[ ]`). The Hide/Show toggle in TimetableView edit toolbar does not reliably toggle visibility of custom slot modifications in the DOM or restore original slot values.

### Attendance & Skipper
- [x] attendance skipper & margin calculations
  > *Status:* Completed (`[x]`). Accurately calculates safe skips (`Can skip: X`) or classes to attend (`Needs: Y`) to maintain the mandatory 75% threshold.
- [x] prediction fix (AttendancePredict component)
  > *Status:* Completed (`[x]`). Date-range attendance simulation modal projecting class absences against upcoming calendar dates and recalculating projected percentage.
- [ ] optional hr in predict
  > *Status:* Pending (`[ ]`). Allow students to toggle optional/free periods into conducting calculations within the AttendancePredict simulation modal, accounting for optional class periods when projecting future attendance percentages.
- [x] od/ml for 2030 (manual OD/ML UI entry)
  > *Status:* Implemented (`[x]`). The Attendance Predictor modal now has an "Approved OD / ML" section where students log OD/ML days (date, OD/ML type, full-day or N excused hours, optional reason). Entries persist locally under the durable `unfugly_odml_<netId>` key and sync best-effort to `POST /api/v2/sync/user-overrides` (`details_json.manualOd`). The predictor (`src/utils/odml.ts`) is now day-order-aware: it builds a per-day-order class-hour matrix from the timetable, counts real missed hours across the chosen leave range, and credits logged OD/ML hours as present (past OD credited up to recorded absences; in-range OD counted present). Replaces the previous flat `skipDays * 0.4` mock. Build/QA verification pending (no Node toolchain in this worktree).

### Internal Marks
- [x] component details breakdown
  > *Status:* Completed (`[x]`). Interactive course info card displays detailed breakdown across tests, cycle tests, surprise tests, and model practicals.
- [x] border marks color rule
  > *Status:* Completed (`[x]`). 91/100 and >=90% rendered green, 50-89% yellow (`#FBC02D`), <50% red; 7.5/15 displays as yellow rather than red.
- [x] theory target final exam predictor
  > *Status:* Completed (`[x]`). Course info popup calculates exact target marks out of 75 required in semester end examinations for every letter grade (O, A+, A, B+, B, C).
- [ ] class highest marks
  > *Status:* Pending (`[ ]`). Scrape and display the highest marks scored across the entire section/class for each internal test component, allowing students to benchmark their performance against the class topper.

### Exams & Hall Ticket
- [x] 1-click official hall ticket PDF download
  > *Status:* Completed (`[x]`). Direct download via `/api/v2/sync/hall-ticket/download` streaming official PDF without student portal login redirects.
- [x] upcoming exam countdown & next exam card highlight
  > *Status:* Completed (`[x]`). Dynamic countdown banner ("Next Exam in X Days") and card highlight for the next written paper.
- [x] true written exam counter
  > *Status:* Completed (`[x]`). "X Papers Scheduled" counter strictly includes only courses with scheduled written papers, excluding fully internal subjects.
- [x] "Fully Internal" course badge
  > *Status:* Completed (`[x]`). Courses without written exams (e.g. Community Connect, Indian Art Form, practicals) display a "Fully Internal" badge and hide TBA Hall/Seat/Time.
- [x] past exam seats retention
  > *Status:* Completed (`[x]`). Caches seating history in `localStorage['unfugly_cached_exam_seats']` so yesterday's exam halls and seats remain visible after the official portal flushes them.
- [ ] exam seats & hall ticket database persistence
  > *Status:* Pending (`[ ]`). Since the portal wipe schedule is unknown, anytime exam seating or hall ticket details are available, automatically sync and snapshot them to the backend database under `user_academic_overrides` so historical seats are permanently preserved across devices.
- [x] single top-level status banner
  > *Status:* Completed (`[x]`). Displays a single consolidated status banner at the top of the exams view instead of repeating status text on each card.

### SGPA & CGPA Simulator
- [x] auto-fetch previous semester CGPA
  > *Status:* Completed (`[x]`). Auto-fetched from Student Portal `iden=8` (`studentMarksCredits.jsp`) via backend `gpaRecord` bundle.
- [x] past semesters accordion
  > *Status:* Completed (`[x]`). Displays Previous Cumulative Record and collapsible past semester records (Semesters 1-8) alongside projected CGPA.
- [x] credit adjustments persisted
  > *Status:* Completed (`[x]`). Non-CGPA delta overrides saved to `user_academic_overrides.cgpa` via `/api/v2/sync/user-overrides`.
- [x] highest possible grade prediction
  > *Status:* Completed (`[x]`). Computes maximum achievable grade (`getHighestPossibleGrade`) based on uploaded continuous internal marks.
- [x] strict 0-credit enforcement for non-CGPA courses
  > *Status:* Completed (`[x]`). Enforces 0 credits for Community Connect (`21GNP301L`), Indian Art Form (`21LEM301T`), PDM, LEM, CYM, and Yoga.
- [x] manual 0-credit selection in dropdown
  > *Status:* Completed (`[x]`). Manual credit override dropdown allows students to explicitly select 0 credits.
- [x] total marks uploaded display
  > *Status:* Completed (`[x]`). Each subject card shows total marks uploaded to date (e.g. `Obtained / Max`).

### Academic Calendar
- [x] academic calendar with semester selector
  > *Status:* Completed (`[x]`). Dynamically fetches active semester and supports switching semesters with chronological sorting.
- [x] today indicator in calendar
  > *Status:* Completed (`[x]`). Highlights current date (`evt-${todayDateStr}`) with accent styling.
- [x] mobile auto-scroll to today
  > *Status:* Completed (`[x]`). Automatically centers today's date in view with 1-2 dates visible above and below.
- [x] folding month accordion on scroll
  > *Status:* Completed (`[x]`). Month grid smoothly collapses into header accordion when scrolling through the date feed.
- [x] synchronous calendar caching & 24hr TTL policy
  > *Status:* Completed (`[x]`). Instant offline caching in `localStorage['unfuglyData_calendar']` and structured `unfuglyData_calendar_meta`. Calendar is served strictly from local cache on all page navigations and only refetched from backend if the cached record is older than 24 hours or when explicitly refreshed via the scoped Refresh button.
- [x] dynamic calendar feed (.ics subscription) & default RFC 5545 cancellation
  > *Status:* Completed (`[x]`). Dynamic RFC 5545 `.ics` WebCal subscription route (`/api/v2/calendar/feed/:token.ics`) and `/api/v2/calendar/feed-url` with Asia/Kolkata timezone mapping and 1-click token reset. Non-existent or revoked tokens by default return a clean RFC 5545 `METHOD:CANCEL` feed to trigger calendar clients to purge cached events without requiring separate database tables. Protected by a sliding-window rate limit of strictly 10 sync requests per token per 24 hours to prevent multi-device piracy and link sharing. Class schedules are generated exclusively for active semester dates, while upcoming terms only display Day Order and holiday banners.
- [x] calendar feed options: auto-delete past / done classes
  > *Status:* Completed (`[x]`). Implemented via `?prunePast=true` / `?past=false` query parameters and a 1-click 'Fast Sync' toggle in the Webapp subscription modal, omitting completed past classes to drop event count and achieve instantaneous ~1s device sync.
- [ ] class reminder notifications (calendar VALARM alarms)
  > *Status:* Pending (`[ ]`). Add native RFC 5545 VALARM audio/display alarms into the WebCal feed (e.g. 10 or 15 minutes before class starts) and optional webapp push notifications for upcoming lectures, labs, and room assignments.
- [ ] class-wide assessment dates in academic calendar
  > *Status:* Pending (`[ ]`). Support section-wide and batch-wide continuous assessment dates (CLA-1, CLA-2, midterms, lab practical evaluations, model exams, project submission deadlines) integrated directly into the academic calendar view and personal timetable feed.
- [ ] reinstate calendar production caching (ETag, 304, dormancy cutoff)
  > *Status:* Pending (`[ ]`). Before production release, re-enable conditional ETag / 304 Not Modified with a 1-hour stale-while-revalidate Cache-Control header and the 30-day dormant user cutoffs that were temporarily disabled during live testing.

### Student Feedback Automation
- [x] feedback count fix
  > *Status:* Completed (`[x]`). Enforces strict single increment (`+1`) per submission.
- [x] automated Academia feedback (v1 Playwright)
  > *Status:* Completed (`[x]`). Implemented in webapp feedback UI and `/api/v1/feedback/batch`.
- [x] academia feedback via API (no Playwright) [Webapp & Extension]
  > *Status:* Completed (`[x]`). Reverse-engineered direct HTTP payload to submit Academia feedback in <500ms without headless browser instances, supported across both Webapp and Chrome Extension.
- [x] feedback per-course ratings & custom comments
  > *Status:* Completed (`[x]`). Supports setting individual letter ratings and distinct custom comments per course, with presets (All Excellent, Realistic/Varied, Custom Mode).
- [ ] extension visual fill-only inspection mode (zero submit risk)
  > *Status:* Pending (`[ ]`). In the Chrome Extension, allow students with 0 feedback attempts to click 'Fill Form Only', which populates all dropdowns and textareas on `academia.srmist.edu.in/#Course_Feedback` in their active browser tab so they can visually verify every question without clicking submit.
- [ ] sp- feedback for 2030 (webapp feedback 2030)
  > *Status:* Pending (`[ ]`). Reverse-engineer and support Student Portal feedback submission for junior batches (>=2030).

### Navigation, Layout & Onboarding
- [x] persistent desktop sidebar
  > *Status:* Completed (`[x]`). Desktop sidebar remains visible across Profile, GPA, and Exams pages.
- [x] navigation links directly under profile photo
  > *Status:* Completed (`[x]`). Replaced redundant hamburger menu with direct vertical navigation links under the student avatar.
- [x] clean mobile bottom nav
  > *Status:* Completed (`[x]`). Bottom navigation pill displays primary tabs and does not highlight an active tab when navigating to secondary pages (Profile, GPA, Exams).
- [x] clean student profile details
  > *Status:* Completed (`[x]`). Profile card shows only Name, Reg No, Program, Semester, Section (e.g. L1), and Day Order; redundant portal labels removed.
- [x] scoped manual refresh per view
  > *Status:* Completed (`[x]`). Independent refresh buttons on Calendar (`scope=calendar`), GPA (`scope=gpa`), Exams (`scope=exams`), and Dashboard (`scope=all`).
- [x] webapp install (PWA install prompt, manifest, service worker)
  > *Status:* Implemented (`[x]`). `manifest.json` now has `id`/`scope` and 192, 512 and maskable 512 icons (plus an Apple touch icon), which Chrome needs to treat the app as installable. `PwaManager` registers `/sw.js?v=<build id>` (production only) and shows a dismissible install banner: the native prompt on Chromium, "Share, Add to Home Screen" instructions on iOS. It appears 6s after load, never on `/login`, not while the first-run tutorial is pending, never when already installed or standalone, and stays dismissed for 14 days. The service worker caches only same-origin static assets and the prerendered page shells (it warms the main pages and the JS chunks they need), serves `/offline.html` for pages never opened, and never touches `/api/` or cross-origin requests, so no student data is cached. Each deploy installs a fresh worker and drops the old caches. Verified in a production build, including opening cached pages with the server stopped. Not verified on a real iOS device or through a real Chromium install prompt. The new icons are upscaled from the 128px original, so supply a hi-res source for crisper ones.
- [ ] warning in webapp
  > *Status:* Pending (`[ ]`). Session timeout and portal maintenance warning banners.
- [ ] invite old user again
  > *Status:* Pending (`[ ]`). Automated re-engagement prompt and referral flow allowing active students to invite previous users back to Unfugly when new semester features or portals go live.
- [~] report an issue/bug
  > *Status:* Partially Implemented (`[~]`). `ReportIssueModal` (mounted in `AppShell`, opened from the desktop sidebar and the mobile avatar menu) collects a category and description and auto-attaches route, viewport, device, standalone/PWA flag, NetID and the last 5 runtime errors. It posts an `issue_report` event to the existing `POST /api/v2/analytics/track` (no new backend route) and offers a copy-report fallback if the send fails. Responsive: bottom sheet on mobile, centered dialog on larger screens. Remaining: screenshot attachments (needs file storage; the analytics event stream is not suited to binaries) and an admin view of `issue_report` events.
- [x] themes (theme selector & custom aesthetic accents)
  > *Status:* Implemented (`[x]`). Accent themes Blue (default), Purple, Emerald and Amber on the dark background, chosen in an "Appearance" card on the Profile page. The accent was hardcoded (`#1E88E5` and its light/dark shades, ~150 Tailwind classes plus a few inline styles); it is now three CSS variables (`--ac`, `--ac-light`, `--ac-dark`) exposed as `brand`, `brand-light` and `brand-dark` colors, so every component follows the theme and opacity suffixes like `bg-brand/30` still work. The choice is saved per device in localStorage and applied by a tiny inline script before first paint (no flash). Base colors are chosen so the white text on filled buttons stays readable. Not synced across devices, and only the accent changes (backgrounds stay dark; there is no light mode).
- [ ] pyq (previous year question paper bank & exam trend analysis)
  > *Status:* Pending (`[ ]`). Subject-wise previous year question paper viewer, trend breakdown, and predicted questions.
- [ ] tutorial (first-time student interactive onboarding walkthrough)
  > *Status:* Pending (`[ ]`). Multi-step onboarding guide introducing timetable rotation, attendance simulator, 1-click hall ticket, and GPA calculator.
- [ ] permanent client-side caching for past semesters
  > *Status:* Pending (`[ ]`). When a semester concludes, students still need to reference old attendance, marks, and timetable dates. Rather than pinging the backend server (costing server resources and API pings), the webapp client archives completed semester data permanently in local indexed storage (IndexedDB / localStorage) with zero server pings.
- [x] developer tutorial & architecture documentation
  > *Status:* Completed (`[x]`). Documented in `docs/NEW_ARCHITECTURE.md`.

---

## 2. Authentication & Session Management

- [x] 1-step login with NetID + Student Portal password
  > *Status:* Completed (`[x]`). Single-input login solving portal challenge via local ONNX neural network, verifying with SP, vaulting credentials, and issuing Supabase JIT session.
- [x] password eye visibility toggle
  > *Status:* Completed (`[x]`). Eye toggle icon implemented on all password inputs (Unfugly login, SP connect, Academia connect).
- [x] session longevity adjusted (15-20 days)
  > *Status:* Completed (`[x]`). Reduced internal JWT session duration from 60 days to 20 days (`expiresIn: '20d'`).
- [x] auto-renew expired SP sessions via vaulted credentials
  > *Status:* Completed (`[x]`). Vaulted AES-256-GCM credentials re-authenticate transparently when SP session expires.
- [x] optional separate password toggle / modal
  > *Status:* Completed (`[x]`). Login page supports switching between SP login, separate password, and email OTP; Profile page allows setting a separate Unfugly password.
- [x] secondary Email OTP login option
  > *Status:* Completed (`[x]`). Passwordless login via official SRM NetID email OTP.
- [x] senior batch (<=2029) optimistic Academia password check
  > *Status:* Completed (`[x]`). Attempts background Academia connection using same password without blocking initial login.
- [x] disconnect / delete portal credentials from vault
  > *Status:* Completed (`[x]`). Profile settings provide 1-click button to delete and disconnect SP and Academia credentials from vault.

---

## 3. Convoy & Campus Marketplace Auth

- [ ] unified NetID login
  > *Status:* Pending (`[ ]`). Strictly uses SRM NetID (`gr2383` / `${netId}@srmist.edu.in`), never labeled "Unfugly ID".
- [ ] zero SP password exposure on Convoy & Marketplace
  > *Status:* Pending (`[ ]`). Convoy and Marketplace login strictly via Email OTP or separate Unfugly password; official SP password is never entered on these services.
- [ ] multi-service dynamic magic links and deep links
  > *Status:* Pending (`[ ]`). When sending an email verification or magic login link, the backend dynamically resolves the redirect destination back to the originating client application: Webapp (`https://unfugly-preview.vercel.app` or custom domain), Convoy (`convoy://` deep link or `convoy.unfugly.app`), and Campus Marketplace (`marketplace.unfugly.app`).
- [ ] graceful no-password fallback
  > *Status:* Pending (`[ ]`). If a student attempts password login without having set a separate password, backend returns `NO_PASSWORD_SET` and UI switches to Email OTP.
- [x] Convoy gender verification (auto-verified if in `profiles`)
  > *Status:* Completed (`[x]`). Gender is extracted from Student Portal (`iden=17` / `iden=1`) and stored in Supabase `profiles.gender`.
- [ ] female-only ride SP connect prompt
  > *Status:* Pending (`[ ]`). If `gender` is missing from DB and a student attempts to host or book a `female_only` ride, prompts student to connect Student Portal to auto-verify gender.

---

## 4. Extension (In-Portal DOM Manipulation)

- [x] no popup window
  > *Status:* Completed (`[x]`). Operates entirely via in-page content scripts (`sp_content.js`, `content.js`).
- [x] no separate login for extension
  > *Status:* Completed (`[x]`). Extension does not ask for credentials; captures active session cookies upon normal login.
- [x] sends SP cookies to backend for validation
  > *Status:* Completed (`[x]`). Intercepts SP session cookies (`JSESSIONID`, `TS9dec798a027`) and validates by probing official portal (`iden=17`).
- [x] live DOM manipulation
  > *Status:* Completed (`[x]`). In-place DOM enhancements directly on Student Portal and Academia pages.
- [x] sidebar scroll preservation
  > *Status:* Completed (`[x]`). Implemented in `extension/sp_content.js` via `sessionStorage` restoring `.sidenav-menu.scrollTop` on `HRDSystem.jsp` reloads.
- [x] in-browser ONNX CAPTCHA solver
  > *Status:* Completed (`[x]`). High-speed client-side ONNX solver in extension (`sp_content.js`).
- [x] no cross-account session contamination
  > *Status:* Completed (`[x]`). Extension avoids syncing with open webapp tabs to prevent multi-user machine data leaks.
- [x] extension SP all imp pages to top re-ordering
  > *Status:* Completed (`[x]`). Re-orders Student Portal sidebar navigation with drag-and-drop re-ordering, preserved dropdown groupings (Hostel & SAP), dark slate container, and top 'Unfugly' header.
- [x] direct hall ticket PDF download
  > *Status:* Completed (`[x]`). Injected direct PDF download / print button beside the official hyperlink on `StudentHallticket.jsp` and floating button on `StudentHallticketinner.jsp` for instant vector PDF generation.
- [x] exam seats extraction & auto-sync to DB overrides
  > *Status:* Completed (`[x]`). Automatically extracts exam seating details (Course Code, Date/Session, Hall No, Seat No) on SP and writes to local storage (`unfuglyData_{netId}.overrides.exam_seats` and `unfugly_cached_exam_seats`) while syncing to backend database via `POST /api/v2/sync/user-overrides`.
- [x] SP cookie capturing & session auth probe
  > *Status:* Completed (`[x]`). Intercepts SP session cookies (`JSESSIONID`, `TS9dec798a027`), actively probes official portal (`iden=17`), and authenticates extension via `POST /api/v2/auth/probe-sp`.
- [ ] option to turn off Unfugly for each page separately
  > *Status:* Pending (`[ ]`). Discrete in-portal toggle switch allowing students to disable Unfugly enhancements on any specific page.
- [ ] sync Academia button in SP timetable page
  > *Status:* Pending (`[ ]`). For senior batches (<=2029), injects a native "Sync Academia" button in the SP timetable page to enter Academia password, validate via API, and save to DB vault.
- [ ] srm staff finder assistant integration
  > *Status:* In Progress (`[~]`). In-portal extension integration transforming static faculty text columns on Academia and Student Portal into interactive links to `https://www.srmist.edu.in/staff-finder/`, backed by `staffFinderAssistant.js` automated search execution.
- [ ] eCurricula authenticator key sync
  > *Status:* Pending (`[ ]`). Syncs TOTP authenticator key securely through extension with user verification.
- [x] popup.html UI & status update
  > *Status:* Completed (`[x]`). Updated `extension/popup.html` and `extension/popup.js` with v3.0.1 dark-mode UI, active SP & Academia session status indicators, and portal launch buttons.
- [x] ask for refresh on extension update
  > *Status:* Completed (`[x]`). Detects extension updates via `chrome.runtime.onInstalled` (`reason === 'update'`) and displays a non-intrusive refresh banner on active SP & Academia tabs.
- [ ] exam result
  > *Status:* Pending (`[ ]`). Enhance SP Examination Results page with GPA calculation, clean dark-mode layout, and data sync.
- [ ] hostel disclaimer - data sync also
  > *Status:* Pending (`[ ]`). Streamline Hostel Disclaimer submission/status on SP and sync hostel allocation/disclaimer state to backend.
- [ ] scribe request
  > *Status:* Pending (`[ ]`). Enhance SP Scribe Request page UI and state tracking.
- [ ] gpa prediction
  > *Status:* Pending (`[ ]`). In-extension SGPA/CGPA prediction modal using enrolled courses, credits, and simulated internal/external marks.
- [x] academia - sp sync
  > *Status:* Completed (`[x]`). Added `+ Sync SP` button on Academia's Unfuglied profile panel backed by `sync_sp_from_academia` in `background.js`.
- [ ] sp - academia sync refresh session check and retry
  > *Status:* Pending (`[ ]`). Verify Academia session validity during background refresh from SP and automatically retry or prompt inline re-login on session expiry.
- [x] remove excess host permissions in manifest (PRE-RELEASE REMINDER)
  > *Status:* Completed (`[x]`). Trimmed unused `host_permissions` (`theajack.github.io`, `localhost:5000`, `zohocdn.com`, redundant `dld.srmist.edu.in`) in `extension/manifest.json` for `3.0.1`.
- [x] fix popup.html and database logging (PRE-RELEASE REMINDER)
  > *Status:* Completed (`[x]`). Updated `popup.html` UI/status indicators and deployed `analytics_events` + `user_analytics` + `/api/v2/sync/extension-push` for `3.0.1`.
- [x] extension SP <-> Academia local session sharing
  > *Status:* Completed (`[x]`). SP Extension and Academia Extension share local browser cookie jars (`unfuglySpSession`, `unfuglyAcadSession`) via `background.js`; backend does not store portal session cookies.

---

## 5. Backend Architecture, Scrapers & Operations

- [x] AES-256-GCM vault service
  > *Status:* Completed (`[x]`). Implemented in `utils/vault.js` encrypting portal credentials in Supabase `profiles`.
- [x] pure in-process ONNX neural solver
  > *Status:* Completed (`[x]`). Standalone Node.js ONNX runtime solver solving SP captchas with zero external dependencies.
- [x] Cloudflare Worker edge relay
  > *Status:* Completed (`[x]`). Indian PoP edge relay bypassing SRMIST geo-blocking.
- [x] reverse-engineered Student Portal endpoints
  > *Status:* Completed (`[x]`). Mapped all 10 JSP endpoints (`iden=1, 17, 9, 10, 8, 13, 126, 42, 116`) in `sp-migration-plan.md`.
- [ ] SP timetable scraper for >=2030 (multi-slot parsing)
  > *Status:* Pending (`[ ]`). Parse multi-slot course registrations (`user_course_registrations`) with split faculty/room mappings.
- [ ] telemetry and analytics
  > *Status:* Pending (`[ ]`). Route-level usage metrics and anonymous performance logging.
- [ ] admin panel
  > *Status:* Pending (`[ ]`). Administrative dashboard to monitor API health, sync failure rates, and portal availability.

---

## 6. Upcoming Webapp & Architecture Improvements

- [ ] fix API-based feedback submission
  > *Status:* Pending (`[ ]`). Investigate and fix API-based faculty feedback submission flow across webapp `/feedback` and backend endpoints.
- [~] separate mobile and desktop views into distinct files (code-splitting)
  > *Status:* Partially Implemented (`[~]`). The app shell is now split by viewport: `AppShell` loads `DesktopSidebar` only at the `lg` breakpoint and up and `BottomNav` only below it (via `next/dynamic` and a `useIsDesktop` hook, with a same-size placeholder so the layout does not shift), and the tutorial loads after first paint. `html2canvas` (timetable image download) is imported on demand. Up-front JS on the dashboard fell from 854 KB to 634 KB (243 KB to 193 KB gzipped); other routes fell about 25 KB. The service worker now also caches the split chunks a page actually loaded, so they work offline. Remaining: the mobile and desktop halves inside `TimetableView` and `CalendarView` still live in one file each and ship together; splitting them needs their shared state pulled into hooks first.
