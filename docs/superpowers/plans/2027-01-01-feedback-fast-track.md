# Feedback Fast-Track v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace floating feedback overlays on both Academia (`#Course_Feedback`) and Student Portal (`StaffAssessmentNew.jsp`) with responsive in-page cards offering side-by-side **Instant Fill (no review, 2-3s)** (direct inline API call) and **Autofill (can review)** (with a 1-call `fieldoptions` cache on Academia), default rating `Poor`, per-rating comment placeholders, single `+1` increment on confirmed submission, and manifest version bump to `3.0.5` on `feature/v3-architecture`.

**Architecture:** Extract shared constants, preset comments, pure payload builders, response parsers, and single-increment guard into `extension/common/feedbackFastTrack.js`. Add a lightweight `MAIN`-world hook (`extension/academia/feedbackNetworkHook.js`) mirroring `pollingNetworkHook.js` to capture `workflow/Student_Feedback_Form`, coalesce/cache the 1st rating `fieldoptions` response (95–123 calls → 1), execute same-origin `/edit` POSTs, and observe manual submits. Refactor `handleFeedbackPage()` in `extension/academia/content.js` and `extension/sp/spFeedback.js` to mount inline cards, register the new scripts in `extension/manifest.json` (`3.0.5`), and update `docs/ARCHITECTURE.md`.

**Tech Stack:** Chrome Extension MV3 (vanilla JS, `MAIN` + isolated content scripts, `chrome.storage.local`, `sessionStorage`), Node 24 built-in test runner (`node:test` + `node:assert/strict`).

**Spec:** `docs/superpowers/specs/2027-01-01-feedback-fast-track-design.md`

## Global Constraints

- Branch: `feature/v3-architecture` (verified).
- Manifest version: bump `extension/manifest.json` from `3.0.4` to `3.0.5`.
- Zero Emojis Policy: inline vector SVGs only across all UI elements.
- `camelCase` across all new JS identifiers, state, events, and helper APIs.
- No backend session cookie storage; all portal requests run same-origin inside the browser.
- Single `+1` increment rule: call `chrome.runtime.sendMessage({ action: 'increment_feedback_count', source, netId })` (`POST /api/v2/feedback/increment`) strictly once per confirmed submission (guarded per `pkValue` / `appraisalKey`).
- Rating dropdown defaults to `Poor` with note `Yes, the default is Poor`.
- Preset comment per rating shown dynamically as textarea placeholder and used if left blank.
- Update `docs/ARCHITECTURE.md` Sections 10.17 and 12 alongside implementation.

## Review Focus

- **Zoho `workflow` not captured before Instant Fill** (e.g., tab already open before reload or hash nav): fall back cleanly to the captured `fieldoptions` snapshot, and if neither exists show a clear actionable error (`Reload #Course_Feedback to capture form data`) without firing a broken POST.
- **Non-rating `fieldoptions` calls** (`Course_Code`, `Registration_Number`, `Academic_Year`): must NEVER be intercepted or cached by the rating `fieldoptions` cache — only the 21 known rating field names with `{ data: [...] }` containing `Poor`/`Excellent`.
- **Zoho server-side cancellation or session expiry on `/edit`**: `scriptCancelSubmit* === true`, non-empty `alert*` arrays, HTTP non-200, or HTML login redirect must surface an error, unlock the button only when retryable, and NEVER trigger `increment_feedback_count`.
- **Double-click or duplicate submission race**: disable **Instant Fill** and **Autofill** immediately while submitting; keep locked after confirmed success; guard `increment_feedback_count` in `sessionStorage` keyed by `pkValue` (Academia) or `appraisalKey` (SP).
- **Subform table width preservation & narrow viewport wrapping**: on Academia, move only `.zc-Registration_Number-group` and `.zc-plain1-group` into the hero row inside `columnLayoutOne` (never wrap `div.subformRow` tables); on SP, put the table and inline card in a `flex-wrap: wrap` row inside `.card-body` so narrow screens stack cleanly.

---

### Task 1: Shared Feedback Fast-Track Core Module (`extension/common/feedbackFastTrack.js`)

**Files:**
- Create: `extension/common/feedbackFastTrack.js`
- Test: `extension/tests/feedbackFastTrack.node.js`

