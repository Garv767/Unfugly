# Unfugly Ecosystem V3 Architecture Specification

> **Status:** Approved Architecture Draft  
> **Applies to:** Webapp (Primary), Backend API (v2), Extension (Companion), Convoy App, Campus Marketplace  
> **Target Graduation Batches:** Legacy (<=2029) and Modern (2030+)

---

## 1. System Vision & Product Evolution

Unfugly is transitioning from a Chrome-extension-first utility into an integrated, **Webapp-first university ecosystem** powered by a single Supabase backend and identity layer.

```mermaid
graph TD
    subgraph Identity_Data_Layer["Identity and Data Layer"]
        SupabaseAuth["Supabase Native Auth (auth.users)"]
        ProfilesTable[("profiles Table: Verified NetID, Gender, Batch, Vault")]
        RedisCache[("Redis: Hot Sessions, Calendar ICS Cache")]
    end

    subgraph Client_Applications["Client Applications"]
        Webapp["Unfugly Webapp (Next.js - Primary Dashboard)"]
        Extension["Chrome Extension (Companion Sync and Content Script)"]
        Convoy["Convoy App (Campus Carpooling and Ride Sharing)"]
        Marketplace["Campus Marketplace (Verified Student Commerce)"]
    end

    subgraph External_Portals["External Portals"]
        SP["SRM Student Portal (sp.srmist.edu.in)"]
        Academia["Legacy Academia (academia.srmist.edu.in)"]
    end

    SupabaseAuth --> ProfilesTable
    Webapp --> ProfilesTable
    Convoy --> ProfilesTable
    Marketplace --> ProfilesTable
    Extension --> ProfilesTable

    Webapp -->|Decrypts In-Memory| SP
    Webapp -->|Batch pre-2030 Only| Academia
    RedisCache -.-> Webapp
```

### Key Paradigm Shifts:
1. **Webapp-First**: The Next.js web application is the core hub for student operations. The Chrome extension is now an optional companion tool.
2. **Lean Persistence**: Unfugly no longer stores heavy raw marks and attendance dumps in PostgreSQL. Live data is fetched on demand or cached in Redis; only user-added overrides (expected marks, manual OD/ML) and structured timetables are permanently stored.
3. **Cross-Product Identity**: The unified `profiles` table powers:
   - **Unfugly Webapp**: Academic schedule, attendance prediction, SGPA simulation.
   - **Convoy**: Campus carpooling with verified gender filtering (`female_only`, `male_only`, `any`) directly from portal records.
   - **Campus Marketplace**: Verified student-to-student buying and selling with zero anonymous accounts.
4. **Monetization Layer**: Premium features (Calendar `.ics` feed, PYQ analysis & question bank) gated via a dedicated `subscriptions` table.

---

## 2. Database Schema & Naming Conventions

All legacy and underlying PostgreSQL tables utilize `snake_case` column naming for relational integrity and are designed to be **strictly non-destructive**: existing `users`, `user_logs`, and `academic_calendar` tables remain intact for backward compatibility.

**Universal Naming Standard:**
All architecture interfaces, API endpoints, JSON payloads exchanged between backend and client applications (webapp, extension, convoy, marketplace), and TypeScript models strictly standardize on **`camelCase`** across all current and future implementations (e.g., `userNetId`, `feedbackCount`, `timetableJson`, `courseCode`, `courseTitle`, `attendanceData`, `classesToAttend`, `classesToSkip`). Backward-compatible `snake_case` aliases are retained on backend responses for smooth historical interop.

### 2.1 Entity Relationship Diagram

```mermaid
erDiagram
    auth_users ||--|| profiles : "references id"
    profiles ||--o{ user_academic_overrides : "logs"
    profiles ||--o{ user_timetables : "customizes"
    profiles ||--o{ user_course_registrations : "enrolls"
    profiles ||--o{ subscriptions : "owns"
    profiles ||--o{ convoy_rides : "hosts"
    profiles ||--o{ convoy_bookings : "books"
    profiles ||--o{ marketplace_listings : "posts"

    profiles {
        uuid id PK
        string user_net_id UK
        string registration_no
        string name
        string gender
        int batch_year
        string programme_branch
        string section
        int semester
        string profile_image_url
        text encrypted_sp_password
        text encrypted_academia_password
        boolean has_academia_access
        string calendar_feed_token UK
        timestamp last_seen_at
        timestamp created_at
        timestamp updated_at
    }

    user_academic_overrides {
        uuid id PK
        string user_net_id UK
        jsonb details_json
        timestamp created_at
        timestamp updated_at
    }

    user_timetables {
        uuid id PK
        string user_net_id UK
        jsonb timetable_json
        string source
        timestamp last_synced_at
        timestamp updated_at
    }

    user_course_registrations {
        uuid id PK
        string user_net_id UK
        jsonb courses_json
        string source
        timestamp updated_at
    }

    subscriptions {
        uuid id PK
        string user_net_id FK
        string plan_tier
        string billing_provider
        string provider_subscription_id
        string status
        jsonb features_enabled
        timestamp starts_at
        timestamp expires_at
        timestamp created_at
        timestamp updated_at
    }

    convoy_rides {
        uuid id PK
        string driver_net_id FK
        string source
        string destination
        timestamp departure_time
        int total_seats
        int available_seats
        string gender_preference
        numeric price_per_seat
        string status
        timestamp created_at
    }

    convoy_bookings {
        uuid id PK
        uuid ride_id FK
        string passenger_net_id FK
        int seats_booked
        string passenger_gender
        string status
        timestamp created_at
    }

    marketplace_listings {
        uuid id PK
        string seller_net_id FK
        string title
        text description
        numeric price
        string category
        jsonb image_urls
        string status
        timestamp created_at
        timestamp updated_at
    }
```

### 2.2 Table Specifications

#### `profiles`
- `id`: UUID Primary Key, foreign key referencing Supabase `auth.users(id)`.
- `user_net_id`: Unique SRM NetID (e.g., `gr2383`). Email is implicitly `${user_net_id}@srmist.edu.in`.
- `registration_no`: Official SRM Registration Number (e.g., `RA2311003010...`).
- `name`: Student's full name.
- `gender`: Verified student gender (`'male'`, `'female'`, `'other'`), scraped exclusively from Student Portal Personal Details (`iden=17`).
- `batch_year`: **Year of graduation** (e.g., `2026`, `2027`, `2028`, `2029`, `2030`).
- `has_academia_access`: Boolean computed as `(batch_year < 2030)`. Students graduating in 2030+ reside entirely on Student Portal.
- `programme_branch` (maps to `programme` in client JSON; stores SP programme when available, or concatenated `programmeBranch - schoolDepartment` if synced from Academia first, overwritten on SP sync), `section`, `semester`, `profile_image_url`.
- `encrypted_sp_password`: Combined string formatted as `base64(iv):base64(auth_tag):base64(ciphertext)` for Student Portal credentials (all students).
- `encrypted_academia_password`: Formatted as `base64(iv):base64(auth_tag):base64(ciphertext)` for Academia credentials (null for batch 2030+).
- `calendar_feed_token`: Secure random hex token for external RFC 5545 `.ics` / WebCal subscription feeds (`/api/v2/calendar/feed/:token.ics`).
  - **Rate Limiting**: Sliding window rate limit enforced in-memory at strictly **10 sync requests per token per 24 hours** (`HTTP 429 Too Many Requests`) to prevent multi-device piracy and unauthorized link sharing without requiring separate tracking tables.
  - **Semester Partitioning**: Timetable class schedule VEVENTs (`unfugly-class-...`) are generated strictly for active semester dates (`2026_27_ODD`), while other terms of the academic year only receive Day Order and holiday all-day banners (`unfugly-event-...`), preventing syllabus mismatch in subsequent semesters.
  - **Zero-Table RFC 5545 Cancellation**: Invalid, revoked, or non-existent tokens return a clean `METHOD:CANCEL` feed to trigger client calendar engines (Apple Calendar, Google Calendar) to purge stale cached events.
  - **Fast Sync Option**: Supports optional `?prunePast=true` / `?past=false` query parameter to omit past completed classes, dropping event count from ~600 to ~30 for instantaneous ~1s mobile subscription sync.
- `last_seen_at`: Timestamp updated on webapp/extension activity for dormant account detection.

#### `user_academic_overrides`
- Single record per `user_net_id` (`user_net_id` unique; no `subject_code`, `override_type`, or `override_date` columns).
- `details_json` holds all user-added overrides under one unified `camelCase` object with a single IST `lastEdited` timestamp (`dd/mm/yyyy hh:mm:ss:ms`) for cross-device last-write-wins sync:
  - `lastEdited`: `"dd/mm/yyyy hh:mm:ss:ms"` (IST)
  - `timetableEdits`: `{ [slotId]: { title, room } }`
  - `examSeats`: `{ ["${courseCode}_${dateSession}"]: { seatNo, hallNo } }`
  - `expectedMarks`: `{ [courseCode]: { ... } }`
  - `manualOd`: `[{ date, allDay, excludedHours, category, reason }]`

#### `user_timetables`
- Single record per `user_net_id` (`user_net_id` unique; no `semester` or `edited_slots_json` columns).
- `timetable_json`: `{ headers: string[], days: string[][] }` (5 × 12 matrix of `"courseCode|slot"` for occupied cells or `"slotCode"` for free cells).

#### `user_course_registrations`
- Single record per `user_net_id` (`user_net_id` unique; no `semester` column).
- `courses_json`: Map keyed by `courseCode` with course-level defaults (`title`, `credit`, `faculty`, `room`, `slots`) and optional `slotOverrides` only for slots whose `room` or `faculty` differs:
  ```json
  {
    "21LEH101T": {
      "title": "German",
      "credit": 3,
      "faculty": "Dr. Vignesh P",
      "room": "901",
      "slots": ["F", "X"],
      "slotOverrides": {
        "X": { "room": "TBA/Online" }
      }
    }
  }
  ```

> [!NOTE]
> Legacy table `user_logs` is temporarily preserved untouched while existing user records are migrated to the finalized v3 schema, after which it will be dropped or repurposed.

#### `subscriptions`
- Gating for paid features (`live_calendar_sync`, `pyq_predictions`).
- Tracks plan tier (`free`, `semester_pass`, `annual_pass`), expiration, and active status.

### 2.3 Unified Client & API Storage Contract (`camelCase`)
All three clients (SP Extension, Academia Extension, Webapp) and `/api/v2/sync/*` share the exact same `unfuglyData_${netId}` structure with zero redundant computed fields:
- `profileData`: `{ name, registrationNo, programme, section, semester, batch }`
- `courses`: `{ [courseCode]: { title, credit, faculty, room, slots, slotOverrides? } }`
- `timetable`: `{ headers, days }`
- `attendanceData`: `[{ courseCode, hoursConducted, absentHours, isLocked? }]` (percentage, `classesToSkip`, `classesToAttend` computed on the fly; titles resolved from `courses`)
- `marksData`: `[{ courseCode, components: [{ name, obtained, max }] }]` (totals & course category derived on the fly)
- `overrides`: `{ lastEdited, timetableEdits, examSeats, expectedMarks, manualOd }`
- `lastUpdated`: `"dd/mm/yyyy hh:mm:ss:ms"` (IST)

**Consolidated Auxiliary Keys (`camelCase`)**:
- `unfuglyData_calendar`: `{ activeSem, availableSemesters, semesters: { [semKey]: { lastUpdated, data } } }` (replaces `unfuglyData_calendar_meta`)
- `unfuglyAuth`: `{ token, refreshToken }` (Webapp)
- `unfuglyActiveNetId`: `"gr2383"` (SP & Webapp)
- `unfuglyUiPrefs`: `{ activeTab, spPinnedTabs, spSidebarOrder }`
- `unfuglySpSession`: `{ cookies, valid, lastCaptured, netId }` (Service Worker)
- `unfuglyAcadSession`: `{ cookies, lastCaptured }` (Service Worker)
- `unfuglySpNavState` (`sessionStorage`): `{ view, tabKey, scroll }`
- `unfuglyPollingQueues_${netId}` (`chrome.storage.local`): `{ queues: { [slot]: [{ courseCode, courseTitle, slot, category, credit, maxStrength, addedAt }] }, updatedAt }` (Academia elective polling priority queues per slot)
- `unfuglyPollingCapturedCall_${netId}` (`chrome.storage.local`): `{ captureId, url, method, headers, body, summary, capturedAt, lastOutcome }` (Last captured user polling `Update` POST request for manual/0.5s auto-replay on server timeouts)

### 2.4 Extension-Local Session Sharing (`SP` ↔ `Academia`)
To avoid security risks and server-side cookie storage, portal session cookies are never persisted on the backend:
- **Browser Cookie Jar Sharing**: Academia Extension and SP Extension share the user's local Chrome cookie jars (`unfuglyAcadSession`, `unfuglySpSession`) via `background.js` and `chrome.cookies`, allowing SP's inline Academia sync and Academia's SP sync to reuse the same browser session without syncing cookies to the backend.
- **Backend Verification Only**: `/api/v2/auth/probe-sp` verifies an incoming `x-sp-cookies` header transiently against SP `iden=17` to authenticate extension push/analytics requests and updates `profiles.last_seen_at`, without storing portal cookies in DB or Redis.

