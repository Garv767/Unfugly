# Feedback Fast-Track v2 Design (Academia & Student Portal)

**Date:** 2027-01-01  
**Status:** Draft — awaiting approval  
**Scope:** Chrome Extension (`extension/academia/`, `extension/sp/`, `extension/manifest.json`) and `docs/ARCHITECTURE.md`  
**Follow-up (separate spec):** Happy New Year email blast to all past Unfugly users (queued after this release).

---

## 1. Intent & Why

With the new semester starting, students get only **2 feedback submissions per semester** and currently hit two pain points in Unfugly:
- A floating overlay dialog covers portal content on both Academia (`#Course_Feedback`) and Student Portal (`StaffAssessmentNew.jsp`).
- Academia Autofill makes **95–123 separate `POST .../fieldoptions/...` calls** (taking **25.81–30.50s** wall-clock and occasionally missing dropdowns — 4 of 123 missed in the baseline HAR), and there is no one-click inline API submit option.
- Academia's old `content.js` also prematurely calls `POST /api/v1/feedback/increment` with `{ count: successCount }` when Autofill finishes (before submission), violating the single `+1` per submission rule.

## 2. Goals, Non-Goals & Anti-Goals

**Goals**
- Replace floating overlays on both **Academia** and **Student Portal** with clean, responsive in-page cards embedded in existing empty right-side space.
- Offer two side-by-side actions (wrapping cleanly on narrow screens):
  - **Instant Fill (no review, 2-3s)** — fills and submits via a single same-origin inline API call.
  - **Autofill (can review)** — visibly fills all fields so the student can review/edit and click Submit themselves.
- Eliminate redundant Academia `fieldoptions` requests (95–123 calls → **1** call) via an in-page cache.
- Default the rating dropdown to **`Poor`** with a subtle note: **`Yes, the default is Poor`**, and show a per-rating preset comment as the textarea placeholder (submitted if left blank, since both portals require comments).
- Enforce strictly **`+1`** feedback count increment **only** after a confirmed successful submission on either portal.

**Non-Goals**
- Changing backend `/api/v2/feedback/*` routes or sending portal session cookies to the backend.
- Automating `DisplayFormat=2` radio/checkbox surveys on Student Portal (keeps manual-completion fallback).
- The Happy New Year email campaign (separate spec right after this one).

**Anti-Goals**
- Consuming a feedback submission during dry runs or before the user clicks **Instant Fill** / portal Submit.
- Incrementing `feedbackCount` on Autofill finish, on failed/cancelled submits, or more than once per submission.
- Using unicode emojis anywhere in the UI (inline vector SVGs only, per `AGENTS.md`).

## 3. Constraints

- **Zero Emojis Policy** — inline vector SVGs only.
- **`camelCase`** across all new JS state, events, helpers, and storage keys.
- **No backend cookie storage** — all portal requests run same-origin inside the student's browser.
- **Single `+1` increment** — call `chrome.runtime.sendMessage({ action: 'increment_feedback_count', source })` (`POST /api/v2/feedback/increment`) once per confirmed submission.
- **Governance** — update `docs/ARCHITECTURE.md` (Sections 10.17 and 12) alongside implementation.

## 4. Approaches Considered

| Approach | Summary | Trade-off | Status |
|---|---|---|---|
| **A — Direct inline API submit** | One same-origin POST directly from the page (`Student_Feedback_Form/edit` on Academia using the auto-fired `workflow` snapshot; `StaffAssessmentNewInner.jsp` with `ids=3` on SP). | Fastest (~1–2s), zero UI flashing. Verified byte-for-byte against `unfugly-backend/hars/feedback_payload.har` (Academia) and `sp-feedback.har` (SP). | **Picked for `Instant Fill`** |
| **B — Visible form fill (+ 1-call options cache)** | Populate all dropdowns & textareas in the DOM via Zoho Select2 / SP native `<select>`, reusing the first `fieldoptions` response on Academia. | Drops Academia Autofill from 25.81–30.50s to ~2s (tightened sleeps) or ~7.2s (current sleeps) and eliminates dropped dropdowns, while letting students review every field before submitting. | **Picked for `Autofill (can review)`** (stops before Submit) |
| **C — Backend-proxied submission** | Forward portal cookies to Render backend to submit. | Violates `AGENTS.md` / `ARCHITECTURE.md` cookie-storage rule; slower and riskier. | Rejected |