**Interfaces:**
- Produces (on `global.UnfuglyFeedback` and `module.exports`):
  - `RATING_LABELS`, `DEFAULT_RATING`, `DEFAULT_RATING_NOTE`, `PRESET_COMMENTS`
  - `ACADEMIA_OPTION_IDS`, `SP_RATING_VALUES`, `ACADEMIA_RATING_FIELDS`
  - `isAcademiaRatingFieldUrl(url) -> boolean`
  - `isValidRatingOptionsPayload(json) -> boolean`
  - `resolveFeedbackComment(ratingLabel, userComment) -> string`
  - `buildAcademiaEditBody(capturedBody, ratingLabel, commentText, optionsMap?) -> { body, pkValue, theoryCount, practicalCount, ratingId, commentUsed }`
  - `parseAcademiaEditResponse(status, ok, responseText) -> { success, message, cancelled }`
  - `validateSpAssessment(snapshot) -> { valid, message }`
  - `claimIncrementOnce(storage, key) -> boolean`

- [ ] **Step 1: Write failing unit tests in `extension/tests/feedbackFastTrack.node.js`**

Test:
- Default rating is `'Poor'`, note is `'Yes, the default is Poor'`, all 5 ratings have distinct non-empty preset strings.
- `resolveFeedbackComment` returns trimmed user text when non-empty, else rating preset (falling back to `Poor` preset for unknown rating).
- `isAcademiaRatingFieldUrl` matches all 21 rating fields and rejects `Course_Code`, `Registration_Number`, `Academic_Year`, and `/workflow/`.
- `isValidRatingOptionsPayload` accepts `{ isSaturated: true, data: [...] }` with all 5 rating texts and rejects unrelated lookup payloads.
- `buildAcademiaEditBody` strips `actiontype` and `fieldoptions`-only keys (`searchVal`, `noOfRecsInCache`, `isFromSubForm`, `childFieldLabelName`, `subformName`, `rowseqid`), preserves `record::status: "nochange"`, `is_Completed: "zc_unchecked"`, `pkValue`, `ID`, `Course_Code`, `row::key`, fills every theory/practical rating field with the right option ID and sets `Comments` to the resolved preset/custom string, and throws cleanly if `capturedBody` lacks `pkValue` or `formid` or has zero rows.
- `parseAcademiaEditResponse` handles: Zoho success array, `scriptCancelSubmit*: true` with `alert*` message, non-200 HTTP, empty/network error, HTML login page redirect.
- `validateSpAssessment` rejects `displayFormat === '2'`, missing/zero rating selects, empty remarks (naming faculty), and accepts complete `displayFormat === '1'`.
- `claimIncrementOnce` returns `true` on first call for a key and `false` on repeat calls.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test extension/tests/feedbackFastTrack.node.js`
Expected: FAIL (`MODULE_NOT_FOUND` for `feedbackFastTrack.js`).

- [ ] **Step 3: Implement `extension/common/feedbackFastTrack.js`**

Follow `extension/common/storageSchema.js` UMD pattern (`(function (global) { ... })(typeof window !== 'undefined' ? window : globalThis)` plus `if (typeof module !== 'undefined' && module.exports) module.exports = api;`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test extension/tests/feedbackFastTrack.node.js`
Expected: PASS (all tests green).

---

### Task 2: Academia `MAIN`-World Hook (`extension/academia/feedbackNetworkHook.js`)

**Files:**
- Create: `extension/academia/feedbackNetworkHook.js`
- Test: `extension/tests/feedbackNetworkHook.node.js`

**Interfaces:**
- Consumes: `Student_Feedback_Form` XHR/fetch traffic in `MAIN` world; `CustomEvent('unfugly:feedback-submit-command')` with `{ requestId, url, body }`.
- Produces `CustomEvent`s on `window`:
  - `unfugly:feedback-workflow-captured`: `{ source: 'workflow' | 'fieldoptions', url, body, capturedAtMs }`
  - `unfugly:feedback-submit-result`: `{ requestId, status, ok, responseText, error }`
  - `unfugly:feedback-edit-response`: `{ url, status, ok, responseText, error, pkValue }`
- Also caches & coalesces rating `POST .../Student_Feedback_Form/fieldoptions/<ratingField>` responses (95–123 calls → **1 real HTTP call**).

- [ ] **Step 1: Write failing unit tests in `extension/tests/feedbackNetworkHook.node.js`**