### 2.5 Two-Tier Analytics & Event Logging (`analytics_events` + `user_analytics`)
To capture real usage metrics (DAU/WAU/MAU, feature adoption, version rollout, batch distribution, and scrape errors) without storing raw academic dumps or touching legacy `user_logs`:
- **`analytics_events`** (append-only event stream, ~100 bytes/row, auto-pruned after 30–90 days):
  - `id` (uuid PK), `user_net_id` (text indexed), `event_type` (text), `source` (`'sp_extension' | 'academia_extension' | 'webapp' | 'backend'`), `app_version` (text), `meta_json` (jsonb), `created_at` (timestamptz).
- **`user_analytics`** (1 row per `user_net_id`, atomic rollup):
  - `user_net_id` (UK), `sp_sync_count`, `acad_sync_count`, `webapp_sync_count`, `feature_counts` (jsonb: `{ predict, ttDownload, ttEdit, hallTicketPdf, staffFinder }`), `extension_version`, `last_source`, `last_seen_at`, `updated_at`.
- **Low Write Overhead**: Server-side events (`sp_sync`, `acad_sync`, `webapp_login`, `calendar_feed_poll`, `scrape_error`) log inside existing backend handlers; client UI events batch and flush via `POST /api/v2/analytics/track`.

---

## 3. Cryptography: AES-256-GCM Vault

### What are IV and Tag?
- **IV (Initialization Vector / Nonce)**: A 12-byte cryptographically secure random number generated fresh on every encryption operation. Even if two users share the same password, their ciphertexts are completely distinct, preventing pattern analysis and rainbow table matching.
- **Auth Tag**: A 16-byte cryptographic checksum computed by Galois/Counter Mode (GCM). During decryption, GCM verifies that the ciphertext has not been modified or corrupted. If even one bit is tampered with in the database, decryption immediately rejects the payload.

### Combined Storage Format:
To avoid adding 6 separate database columns for IVs and Tags, credentials are encrypted and stored in a single unified string:
```text
encrypted_sp_password = "<base64_iv>:<base64_tag>:<base64_ciphertext>"
```
- Decryption is performed strictly **in-memory** on the server when a live sync or scraping job is initiated.
- Plaintext passwords and session cookies are never written to logs, console, or client responses.

---

## 4. Student Portal Scraper & Security Handshake

### 4.1 Reverse-Engineered Security Topology & Anti-Bot Architecture
Analysis of live Student Portal (`sp.srmist.edu.in`) traffic and client-side security modules (`guardlogin.js`, `secure2.js`, `guardloginbottom.js`) reveals a multi-layered defense system:

1. **The Decoy Honeypot Trap (`captchaText`)**:
   - The JSP embeds a decoy token `window.SECURE_CONFIG.captchaText = '...'` in the HTML.
   - **Crucial Finding**: Submitting this text triggers an immediate security alert (`Invalid captcha.`). It is designed to trap naive scrapers and report them to `/api/log-phishing`.
   - The real CAPTCHA image is generated server-side by `GET /srmiststudentportal/SCaptchaServlet?ts=<timestamp>&token=<guid>`.
2. **Domain-Proof Handshake (`X-Domain-Proof`)**:
   - To acquire the real CAPTCHA binary PNG, the client must submit the header:
     $$\text{X-Domain-Proof} = \text{base64}(\text{sessionNonce} + \text{":sp.srmist.edu.in"})$$
   - Along with strict browser CORS navigation headers (`Sec-Fetch-Dest: empty`, `Sec-Fetch-Mode: cors`, `Sec-Fetch-Site: same-origin`).
3. **Form-Level Bot Traps**:
   - Dynamic hidden honeypot text input: `<input type="text" name="ph_<hash>" tabindex="-1">` (must be submitted empty).
   - Dynamic domain token: `dtoken_<hash> = base64(reverse("sp.srmist.edu.in"))`.
   - Dynamic interaction token: `cptoken_<hash> = base64(elapsedSeconds + randomDelimiter + interactionCount)`.
   - Client telemetry blob: `telemetryPayload = base64(JSON.stringify(telemetryMetadata))`.

### 4.2 Automated Sub-Second Login Pipeline:
The backend executes a seamless, zero-cloud-cost automated handshake:
1. **GET `youLogin.jsp`**: Records session start timestamp and extracts `nonce`, `domainFieldName`, `captchaFieldName`, `randomDelimiter`, `honeypotName`, and `captchaUrl`.
2. **GET `SCaptchaServlet`**: Requests the binary PNG using the computed `X-Domain-Proof` header (`base64(sessionNonce + ":sp.srmist.edu.in")`).
3. **Instant In-Process ONNX Solving (<20ms)**: Solves the 6-character captcha using pure in-process `onnxruntime-node` with `common_old.onnx` and embedded `charsets.json` (`utils/captchaSolver.js`). Bilinear resize to height 64 and CTC greedy collapse decoding achieve 100% precision on SRM's distorted font with zero Python runtime, zero child process spawning, and zero cloud API fees.
4. **Timing Heuristics & Telemetry Synthesis**:
   - Enforces a realistic human interaction delay (2.5s) before form submission to satisfy server anti-bot timing checks.
   - Calculates dynamic elapsed time: $\text{timeElapsed} = \lfloor (\text{submitTime} - \text{startTime}) / 1000 \rfloor$.
   - Generates interaction proof: $\text{cptoken} = \text{base64}(\text{timeElapsed} + \text{randomDelimiter} + \text{interactCount})$.
   - Generates domain proof: $\text{dtoken} = \text{base64}(\text{reverse}(\text{"sp.srmist.edu.in"}))$. Both client guard scripts append this field, so it is submitted twice.
   - Synthesizes realistic browser telemetry matching `secure2.js` (`canvasHash: "-eb97cee"`, matching `User-Agent`, `timezoneOffset: -330`, mouse/keystroke counts, and timing).
5. **POST `LoginServlet`**: Submits credentials, empty honeypot, solved captcha, dynamic `secureToken` CSRF token (parsed from `<input type="hidden" name="secureToken" value="..." />`), telemetry payload, and dynamic tokens.
   - If `secureToken` is absent from form submission, SRMIST's server silently redispatches to `youLogin.jsp` without executing authentication.
   - If SRMIST returns a temporary lockout alert (`"Your user ID has been temporarily locked... Please try again after 5 minutes."`), the system aborts remaining attempts immediately to avoid prolonging the lockout period.
6. **Session Verification & Extraction**:
   - Confirms entry into `students/template/HRDSystem.jsp`.
   - Automatically queries `studentPersonalDetails.jsp` (`iden=17`) to extract verified **Full Name**, **Registration Number**, **Gender** (`male`/`female`), **Program/Branch**, **Semester**, and **Graduation Batch Year**.
   - Queries `studentProfile.jsp` (`iden=1`) to extract student profile photo URL.
   - Computes `has_academia_access = (batch_year < 2030)`.
   - Encrypts student password via AES-256-GCM (AAD bound to `user_net_id`) and upserts into Supabase `public.profiles`.

### 4.3 Deployment Egress, Residential Proxy, Cloudflare Worker & Vercel Edge Relay
Cloud hosting environments (Render, AWS, GCP) reside on datacenter ASNs that are strictly flagged by Cloudflare WAF bot management rules protecting `sp.srmist.edu.in`. Furthermore, SRMIST Student Portal enforces an aggressive per-IP rate limit on its CAPTCHA generation endpoint (`SCaptchaServlet`) that throttles or blocks IPs after fewer than 10 rapid attempts. To ensure consistent, production-grade connectivity:
1. **Centralized Client Dispatcher (`utils/spClient.js`)**: All HTTP requests targeting Student Portal (`youLogin.jsp`, `SCaptchaServlet`, `LoginServlet`, attendance, marks, calendar, and profile photo proxy) pass through `spFetch`.
2. **Always-Free Edge Relay Architecture (`SP_RELAY_URL`)**:
   - **Primary: Cloudflare Worker Edge Relay (`https://unfugly-sp-relay.unfugly-auth.workers.dev`)**:
     - **Smart Placement Optimization**: Configured with `[placement] mode = "smart"` in `wrangler.toml`. This instructs Cloudflare's global network routing heuristics to execute worker instances closest to the destination host (`sp.srmist.edu.in`) rather than the caller's ingress node. Consequently, when Render backend calls in Singapore dispatch to Cloudflare, execution dynamically shifts from Singapore (`SIN`) directly to Cloudflare's **Chennai (`MAA`) edge node** in Tamil Nadu, immediately adjacent to SRMIST campus infrastructure.
     - **SRMIST Geo-Restriction Root Cause**: Empirical inspection revealed SRMIST's upstream firewall/F5 ASM silently rejects non-Indian / foreign datacenter IPs with `Invalid credentials` even on valid passwords and clean CAPTCHAs, whereas requests from Indian edge nodes (`MAA`, `BOM`) succeed immediately with HTTP 302 redirects to `HRDSystem.jsp`.
     - **100% Always Free Tier**: 100,000 requests/day forever, no credit card required, zero expiration or recurring subscription costs.
     - **Diagnostic Headers**: Returns `x-colo` (e.g. `MAA`), `x-relay-runtime`, and `x-original-status` for instant real-time telemetry into request routing and edge execution location.
     - **Preserves Multi-Set-Cookie**: Formats multiple `Set-Cookie` headers into individual response headers, preventing cookie loss for critical session identifiers (`JSESSIONID`, `TS9dec798a027`).
     - **Verified Live End-to-End**: Reliably solves CAPTCHA, submits credentials, intercepts 302 redirect, and lands directly on `HRDSystem.jsp` with full academic sync (attendance, internal marks, exam timetable, calendar).
     - Defaults automatically in `utils/spClient.js` and `render.yaml`.
   - **Secondary: Vercel Serverless Relay (`webapp/src/app/api/sp-relay/route.ts`)**:
     - Configured with `export const runtime = 'nodejs';` and `export const preferredRegion = 'bom1';` alongside `webapp/vercel.json` (`"regions": ["bom1"]`).
     - Egresses physically from **Mumbai, India (AWS `ap-south-1`)**.
     - Strips `x-forwarded-*`, `x-real-ip`, `x-vercel-*`, and `cf-*` headers before dispatching upstream to SRMIST.
   - **Standalone AWS Lambda Package (`lambda-sp-relay/`)**:
     - Zero-dependency Node.js 20/22 Lambda handler with Function URL Payload Format 2.0.
   - **Repository & CI/CD Cleanliness (Submodule De-indexing)**:
     - The private `unfugly-backend` folder is removed from the parent git tree index (`git rm --cached unfugly-backend`) and ignored in `.gitignore`, ensuring Cloudflare Pages and Workers CI/CD environments do not fail with submodule clone errors (`error occurred while updating repository submodules`).
   - **Multi-Hop Redirect Ingestion**: When `spFetch` operates in relay mode, all HTTP 301/302/303/307/308 redirects (notably `LoginServlet` -> `HRDSystem.jsp`) are intercepted manually with `followRedirect: false`. Session cookies (`JSESSIONID`, `TS9dec798a027`) from the redirect response are immediately ingested into `cookieJar`, and subsequent redirect requests are piped through the Edge Relay, ensuring that deployment server IPs (e.g., Render) never attempt direct unproxied connections to SRMIST.
   - **Header & Fingerprint Parity (`useHeaderGenerator: false`)**: Disables `got-scraping`'s internal header generator across relay and direct modes. This prevents container runtime environments (such as Render's Linux containers) from auto-injecting Linux client hints (`Sec-Ch-Ua-Platform: "Linux"`) or mismatched User-Agents that conflict with the client telemetry payload (`telemetryPayload.platform: "Win32"`), ensuring F5 ASM and SRM WAF anti-bot checks pass consistently.
   - Handles cookie synchronization: `spFetch` binds session cookies to the actual target URL path (e.g. `/srmiststudentportal/`) across both direct and relayed hops, ensuring `JSESSIONID` and `TS9dec798a027` persistence across `youLogin.jsp`, `SCaptchaServlet`, and `LoginServlet`.
3. **Residential Proxy Gateway Fallback (`SP_PROXY_URL`)**: If `SP_PROXY_URL` (or standard `HTTP_PROXY`/`PROXY_URL`) is defined, requests are routed through a residential proxy gateway (e.g., BrightData, SmartProxy, Oxylabs) with Indian egress IPs. If neither is defined, requests route directly via `got-scraping`'s browser TLS emulation.
4. **Resilient DNS Resolver (`utils/dnsResolver.js`)**: In local development environments, local router or ISP DNS resolvers frequently refuse or fail to resolve education subdomains (`sp.srmist.edu.in`, `academia.srmist.edu.in`) returning `ENOTFOUND`. A monkey-patched fallback resolver automatically intercepts queries for SRMIST domains and queries Google DNS (`8.8.8.8`) and Cloudflare DNS (`1.1.1.1`) via `dns.promises.Resolver`, ensuring local dev servers communicate directly and reliably with SRMIST.
5. **Local Direct Routing Parity**: In non-production environments (`NODE_ENV !== 'production'` without `RENDER` or `FORCE_SP_RELAY`), `spClient.js` bypasses datacenter relay hops and connects directly, utilizing native residential IP trust to avoid Cloudflare/F5 ASM IP quarantine.