## 5. Decided Design

### 5.1 Shared In-Page Card UI (Both Portals)
- **Dark-mode inline card** (Inter font, subtle borders, zero floating `position: fixed`), with inline SVG close/status icons (and a small inline re-open link if dismissed).
- **Rating dropdown**: `Poor`, `Average`, `Good`, `Very Good`, `Excellent`. Defaults to **`Poor`**.
- **Note directly under dropdown**: `Yes, the default is Poor`.
- **Comments textarea**: placeholder updates live with the active rating's preset comment (my proposed defaults — editable before build):
  - `Poor`: `"Needs significant improvement in clarity, pacing, and classroom engagement."`
  - `Average`: `"Satisfactory teaching overall; clearer explanations and examples would help."`
  - `Good`: `"Good teaching and syllabus coverage with clear explanations."`
  - `Very Good`: `"Very good lecture preparation, clarity, and support for doubts."`
  - `Excellent`: `"Excellent subject knowledge, clear explanations, and very approachable."`
  - If the textarea is empty, both **Instant Fill** and **Autofill** use the active rating's preset; typed text always overrides it.
- **Side-by-side action buttons** (`display: flex; flex-wrap: wrap; gap: 8px;`, each `flex: 1 1 160px;`) so they sit side by side whenever space allows and wrap cleanly on narrow screens:
  - **`Instant Fill (no review, 2-3s)`**
  - **`Autofill (can review)`** (with status indicator; Stop / Reset appear while running or paused during Autofill)
- **Status strip**: `Ready` → `Submitting...` / `Filling...` → `Submitted` / `Ready to review` / `Error: <portal message>`.

### 5.2 Academia (`#Course_Feedback` / `Student_Feedback_Form`)
- **In-page placement**: Inside the parent of `<div elname="columnLayoutOne" class="formColumn first-column">` (to the right of `Registration Number*` and the 12-parameter `zc-plain1-group` note), using a responsive 2-column flex/grid layout (`flex-wrap: wrap`).
- **New `MAIN`-world hook (`extension/academia/feedbackNetworkHook.js`)**, registered in `extension/manifest.json` alongside `pollingNetworkHook.js`:
  - Passively captures the latest `POST .../workflow/Student_Feedback_Form` payload (which fires automatically when `#Course_Feedback` opens) and dispatches it to `content.js` via `CustomEvent` (fallback: capture from any `fieldoptions` request if `workflow` fired before listener attach).
  - Caches the **first** HTTP 200 `POST .../Student_Feedback_Form/fieldoptions/...` response in memory (`{ isSaturated: true, data: [...], count: 5 }`) and serves subsequent `fieldoptions` XHR calls synchronously/via microtask without hitting SRM's servers (cutting **95–123 calls → 1 call**).
  - Observes genuine manual `POST .../form/Student_Feedback_Form/edit` responses so manual submissions after **Autofill** also trigger the single `+1` increment only on confirmed success.
  - Exposes a command event to execute the same-origin `POST .../form/Student_Feedback_Form/edit` for **Instant Fill** (preserving cookies, `X-Requested-With: XMLHttpRequest`, and `Content-Type: application/x-www-form-urlencoded; charset=UTF-8`).
- **Exact `/edit` payload contract** (verified against `unfugly-backend/hars/feedback_payload.har`):
  - Take the captured `workflow` params, delete `actiontype`.
  - Keep `record::status: "nochange"` and `is_Completed: "zc_unchecked"`.
  - Map selected rating label to Zoho option ID (`Excellent`: `2727643000027208389`, `Very Good`: `2727643000027208385`, `Good`: `2727643000027208377`, `Average`: `2727643000027208373`, `Poor`: `2727643000027208369`).
  - Fill every rating field present on each row in `Enter_Your_Feedback_Here_Theory` and `Enter_Your_Feedback_Here_Practical`, plus `Comments` (using typed text or the rating preset).
  - Check Zoho response for `alert*` messages or `scriptCancelSubmit* === true`; treat those as errors and do **not** increment count.