Use a mocked `window` + `XMLHttpRequest` + `fetch` sandbox (`node:vm`) to test:
- Captures `POST .../workflow/Student_Feedback_Form` body and emits `unfugly:feedback-workflow-captured`.
- Coalesces 5 concurrent rating `fieldoptions` XHRs into **exactly 1** real network call and resolves all 5 with HTTP 200 JSON; subsequent rating `fieldoptions` XHRs hit cache (still 1 total network call).
- Does **not** intercept `fieldoptions/Course_Code` or `fieldoptions/Registration_Number`.
- If the 1st rating `fieldoptions` returns non-200 or unexpected JSON, falls back without caching so queued callers retry natively.
- `unfugly:feedback-submit-command` executes `fetch` with `credentials: 'include'`, `X-Requested-With: XMLHttpRequest`, `Content-Type: application/x-www-form-urlencoded; charset=UTF-8` and does NOT double-emit `unfugly:feedback-edit-response`.
- Genuine manual `POST .../form/Student_Feedback_Form/edit` emits `unfugly:feedback-edit-response`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test extension/tests/feedbackNetworkHook.node.js`
Expected: FAIL (`ENOENT` / missing file).

- [ ] **Step 3: Implement `extension/academia/feedbackNetworkHook.js`**

Pure `MAIN`-world IIFE mirroring `pollingNetworkHook.js` style, zero dependencies on isolated-world globals (inline the 21-field rating regex cleanly, matching `feedbackFastTrack.js` and pinned by test parity).

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test extension/tests/feedbackNetworkHook.node.js`
Expected: PASS.

---

### Task 3: Academia In-Page Card, Instant Fill & Cached Autofill (`extension/academia/content.js`)

**Files:**
- Modify: `extension/academia/content.js` (lines ~1246–1700 and `handleCurrentPage`)

**Interfaces:**
- Consumes: `window.UnfuglyFeedback`, `feedbackNetworkHook.js` `CustomEvent`s, `getNetId()`, `displayInfoMessage()`, `chrome.runtime.sendMessage({ action: 'increment_feedback_count', source: 'academia_extension', netId })`.

- [ ] **Step 1: Wire event listeners for `feedbackNetworkHook.js`**

Track `latestFeedbackSnapshot` (`{ source, url, body, pkValue }`), `feedbackOptionsMap`, and active manual `/edit` response handler (firing `increment_feedback_count` strictly once per `pkValue` when `parseAcademiaEditResponse` returns `{ success: true }`).

- [ ] **Step 2: Replace floating `#unfugly-feedback-panel` with inline hero-row card**

Inside `columnLayoutOne`, place `.zc-Registration_Number-group` and `.zc-plain1-group` in the left flex column and `#unfugly-feedback-panel` in the right flex column (`flex-wrap: wrap`, leaving all `div.subformRow` tables untouched at full width). On close, restore original DOM or collapse to a compact inline reopen button; clean up safely in `removeUnfuglyFeedbackPanel()`.
Match exact UI spec: inline SVG icons (zero emojis), `Poor` default + `Yes, the default is Poor`, dynamic per-rating preset comment placeholder, side-by-side **`Instant Fill (no review, 2-3s)`** and **`Autofill (can review)`** buttons (wrapping cleanly on narrow screens), status strip, disabled-after-submit lock.

- [ ] **Step 3: Implement `Instant Fill` direct `/edit` submit**

Use `UnfuglyFeedback.buildAcademiaEditBody()`, dispatch `unfugly:feedback-submit-command`, wait for matching `unfugly:feedback-submit-result`, parse with `parseAcademiaEditResponse()`. On success, lock buttons, show confirmed status, display toast via `displayInfoMessage`, and call `recordFeedbackIncrement('academia_extension', pkValue)` once (`+1`). On failure, show portal error message and keep buttons unlocked for retry without incrementing.

- [ ] **Step 4: Optimize `Autofill (can review)` & remove premature `/api/v1/feedback/increment`**

Tighten per-field Select2 sleeps from `150 + 100 + 200` (`450ms`) to `30 + 20 + 30` (`80ms`), verify `chosenSpan.textContent` updated (retry once if blank so 0 dropdowns are dropped), fill empty comment textareas with the resolved comment (user text or rating preset), and **completely remove** the old `backgroundFetch('/api/v1/feedback/increment', { count: successCount })` block.

- [ ] **Step 5: Syntax-check `extension/academia/content.js`**

Run: `node --check extension/academia/content.js`
Expected: Exit code 0.

---

### Task 4: Student Portal In-Page Card & Instant Fill (`extension/sp/spFeedback.js`)