### 4.4 In-Memory Session Caching & Strict Credential Failure Discrimination
1. **`spSessionStore` TTL Cache**: Successful Student Portal authentications cache the authenticated `tough-cookie` `CookieJar` in-memory for 45 minutes. Subsequent background sync calls on the dashboard reuse this active session directly, avoiding repeated login overhead and eliminating unnecessary CAPTCHA solver cycles.
2. **Autonomous Captcha Resolution**: All background and on-demand Student Portal authentications solve CAPTCHAs automatically in-process via ONNX runtime through the Chennai Edge Relay, removing all manual CAPTCHA solving popups from the frontend.
3. **Strict Credential Failure Discrimination**:
   - The backend specifically discriminates between transient scraper/network issues and genuine password rejections.
   - **Only when SRMIST specifically responds with the attempt-tracking warning**:
     `"Alert Invalid login credentials The user ID or password entered is invalid.The login attempt was unsuccessful. You have 2 out of 3 login attempts remaining."`
     does the system flag `isInvalidCredentials: true` and prompt the user to re-enter/update their Student Portal password.
   - For all other errors (transient network timeout, rare OCR misread), the scraper retries up to 5 attempts silently or reports a temporary portal sync unavailability without falsely claiming the user's password was wrong.

### 4.7 AppShell Persistent Layout & Timetable Dynamic Mapping
1. **Persistent Client Shell (`AppShell.tsx`)**:
   - Navigation elements (`<DesktopSidebar>` and `<BottomNav>`) are lifted to a top-level client layout wrapper in `webapp/src/components/AppShell.tsx` invoked by `src/app/layout.tsx`.
   - On route changes (between `/dashboard`, `/exams`, `/gpa`, `/profile`, `/calendar`, `/feedback`), Next.js App Router keeps the sidebar and bottom nav permanently mounted in the DOM. This completely prevents DOM destruction, re-renders, and sidebar reconstruction across page transitions.
   - Profile data in the sidebar self-hydrates post-mount from `localStorage['unfuglyData_<netId>']` and listens for `unfugly_profile_updated` events, eliminating all SSR hydration mismatches.
   - Desktop sidebar anchors the 3×2 navigation grid and monochromatic logout button directly underneath the student avatar in the primary view space.
2. **Timetable Storage & Dynamic Mapping**:
   - `user_timetables.timetable_json` permanently stores the raw unified batch period matrix (DO1–DO5).
   - `user_course_registrations.courses_json` stores the enrolled course objects mapped to slot records (e.g. `{ "slot": { "A": { "room_no": "LH819", "faculty_name": "..." }, "P31-P32-": { "room_no": "CLS418B", "faculty_name": "..." } } }`).
   - `userBundle.js` dynamically cross-references the unified DO1–DO5 period matrix against `courses_json`, mapping faculty, room numbers, and applying optional slot labels (`CN Optional`, `ASQL Optional`, `FLA Optional`).
   - User-defined timetable customizations are layered from `user_academic_overrides.timetable_edits`.
   - Strict cell palette rules:
     - Mandatory non-CGPA courses (`21LEM301T`, `21GNP301L`, ART, COMMUNITY): `dodgerblue`
     - Optional classes: `#F5B041`
     - Practical / Lab courses (strictly non-theory courses with `P*` slots or `CLS418B` room): `lightgreen`
     - Theory courses (e.g. `21MGO112T` Project Management, `21CSC301T`, `21MAB302T`): pastel yellow (`rgb(249, 231, 159)`)
     - Empty/unscheduled slots: slate grey (`#585b5b`)
3. **Pure `camelCase` Across Endpoints & State**:
   - Redundant snake_case and PascalCase aliases are eliminated from API responses and frontend state. All fields uniformly expose `camelCase` (`courseCode`, `courseTitle`, `totalClasses`, `hoursConducted`, `attendedHours`, `absentHours`, `classesToSkip`, `classesToAttend`, `facultyName`, `roomNo`, `totalObtainedMarks`, `totalMaxMarks`, `componentName`).

### 4.6 Student Portal Live DOM Manipulation & Backend Cookie Validation (`sp_content.js`)
The Unfugly extension functions as an in-portal live DOM enhancer with **no popup window** and **no separate extension login**:
- **Strict Zero Emojis Standard**: All user-facing icons, badges, indicators, and buttons across extension and webapp strictly utilize inline vector SVGs; unicode emojis are forbidden.
1. **Zero-Click In-Process ONNX Captcha Solver & Stale Session Auto-Recovery**:
   - `sp_content.js` monitors `#captcha` and `#secure_captcha` / `#captchaImg`.
   - Bundles `onnxruntime-web` and `common_old.onnx` via an MV3 offscreen document (`script-src 'self' 'wasm-unsafe-eval'`), executing bilinear resize and CTC greedy collapse decoding in sub-50ms directly on the student's hardware.
   - **Background Idle Session Recovery**: Fixes the portal lockout bug where tabs left open in the background experience server session timeouts and stale `timeElapsed` counters, causing form submissions to fail silently and burn captcha attempts. Detects inactivity exceeding 3m20s, caches entered NetID into `sessionStorage['unfugly_cached_login_user']`, and executes a clean automatic refresh when the tab regains focus or user hits Enter, ensuring a fresh session and 1-shot login.
   - **Form Hygiene**: Strips duplicate dynamically-appended security tokens (`dtoken_*`, `cptoken_*`) before form submission and enables clean Enter key submission.
   - **Signature UI Verification Badge**: Injects a clean badge beneath the captcha row: `Solved by Unfugly` with `#00A854` emerald styling on subtle tint, SVG refresh trigger, zero outer box-shadow glow, and horizontal left-edge alignment matching the input field above it.
2. **Pinned Important Tabs with #1E88E5 Container (`#accordionSidenav`)**:
   - Encapsulates high-frequency navigation tabs (Dashboard, Attendance, Timetable, Internal Marks, Exam Time Table, Exam HallTicket, Grade / Mark & Credit, Examination Results, Fee Payment, Academic Calendar) at the top of the SP sidebar.
   - **Solid #1E88E5 Fill Container**: Rounded container with `background: #1E88E5; border: 2px solid #1E88E5; border-radius: 10px;`, high-contrast `#ffffff` text, icons, and drag handles, with zero unnecessary headers or clutter.
   - **Zero Layout Shift Engine**: Solves the portal bug where hovering over `.sidenav-menu` spawned a vertical scrollbar that shrunk text width and caused long tab titles to wrap and shift the entire sidebar. Employs `scrollbar-gutter: stable; overflow-y: scroll;` and consistent text wrapping (`white-space: normal; word-break: break-word;`) to guarantee complete title readability and 100% zero UI shift.
   - **User Customization & Interactive Animations**:
     - Native Drag & Drop with Raycast-style **jiggle animation** on active drag and subtle transitions when moving tabs into or out of the pinned section.
     - Pure drag-and-drop workflow: moving items in/out of the `#1E88E5` container directly handles pinning and unpinning with clean 6-dot vector SVG drag handles (`:::`).
     - **Preserved Grouped Tabs**: Dropdown modules (`Hostel`, `SAP`) are maintained as unified groups with their `<div class="collapse">` containers and sub-menu links intact, preventing child items from getting detached or flattened.
     - Preserves original portal sequence for unpinned items and persists all customizations in `chrome.storage.local` under camelCase keys `unfuglySpPinnedTabs` and `unfuglySpSidebarOrder`.
3. **Backend Cookie Handshake & Verification (No Separate Extension Login)**:
   - The student logs into Student Portal (`sp.srmist.edu.in`) using their normal university workflow.
   - Upon successful entry (`students/template/HRDSystem.jsp`), the extension intercepts the active Student Portal session cookies (`JSESSIONID`, `TS9dec798a027`) and transmits them to the Unfugly backend.
   - The backend validates the session by actively probing the official Student Portal (`studentPersonalDetails.jsp` / `iden=17`), verifying the student's NetID, full name, registration number, and gender.
   - **No Ephemeral Token Leaking Across Tabs**: The extension never injects tokens into unrelated tabs or auto-syncs from open browser tabs, eliminating cross-account contamination when students share computers or switch accounts.
3. **Direct Live DOM Manipulation & Page Re-ordering**:
   - Re-orders all important SP navigation pages (Attendance, Internal Marks, Exam Timetable, Hall Ticket, Academic Calendar) directly to the top of the portal sidebar for instant access.
   - **Per-Page Unfugly Toggle**: Adds a clean, discrete toggle control on every enhanced portal view allowing students to disable Unfugly enhancements for that specific page individually if desired.
4. **SP Timetable Academia Sync Bridge (Batch <= 2029)**:
   - On the Student Portal timetable page, for seniors whose timetable resides on Academia, the extension injects a native-styled **"Sync Academia Timetable"** action button.
   - Clicking this button prompts the senior student for their Academia password, validates it directly through `/api/v2/auth/connect-academia`, and vaults the credential into the Supabase database for continuous schedule sync.

---

## 5. Software Features & Predictive Engines

### 5.1 Native Calendar Subscription Feed (`webcal://` / `.ics`) — *Paid Feature*

```mermaid
sequenceDiagram
    autonumber
    actor CalApp as Native Calendar (Apple/Google)
    participant Edge as Edge CDN (Vercel/Render)
    participant Redis as Redis Cache
    participant API as Unfugly Backend API (v2)
    participant DB as Supabase DB

    CalApp->>Edge: GET /api/v2/calendar/feed/:token.ics (If-None-Match: hash)
    alt CDN Cache Hit
        Edge-->>CalApp: 200 OK (Cached ICS string)
    else CDN Cache Miss
        Edge->>API: Forward request
        API->>DB: Check last_seen_at (Dormant cutoff > 30 days)
        alt Inactive User
            API-->>CalApp: 200 OK (Empty feed with "Re-activate Unfugly" event)
        else Active User
            API->>Redis: GET calendar:ics:<token>
            alt Redis Cache Hit
                Redis-->>API: Stored ICS string
                API-->>CalApp: 200 OK / 304 Not Modified
            else Redis Cache Miss
                API->>DB: Fetch user_timetables & academic_calendar
                API->>API: Generate 12-hour DO1-DO5 mapped VEVENTs
                API->>Redis: SETEX calendar:ics:<token> 604800 (7 days)
                API-->>CalApp: 200 OK with ETag
            end
        end
    end
```

#### Shift Handling via Global Invalidation:
- **Global University Calendar**: SRM's day-order shifts are stored once in `academic_calendar` (e.g. `{ "2026-11-20": "DO4", "2026-11-21": "HOLIDAY", "2026-11-24": "DO5" }`).
- When a holiday shifts the schedule, the backend updates `academic_calendar` once ($O(1)$) and issues a Redis command `DEL calendar:ics:*`.
- No massive background jobs; as client devices ping the feed over the next 12 hours, the schedule recalculates automatically on cache miss.
- **Zombie Ping Defenses & Permanent Event Retention**:
  - `ETag` + `304 Not Modified` header check (sends 0 KB body for unchanged feeds).
  - **Permanent Semester Retention (No Calendar Wipes)**: Returning `410 Gone` causes Google and Apple Calendar to delete the entire calendar feed, erasing students' past class and attendance history. Instead, when a semester concludes, the server serves the final frozen schedule with `Cache-Control: public, max-age=31536000, immutable` and a terminal `ETag`. Any future check by the client immediately hits `304 Not Modified` (0 bytes body), keeping historical dates permanently on the user's phone with zero server computation.
  - Dormant account cutoff: Accounts inactive for >30 days receive an empty calendar with a reminder event.

### 5.2 Exam Timetable & Hall Ticket
- **Timetable (`iden=126`)**: Fetches subject code, course title, date, slot, and session (`FN`: 09:30 AM–12:30 PM, `AN`: 01:30 PM–04:30 PM).
- **Hall Ticket (`iden=42`)**: Closer to the exam date, SRM populates hall and seating allocations. The parser extracts Hall Number, Seat/Row Allocation, and reporting guidelines directly into the exam card.

### 5.3 SGPA & CGPA Predictive Modeling
- **Prior Academic Record**: Extracted from `studentMarksCredits.jsp` (`iden=8`) for historical credits and CGPA.
- **Current Enrolled Courses**: From `user_course_registrations`.
- **Formulas**:
  $$\text{SGPA} = \frac{\sum (\text{Course Credits} \times \text{Grade Point})}{\sum \text{Course Credits}}$$
  $$\text{CGPA}_{\text{new}} = \frac{(\text{Prior CGPA} \times \text{Prior Credits}) + (\text{Predicted SGPA} \times \text{Current Credits})}{\text{Prior Credits} + \text{Current Credits}}$$
