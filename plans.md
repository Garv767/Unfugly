# Plans & Feature Checklist

## Webapp & Core Features
- [ ] dialog box for editing timetable
- [x] fix predict / prediction fix
- [x] feedback count fix (single increment enforced per submission)
- [ ] webapp install (PWA install prompt, manifest, service worker)
- [ ] warning in webapp
- [x] edits sync (custom overrides persisted to `user_academic_overrides`)
- [x] it is automatically logging out on webapp (session longevity & token verification fixed)
- [ ] tutorial:
  - [ ] First-time student interactive onboarding walkthrough:
    - [ ] Step 1: Timetable & Day Order rotation (demonstrating empty slot rendering and hover slot codes)
    - [ ] Step 2: Attendance skipper/simulator (safe skip calculations, classes to attend)
    - [ ] Step 3: Exam Timetable & 1-Click PDF Hall Ticket download
    - [ ] Step 4: SGPA / CGPA Simulator (adjusting semester credits for non-CGPA courses like Community Connect, custom target grades, marks uploaded)
    - [ ] Step 5: Academic Calendar (today's schedule, mobile accordion folding on scroll)
  - [x] Developer Tutorial & local dev setup guide documented in `docs/NEW_ARCHITECTURE.md`
- [x] separate schema documentation:
  - [x] Documented `user_academic_overrides` (single `user_overrides` record per user holding `{ cgpa, timetable_edits, od_ml, exam_seats }`)
  - [x] Documented `user_course_registrations` with nested `slot` mappings (`{ "A": { faculty_name, room_no }, "P31-P32-": { faculty_name, room_no } }`)
  - [x] Strict 0-credit enforcement for Community Connect (`21GNP301L`) and non-CGPA courses
- [x] dashboard in webapp (Next.js dashboard with timetable, attendance, marks, next exam countdown)
- [x] 1-click official hall ticket PDF download (Playwright headless Chrome, no portal login redirects)
- [x] upcoming exam countdown & next exam card highlight
- [x] scoped manual refresh per view (`scope=all`, `scope=exams`, `scope=gpa`, `scope=calendar`)
- [x] auto-renew expired SP sessions via vaulted AES-256-GCM credentials
- [ ] sp- feedback for 2030
- [ ] webapp feedback 2030
- [ ] academia feedback via api
- [ ] academia feedback via api on webapp- no playwright
- [ ] pyq (previous year question paper bank & exam trend analysis)
- [x] calendar (academic calendar with semester selection, today indicator, mobile auto-scroll & accordion folding on scroll)
- [ ] themes (theme selector & custom aesthetic accents)
- [ ] od/ml for 2030
- [ ] telemetry and analytics
- [ ] admin panel
- [ ] webapp modified auth:
  - [x] 1-step login with NetID + Student Portal password (auto ONNX CAPTCHA solve + SP probe + profile extract + AES vault + Supabase JIT auth)
  - [ ] optional "Opt for separate password" toggle/button for users who want a custom Unfugly password
  - [ ] secondary Email OTP login option for passwordless / portal downtime
  - [x] senior batch (<=2029) optimistic Academia password check in background (auto vault with 0 prompts)
  - [ ] settings: option to set separate password if using synced SP/OTP; option to delete/disconnect SP and Academia credentials from vault

## Convoy & Campus Marketplace Auth
- [ ] unified NetID login: strictly uses SRM NetID (`gr2383` / `${netId}@srmist.edu.in`), never labeled "Unfugly ID"
- [ ] zero SP password exposure: Convoy and Marketplace never ask for Student Portal password; login uses Email OTP (default) or Unfugly password
- [ ] graceful no-password fallback: if a user types a password without having created one, backend returns `NO_PASSWORD_SET` and UI smoothly switches to Email OTP or offer to connect SP
- [x] Convoy gender verification:
  - [x] if `gender` is already in DB `profiles`, user is already verified (no prompt needed)
  - [ ] if `gender` is missing from DB and user tries to host/book a `female_only` ride, prompt to connect Student Portal on Unfugly to auto-verify profile and gender from official portal

## Extension
- [x] no popup: extension has no popup window; runs purely via in-portal scripts
- [x] no separate login for extension: no credentials typed inside extension; user logs into Student Portal normally
- [x] sends sp cookies and backend validates by probing actual sp: extension intercepts active SP session cookies (`JSESSIONID`, `TS9dec798a027`) on login and sends to backend; backend probes official `sp.srmist.edu.in` (`iden=17`) to validate NetID and extract profile
- [x] live dom manipulation: in-place DOM styling and enhancements directly on Student Portal and Academia pages
- [ ] extension sp all imp pages to top re-ordering: re-orders sidebar navigation to place high-frequency pages (Attendance, Internal Marks, Exam Timetable, Hall Ticket, Calendar) at the top
- [ ] option to turn off unfugly for each page separately: discrete per-page toggle allowing students to disable Unfugly enhancements on any specific page
- [ ] sync academia button in sp's tt page where we can ask them to enter password and if success we save it to db vault: for senior batches (<=2029) on Student Portal timetable page, injects a native "Sync Academia" button to enter Academia password, validates it via API, and saves to AES DB vault
- [ ] ecurricula authenticator key sync - extension via user verification: syncs TOTP authenticator key securely through extension with user verification; no secret leaves local storage unverified
- [x] no cross-account session contamination: avoids reading or syncing from open webapp tabs to prevent multi-user machine data leaks