- **Autofill (can review) timing & reliability**:
  - Uses the 1-call `fieldoptions` cache.
  - Baseline math across 6 theory + 3 practical rows in parallel (`14` theory fields critical path, `706ms` avg first call from latest HAR):
    - Keeping existing `450ms/field` sleeps: **`~7.2s`**
    - Tightening redundant sleeps to `80ms/field` (`30 + 20 + 30`): **`~1.9s`** *(my call: tighten to `80ms/field` and verify Select2 selection text updates cleanly, keeping a retry check so 0 dropdowns are dropped)*.
- **Single `+1` increment fix**:
  - Remove the old `backgroundFetch('/api/v1/feedback/increment', { count: successCount })` call from `content.js`.
  - Fire `increment_feedback_count` (`source: 'academia_extension'`, strictly `+1`) guarded per `pkValue` in `sessionStorage` only on confirmed `/edit` success.

### 5.3 Student Portal (`StaffAssessmentNew.jsp` / `StaffAssessmentNewInner.jsp`)
- **In-page placement**: Inside `<div class="card card-icon mb-2 mt-1">` (`card-body`), sitting cleanly to the right of the `Feedback For / Academic Year / Feedback` `<table>` via a responsive flex container (`flex-wrap: wrap`). Keep the card visible once `#frmStaffAssessment` loads (disabling action buttons when `DisplayFormat == '2'` or when no appraisal option / form fields are loaded).
- **Autofill (can review)**: Fills all empty `select.clsAnswer[id^="cmbAnswer_"]` (inverted scale `1`=Excellent .. `5`=Poor) and empty `textarea[id^="txtRemarks_"]` (typed text or rating preset), completes in **`<0.2s`**, scrolls `#btnSave` into view, and leaves Submit/Confirm to the student.
- **Instant Fill (no review, 2-3s)**:
  - Fills all empty rating dropdowns + remarks textareas (using rating preset if blank).
  - Runs the same validation checks as `funValidation()` (`#hdnDisplayFormat != '2'`, all `cmbAnswer_*` non-`0`, all `txtRemarks_*` non-empty).
  - Posts `new URLSearchParams(new FormData(form))` + `ids=3` directly to `../../students/transaction/StaffAssessmentNewInner.jsp` (resolved against `window.location.href` → `/srmiststudentportal/students/transaction/StaffAssessmentNewInner.jsp`).
  - Parses JSON response: on `data.resultstatus == 1`, marks submitted, triggers single `+1` increment (same `sessionStorage` guard per appraisal key), and refreshes the view/shows success notice; otherwise surfaces `data.result`.

### 5.4 Documentation & Tests
- Update `docs/ARCHITECTURE.md` Section 10.17 (SP Instant Fill inline POST) and Section 12 (mark feedback floating panels replaced by inline cards).
- Add lightweight automated verification tests (DOM/payload unit tests for Academia payload builder, `fieldoptions` caching, SP validation/payload builder, preset comment lookup, and single `+1` guard).

## 6. Left to the Builder
- Exact responsive CSS breakpoint (`min-width` / `flex-basis`) matching both Academia and SP Bootstrap containers without clipping narrow laptops.
- Subtle safety confirmation or disabled-after-submit lock so double-clicking **Instant Fill** cannot fire two POSTs.
- Handling the edge case where the student reloads with `#Course_Feedback` already loaded or navigates via hash after `feedbackNetworkHook.js` initializes (capture both `workflow` and `fieldoptions` as fallback payload sources).
- Exact copy tweaks if the user wants to adjust the 5 proposed preset comment strings or the `Autofill (can review)` timing label.