- Incorporates user-defined expected marks from `user_academic_overrides` for instant "what-if" grade simulation.

#### 5.3.1 Internal vs. End-Semester Marks Split (`60+40` vs. `50+50`)
- **Legacy / 2021 Regulation Courses (Course Codes NOT starting with `26`)**:
  - Theory (`T`) & Joint (`J`) courses follow a **60+40** split (60 marks Internal + 40 marks converted from 75-mark End-Semester exam).
  - Project Based Learning (`P`), Practical (`L`), and Non-Credit (`M`) courses are **100** marks Fully Internal.
  - Theory (`T`) courses that are fully internal are detected when their `totalMaxMarks > 60`.
  - Required End-Sem score out of 75: $\lceil \max(0, \text{MinTotal} - \text{Internal}) \times \frac{75}{40} \rceil$.
- **2026+ Regulation Courses (Course Codes starting with `26`, e.g. `26CSC101T`)**:
  - Theory (`T`) & Joint (`J`) courses follow a **50+50** split (50 marks Internal + 50 marks converted from 75-mark End-Semester exam).
  - Project Based Learning (`P`), Practical (`L`), and Non-Graded (`N`) courses are **100** marks Fully Internal.
  - Theory (`T`) courses that are fully internal are detected when their `totalMaxMarks > 50`.
  - Required End-Sem score out of 75: $\lceil \max(0, \text{MinTotal} - \text{Internal}) \times \frac{75}{50} \rceil$.
  - Applied uniformly across SP Extension (`sp_content.js`), Academia Extension (`content.js`), and Webapp (`MarksView.tsx`).

### 5.4 Manual & Automated OD/ML Attendance Prediction
- **Graduating Batches <=2029**: Approved OD is not displayed on portals. Users log OD dates in the webapp; the engine assumes full-day coverage (all classes for that day order) and projects adjusted attendance percentages and safe bunks.
- **Graduating Batches 2030+**: Approved OD/ML hours appear directly in the Student Portal attendance table (`iden=9`). The parser ingests official OD automatically and merges user-added pending ODs for simulation.
- **Buffer Formula**:
  $$\text{Safe Bunks} = \left\lfloor \frac{\text{Attended Hours} + \text{OD Hours} - (0.75 \times (\text{Total Hours} + \text{Planned Hours}))}{0.75} \right\rfloor$$

### 5.5 Dynamic PYQ Analysis & Question Extraction — *Paid Tab*
- **Current-Semester Scoped Filtering**: The webapp automatically joins the user's current enrolled course codes from `user_course_registrations` with `pyq_questions`. Students are presented **only** with the PYQs matching their active semester courses, organized under separate subject accordion sections inside the PYQs tab.
- **Extraction Pipeline**: Instead of displaying static PDFs, questions are extracted and structured:
  ```json
  {
    "subject_code": "21CSC302J",
    "unit": 3,
    "marks": 16,
    "question_text": "Explain B+ Tree indexing with insertion and deletion algorithms.",
    "occurrences": 4,
    "exam_source": ["End-Sem Nov 2024", "End-Sem May 2025", "Model 2024"]
  }
  ```
- **Admin Ingestion**: The admin pastes raw paper text or uploads paper images/PDFs. The backend LLM/OCR worker extracts questions, assigns Bloom taxonomy levels, and indexes them by subject code.
- **Student Experience**: In a dedicated paid tab, students view high-probability questions grouped by syllabus unit, sorted by frequency, with practice tracking.

### 5.6 SRM Staff Finder 1-Click Lookup Integration (Webapp & Companion Extension)
To eliminate the friction of searching for faculty cabins, official email addresses, phone extensions, and department designations:
- **Canonical Lookup URL Generator (`convertFacultyNameToUrl`)**:
  - Normalizes raw faculty strings across both portals (e.g. `"Dr. Karthick SA (103241)"`, `"Dr. Vignesh P [103158]"`, `"Manoj KumarRana"`, `"Prof. Sundari K"`):
    1. Removes trailing employee IDs and brackets (`\s*[\(\[\-]?\s*\d+[\)\]]?.*$` and stray `[]()`).
    2. Splits accidental camelCase concatenations (`([a-z])([A-Z])` $\to$ `$1 $2`).
    3. Ensures a space after honorifics (`Dr.`, `Mr.`, `Mrs.`, `Ms.`, `Prof.`) or strips them cleanly (`^(dr|mr|mrs|ms|prof)\.?\s*`).
  - Generates the standard deep link:
    $$\text{URL} = \text{"https://www.srmist.edu.in/staff-finder/?unfugly_faculty="} + \text{encodeURIComponent}(\text{cleanedName})$$
- **Webapp Integration**:
  - **Marks View**: Clicking the teacher's name on any course evaluation card directly opens the SRM Staff Finder in a new tab with an inline external vector icon.
  - **Timetable View (Mobile & Desktop)**: 
    - Mobile card view renders faculty attribution alongside slot badges with 1-click Staff Finder links.
    - Desktop view incorporates faculty links into slot hover tooltips and interactive slot details inspection.
  - **Attendance View**: Course summary headers link faculty names to their respective Staff Finder profile when mapped in `courseData`.
- **Chrome Extension Integration**:
  - **Automated Lookup Assistant (`staffFinderAssistant.js`)**: Matches `https://www.srmist.edu.in/staff-finder/*`. Automatically extracts the `unfugly_faculty` query parameter, populates `input[name="faculty"]`, and triggers form submission with zero student clicks.
  - **In-Portal DOM Enrichment (`content.js` & `sp_content.js`)**: Transforms static faculty text columns across Academia (Course Allotment, Marks) and Student Portal (Timetable, Course List) into interactive styled links.

---

## 6. Payment & Subscription Provider Recommendation

For college students in India, **Razorpay Standard Checkout & UPI Payment Links** is the optimal choice:
- **Zero Friction**: 99% of Indian university students use UPI (Google Pay, PhonePe, Paytm). International processors (Stripe, Lemon Squeezy) require credit cards with 3D Secure, leading to >80% checkout abandonment.
- **Pricing Model**: **Semester Passes** (e.g., ₹49 to ₹99 per semester) or **Annual Passes** (₹149/year).
- **Integration**:
  1. Frontend calls `POST /api/v2/subscriptions/create-order`.
  2. Backend generates a Razorpay Order ID.
  3. Student completes UPI payment.
  4. Razorpay webhook hits `POST /api/v2/subscriptions/webhook`, verifying the payment signature and updating `subscriptions.status = 'active'`.

---

## 7. Multi-App Expansion: Convoy & Marketplace

### 7.1 Unified NetID Identity & Zero-Trust Separation
- **Strict User-Facing Naming**: The user identifier across all apps is strictly **SRM NetID** (`gr2383` or `${user_net_id}@srmist.edu.in`). Never label it "Unfugly ID" to users.
- **Privacy Separation**: Convoy and Campus Marketplace **NEVER** ask for a "Student Portal Password".
  - Login on Convoy and Marketplace defaults to **Email OTP** to the student's `@srmist.edu.in` address or their **Unfugly Password** (if set).
- **Convoy Gender Verification Flow**:
  - Drivers post rides with `gender_preference` (`'female_only'`, `'male_only'`, `'any'`).
  - Booking or hosting a `female_only` ride strictly requires verified gender (`profiles.gender = 'female'`), which is scraped exclusively from official Student Portal Personal Details (`iden=17`).
  - **Existing DB Check**: If `gender` is already present in `profiles` in the database (e.g. from prior webapp or SP connection), the student is **already verified** and no prompt is shown.
  - Only if `gender` is absent from the database does Convoy present:
    > *"Want to auto-verify your student profile and gender? Connect Student Portal on Unfugly."*
    Connecting Student Portal once verifies gender permanently.

### 7.2 Campus Marketplace
- Peer-to-peer buying and selling for textbooks, calculators, lab coats, and electronics.
- Verified accounts tied to SRM NetID eliminate anonymous scammers.

### 7.3 Dedicated Database Schemas for Multi-App Isolation
To ensure clean isolation, modularity, and security boundaries between the core academic engine and multi-app expansions, Convoy and Campus Marketplace tables reside in dedicated PostgreSQL schemas:
- **`convoy` schema**:
  - `convoy.convoy_rides` (aliased as `convoy.rides` view)
  - `convoy.convoy_bookings` (aliased as `convoy.bookings` view)
- **`marketplace` schema**:
  - `marketplace.marketplace_listings` (aliased as `marketplace.items` view)
- Supabase roles (`postgres`, `anon`, `authenticated`, `service_role`) hold granted permissions on both `convoy` and `marketplace` schemas.

---

## 8. API Versioning & Route Monitoring Strategy

### 8.1 Route Versioning Guarantees
To ensure zero downtime and prevent breaking existing extension versions:
- **`/api/v1/...` (Strictly Frozen)**: Preserved exactly as-is for active extension builds (`/api/v1/user/save`, `/api/v1/auth/login`, `/api/v1/feedback`, etc.). No breaking changes or route renames may touch `/api/v1`.
- **`/api/v2/...` (Modern Architecture)**: Independent namespace for all V3 capabilities:
  - `POST /api/v2/auth/sync-session`
  - `POST /api/v2/user/vault-credentials`
  - `GET  /api/v2/calendar/feed/:token.ics`
  - `GET  /api/v2/exams`
  - `POST /api/v2/predict/sgpa`
  - `POST /api/v2/predict/attendance`
  - `GET  /api/v2/pyq/:subject_code`
  - `POST /api/v2/subscriptions/create-order`
  - `POST /api/v2/subscriptions/webhook`

### 8.2 Route Usage Monitoring
All incoming requests pass through a non-blocking telemetry middleware:
- **Structured Metrics**: Logs HTTP method, sanitized path (stripped of user tokens), status code, response time in ms, and caller `user_net_id`.
- **Redis Operational Counters**: Daily hit counters maintained via `HINCRBY api:metrics:<YYYY-MM-DD> "<METHOD> <ROUTE>" 1`. Provides instant traffic visibility without database writes or third-party overhead.

---

## 9. Portal Session Concurrency & Anti-Bot Behavior

### 9.1 SRM Academia Concurrency Rules & Handshake
- **Concurrent Session Limits**: Academia allows a maximum of 2 active sessions.
  - **Second Session Warning**: Triggers a preloader warning modal: *"Max session reached. Terminate other or skip."* (`code: POST_ANNOUCEMENT_REDIRECTION`).
    - **Handshake Clearance**: Sending `GET /accounts/p/40-10002227248/announcement/sessions-reminder/next?status=1&serviceurl=...` immediately skips/clears the warning and redirects cleanly to `redirectFromLogin`.
  - **Third Session Hard Blocker**: Enforces a mandatory blocking gate (`code: SI303`, redirecting to `/preannouncement/block-sessions`).
    - **Automated Handshake Clearance**: Reverse-engineering of `block-sessions.html` reveals the exact termination API:
      1. Issue `DELETE /accounts/p/40-10002227248/webclient/v1/announcement/pre/blocksessions` with header `X-ZCSRF-TOKEN: iamcsrcoo=<iamcsr>`. Server returns `HTTP 200 {"status_code":204, "code":"SES200", "message":"Session closed success"}`.
      2. Issue `GET /accounts/p/40-10002227248/preannouncement/block-sessions/next`. Server returns `HTTP 302 Found`, redirecting immediately to `redirectFromLogin` and granting full dashboard access.
- **CAPTCHA Trigger Condition**: Academia only presents a CAPTCHA if 5 consecutive failed logins occur from the same IP/client. A single valid authentication resets the counter. The extension can assist by autofilling the field on login.

### 9.2 SRM Student Portal Concurrency
- Student Portal (`sp.srmist.edu.in`) is decoupled from Zoho single-sign-on and does not enforce the 2-session termination gate, permitting reliable parallel background fetching once authenticated.

### 9.3 Headless-Free Feedback Submission (Pure HTTP POST)
- **Eliminating Puppeteer / Chromium**: Running headless Chromium on Render consumes 300MB–400MB RAM, easily causing Out-Of-Memory (OOM) crashes on free/basic server tiers.
- **Reverse-Engineered Payload**: Network logs in `academia.srmist.edu.in.har` reveal that feedback submissions are standard `x-www-form-urlencoded` POST requests to `/srm_university/academia-academic-services/form/Student_Feedback_Form` with predefined option IDs:
  - `Excellent`: `2727643000027208389`
  - `Very Good`: `2727643000027208385`
  - `Good`: `2727643000027208377`
  - `Average`: `2727643000027208373`
  - `Poor`: `2727643000027208369`
- By submitting direct HTTP POST requests with the student's session cookies, the backend executes feedback completion in under 300ms using less than 2MB of memory, allowing Render's free tier to handle hundreds of concurrent submissions safely.

---

## 10. Modular Academic Sync Engine & Transactional Communications