**Files:**
- Modify: `extension/sp/spFeedback.js`
- Test: `extension/tests/feedbackFastTrack.node.js` (already covers `validateSpAssessment` + `claimIncrementOnce`)

**Interfaces:**
- Consumes: `window.UnfuglyFeedback`, `#frmStaffAssessment`, `.card.card-icon > .card-body`, `chrome.runtime.sendMessage({ action: 'increment_feedback_count', source: 'sp_extension' })`.

- [ ] **Step 1: Replace floating `position: fixed` panel with inline card beside the SP summary table**

Inside `#frmStaffAssessment`'s `.card.card-icon > .card-body`, wrap the `Feedback For / Academic Year / Feedback` `<table>` and `#unfugly-sp-feedback-panel` in a responsive `display: flex; flex-wrap: wrap; align-items: flex-start; gap: 16px;` container (keeping `table` untouched and stacking below on narrow screens). Cleanly unwrap on `removePanel()`.

- [ ] **Step 2: Apply shared UI spec & both side-by-side buttons**

Use `window.UnfuglyFeedback` constants: `Poor` default + `Yes, the default is Poor`, dynamic per-rating preset comment placeholder, side-by-side **`Instant Fill (no review, 2-3s)`** and **`Autofill (can review)`** buttons, inline vector SVGs only, `DisplayFormat=2` disabled fallback preserved, and no-option-loaded guard.

- [ ] **Step 3: Implement SP `Instant Fill` direct `ids=3` POST**

Fill all empty `select.clsAnswer[id^="cmbAnswer_"]` + empty `textarea[id^="txtRemarks_"]` (using active rating preset if blank), validate with `validateSpAssessment()` (and fallback if faculty name is available), disable buttons while posting, send `POST` via `fetch(new URL('../../students/transaction/StaffAssessmentNewInner.jsp', window.location.href), { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' }, body })` with serialized `FormData(form)` + `ids=3`. On `data.resultstatus == 1`, trigger `claimIncrementOnce` + `increment_feedback_count`, show success state, and call SP refresh cleanly if present (without throwing in isolated world). On error, show `data.result` and re-enable retry. Keep existing `#btnConfirm` observer for manual submissions after **Autofill**.

- [ ] **Step 4: Syntax-check `extension/sp/spFeedback.js`**

Run: `node --check extension/sp/spFeedback.js`
Expected: Exit code 0.

---

### Task 5: Manifest Registration, Version Bump (`3.0.5`), Architecture Docs & Verification

**Files:**
- Modify: `extension/manifest.json` (bump `"version": "3.0.4"` → `"3.0.5"`, register `academia/feedbackNetworkHook.js` in `MAIN` world at `document_start`, register `common/feedbackFastTrack.js` before `academia/content.js` and `sp/spFeedback.js`)
- Modify: `docs/ARCHITECTURE.md` (Sections 10.17 and 12)

- [ ] **Step 1: Update `extension/manifest.json`**

Add `"academia/feedbackNetworkHook.js"` to the existing `MAIN`-world `document_start` script entry (alongside `academia/pollingNetworkHook.js`), add `"common/feedbackFastTrack.js"` before `academia/content.js` and before `sp/spFeedback.js`, and bump `"version"` to `"3.0.5"`.

- [ ] **Step 2: Update `docs/ARCHITECTURE.md`**

Update Section 10.17 (SP inline card + `Instant Fill` direct `ids=3` POST + `Autofill`), add Academia `feedbackNetworkHook.js` + 1-call `fieldoptions` cache + `/edit` inline submit + single `+1` fix note, and update Section 12 to note feedback panels are now inline (with Polling Assistant remaining as follow-up).

- [ ] **Step 3: Run all verification checks**

Run:
- `node --test extension/tests/feedbackFastTrack.node.js extension/tests/feedbackNetworkHook.node.js`
- `node --check extension/common/feedbackFastTrack.js extension/academia/feedbackNetworkHook.js extension/academia/content.js extension/sp/spFeedback.js`
- Validate `extension/manifest.json` parses cleanly and check `git branch --show-current` === `feature/v3-architecture`
- Zero-emoji grep across all modified/created extension files

Expected: All tests pass, zero syntax errors, manifest valid at `3.0.5`, zero emojis.

- [ ] **Step 4: Commit all changes on `feature/v3-architecture`**

Stage only the files for this feature (do NOT stage untracked `.zip` files, `marks.html`, `photo.jpg`, or `unfugly-backend/hars/feedback_payload.har` unless asked) and commit with a conventional commit message and detailed body.