### 10.1 Modular Sync Engine Architecture (`Promise.allSettled`)
The sync architecture is designed for total component isolation:
- **Resilient Parallelism**: Academic data streams run via `Promise.allSettled`:
  1. `scrapeSpAttendance`: Extracts course hours, attendance percentage, and target classes-to-skip / classes-to-attend margins.
  2. `scrapeSpInternalMarks`: Retrieves aggregate marks and recursively extracts component evaluations (FP-I, PBL-I, CLA, assignments) via inner JSP.
  3. `scrapeSpExamTimetable`: Extracts official end-sem dates, sessions (FN/AN), and seat numbers.
  4. `getOrRefreshAcademicCalendar`: Dual-source academic calendar ingestion (Academia primary, Student Portal fallback) with a global 24-hour database cache.
  5. `scrapeAcademiaTimetable`: Extracts enrolled courses, student batch (`1` vs `2`), and maps against the 12-hour unified slot matrix into `user_timetables` and `user_course_registrations`.
- **Fault-Tolerant Persistence**: A failure or delay in one portal (e.g. Academia SSO rate limit or exam timetable unreleased) never blocks or cancels the successful extraction and storage of the remaining data streams.
- **Session Cache Optimization**: Academia session cookies are cached in memory/Redis with a 10-hour TTL, preserving the strict 10–15 daily login quota on Zoho SSO.
- **SP Profile Photo Auto-Ingestion**: Ingests public CDN profile photo from `studentProfile.jsp` (`iden=1`) directly into `profiles.profile_image_url`.

### 10.2 Unified Academic Calendar Architecture & 24-Hour Cache
- **Single Canonical Day Order Format**:
  - To maintain absolute backward compatibility with the production webapp components (`CalendarView.tsx`, `TimetableView.tsx`, `BottomNav.tsx`, `dashboard/page.tsx`), every day object in `calendar_json` uses exactly one variable for day order: **`dayOrder`** (`'1'`–`'5'` for instructional days, or `'-'` for holidays/weekends):
    ```json
    { "day": "Mon", "dayOrder": "5", "event": "Commencement of Classes for Minor Degree" }
    ```
- **Dual-Source 24-Hour Refresh & Intelligent Merging**:
  - All students fetch from the static Supabase table `academic_calendar` in <2ms with zero SRM network calls when `< 24h` old.
  - When the 24-hour cache window elapses:
    - If the user requesting the sync is **SP-only** (e.g. batch $\ge$ 2030, or lacks Academia access), the backend fetches from Student Portal (`AcademicCalenderDetailsInner.jsp`) and merges it into the existing calendar.
    - **Non-destructive Event Merging**: During SP merging, if `date + dayOrder` match, the backend **does not override** event descriptions that are absent or generic in SP, preserving rich university announcements previously extracted from Academia while applying any newly scheduled holiday shifts.
    - Otherwise (students with Academia access), the backend scrapes Academia (`Academic_Planner_YYYY_YY_ODD/EVEN`) with SP fallback.
- **Dynamic Day Order Lookup**: Client and backend match `new Date()` against `calendar_json` (e.g., `calendar_json["Nov '26"]["15"]`) to obtain today's Day Order and holiday status.

### 10.3 CORS Security Boundaries
- Backend CORS policies in `server.js` strictly permit:
  - Production domains: `https://unfugly.app`, `https://www.unfugly.app`, `https://unfugly.vercel.app`, `https://api.unfugly.app`
  - Chrome Extension origins: `chrome-extension://lfjlfkbcnoioefacgcjanjdiodphnoce`
  - Localhost development environments
  - User-specific Vercel preview deployments matching regex: `/^https:\/\/[a-zA-Z0-9_-]+-garv767s-projects\.vercel\.app$/i`
- Generic wildcard `*.vercel.app` access is explicitly rejected.

### 10.4 Multi-Service Auth, Permutations & Combinations (PnC), and Dual-Mode Passwords
To ensure zero drop-off, total privacy separation, and seamless inter-service authentication:
- All auth requests (`/api/v2/auth/register`, `/api/v2/auth/login`, `/api/v2/auth/resend-otp`, `/api/v2/auth/forgot-password`) accept a `service` parameter (`'webapp'`, `'convoy'`, `'marketplace'`) and optional client `redirect_to` override.

#### 10.4.1 Comprehensive Permutations & Combinations (PnC)
1. **Convoy / Marketplace Direct Entry (New or Returning User)**:
   - Primary login is **Email OTP** (`gr2383` $\to$ 6-digit code).
   - If the student attempts to enter a password when they have not created one (e.g. they only used OTP previously or are a first-time user), the backend returns HTTP 200 with `{ code: "NO_PASSWORD_SET", requiresOtp: true }`.
   - The UI gracefully switches to OTP mode with the note: *"Welcome! Since you haven't set an Unfugly password yet, please sign in with an Email OTP or Connect Student Portal."*
2. **Webapp Direct Entry (New Student Batch 2030+)**:
   - Enters SRM NetID + Student Portal Password.
   - Backend performs sub-second ONNX relay verification, extracts verified profile (Name, RegNo, Gender, Batch), vaults SP password in AES-256-GCM, and auto-provisions Supabase identity. Redirects straight to Dashboard in <2 seconds.
3. **Webapp Direct Entry (Senior Student Batch <= 2029)**:
   - Enters SRM NetID + Student Portal Password.
   - Backend verifies SP and optimistically tests the same password against Academia in the background (~70% of seniors use the same password).
   - If Academia accepts it: Both portals are vaulted with 0 extra steps.
   - If Academia rejects it (different passwords): The webapp enforces a **blocking modal** requiring the Academia password so that timetable and slot allotment data can be fetched before entering the dashboard.
4. **Dual-Mode Password & Settings Autonomy**:
   - **Unified Sync Mode (Default)**: Student Portal password is used to sync Unfugly password for 1-password convenience.
   - **Separate Password Mode**: Students who do not want to use their SP password for third-party apps can click *"Opt for separate password"* in registration or settings.
   - **Credential Management in Settings**:
     - If credentials are valid and working, no redundant "update" prompt is shown.
     - Provides an explicit **Delete / Disconnect** option for both Student Portal and Academia credentials, clearing them completely from the AES vault.

#### 10.4.2 Dynamic Email Redirect URL Resolution (`resolveRedirectUrl`)
  - Direct client override: If `req.body.redirect_to` or `req.body.redirect_url` is passed, that exact target URL is preserved.
  - **Convoy**: Resolves to `process.env.CONVOY_URL || 'https://convoy.unfugly.app/login'`. When launched from native app wrappers, deep links (`convoy://auth/callback` or `convoy://login`) are fully supported so mobile users return seamlessly into the native Convoy application.
  - **Campus Marketplace**: Resolves to `process.env.MARKETPLACE_URL || 'https://marketplace.unfugly.app/login'`.
  - **Unfugly Webapp (Default)**: Dynamically resolves from `req.headers.origin` (preserving active localhost or Vercel preview environments, e.g. `https://unfugly-preview.vercel.app` or `https://*-garv767s-projects.vercel.app/login`), falling back to `process.env.FRONTEND_URL` and `https://unfugly.app/login`.
- **Client Magic Link & Token Detection**:
  - The login client (`login/page.tsx`) inspects both URL query parameters (`window.location.search`) and hash fragments (`window.location.hash`), extracting tokens (`token`, `access_token`, `code`, `type`).
  - Upon token detection, the client auto-authenticates via `/api/v2/auth/me` or `/api/v2/auth/verify-otp`, persists `unfugly_token` into `localStorage`, and triggers the post-login portal connection check or routes directly to the dashboard.
- Metadata is passed to Supabase Auth (`options.data: { user_net_id, service, app_name }`), allowing custom Go-template conditionals in Supabase email templates or custom SMTP routing to deliver service-branded transactional OTPs and verification links.

### 10.5 SRM KTR E-Curricula 2FA Authenticator Companion Extension Script
- **Portal Scope**: Strictly restricted to `https://dld.srmist.edu.in/ktretecurricula/*` (specifically `https://dld.srmist.edu.in/ktretecurricula/#/`) via `extension/manifest.json` content script matching, strict origin/path runtime guards in `extension/ktretecurricula.js`, and `initiatorDomains: ["dld.srmist.edu.in"]` in DNR redirect rules, ensuring zero script execution or intrusion across other university subdomains or portals.
- **First-Setup QR & Migration Decoding**:
  - Direct Google Authenticator Export support: Decodes Google Authenticator's native `otpauth-migration://offline?data=...` protobuf format (used by Authenticator's "Transfer accounts" -> "Export accounts" screen).
  - Laptop Camera Scanner: Real-time video scanner (`getUserMedia`) that scans the export QR code held up on a phone screen directly through the laptop webcam.
  - Multi-input ingestion: Drag-and-drop image upload, file browser, clipboard paste (`Ctrl+V`), automated DOM image detection (`jsQR`), or manual Base32 key input.
- **Local Persistence & Privacy**:
  - Secrets, account labels, and positions persist exclusively in `chrome.storage.local` under camelCase keys (`unfuglyKtreteTotpSecret`, `unfuglyKtreteTotpAccount`, `unfuglyKtreteTotpDigits`, `unfuglyKtreteTotpPeriod`, `unfuglyKtreteTotpMinimized`, `unfuglyKtretePosition`, `unfuglyKtreteMiniPosition`).
  - No secret or TOTP data leaves the user's local browser environment (strictly 0 backend transmissions).
- **Movable UI & Dynamic Radial Timer**:
  - Fully draggable / movable top bar with dedicated grip handle, boundary clamping to screen dimensions, and coordinate persistence across sessions so it never obscures critical portal controls.
  - Computes RFC 6238 HMAC-SHA1 TOTP tokens client-side using `crypto.subtle`.
  - Injected via an isolated Shadow DOM root (`unfugly-ktrete-authenticator-host`) to prevent CSS contamination from/to the host page.
  - Features a Google Authenticator-style circular radial SVG countdown ring (30s period) that depletes dynamically and transitions from sky cyan to warning rose when $\le 5$ seconds remain.
  - Real-time live code updates in both full island (`#unfugly-code-text`) and minimized capsule (`#unfugly-mini-code-click`) views with smooth opacity transitions whenever tokens roll over.
  - Provides instant one-click copy with visual toast confirmation (both on the main bar and direct copy button in minimized view), an OTP field autofill helper for the portal login form, and minimize/expand toggle controls.
  - Non-destructive setup preview & debug hooks: `Alt+S`, `Ctrl+Shift+U`, settings menu item, and `window.__unfuglyOpenSetupModal()` allow previewing the setup modal with existing secrets fully preserved.
- **Portal Anti-DevTools & Right-Click Unblocking (`theajack/disable-devtool` Shield)**:
  - Runs at `document_start` to intercept capture-phase keyboard shortcuts (`F12`, `Ctrl+Shift+I/J/C`, `Ctrl+U`) and context menu blocks (`contextmenu`, `selectstart`, `copy`).
  - Completely neutralizes the portal's embedded `disable-devtool` library:
    - **Bot Bypass (`disable by bot`)**: Appends `Googlebot` to `Navigator.prototype.userAgent` getter, triggering the library's internal `if (d.seo && info.seoBot)` early-exit before any detectors or intervals initialize.
    - **Global Pre-emption**: Pre-defines `window.DisableDevtool` and `globalThis.DisableDevtool` with permanent `isSuspend = true` and `isRunning = true`.
    - **Console Benchmark Defanging**: Replaces `console.table` and `console.clear` with 0ms no-ops, preventing `disable-devtool`'s `Performance` detector from measuring DevTools rendering overhead.
    - **Redirect & Tab Close Interception**: Overrides `window.close()`, `window.history.back()`, `window.open("", "_self")`, and intercepts `setTimeout` redirect routines targeting `theajack.github.io`.
    - **Declarative Net Request Fail-Safe**: `extension/rules.json` intercepts any attempted main-frame or sub-frame navigation to `*://theajack.github.io/*` and immediately bounces it back to `https://dld.srmist.edu.in/ktretecurricula/#/`, backed by a secondary `chrome.tabs.onUpdated` listener in `background.js`.
- **Built-in DOM & Dialog HTML Inspector (`Alt+I`)**:
  - A built-in floating developer inspection drawer activated via `Alt+I`, the settings popover, or `window.__unfuglyInspect()`.
  - Enables viewing, formatting, and 1-click copying of active modal dialog HTML structures, full page HTML, and an interactive element reticle picker without opening browser DevTools.
- **Automated Human-Paced OTP Autofill (Submissions & 5-Min Checks)**:
  - Continuous `MutationObserver` and periodic polling (every 1.5s) detects OTP input triggers across all portal lifecycle stages: initial login, assignment / test submissions, and 5-minute inactivity verification prompts.
  - Automatically identifies both single 6-digit inputs and split 6-box digit inputs (`input[maxlength="1"]`, `otp-box`, etc.).
  - **Human-Cadence Keystroke Emulation**: Prevents behavioral bot flags by avoiding instantaneous synchronous 0ms dumps. Introduces a natural 1.3s–1.7s reaction delay after modal appearance, followed by realistic sequential keystrokes (120ms–200ms per digit with random jitter), firing full `keydown`, `keypress`, `input` (`inputType: 'insertText'`), `change`, and `keyup` bubbling events with prototype descriptor setters.
  - Features an 8-second post-fill cooldown and guard flags (`isTypingOtp`, `pendingInjectTimer`) to eliminate race conditions or duplicate entries.

### 10.6 Webapp Session Persistence & Silent Token Refresh (PWA Anti-Logout)
- **Problem Formulation**: Default Supabase Auth JWT access tokens expire after exactly 3600 seconds (1 hour). In installed Progressive Web Apps (PWAs) and mobile standalone web views, background processes terminate when inactive. When returning to the app after >1 hour, API requests previously failed with 401 Unauthorized, prematurely kicking students back to `/login`.
- **20-Day Unified Token Architecture**:
  - Upon login, signup, or email OTP verification, the backend issues a high-entropy 20-day Unfugly JWT (`unfuglyToken`) signed with `JWT_SECRET` and bound to the student's `net_id` and Supabase UUID.
  - Concurrently, secure cross-origin HttpOnly cookies (`unfugly_session`, `unfugly_token`, `sb-refresh-token`, `sb-access-token`) are set with `maxAge: 20 * 24 * 60 * 60 * 1000` (20 days), `SameSite: Lax/None`, and `Secure: true`.
- **Sub-Millisecond Verification with Supabase Fallback (`middleware/auth.js`)**:
  - `verifyWebappToken` and `optionalWebappToken` verify the local Unfugly JWT first in ~0.05ms with zero remote network calls.
  - If invalid or signed by Supabase directly, they gracefully fall back to `supabase.auth.getUser(token)`.
- **Silent Refresh Interceptor (`apiClient.ts` & `POST /api/v2/auth/refresh`)**:
  - Centralized client `authFetch` transparently intercepts any 401 HTTP response.
  - Instead of discarding credentials and booting the student out, it seamlessly dispatches a background refresh call to `POST /api/v2/auth/refresh` using the stored `unfugly_refresh_token` or cookie.
  - When refreshed, both `localStorage` and HttpOnly cookies update, and the original failed request is automatically retried with the new token.
  - Users returning to the PWA or browser after any length of time within 20 days experience zero session interruptions.

### 10.7 Dedicated Academic Suites: Student Profile, SGPA/CGPA Simulator, and Exam Timetable
- **Dedicated Route Architecture**: Rather than crowding raw text into cramped popups or mobile dialogs, high-value academic tools are broken out into dedicated, responsive pages:
  - **`/profile` (Student Identity Suite)**: Dedicated SRM student card displaying student photograph with fallback monogram, registration number, program, branch, school, department, section, semester, current day order, and portal connection indicators.
  - **`/gpa` (Interactive SGPA & Cumulative CGPA Simulator)**: Dynamic grade point calculator (`O: 10`, `A+: 9`, `A: 8`, `B+: 7`, `B: 6`, `C: 5`, `P: 4`, `F: 0`) that pre-populates the student's enrolled courses. Automatically fetches and binds official previous CGPA, total earned credits, and semester-by-semester SGPAs/credits directly from Student Portal (`studentMarksCredits.jsp`), eliminating manual user entry while retaining full "what-if" simulator adjustability. Displays an official verified portal badge.
  - **`/exams` (University Examination Timetable)**: Displays official end-semester and mid-term exam schedules scraped from Student Portal (`iden=126`), including course code, course title, date and session (FN/AN), hall number, and seat number.
- **Automated Previous CGPA & Historical SGPA Scraper (`syncService.js` / `utils/userBundle.js`)**:
  - Automatically queries Student Portal endpoint `students/report/studentMarksCredits.jsp` (`POST iden=8&filter=&hdnFormDetails=1&csrfPreventionSalt=`).
  - Solves and parses semester subtotals, course letter grades, total earned credits, and cumulative CGPA.
  - Persisted in Supabase `user_course_registrations` with `semester = 'GPA_Summary'` and served inside the user academic bundle (`gpaRecord`).
- **Smooth Page Transitions (`template.tsx` & `pageFadeSlide`)**:
  - Replaces abrupt hard-cut route transitions with a fluid App Router template (`webapp/src/app/template.tsx`).
  - Utilizes hardware-accelerated CSS keyframe transitions (`0.28s cubic-bezier(0.16, 1, 0.3, 1)`) with subtle vertical easing (`translateY(8px)` and `scale(0.996)`), delivering a native iOS/macOS app experience.
- **Section Extraction & Senior Student Backfill**: Student Portal personal details often omit section data for seniors (batches < 2030). The sync engine extracts the section string (e.g. `(Section F1)`) directly from Academia timetable DOM headers / course allotment records or legacy database records and persists it into `profiles.section`.
- **Timetable Pastel Color Restoration**: Subject cells utilize a deterministic, high-contrast pastel palette (`COURSE_PALETTE`) derived from course code hashing, pairing soft pastel backgrounds with `#111827` high-contrast typography, restoring vibrant desktop and mobile schedules.
- **Marks Color Palette & Boundary Refinement**: Refined color thresholds ensure boundary grades receive their appropriate upper grade tier (`91/100` and $\ge 90\%$ render in vibrant green `#81C784`; `7.5/15` and $\ge 50\%$ render in warm amber `#F59E0B`, replacing outdated yellow `#FBC02D`).

### 10.8 Profile, SGPA Simulator & Timetable Color Refinements
- **Streamlined 6-Field Profile Suite (`/profile`)**:
  - The profile page displays strictly and only 6 core identity fields:
    1. **Name**
    2. **Registration Number**
    3. **Program**
    4. **Semester**
    5. **Section**
    6. **Today's Day Order**
  - Removed "Active Student" badge, "Academic Cycle", "Class Allotment", and "Timetable Cycle Rotation" subtitle texts.
  - Day Order never outputs generic "N/A" (renders "Weekend" or active "Day X").
- **Section Extraction for Academia & SP Batches**:
  - For students with Academia access, section is styled in red font inside brackets (e.g., `(<font color="red">L1 Section</font>)` or `(L1 Section)`). The parser uses targeted regexes and DOM queries (`font[color*="red"]`) to cleanly isolate the section code (`L1`, `AH2`, etc.) and persists it to `profiles.section`.
- **Gender Persistence & On-Demand Fetching**:
  - Gender (`'male'`, `'female'`, `'other'`) is extracted from Student Portal (`studentPersonalDetails.jsp` / `iden=17`) and persisted into `profiles.gender`.
  - **Skip Re-fetching**: If `profiles.gender` is already present and valid in the database, `authenticateStudentPortal` skips fetching `studentPersonalDetails.jsp` during subsequent sync cycles, cutting sync latency and network overhead.
- **SGPA Page Credits & Fully Internal Course Handling**:
  - **Inferred Course Credit Logic (`inferCourseCredit`)**: Prevents courses from defaulting to 0 credits when timetable scraping is delayed. Standard theory courses receive 3 credits, embedded `J` courses receive 4, labs receive 1, while `LEM`, `GNM`, `CYM`, `PDM`, `ART`, and `COMMUNITY` remain strictly 0 credit.
  - **Manual 0-Credit Dropdown Option**: Dropdown includes `[0, 1, 2, 3, 4, 5]`, enabling manual adjustment to 0 credits.
  - **Highest Achievable Grade Auto-Selection**: Course grade selectors automatically initialize with the highest grade the student can mathematically achieve based on marks uploaded so far:
    $$\text{Max Possible Score} = 100 - (\text{Uploaded Max Marks} - \text{Uploaded Obtained Marks})$$
    Mapped to SRM grade boundaries (`O: >= 91`, `A+: >= 81`, `A: >= 71`, `B+: >= 61`, `B: >= 56`, `C: >= 50`, `F: < 50`).
  - Removed "Official Portal Record" badge from `/gpa`.

### 10.9 Exam Hall Ticket Verification & Examination Suite
- **Student Portal Exam Hall Ticket Scraper (`iden=42`)**:
  - Queries `POST /students/report/StudentHallticket.jsp` (`iden=42&filter=&hdnFormDetails=1&csrfPreventionSalt=`).
  - Ingests release status into `syncReport` and `userBundle.js` (`hallTicket: { isIssued: boolean, statusText: string, downloadUrl: string | null }`).
- **Single Top Status Banner (`/exams`)**:
  - Replaces individual per-card "Status: Hall Ticket Issued" tags with a single top status banner:
    - If issued: Emerald status banner with a direct 1-click button to download/view `StudentHallticketinner.jsp`.
    - If not released: Clean slate status indicating hall ticket release is pending Controller of Examinations publication.
- **Fully Internal Course Differentiation**:
  - Courses with `dateSession === '- -'` or practical / LEM courses display a `"Fully Internal"` badge.
  - The clock `--` placeholder is hidden.
  - Examination hall details (`Hall No. TBA`, `Seat No. TBA`, `Reporting Time 09:00 AM`) are hidden, replaced by an informative note describing continuous internal assessment.

### 10.10 Timetable Precision Aesthetics & Cross-Page Sidebar Architecture
- **Exact Timetable Color & Text Matching (`TimetableView.tsx`)**:
  - Empty slots strictly render `#585b5b` with slot codes (`P6`, `P7`, `E`, `L21`, etc.) centered in muted grey font (`rgb(170,170,170)`).
  - Hover tooltip displays `Slot: ${slotCode}` (without parentheses).
  - Course title character length limit: 50 characters maximum (if longer, truncated to `47 + '...'`).
  - Subtitle displays `Room: ${displayRoom || 'TBA / Online'}` (empty/null rooms display `'TBA / Online'`).
  - Active subject cell background colors:
    - Extracted directly from student's official unified batch timetable HTML (`Unified_Time_Table_2025_Batch_1` / `2`).
    - Empty slots receive `#585b5b` grey background.
    - User custom edited slots receive `#F5B041` amber highlight.
- **Universal Desktop Sidebar Persistence (`<DesktopSidebar />`)**:
  - Shared desktop sidebar component maintains consistent profile overview and navigation menu across `/dashboard`, `/profile`, `/gpa`, and `/exams` on laptop/desktop viewports (`hidden lg:flex`).
- **Mobile Bottom Nav Active Tab Correction (`BottomNav.tsx`)**:
  - On `/profile`, `/gpa`, and `/exams`, `resolvedActive` resolves to `null` so `'Timetable'` is never mistakenly highlighted in the mobile nav pill.
- **Universal camelCase Payload Standard**:
  - Standardized pure `camelCase` across API outputs (`attendanceData`, `marksData`, `examTimetable`, `timetableJson`, `gpaRecord`, `hallTicket`) while maintaining backward-compatible table persistence.

### 10.11 Mobile-First Refinement, Synchronous Calendar Caching & Exam Seat Persistence
- **Mobile-First Priority & UX Optimization**:
  - All views prioritize mobile touch ergonomics, responsive widths, and seamless tab transitions first, with secondary optimization for laptop/desktop viewports.
- **Synchronous Day Order & Calendar Caching**:
  - Calendar planner data (`unfuglyData_calendar`) is synchronously read from `localStorage` inside initial `useState` initializers across `dashboard`, `profile`, `gpa`, `exams`, `DesktopSidebar`, and `TimetableView`.
  - Eliminates initial-load delay, visual flashing of "Weekend", and unwanted jumps from "Day 1" to the active day order.
  - Sidebar and header formatting standardized to strictly numeric:
    - `Semester: 5`
    - `Day Order: 5` (highlighted in emerald green `text-emerald-400 font-bold`, or `Weekend` in neutral gray if non-instructional).
- **Desktop Sidebar Direct Vertical Navigation (`DesktopSidebar.tsx`)**:
  - Removed the bottom hamburger icon button and popup menu.
  - Positioned navigation options directly in the open vertical space below the profile avatar: Dashboard, Profile, SGPA & CGPA, Exam Timetable, Academic Calendar, Feedback, and Logout.
- **Mobile Profile Avatar Menu Redesign (`BottomNav.tsx`)**:
  - Clicking the mobile avatar opens a glassmorphic pill popover (`bg-[#1c1c1e]/95 backdrop-blur-2xl border border-white/10 rounded-2xl shadow-2xl`).
  - Removed redundant options (`Calendar`, `Feedback`) that already exist directly in the bottom nav pill.
  - Retains only non-redundant student destinations: Profile (`/profile`), SGPA & CGPA (`/gpa`), Exam Timetable (`/exams`), and Logout, styled with matching circular icon badges and typography.
- **Timetable Empty Slot Rendering & Period Expansion (`TimetableView.tsx`)**:
  - Desktop timetable always renders all 12 periods (including periods 11 and 12).
  - Mobile list view renders empty slots (such as `P6`, `P7`, `E`, `L21`, `L22`) with period name, time slot header, and muted border styling rather than omitting them (`null`).
  - `mobileDayIndex` initializes immediately to the active day order on mount via synchronous calendar cache lookup.
### 10.12 User Overrides, 1-Click Hall Ticket, Scoped Sync & UI Refinement
- **1-Click Official Hall Ticket PDF Download (`GET /api/v2/sync/hall-ticket/download`)**:
  - Eliminates portal redirect loops to `youLogin.jsp` by generating pristine A4 PDFs server-side via Playwright connected to Chrome (`executablePath: C:\Program Files\Google\Chrome\Application\chrome.exe`).
  - Fetches official `StudentHallticketinner.jsp` with active student session (auto-renewing session if expired), re-writes relative image and stylesheet URLs to absolute SRM portal assets, and returns an immediate downloadable PDF file (`Content-Disposition: attachment; filename="HallTicket_{NETID}.pdf"`).
- **Exam Countdown & Scheduled Papers Filter (`/exams`)**:
  - Accurately counts scheduled papers by filtering out non-written / continuous evaluation entries (`dateSession !== '- -'`).
  - Computes upcoming exam countdown in days against current date: "Today!", "Tomorrow", or "in X days".
  - The imminent upcoming exam card is highlighted with glowing emerald/blue accent borders (`ring-2 ring-[#1E88E5]`), a subtle dark-mode gradient, and an "Upcoming Next" badge.
- **Scoped Manual Refresh Architecture (`POST /api/v2/sync/all?scope={scope}`)**:
  - Independent manual refresh buttons on each page only sync that specific page and its dependencies:
    - `/dashboard`: `scope=all` (full multi-portal sync)
    - `/exams`: `scope=exams` (Student Portal exam schedule & hall ticket)
    - `/gpa`: `scope=gpa` (internal marks, grades, and cumulative credits)
    - `/calendar`: `scope=calendar` (academic calendar and day order planner)
- **Unified Academic Overrides Architecture (`user_academic_overrides`)**:
  - Eliminates separate table sprawl. Custom user adjustments are permanently stored under a single record per user in `user_academic_overrides` with `override_type = 'user_overrides'`.
  - `details_json` stores:
    ```json
    {
      "cgpa": { "4": -3 },
      "timetable_edits": { "DO1_P1": { "course_code": "CUSTOM", "room_no": "LH819" } },
      "od_ml": { "2026-11-20": "OD" },
      "exam_seats": { "21CSC302J_21/11/2026 FN": { "seatNo": "A-12", "hallNo": "TP401" } }
    }
    ```
- **Unified SGPA & CGPA Section (`/gpa`)**:
  - Combines "Previous Cumulative Record" and previous semesters into a single cohesive card.
  - Cumulative CGPA and Total Credits in the header are uneditable, auto-calculated from previous semesters.
  - Skips empty future semesters (1 to 8); renders only completed semesters.
  - Allows students to adjust credits per semester (e.g. for courses excluded from CGPA), persisting delta overrides `{ cgpa: { [sem]: delta } }` to `user_academic_overrides`.
  - Enforces 0 credits for non-CGPA courses (`21GNP301L`, `LEM`, `GNM`, `CYM`, `PDM`, `ART`, `COMMUNITY`, `YOGA`).
  - Enables choosing `0` credit in the manual subject credit selector dropdown.
  - Displays uploaded marks per subject card (`Uploaded: X / Y Marks`).
- **Interactive Academic Calendar Architecture (`CalendarView.tsx`)**:
  - Today indicator clearly highlights current date in both desktop 7-column grid and mobile mini-grid with vibrant green badges and glowing rings.
  - Mobile list view automatically scrolls to today's date on mount, displaying today centered with 1-2 dates above and below visible.
  - Responsive scroll listener folds the top month grid into a compact sticky accordion header upon scrolling, expanding upon tap.

### 10.13 Permanent Client-Side Caching for Past Semesters (Zero-Ping Archive)
- **Problem Formulation**: When an academic semester concludes and a new term begins, students frequently need to reference historical attendance records, internal assessment scores, course codes, and slot mappings. Repeatedly querying completed semester data from backend servers or re-scraping archived terms incurs needless database egress, server compute, and upstream SRM pings.
- **Client-Side Historical Archiving**:
  - The webapp automatically seals completed semester data structures into permanent, indexed client storage (IndexedDB / persistent `localStorage`) keyed by `unfugly_archive_${netId}_${semesterKey}` (e.g. `unfugly_archive_gr2383_2025_26_EVEN`).
  - **Zero-Ping Cache Invalidation Policy**: Historical archives are immutable; once sealed at semester conclusion, subsequent reads for past terms are served 100% locally on the device with strictly zero backend network requests or server pings.
  - **Graceful Offline Availability**: Students can inspect previous semester schedules, attendance margins, and marks breakdowns completely offline without requiring active network connectivity or live portal sessions.

### 10.14 WebCal Feed, Headless-Free Feedback, PWA Theming & Isolated Scroll Architecture
- **WebCal Subscription Feed (`GET /api/v2/calendar/feed/:token.ics` & `/feed-url`)**:
  - Implements native RFC 5545 `.ics` feed with `Asia/Kolkata` VTIMEZONE mapping for Apple Calendar, Google Calendar, and Outlook.
  - Generates personalized timetable events with course code, title, classroom, and slot code, alongside university holidays and exam remarks bound to the active semester (`2026_27_ODD`).
  - **Clean Cache Purge on Reset**: When a token does not exist in the database (e.g. after a student clicks Reset Token or if an invalid URL is polled), the endpoint by default returns a clean RFC 5545 `METHOD:CANCEL` feed with zero fake events or spam, instructing subscriber calendar clients to purge their cached timetable events without requiring extra database tables.
  - Configured with `Cache-Control: no-cache, no-store, must-revalidate` without 304 blocks during active development so calendar subscribers immediately receive updated class schedules.
- **Headless-Free API Feedback Submission & Safe Test Mode (`POST /api/v2/feedback/submit`)**:
  - Eliminates Playwright and headless Chromium overhead for both Webapp and Chrome Extension.
  - Enables direct HTTP form submission with session cookies in <500ms, using <2MB RAM.
  - Strictly enforces single increment (`+1`) per submission.
  - **Safe Dry-Run (Test Mode)**: Supports `dryRun: true` in the request body/header. Validates all enrolled student courses, 14 Theory criteria, 13 Practical criteria, and comment payloads, returning simulation confirmation without consuming the student's semester feedback quota or altering official SRM records. Live submission status is confirmed directly via SRM's official HTML confirmation and `GET /api/v2/feedback/status`.
- **PWA Mobile Theme & Zero-Bezel Fix**:
  - Set `theme_color: "#121212"` and `background_color: "#121212"` in `manifest.json`, exported multi-scheme `viewport` in `layout.tsx`, and set `overscroll-behavior-y: none` in `globals.css`, eliminating bright dodgerblue bezels and status bar artifacts on mobile devices.
- **Desktop Sidebar Sticky Anchor & Isolated Main Scrolling**:
  - `AppShell.tsx` locks the desktop layout to `h-screen w-screen overflow-hidden` with `DesktopSidebar` anchored as `flex-shrink-0 h-[calc(100vh-32px)]`. All page content scrolls strictly inside the single right pane (`overflow-y-auto`), ensuring the sidebar stays permanently stationary regardless of page scroll length.
- **Mobile Calendar Independent List Scrolling & Accordion Grid**:
  - Top mini-calendar grid sits within a single collapsible smooth accordion card.
  - Bottom event list scrolls independently in its own container (`flex-1 min-h-0 overflow-y-auto`).
  - Auto-scrolling to Today on mount smoothly centers Today inside the list without scrolling the top grid out of view.
  - User scrolling smoothly folds the grid into the accordion header rather than abruptly disappearing. All everyday "Regular Academic Working Day" remarks are filtered out.

### 10.15 Extension Portal Injections: Direct PDF Hall Ticket, Exam Seats DB Sync & Cookie Auth Probing
- **Direct PDF Hall Ticket Download (`extension/sp_content.js`)**:
  - Injects a vector-styled `.unfugly-hallticket-pdf-btn` beside the official hall ticket hyperlinks on `StudentHallticket.jsp` and floating on `StudentHallticketinner.jsp`.
  - Seamlessly renders a hidden printable `iframe` loaded with official print CSS (`@page { size: A4 portrait; margin: 8mm; }`), invoking `iframe.contentWindow.print()` for instant 100% vector fidelity PDF generation with zero backend latency or server roundtrips.
- **Exam Seats Extraction & Auto-Sync to Database Overrides**:
  - Automatically parses exam seating tables (Course Code, Date/Session, Hall No, Seat No) upon viewing on Student Portal.
  - Formats keys as `${courseCode}_${dateSession}` (e.g., `21CSC302J_21/11/2026 FN`) and value `{ seatNo, hallNo }`.
  - Persists directly into `localStorage['unfuglyData_' + netId.toLowerCase()].overrides.exam_seats` and `localStorage['unfugly_cached_exam_seats']` for instant webapp consumption.
  - Automatically triggers `POST /api/v2/sync/user-overrides` via `extension/background.js` to persist exam seat overrides to the Supabase database.
- **Session Cookie Capturing & Active SP Auth Probing**:
  - Automatically captures portal session cookies (`JSESSIONID`, `TS9dec798a027`) on authenticated `sp.srmist.edu.in` views.
  - Executes active background probe against `students/report/studentPersonalDetails.jsp` (`iden=17`) to verify session validity.
  - Dispatches validated session cookies to `POST /api/v2/auth/probe-sp` to establish seamless extension authentication without prompting students for credentials.

### 10.16 Academia Elective Polling Queue, Dropdown Auto-Fill & 0.5s Update Replay (`extension/academia/polling.js`, `extension/academia/pollingNetworkHook.js`)
- **Purely Local Per-Slot Priority Queues (`chrome.storage.local`)**:
  - Stores slot-grouped priority queues locally under `unfuglyPollingQueues_${netId}` (`camelCase` schema `{ queues: { [slot]: [{ courseCode, courseTitle, slot, category, credit, maxStrength, addedAt }] }, updatedAt }`), strictly decoupled from `unfuglyData_*` backend sync listeners.
- **My Electives Page Queue Builder (`#Page:My_Electives_18_or_21_Regulation`)**:
  - Parses the offered electives table (`#zc-viewcontainer_My_Electives_18_or_21_Regulation table.TFtable`) dynamically by header names (`Slot`, `Course Code`, `Course Title`, `Category`, `Credit`, `Max Strength`).
  - Injects per-row queue toggle controls directly into `table.TFtable` alongside a collapsible dark-mode floating drawer to reorder priorities (`#1`, `#2`, ...) within each slot, remove items, or clear slot queues.
- **Polling Page Dropdown Automation (`#Page:Course_Registration_Page_18_Regulation`)**:
  - Targets Zoho Creator form `PE_OE_Registration` (`div.subformRow[elname="dataRow"]` inside `Select_your_Courses_here`), which submits all slot rows together via one bottom `Update` button (`POST .../form/PE_OE_Registration/edit`).
  - Reads each row's pre-assigned slot (`.zc-Select_your_Courses_here-Slot`), waits for Zoho's `actiontype: 2` onLoad workflow to finish disabling `Slot` and applying `clear` + `task: 1005 append` on `Course_Code`, opens `.select2-container.zc-Select_your_Courses_here-Course_Code`, matches directly when appended options are already saturated/loaded (including `<= 10` choices where `.select2-search-hidden` hides the input, or empty `[]` lists) or searches by `courseCode` via `#select2-drop input.select2-input` (`keydown` / `input` / `keyup` events), selects the matched option, and automatically falls back down that slot's priority queue if unavailable.
  - Provides a draggable floating dark-mode assistant (`#unfugly-polling-panel`) and an inline horizontal toolbar (`#unfugly-polling-inline-bar`) directly above Zoho's single bottom `Update` button with a direct **"Search Top Priority Available"** trigger that scans every active slot from priority `#1` down so the student only needs to click the single bottom `Update` button (`input[name="update"].zc-live-primary-btn`, highlighted without auto-submitting).
  - Detects Zoho's post-submission completion screen (`"successfully completed the course registration"`) and surfaces a direct **View Confirmation** shortcut to `#Page:Course_Confirmation_Elective_Polling`.
- **Exact `Update` API Capture, 0.5s Auto-Replay & Unavailable Course Fallback (`pollingNetworkHook.js` + `unfuglyPollingCapturedCall_${netId}`)**:
  - A lightweight `MAIN`-world script (`extension/academia/pollingNetworkHook.js`, registered at `document_start`) intercepts the exact `POST` submit XHR/fetch initiated when the student clicks `Update`, forwarding the request snapshot (`url`, `method`, sanitized `headers`, serialized `body`) and live response status to `polling.js` via `CustomEvent`s and persisting it locally per `netId` (`unfuglyPollingCapturedCall_${netId}`).
  - Inside `MAIN` world (preserving identical same-origin cookies/headers), on clicking `Update`, Unfugly arms automatic `0.5s` replay (`500ms` interval, `2500ms` per-request abort timeout, max `3` concurrent hung sockets to avoid stalling HTTP/1.1 connections) if the portal hangs or fails transiently (alongside manual `Replay Every 0.5s`, `Once`, and `Stop Replay` controls). Replay automatically stops upon confirmed Zoho success (clearing stale capture state and syncing same-hash completion refreshes), `401/403` auth failure, or course-unavailability/Deluge `scriptCancelSubmit` rejections (`course_unavailable`)—where Unfugly clears the stale submission and auto-selects the next queued priority course in affected filled slots so the student can simply click `Update` again.

### 10.17 Feedback Fast-Track v2 — Inline Cards, Instant Fill & 1-Call Cache (`extension/common/feedbackFastTrack.js`, `extension/academia/feedbackNetworkHook.js`, `extension/academia/content.js`, `extension/sp/spFeedback.js`)
- **Shared Module (`extension/common/feedbackFastTrack.js`)**: Centralizes `RATING_LABELS`, default rating (`Poor` with inline note `Yes, the default is Poor`), per-rating preset comment placeholders (submitted when the Comments box is left empty since both portals require comments), exact Academia Zoho option IDs, SP inverted rating scale (`1`–`5`), `buildAcademiaEditBody()`, `parseAcademiaEditResponse()`, `validateSpAssessment()`, and `claimIncrementOnce()`.
- **In-Page Cards (Zero Floating Overlays)**:
  - **Academia (`#Course_Feedback`)**: Moves only `.zc-Registration_Number-group` and `.zc-plain1-group` into the left column of a responsive flex hero row inside `columnLayoutOne` and embeds `#unfugly-feedback-panel` directly to its right, keeping all `div.subformRow` tables at full width.
  - **Student Portal (`StaffAssessmentNew.jsp`)**: Embeds `#unfugly-sp-feedback-panel` inside `.card.card-icon > .card-body` to the right of the `Feedback For / Academic Year / Feedback` table via a responsive flex wrapper (disabling actions while waiting for questions or when `#hdnDisplayFormat == '2'`).
- **Side-by-Side Dual Modes** (wrapping cleanly on narrow screens):
  - **`Instant Fill (no review, 2-3s)`**: Direct same-origin inline API call with zero backend cookie storage — Academia posts once to `/form/Student_Feedback_Form/edit` using the `workflow/Student_Feedback_Form` snapshot captured on page load (stripping `actiontype`, preserving `record::status: "nochange"` and `is_Completed: "zc_unchecked"`, checking `alert*` / `scriptCancelSubmit*`); Student Portal validates matching `funValidation()` and posts `FormData(#frmStaffAssessment)` + `ids=3` to `/srmiststudentportal/students/transaction/StaffAssessmentNewInner.jsp` (checking `data.resultstatus == 1`).
  - **`Autofill (can review)`**: Visibly fills all empty ratings and comments and leaves submission to the student. On Academia, `feedbackNetworkHook.js` (`MAIN` world, `document_start`) coalesces and caches the first valid rating `fieldoptions` HTTP 200 response across all 21 rating fields (95–123 calls → **1 call**), eliminating dropped dropdowns and cutting fill time dramatically (tightened `80ms/field` sleeps). On SP, fills all `<select class="clsAnswer">` and `<textarea id="txtRemarks_*">` client-side in `<0.2s`.
- **Single `+1` Submission Increment**: Removed the premature `POST /api/v1/feedback/increment` (`{ count: successCount }`) call from Academia `content.js`. Both portals emit `{ action: 'increment_feedback_count', source, netId? }` (`POST /api/v2/feedback/increment`, strictly `+1`) guarded via `sessionStorage` per `pkValue` (Academia, both Instant Fill and manual `/edit` observer) or appraisal key (SP, both Instant Fill and `#btnConfirm` observer).

---

## 11. Developer Tutorial & Setup Guide

### 11.1 Local Development Workflow
To run the full Unfugly ecosystem locally on your development workstation:

1. **Backend Server (`unfugly-backend`)**:
   ```bash
   cd unfugly-backend
   npm install
   # Ensure .env contains SUPABASE_URL, SUPABASE_KEY, CREDENTIAL_ENCRYPTION_KEY, JWT_SECRET, PORT=3000
   node server.js
   ```
   *Health Check*: `http://localhost:3000/api/v2/health` -> `{ "status": "healthy" }`.

2. **Webapp Client (`webapp`)**:
   ```bash
   cd webapp
   npm install
   # Ensure .env.local contains NEXT_PUBLIC_API_URL=http://localhost:3000
   npm run dev -- -p 3001
   ```
   *Access*: Open `http://localhost:3001` in your browser.

### 11.2 End-to-End Authentication & Scraper Flow
1. **Student Login**: Client calls `POST /api/v2/auth/login-sp` with `netId` and Student Portal password.
2. **Backend Auth**:
   - Backend solves portal captcha via ONNX model in `utils/captchaSolver.js`.
   - Handshakes with `https://sp.srmist.edu.in`.
   - Encrypts password using AES-256-GCM and stores in `profiles.encrypted_sp_password`.
   - Generates and returns student JWT token.
3. **Session Auto-Renewal**:
   - When any scraper hits `youLogin.jsp` or 302 redirect, it retrieves `encrypted_sp_password`, re-authenticates silently, and completes the request seamlessly.
4. **Offline & Scoped Sync**:
   - Students can manually refresh on any page. Backend executes scoped scrapers (`scope=exams`, `scope=gpa`, `scope=calendar`, `scope=all`) avoiding unnecessary portal load.

---

## 12. Planned Enhancements
- ~~**SP Extension Toast Notifications (`extension/sp/sp_content.js`)**: Add unified non-blocking toast notifications to the Student Portal extension UI for sync, session, and action feedback (matching Academia's `displayInfoMessage` pattern, zero emojis).~~ *(Implemented: 1:1 copy of Academia `displayInfoMessage` added to `extension/sp/sp_content.js`)*
- **No Floating Dialog Boxes (Extension UI)**: Replace floating overlay panels/dialog boxes across extension pages with clean inline/embedded page controls so extension tools never cover portal content. *(Academia and SP Feedback Fast-Track implemented inline in v3.0.5; Polling Assistant remains as follow-up.)*

---

## 13. V3 Release Feature Governance & Feature Flags
### 13.1 Authentication, Onboarding & Batch Rules
- **Email OTP Signup:** Prompt user to vault their Academia password if an Academia account exists (verified via Zoho's official endpoint), enabling future sign-in and Academia session sync (timetable, calendar, feedback fast-track, profile photo via legacy non-Playwright fetch, and DB profile population).
- **Direct Academia Sign-In Signup:** Follow the same onboarding and DB profile population flow, and mark the user's email as verified in Supabase `auth.users`.
- **Optional Portal Password:** Users may optionally set a separate Unfugly portal password.
- **New Students (`>= 2030` Batch):** Do **not** have access to Academia (`academia.srmist.edu.in`). Their timetable is only available when synced from Student Portal via the browser extension.
- **Timetable DB Persistence Rule:** In any case where a timetable is fetched (via Student Portal inline sync, Academia inline sync, or webapp session sync), it must be persisted/updated in the backend DB (`push_unified_sync` / `sync` endpoint).
- **Direct SP NetID + Password Login:** Disabled via feature flag (`spPassword`).
- **Report an Issue (`ReportIssueModal.tsx`):** Always enabled and accessible **outside of login** (unauthenticated routes included).

### 13.2 GPA, Profile & Calendar Scope
- **GPA (`/gpa`):** Defaults to manual calculation (credits + expected grades for N subjects) and supports syncing from Student Portal via the extension, storing **per-semester total credits and SGPA** (rather than only a delta).
- **Profile (`/profile`):** Renders whichever profile fields exist in the DB and hides unavailable fields.
- **Calendar (`/calendar`):** Advanced calendar features (24h cache, 10 syncs/day rate limit, semester-scoped class generation, WebCal sync, mobile accordion) are gated OFF via feature flag; only the standard calendar fetched from Academia's calendar table is shown.

### 13.3 Feature-Flagged Modules (Default: `false` / OFF)
- `spPasswordLogin` — Direct SP NetID + password login.
- `exams` — `/exams` page (exam schedule, exam seats, 1-click hall ticket PDF download).
- `odmlPredictor` — Manual OD/ML entry UI and day-order-aware attendance predictor (`odml.ts`).
- `calendarAdvanced` — 24h local calendar cache, 10 syncs/day rate limit, semester-scoped class generation, WebCal sync, and mobile accordion calendar.
- `mobileTutorial` — Interactive spotlight mobile tutorial (`MobileTutorial.tsx`).
- `staffFinderWebapp` — 1-click SRM Staff Finder lookup in the webapp (`staffFinder.ts`).
- `spCaptchaOnnx` — In-browser ONNX SP Captcha Solver (`offscreen.html`, `offscreen.js`, `extension/lib/onnx/*`).
- `spCookieProbeAuth` — SP cookie probe auth (`studentProfile.jsp` -> `POST /api/v2/auth/probe-sp`).
- **Retired Infra:** Cloudflare Smart Placement Relay (`wrangler.toml`) and AWS Lambda SP Relay (`lambda-sp-relay/`) are not required while SP backend auth/scraping is disabled.

### 13.4 Extension Update Changelog & Popup Entry Points
- **Update Changelog (`https://unfugly.app/extension/changelog`):** Publicly accessible changelog page in the webapp with Extension (first) and Webapp sections. `extension/background.js` listens to `chrome.runtime.onInstalled` (`details.reason === 'update'`) and opens `https://unfugly.app/extension/changelog`.
- **Standalone Issue Reporting (`https://unfugly.app/report`):** Publicly accessible page that opens `ReportIssueModal.tsx` without requiring login, submitting `eventType: 'issue_report'` to `POST /api/v2/analytics/track`.
- **Popup Layout (`extension/popup.html`):** Row 1 (`Student Portal`, `Academia`), Row 2 (`eCurricula`, `Web App`), Row 3 (`Changelog`, `Report Issue`), plus `Community` and `Rate on Chrome Web Store`.

### 13.5 SP Google Sign-In Passive Identity Capture (`POST /api/v2/auth/capture-sp-identity`)
- **Extension Capture (`extension/background.js`, `manifest.json` v3.0.6+):** Adds `"webRequest"` (no new Chrome permission warning since `https://*.srmist.edu.in/*` is already granted) with a passive `onBeforeRequest` listener scoped strictly to `POST https://sp.srmist.edu.in/srmiststudentportal/slogin*`. Extracts only the Google `credential` `RS256` ID token JWT (ignores `g_csrf_token` and session cookies) and posts it to `POST /api/v2/auth/capture-sp-identity`.
- **Server Verification (`unfugly-backend/utils/googleIdentity.js`):** Verifies the `RS256` signature against Google's cached JWKS (`https://www.googleapis.com/oauth2/v3/certs`, pure Node `crypto` with zero new deps), checks `iss`, `aud` (pinned when `SP_GOOGLE_CLIENT_ID` is set), `exp`, `nbf`, `hd === 'srmist.edu.in'`, and `email_verified === true`.
- **Strict Claim Mapping & Backfill Policy:**
  - `userNetId` from `email` (`@srmist.edu.in`).
  - `name` from `given_name` + `family_name` (stripping trailing `(RA...)`, falling back to `name` claim).
  - `registrationNo` from `(RA...)` in `family_name` (falling back to `name`).
  - Intentionally **skips** `batch_year` (cannot infer from `RA<YY>+4`, e.g., `RA24` M.Tech Integrated graduates in `2029`; stays `null` until verified by SP/Academia) and **skips** Google `picture` (default name-initials avatar).
  - Resolves via `ensureIdentity()` and fills only missing/`null` fields on `profiles`; leaves legacy `user_logs` untouched.
  - Mints and returns an `extensionToken` (`signExtensionToken`) stored by the extension in `chrome.storage.local` as `unfuglyExtensionToken`. SP tokens (`sp_extension`, `sp_google_extension`) use a hardcoded `5m` idle TTL with no new env var; `extension/sp/sp_content.js` rolls the token forward via `POST /api/v2/auth/refresh-sp-token` every `60s` only while the student is active (`< 4m` since last interaction), and `extension/background.js` / `sp_content.js` clear `unfuglyExtensionToken` immediately on `Logout.jsp` or login pages. Academia extension requests authenticate server-side via `x-academia-cookies` (`verifyAcademiaSession`), and `academia_extension` JWTs keep `24h`. Webapp PWA JWT TTL (`20d`) remains unchanged.
- **Extension Push Backfill (`POST /api/v2/sync/extension-push`):** Always invokes `ensureIdentity()` before updating `profiles` so stray legacy accounts (present only in `user_logs`) are healed on return. Applies fill-only-null updates for `name`, `registration_no`, `programme_branch`, and `batch_year` (validated `2000..2100`), updates `section` and `semester` (`1..12`) when changed, updates `last_seen_at`/`updated_at` even without `profileData`, and leaves `user_logs` untouched.







