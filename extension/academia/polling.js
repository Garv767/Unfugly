// extension/academia/polling.js
// Elective Polling Queue Manager (My Electives page) and Slot Dropdown Auto-Fill (Polling page).
// Stores per-slot priority queues locally in chrome.storage.local under camelCase keys.

(function (global) {
    'use strict';

    const ELECTIVES_HASHES = ['My_Electives_18_or_21_Regulation', 'My_Electives'];
    const POLLING_HASHES = [
        'Course_Registration_Page_18_Regulation',
        'Course_Registration_Page_New_Regulation',
        'Form:PE_OE_Registration'
    ];

    const PANEL_ID = 'unfugly-polling-panel';
    const INLINE_BAR_ID = 'unfugly-polling-inline-bar';
    const STYLE_ID = 'unfugly-polling-styles';
    const STORAGE_PREFIX = 'unfuglyPollingQueues_';
    const CAPTURED_STORAGE_PREFIX = 'unfuglyPollingCapturedCall_';
    const CAPTURE_EVENT = 'unfugly:polling-api-captured';
    const RESPONSE_EVENT = 'unfugly:polling-api-response';
    const REPLAY_COMMAND_EVENT = 'unfugly:polling-replay-command';
    const REPLAY_INTERVAL_MS = 500;
    const REPLAY_TIMEOUT_MS = 2500;
    const PLACEHOLDER_VALUES = new Set(['', 'select', '-select-', '--select--', 'none']);

    const state = {
        activeMode: null, // 'electives' | 'polling' | null
        activeHash: '',
        collapsed: false,
        selectedSlotTab: '',
        runToken: 0,
        isRunning: false,
        overwriteExisting: false,
        electivesCourses: [], // parsed rows from My Electives table
        slotStatuses: {}, // { [slot]: { status, text, activeIndex, matchedText, triedCodes } }
        lastAutoFilledHash: '',
        containerObserver: null,
        capturedCall: null, // { captureId, url, method, headers, body, summary, capturedAt, lastOutcome }
        replayActive: false,
        autoReplayOnSubmit: true,
        autoReplayGraceTimer: null,
        replayAutoStop: true,
        handlingUnavailable: false,
        replayAttempts: 0,
        replayInFlightCount: 0,
        replayLastStatusText: '',
        replayLastStatusTone: 'neutral', // 'neutral' | 'running' | 'success' | 'error'
        replayHistory: [],
        netListenersBound: false,
        panelPosition: null, // { left, top } once dragged by user
        dragSession: null,
        dragListenersBound: false
    };

    const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    /**
     * Escapes HTML special characters for safe template insertion.
     */
    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    /**
     * Escapes regex metacharacters in a string.
     */
    function escapeRegex(value) {
        return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    /**
     * Normalizes text extracted from DOM cells or Select2 labels.
     */
    function cleanText(value) {
        return String(value ?? '')
            .replace(/\u00a0/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    /**
     * Normalizes slot identifier (e.g., "a" -> "A", "Slot A" -> "A").
     */
    function normalizeSlot(rawSlot) {
        const cleaned = cleanText(rawSlot).toUpperCase().replace(/^SLOT\s*[:\-]?\s*/i, '');
        return cleaned;
    }

    /**
     * Normalizes course code string.
     */
    function normalizeCourseCode(rawCode) {
        return cleanText(rawCode).toUpperCase();
    }

    /**
     * Checks whether a Select2 chosen label represents an empty/unselected state.
     */
    function isPlaceholderChoice(text) {
        return PLACEHOLDER_VALUES.has(cleanText(text).toLowerCase());
    }

    /**
     * Resolves current timestamp using shared UnfuglySchema helper when available.
     */
    function getTimestamp() {
        if (global.UnfuglySchema && typeof global.UnfuglySchema.getIstTimestamp === 'function') {
            return global.UnfuglySchema.getIstTimestamp();
        }
        return new Date().toISOString();
    }

    /**
     * Resolves the current student's NetID from Academia's navbar, falling back to 'default'.
     */
    function getCurrentNetId() {
        try {
            if (typeof global.getNetId === 'function') {
                const netId = global.getNetId();
                if (netId) return cleanText(netId).toLowerCase();
            }
            const el = document.querySelector('#zc-account-settings > a > span.navbar_user_name');
            if (el && el.textContent) {
                return cleanText(el.textContent).toLowerCase() || 'default';
            }
        } catch (_) {}
        return 'default';
    }

    function getStorageKey(netId) {
        return `${STORAGE_PREFIX}${(netId || getCurrentNetId()).toLowerCase()}`;
    }

    function getCapturedStorageKey(netId) {
        return `${CAPTURED_STORAGE_PREFIX}${(netId || getCurrentNetId()).toLowerCase()}`;
    }

    /**
     * Reads a JSON object from chrome.storage.local (falling back to localStorage in non-extension contexts).
     */
    async function readLocalStorageKey(key) {
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            const res = await chrome.storage.local.get(key);
            return res ? res[key] || null : null;
        }
        if (typeof localStorage !== 'undefined') {
            try {
                return JSON.parse(localStorage.getItem(key) || 'null');
            } catch (_) {
                return null;
            }
        }
        return null;
    }

    /**
     * Persists or removes a JSON object in chrome.storage.local (with localStorage fallback).
     */
    async function writeLocalStorageKey(key, payload) {
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            if (payload === null) {
                if (typeof chrome.storage.local.remove === 'function') {
                    await chrome.storage.local.remove(key);
                } else {
                    await chrome.storage.local.set({ [key]: null });
                }
            } else {
                await chrome.storage.local.set({ [key]: payload });
            }
            return;
        }
        if (typeof localStorage !== 'undefined') {
            if (payload === null) {
                localStorage.removeItem(key);
            } else {
                localStorage.setItem(key, JSON.stringify(payload));
            }
        }
    }

    /**
     * Displays toast feedback using content.js displayInfoMessage when available.
     */
    function notifyUser(message, type = 'info', duration = 3000) {
        if (typeof global.displayInfoMessage === 'function') {
            global.displayInfoMessage(message, duration, type);
        }
    }

    /**
     * Returns clean inline Lucide-style vector SVGs (strictly zero emojis).
     */
    function svgIcon(name, size = 14) {
        const common = `width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block;flex-shrink:0;"`;
        switch (name) {
            case 'layers':
                return `<svg ${common}><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>`;
            case 'plus':
                return `<svg ${common}><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>`;
            case 'check':
                return `<svg ${common}><polyline points="20 6 9 17 4 12"></polyline></svg>`;
            case 'chevronUp':
                return `<svg ${common}><polyline points="18 15 12 9 6 15"></polyline></svg>`;
            case 'chevronDown':
                return `<svg ${common}><polyline points="6 9 12 15 18 9"></polyline></svg>`;
            case 'chevronRight':
                return `<svg ${common}><polyline points="9 18 15 12 9 6"></polyline></svg>`;
            case 'trash':
                return `<svg ${common}><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path></svg>`;
            case 'play':
                return `<svg ${common}><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>`;
            case 'stop':
                return `<svg ${common}><rect x="6" y="6" width="12" height="12" rx="1"></rect></svg>`;
            case 'refresh':
                return `<svg ${common}><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>`;
            case 'skipForward':
                return `<svg ${common}><polygon points="5 4 15 12 5 20 5 4"></polygon><line x1="19" y1="5" x2="19" y2="19"></line></svg>`;
            case 'minimize':
                return `<svg ${common}><line x1="5" y1="12" x2="19" y2="12"></line></svg>`;
            case 'close':
                return `<svg ${common}><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;
            case 'arrowRight':
                return `<svg ${common}><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>`;
            case 'repeat':
                return `<svg ${common}><polyline points="17 1 21 5 17 9"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 19 7 15"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg>`;
            case 'search':
                return `<svg ${common}><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>`;
            case 'radio':
                return `<svg ${common}><circle cx="12" cy="12" r="2"></circle><path d="M16.24 7.76a6 6 0 0 1 0 8.49"></path><path d="M7.76 16.24a6 6 0 0 1 0-8.49"></path></svg>`;
            case 'alert':
            default:
                return `<svg ${common}><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`;
        }
    }

    /**
     * Reads polling queues from chrome.storage.local (with in-memory/localStorage fallback for tests).
     */
    async function loadQueueData(netId) {
        const stored = await readLocalStorageKey(getStorageKey(netId));

        const queues = {};
        if (stored && stored.queues && typeof stored.queues === 'object') {
            Object.keys(stored.queues).forEach((slotKey) => {
                const normSlot = normalizeSlot(slotKey);
                const list = Array.isArray(stored.queues[slotKey]) ? stored.queues[slotKey] : [];
                if (normSlot && list.length > 0) {
                    queues[normSlot] = list.map((item) => ({
                        courseCode: normalizeCourseCode(item.courseCode),
                        courseTitle: cleanText(item.courseTitle),
                        slot: normSlot,
                        category: cleanText(item.category),
                        credit: cleanText(item.credit),
                        maxStrength: cleanText(item.maxStrength),
                        addedAt: item.addedAt || ''
                    }));
                }
            });
        }

        return {
            queues,
            updatedAt: stored?.updatedAt || ''
        };
    }

    /**
     * Persists normalized queues back to chrome.storage.local.
     */
    async function saveQueueData(queues, netId) {
        const key = getStorageKey(netId);
        const sanitizedQueues = {};

        Object.keys(queues || {}).sort().forEach((slotKey) => {
            const normSlot = normalizeSlot(slotKey);
            const items = Array.isArray(queues[slotKey]) ? queues[slotKey] : [];
            if (normSlot && items.length > 0) {
                sanitizedQueues[normSlot] = items;
            }
        });

        const payload = {
            queues: sanitizedQueues,
            updatedAt: getTimestamp()
        };

        await writeLocalStorageKey(key, payload);
        return payload;
    }

    /**
     * Loads the last captured polling Update API request for the active NetID.
     */
    async function loadCapturedCall(netId) {
        const stored = await readLocalStorageKey(getCapturedStorageKey(netId));
        if (!stored || !stored.url) return null;
        return {
            captureId: stored.captureId || '',
            url: String(stored.url),
            method: String(stored.method || 'POST').toUpperCase(),
            headers: stored.headers && typeof stored.headers === 'object' ? { ...stored.headers } : {},
            body: String(stored.body || ''),
            summary: cleanText(stored.summary),
            capturedAt: stored.capturedAt || '',
            lastOutcome: stored.lastOutcome || ''
        };
    }

    /**
     * Saves the captured polling Update API request locally per NetID.
     */
    async function saveCapturedCall(callRecord, netId) {
        const key = getCapturedStorageKey(netId);
        if (!callRecord) {
            await writeLocalStorageKey(key, null);
            return null;
        }
        const normalized = {
            captureId: callRecord.captureId || '',
            url: String(callRecord.url || ''),
            method: String(callRecord.method || 'POST').toUpperCase(),
            headers: callRecord.headers && typeof callRecord.headers === 'object' ? { ...callRecord.headers } : {},
            body: String(callRecord.body || ''),
            summary: cleanText(callRecord.summary),
            capturedAt: callRecord.capturedAt || getTimestamp(),
            lastOutcome: cleanText(callRecord.lastOutcome)
        };
        await writeLocalStorageKey(key, normalized);
        return normalized;
    }

    /**
     * Summarizes a captured Zoho PE_OE_Registration payload using active DOM slot labels when available.
     */
    function summarizeCapturedPayload(bodyText, rows = []) {
        const parts = [];
        if (Array.isArray(rows) && rows.length > 0) {
            rows.forEach((row) => {
                if (row.currentSelection) {
                    parts.push(`Slot ${row.slot}: ${row.currentSelection}`);
                }
            });
        }
        if (parts.length > 0) {
            return parts.join(' | ');
        }
        try {
            const params = new URLSearchParams(String(bodyText || ''));
            const subformRaw = params.get('Select_your_Courses_here');
            if (subformRaw) {
                const arr = JSON.parse(subformRaw);
                if (Array.isArray(arr)) {
                    const filledCount = arr.filter((r) => cleanText(r.Course_Code)).length;
                    return `${arr.length} subform row(s) (${filledCount} course selected)`;
                }
            }
        } catch (_) {}
        return 'PE_OE_Registration form submit payload';
    }

    /**
     * Checks whether a Zoho validation/error message indicates course unavailability or full seats (vs auth/CSRF issues).
     */
    function isCourseUnavailableMessage(text, fieldKeys = [], rows = []) {
        const cleaned = cleanText(text);
        if (!cleaned && (!fieldKeys || fieldKeys.length === 0)) return false;

        // Session/auth/CSRF failures must stop replay without skipping priority courses
        if (/\b(session\s*expired|login\s*again|unauthorized|forbidden|csrf|zccpn|re-?login)\b/i.test(cleaned)) {
            return false;
        }

        if (
            /not\s+avail|unavailable|no\s+vacanc|vacanc|seat|full|quota|exhaust|limit|capaci|max\s*strength|exceed|closed|not\s+offered|not\s+allowed|already\s+(?:taken|registered|enrolled|selected)|slot\s*conflict|clash/i.test(
                cleaned
            )
        ) {
            return true;
        }

        const upperText = cleaned.toUpperCase();
        if (Array.isArray(rows) && rows.some((r) => r.currentSelection && upperText.includes(normalizeCourseCode(r.currentSelection.split(' ')[0])))) {
            return true;
        }

        return Array.isArray(fieldKeys) && fieldKeys.some((k) => /Course_Code|Select_your_Courses_here/i.test(String(k)));
    }

    /**
     * Recursively collects matching keys and values from Zoho Creator submission JSON.
     */
    function collectZohoJsonEntries(node, prefixes, out = []) {
        if (!node || typeof node !== 'object') return out;
        if (Array.isArray(node)) {
            node.forEach((item) => collectZohoJsonEntries(item, prefixes, out));
            return out;
        }
        Object.keys(node).forEach((key) => {
            const val = node[key];
            if (prefixes.some((p) => key.startsWith(p))) {
                if (typeof val === 'string' && cleanText(val)) {
                    out.push({ key, message: cleanText(val) });
                } else if (val && typeof val === 'object') {
                    Object.keys(val).forEach((nestedKey) => {
                        const nested = val[nestedKey];
                        if (typeof nested === 'string' && cleanText(nested)) {
                            out.push({ key: nestedKey, message: cleanText(nested) });
                        } else if (nested && typeof nested === 'object') {
                            Object.keys(nested).forEach((leafKey) => {
                                const leaf = nested[leafKey];
                                if (typeof leaf === 'string' && cleanText(leaf)) {
                                    out.push({ key: leafKey, message: cleanText(leaf) });
                                }
                            });
                        }
                    });
                }
            } else if (val && typeof val === 'object') {
                collectZohoJsonEntries(val, prefixes, out);
            }
        });
        return out;
    }

    /**
     * Checks whether a Zoho Creator submission response explicitly cancelled submit via Deluge script.
     */
    function hasZohoScriptCancelSubmit(node) {
        if (!node || typeof node !== 'object') return false;
        if (Array.isArray(node)) {
            return node.some((item) => hasZohoScriptCancelSubmit(item));
        }
        return Object.keys(node).some((key) => {
            const val = node[key];
            if (key.startsWith('scriptCancelSubmit')) {
                return val === true || String(val).toLowerCase() === 'true';
            }
            return val && typeof val === 'object' ? hasZohoScriptCancelSubmit(val) : false;
        });
    }

    /**
     * Classifies a captured/replayed Update HTTP response as success, course unavailability, Zoho error, auth error, or transient retryable failure.
     */
    function classifyZohoSubmitResponse(detail, rows = []) {
        const status = Number(detail?.status || 0);
        const aborted = Boolean(detail?.aborted);
        const errorText = cleanText(detail?.error);
        const rawText = String(detail?.responseText || '');
        const lowerText = rawText.toLowerCase();

        if (aborted || status === 0) {
            return {
                kind: 'transient',
                tone: 'error',
                label: errorText || 'No response / timeout'
            };
        }

        if (status === 401 || status === 403) {
            return {
                kind: 'auth_error',
                tone: 'error',
                label: `HTTP ${status} (Session / CSRF expired)`
            };
        }

        if (status >= 500 || status === 429 || status >= 400) {
            return {
                kind: 'transient',
                tone: 'error',
                label: `HTTP ${status} (${errorText || 'Server busy'})`
            };
        }

        // HTTP 2xx: inspect Zoho JSON or HTML responses
        let parsedJson = null;
        const trimmed = rawText.trim();
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
            try {
                parsedJson = JSON.parse(trimmed);
            } catch (_) {
                parsedJson = null;
            }
        }

        if (parsedJson) {
            const errorEntries = collectZohoJsonEntries(parsedJson, [
                'errors',
                'errorList',
                'errorMsg',
                'fieldAlert',
                'alert',
                'msg'
            ]);
            const infoEntries = collectZohoJsonEntries(parsedJson, ['info']);
            const isCanceled = hasZohoScriptCancelSubmit(parsedJson);
            const successEntries = collectZohoJsonEntries(parsedJson, ['success', 'successmsg']);

            if (errorEntries.length > 0 || isCanceled || (infoEntries.length > 0 && successEntries.length === 0)) {
                const combinedEntries = [...errorEntries, ...infoEntries];
                const combined = combinedEntries.map((e) => e.message).join(' | ') || 'Submission cancelled by Zoho';
                const fieldKeys = combinedEntries.map((e) => e.key);
                const unavailable = isCourseUnavailableMessage(combined, fieldKeys, rows);
                return {
                    kind: unavailable ? 'course_unavailable' : 'zoho_error',
                    tone: 'error',
                    rawMessage: combined,
                    fieldKeys,
                    label: `HTTP ${status}: ${(combinedEntries[0] && combinedEntries[0].message) || combined}`
                };
            }
            if (successEntries.length > 0) {
                return {
                    kind: 'success',
                    tone: 'success',
                    label: `HTTP ${status}: ${successEntries[0].message}`
                };
            }
        }

        if (
            lowerText.includes('successfully completed the course registration') ||
            lowerText.includes('data added successfully') ||
            lowerText.includes('data updated successfully')
        ) {
            return {
                kind: 'success',
                tone: 'success',
                label: `HTTP ${status}: Update confirmed`
            };
        }

        const plainBody = trimmed.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (plainBody && isCourseUnavailableMessage(plainBody, [], rows)) {
            return {
                kind: 'course_unavailable',
                tone: 'error',
                rawMessage: plainBody,
                fieldKeys: [],
                label: `HTTP ${status}: ${plainBody.slice(0, 120)}`
            };
        }

        return {
            kind: 'transient',
            tone: 'neutral',
            label: `HTTP ${status} (${trimmed ? 'Unexpected response' : 'Empty response'})`
        };
    }

    async function toggleCourseInQueue(course) {
        const slot = normalizeSlot(course.slot);
        const courseCode = normalizeCourseCode(course.courseCode);
        if (!slot || !courseCode) return { action: 'noop', queues: {} };

        const data = await loadQueueData();
        const queues = { ...data.queues };
        const currentList = Array.isArray(queues[slot]) ? [...queues[slot]] : [];
        const existingIndex = currentList.findIndex((c) => normalizeCourseCode(c.courseCode) === courseCode);

        let action = 'added';
        if (existingIndex >= 0) {
            currentList.splice(existingIndex, 1);
            action = 'removed';
        } else {
            currentList.push({
                courseCode,
                courseTitle: cleanText(course.courseTitle),
                slot,
                category: cleanText(course.category),
                credit: cleanText(course.credit),
                maxStrength: cleanText(course.maxStrength),
                addedAt: getTimestamp()
            });
        }

        if (currentList.length > 0) {
            queues[slot] = currentList;
        } else {
            delete queues[slot];
        }

        const saved = await saveQueueData(queues);
        return { action, queues: saved.queues };
    }

    async function moveCourseInQueue(slot, index, delta) {
        const normSlot = normalizeSlot(slot);
        const data = await loadQueueData();
        const queues = { ...data.queues };
        const list = Array.isArray(queues[normSlot]) ? [...queues[normSlot]] : [];
        const targetIndex = index + delta;
        if (index < 0 || index >= list.length || targetIndex < 0 || targetIndex >= list.length) {
            return queues;
        }
        const [moved] = list.splice(index, 1);
        list.splice(targetIndex, 0, moved);
        queues[normSlot] = list;
        const saved = await saveQueueData(queues);
        return saved.queues;
    }

    async function removeCourseFromQueue(slot, courseCode) {
        const normSlot = normalizeSlot(slot);
        const normCode = normalizeCourseCode(courseCode);
        const data = await loadQueueData();
        const queues = { ...data.queues };
        const list = Array.isArray(queues[normSlot]) ? queues[normSlot] : [];
        const next = list.filter((c) => normalizeCourseCode(c.courseCode) !== normCode);
        if (next.length > 0) {
            queues[normSlot] = next;
        } else {
            delete queues[normSlot];
        }
        const saved = await saveQueueData(queues);
        return saved.queues;
    }

    async function clearSlotQueue(slot) {
        const normSlot = normalizeSlot(slot);
        const data = await loadQueueData();
        const queues = { ...data.queues };
        delete queues[normSlot];
        const saved = await saveQueueData(queues);
        return saved.queues;
    }

    /**
     * Injects scoped styles once into the document head.
     */
    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;

        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
            #${PANEL_ID} {
                position: fixed;
                top: 18px;
                right: 18px;
                z-index: 2147483640;
                width: 372px;
                max-width: calc(100vw - 24px);
                max-height: calc(100vh - 36px);
                display: flex;
                flex-direction: column;
                background: #111318;
                color: #e5e7eb;
                border: 1px solid rgba(255, 255, 255, 0.1);
                border-radius: 14px;
                box-shadow: 0 18px 48px rgba(0, 0, 0, 0.55);
                font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                font-size: 12px;
                line-height: 1.4;
                overflow: hidden;
                transition: transform 0.18s ease, opacity 0.18s ease, width 0.18s ease;
            }
            #${PANEL_ID}.is-collapsed {
                width: auto;
                min-width: 210px;
            }
            #${PANEL_ID} * {
                box-sizing: border-box;
            }
            .unfugly-poll-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 10px;
                padding: 12px 14px;
                background: linear-gradient(135deg, rgba(59, 130, 246, 0.18), rgba(16, 185, 129, 0.1));
                border-bottom: 1px solid rgba(255, 255, 255, 0.08);
                cursor: grab;
                user-select: none;
            }
            .unfugly-poll-header.is-dragging {
                cursor: grabbing;
            }
            .unfugly-poll-title-wrap {
                display: flex;
                align-items: center;
                gap: 8px;
                min-width: 0;
            }
            .unfugly-poll-badge-icon {
                width: 26px;
                height: 26px;
                border-radius: 8px;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                background: rgba(59, 130, 246, 0.22);
                border: 1px solid rgba(96, 165, 250, 0.35);
                color: #93c5fd;
                flex-shrink: 0;
            }
            .unfugly-poll-title {
                margin: 0;
                font-size: 13px;
                font-weight: 700;
                color: #ffffff;
                letter-spacing: 0.2px;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            .unfugly-poll-subtitle {
                font-size: 10.5px;
                color: #9ca3af;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            .unfugly-poll-header-actions {
                display: flex;
                align-items: center;
                gap: 4px;
                flex-shrink: 0;
            }
            .unfugly-poll-icon-btn {
                width: 26px;
                height: 26px;
                border-radius: 7px;
                border: 1px solid rgba(255, 255, 255, 0.08);
                background: rgba(255, 255, 255, 0.04);
                color: #cbd5e1;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                cursor: pointer;
                padding: 0;
                transition: background 0.15s ease, color 0.15s ease;
            }
            .unfugly-poll-icon-btn:hover {
                background: rgba(255, 255, 255, 0.12);
                color: #ffffff;
            }
            .unfugly-poll-body {
                display: flex;
                flex-direction: column;
                gap: 10px;
                padding: 12px 14px;
                overflow-y: auto;
                max-height: calc(100vh - 110px);
            }
            #${PANEL_ID}.is-collapsed .unfugly-poll-body {
                display: none;
            }
            .unfugly-poll-tabs {
                display: flex;
                flex-wrap: wrap;
                gap: 6px;
            }
            .unfugly-poll-tab {
                border: 1px solid rgba(255, 255, 255, 0.1);
                background: #171a21;
                color: #9ca3af;
                border-radius: 8px;
                padding: 5px 10px;
                font-size: 11px;
                font-weight: 600;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 5px;
                transition: all 0.15s ease;
            }
            .unfugly-poll-tab:hover {
                background: #1f2430;
                color: #f3f4f6;
            }
            .unfugly-poll-tab.is-active {
                background: rgba(59, 130, 246, 0.18);
                border-color: rgba(96, 165, 250, 0.55);
                color: #93c5fd;
            }
            .unfugly-poll-tab-count {
                font-size: 10px;
                padding: 1px 5px;
                border-radius: 999px;
                background: rgba(255, 255, 255, 0.08);
                color: #e5e7eb;
            }
            .unfugly-poll-list {
                display: flex;
                flex-direction: column;
                gap: 7px;
            }
            .unfugly-poll-card {
                background: #171a21;
                border: 1px solid rgba(255, 255, 255, 0.08);
                border-radius: 10px;
                padding: 9px 10px;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 8px;
                transition: border-color 0.15s ease, background 0.15s ease;
            }
            .unfugly-poll-card:hover {
                border-color: rgba(255, 255, 255, 0.16);
                background: #1b1f28;
            }
            .unfugly-poll-card-main {
                display: flex;
                align-items: flex-start;
                gap: 8px;
                min-width: 0;
                flex: 1;
            }
            .unfugly-poll-rank {
                min-width: 24px;
                height: 22px;
                padding: 0 5px;
                border-radius: 6px;
                background: rgba(59, 130, 246, 0.16);
                border: 1px solid rgba(59, 130, 246, 0.35);
                color: #93c5fd;
                font-size: 10.5px;
                font-weight: 700;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                flex-shrink: 0;
            }
            .unfugly-poll-card-info {
                min-width: 0;
                flex: 1;
            }
            .unfugly-poll-code {
                font-weight: 700;
                font-size: 12px;
                color: #ffffff;
                letter-spacing: 0.2px;
            }
            .unfugly-poll-name {
                font-size: 11px;
                color: #cbd5e1;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            .unfugly-poll-meta {
                font-size: 10px;
                color: #94a3b8;
                margin-top: 2px;
            }
            .unfugly-poll-card-actions {
                display: flex;
                align-items: center;
                gap: 3px;
                flex-shrink: 0;
            }
            .unfugly-poll-mini-btn {
                width: 24px;
                height: 24px;
                border-radius: 6px;
                border: 1px solid rgba(255, 255, 255, 0.08);
                background: #111318;
                color: #cbd5e1;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                cursor: pointer;
                padding: 0;
                transition: all 0.15s ease;
            }
            .unfugly-poll-mini-btn:hover:not(:disabled) {
                background: #252a36;
                color: #ffffff;
                border-color: rgba(255, 255, 255, 0.2);
            }
            .unfugly-poll-mini-btn.is-danger:hover:not(:disabled) {
                background: rgba(239, 68, 68, 0.2);
                border-color: rgba(239, 68, 68, 0.45);
                color: #fca5a5;
            }
            .unfugly-poll-mini-btn:disabled {
                opacity: 0.3;
                cursor: not-allowed;
            }
            .unfugly-poll-empty {
                padding: 16px 12px;
                text-align: center;
                color: #94a3b8;
                background: #171a21;
                border: 1px dashed rgba(255, 255, 255, 0.12);
                border-radius: 10px;
                font-size: 11.5px;
            }
            .unfugly-poll-footer {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 8px;
                padding-top: 8px;
                border-top: 1px solid rgba(255, 255, 255, 0.08);
            }
            .unfugly-poll-btn {
                border-radius: 8px;
                border: 1px solid rgba(255, 255, 255, 0.12);
                background: #1e222b;
                color: #e5e7eb;
                font-size: 11.5px;
                font-weight: 600;
                padding: 7px 11px;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                gap: 6px;
                transition: all 0.15s ease;
            }
            .unfugly-poll-btn:hover:not(:disabled) {
                background: #272c37;
                color: #ffffff;
            }
            .unfugly-poll-btn:disabled {
                opacity: 0.45;
                cursor: not-allowed;
            }
            .unfugly-poll-btn-primary {
                background: linear-gradient(135deg, #2563eb, #1d4ed8);
                border-color: rgba(96, 165, 250, 0.45);
                color: #ffffff;
                flex: 1;
            }
            .unfugly-poll-btn-primary:hover:not(:disabled) {
                background: linear-gradient(135deg, #3b82f6, #2563eb);
            }
            .unfugly-poll-btn-danger {
                background: rgba(239, 68, 68, 0.16);
                border-color: rgba(239, 68, 68, 0.4);
                color: #fca5a5;
            }
            .unfugly-poll-btn-danger:hover:not(:disabled) {
                background: rgba(239, 68, 68, 0.28);
                color: #ffffff;
            }
            .unfugly-poll-btn-sm {
                padding: 4px 8px;
                font-size: 10.5px;
                border-radius: 6px;
            }
            .unfugly-poll-row-btn {
                border-radius: 6px;
                border: 1px solid rgba(59, 130, 246, 0.45);
                background: #172554;
                color: #bfdbfe;
                font-size: 11px;
                font-weight: 600;
                padding: 4px 9px;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 5px;
                white-space: nowrap;
                font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
                transition: all 0.15s ease;
            }
            .unfugly-poll-row-btn:hover {
                background: #1e3a8a;
                color: #ffffff;
            }
            .unfugly-poll-row-btn.is-queued {
                background: #064e3b;
                border-color: rgba(16, 185, 129, 0.55);
                color: #a7f3d0;
            }
            .unfugly-poll-row-btn.is-queued:hover {
                background: #7f1d1d;
                border-color: rgba(239, 68, 68, 0.55);
                color: #fecaca;
            }
            .unfugly-poll-status-pill {
                display: inline-flex;
                align-items: center;
                gap: 4px;
                padding: 2px 7px;
                border-radius: 999px;
                font-size: 10px;
                font-weight: 600;
                border: 1px solid rgba(255, 255, 255, 0.1);
                background: #111318;
                color: #cbd5e1;
            }
            .unfugly-poll-status-pill.is-success {
                background: rgba(16, 185, 129, 0.16);
                border-color: rgba(16, 185, 129, 0.45);
                color: #6ee7b7;
            }
            .unfugly-poll-status-pill.is-running {
                background: rgba(245, 158, 11, 0.16);
                border-color: rgba(245, 158, 11, 0.45);
                color: #fcd34d;
            }
            .unfugly-poll-status-pill.is-error {
                background: rgba(239, 68, 68, 0.16);
                border-color: rgba(239, 68, 68, 0.45);
                color: #fca5a5;
            }
            .unfugly-poll-checkbox-row {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 8px;
                padding: 6px 10px;
                background: #171a21;
                border-radius: 8px;
                border: 1px solid rgba(255, 255, 255, 0.06);
                font-size: 11px;
                color: #cbd5e1;
            }
            .unfugly-poll-checkbox-row label {
                display: flex;
                align-items: center;
                gap: 7px;
                cursor: pointer;
                margin: 0;
                font-weight: 500;
            }
            .unfugly-poll-update-ready {
                outline: 3px solid rgba(16, 185, 129, 0.85) !important;
                box-shadow: 0 0 0 6px rgba(16, 185, 129, 0.25), 0 0 18px rgba(16, 185, 129, 0.45) !important;
                transition: box-shadow 0.2s ease, outline 0.2s ease;
            }
            #${INLINE_BAR_ID} {
                margin: 12px 0;
                padding: 11px 14px;
                border-radius: 12px;
                background: linear-gradient(135deg, #111318, #161b26);
                border: 1px solid rgba(59, 130, 246, 0.35);
                color: #e5e7eb;
                font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                font-size: 12px;
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                justify-content: space-between;
                gap: 10px;
                box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
            }
            #${INLINE_BAR_ID} * {
                box-sizing: border-box;
            }
            .unfugly-poll-replay-box {
                background: #151923;
                border: 1px solid rgba(255, 255, 255, 0.1);
                border-radius: 10px;
                padding: 9px 10px;
                display: flex;
                flex-direction: column;
                gap: 7px;
            }
            .unfugly-poll-replay-log {
                font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
                font-size: 10px;
                color: #94a3b8;
                background: #0d1016;
                border: 1px solid rgba(255, 255, 255, 0.06);
                border-radius: 6px;
                padding: 6px 8px;
                max-height: 76px;
                overflow-y: auto;
                line-height: 1.45;
            }
        `;
        document.head.appendChild(style);
    }

    /**
     * Checks if the hash matches an Electives listing page.
     */
    function isElectivesHash(hash) {
        const h = String(hash || '');
        return ELECTIVES_HASHES.some((target) => h.includes(target));
    }

    /**
     * Checks if the hash matches the Polling / Course Registration page.
     */
    function isPollingHash(hash) {
        const h = String(hash || '');
        return POLLING_HASHES.some((target) => h.includes(target));
    }

    /**
     * Dispatches a replay control command to MAIN-world pollingNetworkHook.js.
     */
    function dispatchReplayCommand(detail) {
        try {
            global.dispatchEvent(new CustomEvent(REPLAY_COMMAND_EVENT, { detail }));
        } catch (_) {}
    }

    function clearAutoReplayGraceTimer() {
        if (state.autoReplayGraceTimer !== null) {
            clearTimeout(state.autoReplayGraceTimer);
            state.autoReplayGraceTimer = null;
        }
    }

    /**
     * Resolves which slot rows should advance to their next queued course when Zoho rejects an unavailable course.
     */
    function resolveUnavailableSlotTargets(errorText, rows, queues) {
        const upperErr = String(errorText || '').toUpperCase();
        const filledRows = (rows || []).filter((r) => !isPlaceholderChoice(r.currentSelection));
        const activeRows = filledRows.length > 0 ? filledRows : rows || [];
        const candidates = [];

        activeRows.forEach((row) => {
            const slotQueue = queues[row.slot] || [];
            if (slotQueue.length === 0) return;

            const statusIdx = state.slotStatuses[row.slot]?.activeIndex;
            let currentIdx = typeof statusIdx === 'number' && statusIdx >= 0 ? statusIdx : -1;
            if (currentIdx < 0 && row.currentSelection) {
                currentIdx = slotQueue.findIndex((item) =>
                    doesOptionMatchCourseCode(row.currentSelection, item.courseCode)
                );
            }
            if (currentIdx < 0) currentIdx = 0;

            const currentItem = slotQueue[currentIdx];
            const matchesCode = currentItem && upperErr.includes(normalizeCourseCode(currentItem.courseCode));
            const matchesSlot = new RegExp(`(?:^|[^A-Z0-9])SLOT\\s*${escapeRegex(row.slot)}(?:$|[^A-Z0-9])`).test(upperErr);

            candidates.push({
                rowInfo: row,
                slotQueue,
                currentIdx,
                nextIdx: currentIdx + 1,
                isExplicitMatch: Boolean(matchesCode || matchesSlot)
            });
        });

        const explicit = candidates.filter((c) => c.isExplicitMatch);
        return explicit.length > 0 ? explicit : candidates;
    }

    /**
     * Stops replay cleanly and selects the next priority course per affected slot, leaving Update ready for the user.
     */
    async function handleCourseUnavailableAutoNext(reasonMessage) {
        if (state.handlingUnavailable || state.activeMode !== 'polling') return;
        state.handlingUnavailable = true;
        try {
            clearAutoReplayGraceTimer();
            stopReplayLoop('course_unavailable', { skipRender: true });

            // Drop the stale payload so the unavailable course is not replayed again
            state.capturedCall = null;
            await saveCapturedCall(null);

            const { queues } = await loadQueueData();
            const rows = detectFormSlotRows();
            const targets = resolveUnavailableSlotTargets(reasonMessage, rows, queues);

            if (targets.length === 0) {
                state.replayLastStatusTone = 'error';
                state.replayLastStatusText = 'Course unavailable · pick another option manually';
                renderPollingPanel(rows, queues);
                notifyUser(`${cleanText(reasonMessage) || 'Course unavailable'}. Select another course manually and click Update.`, 'error', 5000);
                return;
            }

            // Cancel any in-flight search loop before stepping to next queued priority
            const myToken = ++state.runToken;
            state.isRunning = true;
            state.replayLastStatusTone = 'running';
            state.replayLastStatusText = 'Course unavailable · switching to next priority...';
            renderPollingPanel(rows, queues);

            let selectedCount = 0;
            const movedNotes = [];

            for (const target of targets) {
                if (state.runToken !== myToken) break;
                const { rowInfo, slotQueue, nextIdx } = target;
                if (nextIdx >= slotQueue.length) {
                    state.slotStatuses[rowInfo.slot] = {
                        status: 'error',
                        text: 'No more courses left in queue',
                        activeIndex: slotQueue.length - 1,
                        matchedText: '',
                        triedCodes: slotQueue.map((c) => c.courseCode)
                    };
                    continue;
                }

                const ok = await fillSingleSlotRow(rowInfo, slotQueue, nextIdx, myToken);
                if (ok) {
                    selectedCount += 1;
                    const chosen = state.slotStatuses[rowInfo.slot]?.matchedText || 'next priority';
                    movedNotes.push(`Slot ${rowInfo.slot}: ${chosen}`);
                }
            }

            if (state.runToken !== myToken) {
                state.isRunning = false;
                return;
            }

            state.isRunning = false;
            const freshRows = detectFormSlotRows();

            if (selectedCount > 0) {
                state.replayLastStatusTone = 'running';
                state.replayLastStatusText = 'Next priority selected · click Update';
                renderPollingPanel(freshRows, queues);
                highlightUpdateButton();
                notifyUser(
                    `Unavailable course rejected - auto-selected ${movedNotes.join(', ')}. Click Update to submit.`,
                    'info',
                    5500
                );
            } else {
                state.replayLastStatusTone = 'error';
                state.replayLastStatusText = 'No fallback available in queue';
                renderPollingPanel(freshRows, queues);
                notifyUser(
                    'Selected course is unavailable and no remaining queued fallback is open. Choose another course and click Update.',
                    'error',
                    5500
                );
            }
        } finally {
            state.handlingUnavailable = false;
        }
    }

    /**
     * Stops any active 0.5s Update API replay loop.
     */
    function stopReplayLoop(reason = 'user_stopped', { skipRender = false } = {}) {
        clearAutoReplayGraceTimer();
        const wasActive = state.replayActive;
        state.replayActive = false;
        state.replayInFlightCount = 0;
        dispatchReplayCommand({ command: 'stop', reason });
        if (wasActive && !skipRender && state.activeMode === 'polling') {
            loadQueueData().then(({ queues }) => {
                if (state.activeMode === 'polling') {
                    renderPollingPanel(detectFormSlotRows(), queues);
                }
            });
        }
    }

    /**
     * Starts replaying the captured Update POST call every 500ms (0.5s).
     */
    function startReplayLoop() {
        clearAutoReplayGraceTimer();
        if (!state.capturedCall || !state.capturedCall.url) {
            notifyUser('Click Zoho Update once first to capture the exact API request.', 'error', 3500);
            return false;
        }
        state.replayActive = true;
        state.replayAttempts = 0;
        state.replayInFlightCount = 0;
        state.replayHistory = [];
        state.replayLastStatusTone = 'running';
        state.replayLastStatusText = 'Replaying every 0.5s...';

        dispatchReplayCommand({
            command: 'start',
            request: {
                url: state.capturedCall.url,
                method: state.capturedCall.method,
                headers: state.capturedCall.headers,
                body: state.capturedCall.body
            },
            intervalMs: REPLAY_INTERVAL_MS,
            timeoutMs: REPLAY_TIMEOUT_MS,
            maxInFlight: 3
        });

        loadQueueData().then(({ queues }) => {
            if (state.activeMode === 'polling') {
                renderPollingPanel(detectFormSlotRows(), queues);
            }
        });
        return true;
    }

    /**
     * Sends a single replay probe using the captured Update POST call.
     */
    function sendSingleReplay() {
        if (!state.capturedCall || !state.capturedCall.url) {
            notifyUser('Click Zoho Update once first to capture the exact API request.', 'error', 3500);
            return false;
        }
        state.replayAttempts += 1;
        state.replayLastStatusTone = 'running';
        state.replayLastStatusText = `Sending probe #${state.replayAttempts}...`;
        dispatchReplayCommand({
            command: 'single',
            request: {
                url: state.capturedCall.url,
                method: state.capturedCall.method,
                headers: state.capturedCall.headers,
                body: state.capturedCall.body
            },
            timeoutMs: REPLAY_TIMEOUT_MS
        });
        updateReplayTelemetryDom();
        return true;
    }

    /**
     * Updates replay status counters in place so 0.5s ticks never disrupt clicking Stop Replay.
     */
    function updateReplayTelemetryDom() {
        const panel = document.getElementById(PANEL_ID);
        if (panel) {
            const pill = panel.querySelector('[data-replay-pill]');
            if (pill) {
                pill.className = 'unfugly-poll-status-pill';
                if (state.replayLastStatusTone === 'success') pill.classList.add('is-success');
                else if (state.replayLastStatusTone === 'running') pill.classList.add('is-running');
                else if (state.replayLastStatusTone === 'error') pill.classList.add('is-error');
                pill.textContent = state.replayLastStatusText || (state.capturedCall ? 'Captured' : 'Not captured');
            }
            const stats = panel.querySelector('[data-replay-stats]');
            if (stats) {
                stats.textContent = `Attempts: ${state.replayAttempts} · In-flight: ${state.replayInFlightCount}`;
            }
            const logEl = panel.querySelector('[data-replay-log]');
            if (logEl) {
                logEl.innerHTML =
                    state.replayHistory.length > 0
                        ? state.replayHistory.map((line) => `<div>${escapeHtml(line)}</div>`).join('')
                        : '<div>Waiting for response...</div>';
            }
        }

        const inlineBar = document.getElementById(INLINE_BAR_ID);
        if (inlineBar) {
            const inlinePill = inlineBar.querySelector('[data-inline-replay-status]');
            if (inlinePill) {
                inlinePill.className = 'unfugly-poll-status-pill';
                if (state.replayLastStatusTone === 'success') inlinePill.classList.add('is-success');
                else if (state.replayLastStatusTone === 'running') inlinePill.classList.add('is-running');
                else if (state.replayLastStatusTone === 'error') inlinePill.classList.add('is-error');
                inlinePill.textContent = state.replayLastStatusText || (state.capturedCall ? 'Captured' : 'Waiting for Update');
            }
        }
    }

    /**
     * Binds listeners once for MAIN-world Update API capture & response events.
     */
    function ensureNetCaptureListeners() {
        if (state.netListenersBound || typeof global.addEventListener !== 'function') return;
        state.netListenersBound = true;

        global.addEventListener(CAPTURE_EVENT, async (ev) => {
            const detail = ev && ev.detail;
            if (!detail || !detail.url) return;

            const rows = detectFormSlotRows();
            const record = {
                captureId: detail.captureId || '',
                url: detail.url,
                method: detail.method || 'POST',
                headers: detail.headers || {},
                body: detail.body || '',
                summary: summarizeCapturedPayload(detail.body, rows),
                capturedAt: getTimestamp(),
                lastOutcome: 'Request sent, awaiting server...'
            };

            state.capturedCall = record;
            state.replayLastStatusTone = 'running';
            state.replayLastStatusText = state.autoReplayOnSubmit
                ? 'Update sent · auto-replay every 0.5s armed'
                : 'Captured Update call · awaiting response';
            await saveCapturedCall(record);

            clearAutoReplayGraceTimer();
            if (state.autoReplayOnSubmit && state.activeMode === 'polling' && !state.replayActive) {
                const targetCaptureId = record.captureId;
                state.autoReplayGraceTimer = setTimeout(() => {
                    state.autoReplayGraceTimer = null;
                    if (
                        state.activeMode === 'polling' &&
                        state.autoReplayOnSubmit &&
                        !state.replayActive &&
                        !state.handlingUnavailable &&
                        state.capturedCall &&
                        state.capturedCall.captureId === targetCaptureId
                    ) {
                        startReplayLoop();
                    }
                }, REPLAY_INTERVAL_MS);
            }

            if (state.activeMode === 'polling') {
                const { queues } = await loadQueueData();
                renderPollingPanel(detectFormSlotRows(), queues);
            }
        });

        global.addEventListener(RESPONSE_EVENT, async (ev) => {
            const detail = ev && ev.detail;
            if (!detail) return;

            if (detail.replayStopped) {
                state.replayActive = false;
                state.replayInFlightCount = 0;
                if (state.activeMode === 'polling') {
                    const { queues } = await loadQueueData();
                    renderPollingPanel(detectFormSlotRows(), queues);
                }
                return;
            }

            const rows = detectFormSlotRows();
            const cls = classifyZohoSubmitResponse(detail, rows);
            const durText = typeof detail.durationMs === 'number' ? `${detail.durationMs}ms` : '';

            if (!detail.isReplay) {
                const msg = `${cls.label}${durText ? ` (${durText})` : ''}`;
                state.replayLastStatusTone = cls.tone;
                state.replayLastStatusText = msg;

                if (cls.kind === 'success') {
                    clearAutoReplayGraceTimer();
                    stopReplayLoop('initial_submit_succeeded', { skipRender: true });
                    state.capturedCall = null;
                    await saveCapturedCall(null);
                    notifyUser('Update confirmed by Zoho!', 'success', 4500);
                    if (state.activeMode === 'polling') {
                        renderPollingPanel(rows, (await loadQueueData()).queues, {
                            isCompleted: isPollingCompletedView()
                        });
                    }
                    return;
                }

                if (cls.kind === 'course_unavailable') {
                    await handleCourseUnavailableAutoNext(cls.rawMessage || cls.label);
                    return;
                }

                if (cls.kind === 'auth_error') {
                    clearAutoReplayGraceTimer();
                    stopReplayLoop('auth_expired', { skipRender: true });
                }

                if (state.capturedCall) {
                    state.capturedCall.lastOutcome = msg;
                    await saveCapturedCall(state.capturedCall);
                }
                updateReplayTelemetryDom();
                return;
            }

            const attemptNo = Number(detail.attempt || state.replayAttempts || 1);
            state.replayAttempts = Math.max(state.replayAttempts, attemptNo);
            state.replayInFlightCount = Number(detail.inFlightCount || 0);
            state.replayLastStatusTone = cls.tone;
            state.replayLastStatusText = `#${attemptNo} · ${cls.label}`;

            const line = `#${attemptNo} (${durText || '0ms'}): ${cls.label}`;
            state.replayHistory = [line, ...state.replayHistory].slice(0, 6);

            if (state.capturedCall) {
                state.capturedCall.lastOutcome = cls.label;
            }

            if (cls.kind === 'course_unavailable') {
                await handleCourseUnavailableAutoNext(cls.rawMessage || cls.label);
                return;
            }

            if (state.replayActive && state.replayAutoStop && cls.kind === 'success') {
                stopReplayLoop('confirmed_success', { skipRender: true });
                state.replayLastStatusTone = 'success';
                state.replayLastStatusText = `#${attemptNo} · ${cls.label}`;
                state.capturedCall = null;
                await saveCapturedCall(null);
                notifyUser('Polling update succeeded! Replay stopped automatically.', 'success', 5000);
                if (state.activeMode === 'polling') {
                    const { queues } = await loadQueueData();
                    renderPollingPanel(detectFormSlotRows(), queues, {
                        isCompleted: isPollingCompletedView()
                    });
                }
                return;
            }

            if (state.replayActive && cls.kind === 'auth_error') {
                stopReplayLoop('auth_expired', { skipRender: true });
                notifyUser('Session or CSRF token rejected (HTTP 401/403). Reload and click Update once.', 'error', 5000);
                if (state.activeMode === 'polling') {
                    const { queues } = await loadQueueData();
                    renderPollingPanel(detectFormSlotRows(), queues);
                }
                return;
            }

            updateReplayTelemetryDom();
        });
    }

    /**
     * Clamps panel position inside the current viewport.
     */
    function applyPanelPosition(panel) {
        if (!panel || !state.panelPosition) return;
        const maxLeft = Math.max(6, (global.innerWidth || 1280) - (panel.offsetWidth || 372) - 6);
        const maxTop = Math.max(6, (global.innerHeight || 720) - (panel.offsetHeight || 160) - 6);
        const clampedLeft = Math.min(Math.max(6, state.panelPosition.left), maxLeft);
        const clampedTop = Math.min(Math.max(6, state.panelPosition.top), maxTop);
        state.panelPosition = { left: clampedLeft, top: clampedTop };
        panel.style.left = `${clampedLeft}px`;
        panel.style.top = `${clampedTop}px`;
        panel.style.right = 'auto';
        panel.style.bottom = 'auto';
    }

    /**
     * Binds viewport drag handlers once so the floating box can be dragged freely.
     */
    function ensurePanelDragListeners() {
        if (state.dragListenersBound || typeof document === 'undefined') return;
        state.dragListenersBound = true;

        document.addEventListener('mousemove', (ev) => {
            if (!state.dragSession) return;
            const panel = document.getElementById(PANEL_ID);
            if (!panel) {
                state.dragSession = null;
                return;
            }
            const dx = ev.clientX - state.dragSession.startX;
            const dy = ev.clientY - state.dragSession.startY;
            state.panelPosition = {
                left: state.dragSession.startLeft + dx,
                top: state.dragSession.startTop + dy
            };
            applyPanelPosition(panel);
        });

        document.addEventListener('mouseup', () => {
            if (!state.dragSession) return;
            state.dragSession = null;
            const header = document.querySelector(`#${PANEL_ID} .unfugly-poll-header`);
            if (header) header.classList.remove('is-dragging');
        });
    }

    /**
     * Removes any active polling panels, inline bars, and cancels in-flight automation/replay.
     */
    function cleanup() {
        state.runToken += 1;
        state.isRunning = false;
        state.handlingUnavailable = false;
        state.dragSession = null;
        clearAutoReplayGraceTimer();
        stopReplayLoop('route_changed', { skipRender: true });
        state.activeMode = null;
        state.activeHash = '';
        state.lastAutoFilledHash = '';
        state.electivesCourses = [];
        state.slotStatuses = {};

        if (state.containerObserver) {
            try {
                state.containerObserver.disconnect();
            } catch (_) {}
            state.containerObserver = null;
        }

        const existing = document.getElementById(PANEL_ID);
        if (existing) existing.remove();

        const inlineBar = document.getElementById(INLINE_BAR_ID);
        if (inlineBar) inlineBar.remove();
    }

    /**
     * Creates or retrieves the floating panel shell (draggable via header).
     */
    function ensurePanel(title, subtitle) {
        injectStyles();
        ensurePanelDragListeners();
        let panel = document.getElementById(PANEL_ID);
        if (!panel) {
            panel = document.createElement('div');
            panel.id = PANEL_ID;
            document.body.appendChild(panel);
        }
        panel.classList.toggle('is-collapsed', state.collapsed);
        if (state.panelPosition) {
            applyPanelPosition(panel);
        }

        panel.innerHTML = `
            <div class="unfugly-poll-header" title="Drag to move panel">
                <div class="unfugly-poll-title-wrap">
                    <span class="unfugly-poll-badge-icon">${svgIcon('layers', 15)}</span>
                    <div style="min-width:0;">
                        <h3 class="unfugly-poll-title">${escapeHtml(title)}</h3>
                        <div class="unfugly-poll-subtitle">${escapeHtml(subtitle)}</div>
                    </div>
                </div>
                <div class="unfugly-poll-header-actions">
                    <button type="button" class="unfugly-poll-icon-btn" data-action="toggle-collapse" title="${state.collapsed ? 'Expand' : 'Collapse'}">
                        ${svgIcon(state.collapsed ? 'chevronDown' : 'minimize', 13)}
                    </button>
                    <button type="button" class="unfugly-poll-icon-btn" data-action="close-panel" title="Hide Panel">
                        ${svgIcon('close', 13)}
                    </button>
                </div>
            </div>
            <div class="unfugly-poll-body"></div>
        `;

        const headerEl = panel.querySelector('.unfugly-poll-header');
        if (headerEl) {
            headerEl.onmousedown = (ev) => {
                if (ev.button !== 0 || ev.target.closest('button, .unfugly-poll-header-actions')) return;
                const rect = panel.getBoundingClientRect();
                state.dragSession = {
                    startX: ev.clientX,
                    startY: ev.clientY,
                    startLeft: Number.isFinite(rect.left) ? rect.left : parseFloat(panel.style.left) || 18,
                    startTop: Number.isFinite(rect.top) ? rect.top : parseFloat(panel.style.top) || 18
                };
                headerEl.classList.add('is-dragging');
                ev.preventDefault();
            };
        }

        panel.querySelector('[data-action="toggle-collapse"]').onclick = () => {
            state.collapsed = !state.collapsed;
            panel.classList.toggle('is-collapsed', state.collapsed);
            const btn = panel.querySelector('[data-action="toggle-collapse"]');
            if (btn) {
                btn.innerHTML = svgIcon(state.collapsed ? 'chevronDown' : 'minimize', 13);
                btn.title = state.collapsed ? 'Expand' : 'Collapse';
            }
        };
        panel.querySelector('[data-action="close-panel"]').onclick = () => {
            state.runToken += 1;
            state.isRunning = false;
            panel.remove();
        };

        return panel.querySelector('.unfugly-poll-body');
    }

    /* =========================================================================
       PART 1: MY ELECTIVES PAGE (QUEUE BUILDER)
       ========================================================================= */

    /**
     * Parses courses from My_Electives_18_or_21_Regulation's table.TFtable.
     */
    function parseElectivesTable(table) {
        if (!table) return { headerRow: null, courses: [] };
        const rows = Array.from(table.querySelectorAll('tr'));
        if (rows.length < 2) return { headerRow: null, courses: [] };

        const headerRow = rows[0];
        const headerCells = Array.from(headerRow.querySelectorAll('th, td')).map((c) =>
            cleanText(c.textContent).toLowerCase()
        );

        const colIdx = {
            slot: headerCells.findIndex((h) => h.includes('slot')),
            code: headerCells.findIndex((h) => h.includes('course code') || h === 'code'),
            title: headerCells.findIndex((h) => h.includes('course title') || h.includes('title')),
            category: headerCells.findIndex((h) => h.includes('category')),
            credit: headerCells.findIndex((h) => h.includes('credit')),
            maxStrength: headerCells.findIndex((h) => h.includes('max strength') || h.includes('strength'))
        };

        if (colIdx.slot === -1) colIdx.slot = 1;
        if (colIdx.code === -1) colIdx.code = 2;
        if (colIdx.title === -1) colIdx.title = 3;
        if (colIdx.category === -1) colIdx.category = 4;
        if (colIdx.credit === -1) colIdx.credit = 5;
        if (colIdx.maxStrength === -1) colIdx.maxStrength = 6;

        const courses = [];
        for (let i = 1; i < rows.length; i += 1) {
            const tr = rows[i];
            const cells = Array.from(tr.querySelectorAll('td'));
            if (cells.length <= Math.max(colIdx.slot, colIdx.code)) continue;

            const slot = normalizeSlot(cells[colIdx.slot]?.textContent);
            const courseCode = normalizeCourseCode(cells[colIdx.code]?.textContent);
            if (!slot || !courseCode) continue;

            const rawCredit = cleanText(cells[colIdx.credit]?.textContent);
            const credit = rawCredit.toLowerCase() === 'null' || !rawCredit ? '-' : rawCredit;

            courses.push({
                rowEl: tr,
                slot,
                courseCode,
                courseTitle: cleanText(cells[colIdx.title]?.textContent),
                category: cleanText(cells[colIdx.category]?.textContent),
                credit,
                maxStrength: cleanText(cells[colIdx.maxStrength]?.textContent)
            });
        }

        return { headerRow, courses };
    }

    /**
     * Injects or updates the Queue column inside table.TFtable on the Electives page.
     */
    function syncElectivesTableButtons(table, parsed, queues) {
        if (!table || !parsed.headerRow) return;

        if (!parsed.headerRow.querySelector('[data-unfugly-queue-header="1"]')) {
            const thCell = document.createElement('td');
            thCell.setAttribute('data-unfugly-queue-header', '1');
            thCell.innerHTML = '<strong>Queue</strong>';
            parsed.headerRow.appendChild(thCell);
        }

        parsed.courses.forEach((course) => {
            const tr = course.rowEl;
            let actionCell = tr.querySelector('td[data-unfugly-queue-cell="1"]');
            if (!actionCell) {
                actionCell = document.createElement('td');
                actionCell.setAttribute('data-unfugly-queue-cell', '1');
                actionCell.style.textAlign = 'center';

                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'unfugly-poll-row-btn';
                btn.onclick = async (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const result = await toggleCourseInQueue(course);
                    state.selectedSlotTab = course.slot;
                    syncElectivesTableButtons(table, parsed, result.queues);
                    renderElectivesPanel(table, parsed, result.queues);
                    if (result.action === 'added') {
                        notifyUser(`Queued ${course.courseCode} for Slot ${course.slot}`, 'success', 2200);
                    } else if (result.action === 'removed') {
                        notifyUser(`Removed ${course.courseCode} from Slot ${course.slot}`, 'info', 2200);
                    }
                };
                actionCell.appendChild(btn);
                tr.appendChild(actionCell);
            }

            const btn = actionCell.querySelector('button');
            const slotList = queues[course.slot] || [];
            const queueIdx = slotList.findIndex(
                (item) => normalizeCourseCode(item.courseCode) === course.courseCode
            );

            if (queueIdx >= 0) {
                btn.classList.add('is-queued');
                btn.title = `Priority #${queueIdx + 1} in Slot ${course.slot} (click to remove)`;
                btn.innerHTML = `${svgIcon('check', 12)}<span>#${queueIdx + 1} Queued</span>`;
            } else {
                btn.classList.remove('is-queued');
                btn.title = `Add to Slot ${course.slot} queue`;
                btn.innerHTML = `${svgIcon('plus', 12)}<span>Queue</span>`;
            }
        });
    }

    /**
     * Renders the Electives Queue Drawer for viewing & prioritizing slot queues.
     */
    function renderElectivesPanel(table, parsed, queues) {
        const totalQueued = Object.values(queues).reduce((sum, list) => sum + list.length, 0);
        const body = ensurePanel(
            'Polling Queue Builder',
            `${totalQueued} queued across ${Object.keys(queues).length} slot(s)`
        );
        if (!body) return;

        const offeredSlots = Array.from(new Set(parsed.courses.map((c) => c.slot)));
        const allSlots = Array.from(new Set([...offeredSlots, ...Object.keys(queues)])).sort();

        if (!state.selectedSlotTab || !allSlots.includes(state.selectedSlotTab)) {
            const firstWithItems = allSlots.find((s) => (queues[s] || []).length > 0);
            state.selectedSlotTab = firstWithItems || allSlots[0] || '';
        }

        const activeSlot = state.selectedSlotTab;
        const activeQueue = queues[activeSlot] || [];

        const tabsHtml = allSlots
            .map((slot) => {
                const count = (queues[slot] || []).length;
                const isActive = slot === activeSlot;
                return `
                    <button type="button" class="unfugly-poll-tab ${isActive ? 'is-active' : ''}" data-slot-tab="${escapeHtml(slot)}">
                        <span>Slot ${escapeHtml(slot)}</span>
                        <span class="unfugly-poll-tab-count">${count}</span>
                    </button>
                `;
            })
            .join('');

        let listHtml = '';
        if (!activeSlot) {
            listHtml = `<div class="unfugly-poll-empty">No elective slots parsed on this page yet.</div>`;
        } else if (activeQueue.length === 0) {
            listHtml = `<div class="unfugly-poll-empty">No courses queued for Slot ${escapeHtml(activeSlot)}. Click "+ Queue" next to courses in the table.</div>`;
        } else {
            listHtml = `<div class="unfugly-poll-list">${activeQueue
                .map((item, idx) => {
                    const metaParts = [
                        item.category || 'Elective',
                        item.credit && item.credit !== '-' ? `${item.credit} Cr` : null,
                        item.maxStrength ? `Max ${item.maxStrength}` : null
                    ].filter(Boolean);
                    return `
                        <div class="unfugly-poll-card">
                            <div class="unfugly-poll-card-main">
                                <span class="unfugly-poll-rank">#${idx + 1}</span>
                                <div class="unfugly-poll-card-info">
                                    <div class="unfugly-poll-code">${escapeHtml(item.courseCode)}</div>
                                    <div class="unfugly-poll-name" title="${escapeHtml(item.courseTitle)}">${escapeHtml(item.courseTitle || 'Course')}</div>
                                    <div class="unfugly-poll-meta">${escapeHtml(metaParts.join(' · '))}</div>
                                </div>
                            </div>
                            <div class="unfugly-poll-card-actions">
                                <button type="button" class="unfugly-poll-mini-btn" data-move-slot="${escapeHtml(activeSlot)}" data-move-idx="${idx}" data-delta="-1" title="Move Up" ${idx === 0 ? 'disabled' : ''}>
                                    ${svgIcon('chevronUp', 12)}
                                </button>
                                <button type="button" class="unfugly-poll-mini-btn" data-move-slot="${escapeHtml(activeSlot)}" data-move-idx="${idx}" data-delta="1" title="Move Down" ${idx === activeQueue.length - 1 ? 'disabled' : ''}>
                                    ${svgIcon('chevronDown', 12)}
                                </button>
                                <button type="button" class="unfugly-poll-mini-btn is-danger" data-remove-slot="${escapeHtml(activeSlot)}" data-remove-code="${escapeHtml(item.courseCode)}" title="Remove">
                                    ${svgIcon('trash', 12)}
                                </button>
                            </div>
                        </div>
                    `;
                })
                .join('')}</div>`;
        }

        body.innerHTML = `
            <div class="unfugly-poll-tabs">${tabsHtml}</div>
            ${listHtml}
            <div class="unfugly-poll-footer">
                <button type="button" class="unfugly-poll-btn" data-action="clear-slot" ${activeQueue.length === 0 ? 'disabled' : ''}>
                    ${svgIcon('trash', 12)}
                    <span>Clear Slot ${escapeHtml(activeSlot || '')}</span>
                </button>
                <button type="button" class="unfugly-poll-btn unfugly-poll-btn-primary" data-action="goto-polling">
                    <span>Open Polling Page</span>
                    ${svgIcon('arrowRight', 13)}
                </button>
            </div>
        `;

        body.querySelectorAll('[data-slot-tab]').forEach((tabBtn) => {
            tabBtn.onclick = () => {
                state.selectedSlotTab = tabBtn.getAttribute('data-slot-tab') || '';
                renderElectivesPanel(table, parsed, queues);
            };
        });

        body.querySelectorAll('[data-move-idx]').forEach((moveBtn) => {
            moveBtn.onclick = async () => {
                const slot = moveBtn.getAttribute('data-move-slot');
                const idx = parseInt(moveBtn.getAttribute('data-move-idx'), 10);
                const delta = parseInt(moveBtn.getAttribute('data-delta'), 10);
                const nextQueues = await moveCourseInQueue(slot, idx, delta);
                syncElectivesTableButtons(table, parsed, nextQueues);
                renderElectivesPanel(table, parsed, nextQueues);
            };
        });

        body.querySelectorAll('[data-remove-code]').forEach((remBtn) => {
            remBtn.onclick = async () => {
                const slot = remBtn.getAttribute('data-remove-slot');
                const code = remBtn.getAttribute('data-remove-code');
                const nextQueues = await removeCourseFromQueue(slot, code);
                syncElectivesTableButtons(table, parsed, nextQueues);
                renderElectivesPanel(table, parsed, nextQueues);
            };
        });

        const clearBtn = body.querySelector('[data-action="clear-slot"]');
        if (clearBtn) {
            clearBtn.onclick = async () => {
                if (!activeSlot) return;
                const nextQueues = await clearSlotQueue(activeSlot);
                syncElectivesTableButtons(table, parsed, nextQueues);
                renderElectivesPanel(table, parsed, nextQueues);
                notifyUser(`Cleared Slot ${activeSlot} queue`, 'info', 2000);
            };
        }

        const goBtn = body.querySelector('[data-action="goto-polling"]');
        if (goBtn) {
            goBtn.onclick = () => {
                global.location.hash = '#Page:Course_Registration_Page_18_Regulation';
            };
        }
    }

    /**
     * Mounts the Electives Queue UI when on My_Electives_18_or_21_Regulation.
     */
    async function handleElectivesPage() {
        const hash = global.location.hash || '';
        if (!isElectivesHash(hash)) return;

        if (
            state.activeMode === 'electives' &&
            document.getElementById(PANEL_ID) &&
            document.querySelector('table.TFtable td[data-unfugly-queue-cell="1"]')
        ) {
            return;
        }

        cleanup();
        state.activeMode = 'electives';
        state.activeHash = hash;
        const myToken = state.runToken;

        const containerSelector =
            '#zc-viewcontainer_My_Electives_18_or_21_Regulation table.TFtable, div[id^="zc-viewcontainer_My_Electives"] table.TFtable';

        let table = null;
        for (let attempt = 0; attempt < 60; attempt += 1) {
            if (state.runToken !== myToken || !isElectivesHash(global.location.hash)) return;
            const candidate = document.querySelector(containerSelector);
            if (candidate && candidate.querySelectorAll('tr').length >= 2) {
                table = candidate;
                break;
            }
            await delay(250);
        }

        if (!table || state.runToken !== myToken || !isElectivesHash(global.location.hash)) return;

        const parsed = parseElectivesTable(table);
        state.electivesCourses = parsed.courses;
        const { queues } = await loadQueueData();

        if (state.runToken !== myToken || !isElectivesHash(global.location.hash)) return;

        syncElectivesTableButtons(table, parsed, queues);
        renderElectivesPanel(table, parsed, queues);
    }

    /* =========================================================================
       PART 2: POLLING PAGE (SELECT2 COURSE SEARCH & SELECTION)
       ========================================================================= */

    /**
     * Finds visible subform rows inside PE_OE_Registration.Select_your_Courses_here.
     */
    function detectFormSlotRows(rootDoc = document) {
        const formRoot =
            rootDoc.querySelector('form[name="PE_OE_Registration"], .zcform_PE_OE_Registration, #zc-viewcontainer_Course_Registration_Page_18_Regulation, #zc-viewcontainer_Course_Registration_Page_New_Regulation') ||
            rootDoc;

        const rows = Array.from(formRoot.querySelectorAll('div.subformRow[elname="dataRow"], div.subformRow'));
        const detected = [];

        rows.forEach((row) => {
            const rowNo = row.getAttribute('rowNo') || '';
            if (rowNo === 't::row_0' || (row.id && row.id.endsWith('_t::row'))) return;
            const computed = typeof getComputedStyle === 'function' ? getComputedStyle(row) : null;
            if (computed && computed.display === 'none') return;

            const slotContainer =
                row.querySelector('.select2-container.zc-Select_your_Courses_here-Slot') ||
                row.querySelector('[zc-field-container*="Slot"] .select2-container');

            const slotInput = row.querySelector('input.zc-Select_your_Courses_here-Slot');
            let rawSlot =
                slotContainer?.querySelector('.select2-chosen')?.textContent ||
                slotInput?.getAttribute('data-text') ||
                '';

            if (isPlaceholderChoice(rawSlot)) {
                rawSlot = '';
            }
            const slot = normalizeSlot(rawSlot);
            if (!slot) return;

            const courseContainer =
                row.querySelector('.select2-container.zc-Select_your_Courses_here-Course_Code') ||
                row.querySelector('[zc-field-container*="Course_Code"] .select2-container');

            if (!courseContainer) return;

            const currentChoiceRaw = cleanText(courseContainer.querySelector('.select2-chosen')?.textContent);
            const currentSelection = isPlaceholderChoice(currentChoiceRaw) ? '' : currentChoiceRaw;

            detected.push({
                rowEl: row,
                rowNo,
                slot,
                slotContainer,
                courseContainer,
                currentSelection
            });
        });

        return detected;
    }

    /**
     * Checks whether a Select2 option text accurately matches the queued courseCode.
     */
    function doesOptionMatchCourseCode(optionText, courseCode) {
        const text = cleanText(optionText).toUpperCase();
        const code = normalizeCourseCode(courseCode);
        if (!text || !code) return false;
        if (text === code) return true;
        const boundaryRe = new RegExp(`(?:^|[^A-Z0-9])${escapeRegex(code)}(?:$|[^A-Z0-9])`);
        return boundaryRe.test(text);
    }

    /**
     * Closes any open Select2 dropdown cleanly.
     */
    function closeOpenSelect2Dropdown() {
        const mask = document.getElementById('select2-drop-mask');
        if (mask && (!mask.style.display || mask.style.display !== 'none')) {
            mask.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
            mask.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
        }
        const openContainer = document.querySelector('.select2-dropdown-open a.select2-choice');
        if (openContainer) {
            openContainer.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
        }
    }

    /**
     * Sets input value cleanly across browsers/wrappers.
     */
    function setNativeInputValue(inputEl, value) {
        const proto = typeof HTMLInputElement !== 'undefined' ? HTMLInputElement.prototype : null;
        const setter = proto ? Object.getOwnPropertyDescriptor(proto, 'value')?.set : null;
        if (setter) {
            setter.call(inputEl, value);
        } else {
            inputEl.value = value;
        }
    }

    /**
     * Opens the Course_Code Select2 dropdown for a row, searches by courseCode, and selects the match.
     */
    async function selectCourseInRow(courseContainer, courseCode, runToken) {
        if (!courseContainer || state.runToken !== runToken) {
            return { ok: false, reason: 'aborted' };
        }

        const opener = courseContainer.querySelector('a.select2-choice');
        const chosenSpan = opener?.querySelector('span.select2-chosen');
        if (!opener || !chosenSpan) {
            return { ok: false, reason: 'missing_control' };
        }

        closeOpenSelect2Dropdown();
        await delay(60);

        if (state.runToken !== runToken) return { ok: false, reason: 'aborted' };

        const select2Id = (chosenSpan.id || '').replace('select2-chosen-', '');
        opener.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));

        let resultsList = null;
        let dropEl = null;
        for (let attempt = 0; attempt < 25; attempt += 1) {
            if (state.runToken !== runToken) {
                closeOpenSelect2Dropdown();
                return { ok: false, reason: 'aborted' };
            }
            if (select2Id) {
                resultsList = document.getElementById(`select2-results-${select2Id}`);
            }
            if (!resultsList) {
                dropEl = document.querySelector('#select2-drop.select2-drop-active, .select2-drop.Course_Code-switch-search.select2-drop-active');
                resultsList = dropEl?.querySelector('ul.select2-results') || null;
            } else {
                dropEl = resultsList.closest('.select2-drop') || document.getElementById('select2-drop');
            }
            if (resultsList && dropEl) break;
            await delay(80);
        }

        if (!resultsList || !dropEl) {
            closeOpenSelect2Dropdown();
            return { ok: false, reason: 'dropdown_timeout' };
        }

        // Let Zoho's open/append callback (including toggleSearchBox) settle on the next tick
        await delay(50);
        if (state.runToken !== runToken) {
            closeOpenSelect2Dropdown();
            return { ok: false, reason: 'aborted' };
        }

        const initialSelectable = Array.from(resultsList.querySelectorAll('li.select2-result-selectable'));
        let matchedOption = initialSelectable.find((opt) => doesOptionMatchCourseCode(opt.textContent, courseCode)) || null;
        let sawNoResults = Boolean(resultsList.querySelector('li.select2-no-results'));

        const searchInput = dropEl.querySelector('input.select2-input');
        const isSearchHidden = searchInput && searchInput.closest('.select2-search-hidden');

        if (!matchedOption && !sawNoResults && searchInput && !isSearchHidden) {
            searchInput.focus();
            setNativeInputValue(searchInput, '');
            searchInput.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Backspace' }));
            setNativeInputValue(searchInput, courseCode);
            searchInput.dispatchEvent(new Event('input', { bubbles: true }));
            searchInput.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, cancelable: true, key: 'a' }));
        }

        // Wait for Zoho fieldoptions query or client filter (or clear+append list) to complete
        let settledEmptyTicks = 0;

        for (let attempt = 0; attempt < 50 && !matchedOption && !sawNoResults; attempt += 1) {
            if (state.runToken !== runToken) {
                closeOpenSelect2Dropdown();
                return { ok: false, reason: 'aborted' };
            }

            await delay(100);

            const isSearching =
                (searchInput && searchInput.classList.contains('select2-active')) ||
                Boolean(resultsList.querySelector('li.select2-searching'));

            if (isSearching) {
                settledEmptyTicks = 0;
                continue;
            }

            const selectable = Array.from(resultsList.querySelectorAll('li.select2-result-selectable'));
            matchedOption = selectable.find((opt) => doesOptionMatchCourseCode(opt.textContent, courseCode)) || null;

            if (matchedOption) break;

            if (resultsList.querySelector('li.select2-no-results')) {
                sawNoResults = true;
                break;
            }

            if (isSearchHidden && attempt >= 1) {
                // Saturated local append list renders without AJAX; no match exists in this slot
                break;
            }

            if (attempt >= 4) {
                settledEmptyTicks += 1;
                if ((settledEmptyTicks >= 3 && selectable.length > 0) || settledEmptyTicks >= 6) {
                    // Results (or an empty appended dropdown) settled; none match this courseCode
                    break;
                }
            }
        }

        if (!matchedOption) {
            closeOpenSelect2Dropdown();
            return {
                ok: false,
                reason: sawNoResults ? 'not_found' : 'no_match'
            };
        }

        const matchedText = cleanText(matchedOption.textContent);
        if (typeof matchedOption.scrollIntoView === 'function') {
            matchedOption.scrollIntoView({ block: 'nearest' });
        }

        matchedOption.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
        await delay(120);

        // Fallback if Select2 dropdown remained open after mouseup
        if (courseContainer.classList.contains('select2-dropdown-open')) {
            matchedOption.click();
            await delay(120);
        }

        const updatedChoice = cleanText(chosenSpan.textContent);
        if (!isPlaceholderChoice(updatedChoice)) {
            return { ok: true, chosenText: updatedChoice || matchedText };
        }

        return { ok: false, reason: 'selection_not_applied' };
    }

    /**
     * Highlights the native Zoho Update button so the student only has to click it.
     */
    function highlightUpdateButton() {
        const updateBtn = document.querySelector(
            'input[type="submit"][name="update"].zc-live-primary-btn, input[type="submit"][value="Update"].zc-live-primary-btn, input[type="submit"][value="Update"]'
        );
        if (updateBtn) {
            updateBtn.classList.add('unfugly-poll-update-ready');
            if (typeof updateBtn.scrollIntoView === 'function') {
                updateBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        }
        return Boolean(updateBtn);
    }

    /**
     * Runs queue search & selection for a single slot row starting at `startIndex`.
     */
    async function fillSingleSlotRow(rowInfo, slotQueue, startIndex, runToken) {
        const slot = rowInfo.slot;
        const triedCodes = [];

        if (!slotQueue || slotQueue.length === 0) {
            state.slotStatuses[slot] = {
                status: 'no_queue',
                text: 'No courses queued',
                activeIndex: -1,
                matchedText: '',
                triedCodes
            };
            return false;
        }

        if (startIndex >= slotQueue.length) {
            state.slotStatuses[slot] = {
                status: 'error',
                text: 'No more courses left in queue',
                activeIndex: startIndex,
                matchedText: '',
                triedCodes
            };
            return false;
        }

        for (let idx = startIndex; idx < slotQueue.length; idx += 1) {
            if (state.runToken !== runToken) return false;
            const candidate = slotQueue[idx];
            triedCodes.push(candidate.courseCode);

            state.slotStatuses[slot] = {
                status: 'running',
                text: `Searching ${candidate.courseCode}...`,
                activeIndex: idx,
                matchedText: '',
                triedCodes: [...triedCodes]
            };
            renderPollingPanel(detectFormSlotRows(), (await loadQueueData()).queues);

            const res = await selectCourseInRow(rowInfo.courseContainer, candidate.courseCode, runToken);
            if (res.ok) {
                state.slotStatuses[slot] = {
                    status: 'selected',
                    text: `Selected ${candidate.courseCode}`,
                    activeIndex: idx,
                    matchedText: res.chosenText,
                    triedCodes: [...triedCodes]
                };
                return true;
            }
            if (res.reason === 'aborted') return false;
        }

        state.slotStatuses[slot] = {
            status: 'error',
            text: `Unavailable (${triedCodes.join(', ')})`,
            activeIndex: slotQueue.length - 1,
            matchedText: '',
            triedCodes
        };
        return false;
    }

    /**
     * Executes auto-fill across all detected slot rows on the Polling page.
     */
    async function runAllSlotsAutoFill({ forceOverwrite = false } = {}) {
        if (state.isRunning) return;
        const myToken = ++state.runToken;
        state.isRunning = true;

        const { queues } = await loadQueueData();
        const rows = detectFormSlotRows();

        if (rows.length === 0) {
            state.isRunning = false;
            renderPollingPanel(rows, queues);
            notifyUser('No active polling slot rows found on the form yet.', 'error', 3500);
            return;
        }

        renderPollingPanel(rows, queues);

        let selectedCount = 0;
        for (const rowInfo of rows) {
            if (state.runToken !== myToken) break;
            const slotQueue = queues[rowInfo.slot] || [];

            if (!forceOverwrite && !state.overwriteExisting && rowInfo.currentSelection) {
                state.slotStatuses[rowInfo.slot] = {
                    status: 'selected',
                    text: `Kept: ${rowInfo.currentSelection}`,
                    activeIndex: 0,
                    matchedText: rowInfo.currentSelection,
                    triedCodes: []
                };
                selectedCount += 1;
                continue;
            }

            const ok = await fillSingleSlotRow(rowInfo, slotQueue, 0, myToken);
            if (ok) selectedCount += 1;
            await delay(250);
        }

        if (state.runToken !== myToken) {
            state.isRunning = false;
            return;
        }

        state.isRunning = false;
        const finalRows = detectFormSlotRows();
        renderPollingPanel(finalRows, queues);

        if (selectedCount > 0) {
            highlightUpdateButton();
            notifyUser('Courses selected. Review and click Update to submit.', 'success', 4500);
        } else {
            notifyUser('Could not match any queued courses in the available dropdowns.', 'error', 4000);
        }
    }

    /**
     * Checks whether the Polling page is showing Zoho's post-submission completion message.
     */
    function isPollingCompletedView(rootDoc = document) {
        const container = rootDoc.querySelector(
            '#zc-viewcontainer_Course_Registration_Page_18_Regulation, #zc-viewcontainer_Course_Registration_Page_New_Regulation'
        );
        if (!container) return false;
        const text = cleanText(container.textContent).toLowerCase();
        return text.includes('successfully completed the course registration');
    }

    /**
     * Renders an inline action bar inside PE_OE_Registration right beside the single bottom Update button.
     */
    function renderInlineFormBar(detectedRows, { isCompleted = false } = {}) {
        const existingBar = document.getElementById(INLINE_BAR_ID);
        if (isCompleted || !isPollingHash(global.location?.hash || '')) {
            if (existingBar) existingBar.remove();
            return;
        }

        const formRoot = document.querySelector(
            'form[name="PE_OE_Registration"], .zcform_PE_OE_Registration, #zc-viewcontainer_Course_Registration_Page_18_Regulation form, #zc-viewcontainer_Course_Registration_Page_New_Regulation form'
        );
        if (!formRoot) {
            if (existingBar) existingBar.remove();
            return;
        }

        injectStyles();

        const bar = existingBar || document.createElement('div');
        bar.id = INLINE_BAR_ID;

        const selectedCount = (detectedRows || []).filter((r) => !isPlaceholderChoice(r.currentSelection)).length;
        const rowCount = (detectedRows || []).length;
        const statusText = state.isRunning
            ? 'Searching dropdowns...'
            : rowCount === 0
                ? 'Waiting for slot rows'
                : selectedCount > 0
                    ? `${selectedCount}/${rowCount} slot(s) filled · Click Update below`
                    : `${rowCount} slot row(s) ready`;
        const statusClass = state.isRunning ? 'is-running' : selectedCount > 0 ? 'is-success' : '';

        const hasCaptured = Boolean(state.capturedCall && state.capturedCall.url);
        const replayPillClass =
            state.replayLastStatusTone === 'success'
                ? 'is-success'
                : state.replayLastStatusTone === 'running'
                    ? 'is-running'
                    : state.replayLastStatusTone === 'error'
                        ? 'is-error'
                        : '';

        bar.innerHTML = `
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0;">
                <button type="button" class="unfugly-poll-btn ${state.isRunning ? 'unfugly-poll-btn-danger' : 'unfugly-poll-btn-primary'}" style="flex:0 0 auto;" data-inline-action="${state.isRunning ? 'stop-fill' : 'search-top'}" ${rowCount === 0 && !state.isRunning ? 'disabled' : ''}>
                    ${svgIcon(state.isRunning ? 'stop' : 'search', 13)}
                    <span>${state.isRunning ? 'Stop Search' : 'Search Top Priority Available'}</span>
                </button>
                <div style="display:inline-flex;flex-wrap:wrap;align-items:center;gap:8px;min-width:0;">
                    <span class="unfugly-poll-status-pill ${statusClass}">${escapeHtml(statusText)}</span>
                    <span style="font-size:11px;color:#94a3b8;display:inline;">One single <strong>Update</strong> button below submits all slots together.</span>
                </div>
            </div>
            <div style="display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <span class="unfugly-poll-status-pill ${replayPillClass}" data-inline-replay-status>
                    ${escapeHtml(state.replayLastStatusText || (hasCaptured ? 'Update API captured' : 'Click Update to auto-replay every 0.5s'))}
                </span>
                ${
                    hasCaptured
                        ? `<button type="button" class="unfugly-poll-btn ${state.replayActive ? 'unfugly-poll-btn-danger' : ''}" data-inline-action="toggle-replay">
                               ${svgIcon(state.replayActive ? 'stop' : 'repeat', 12)}
                               <span>${state.replayActive ? 'Stop Replay (0.5s)' : 'Replay Every 0.5s'}</span>
                           </button>`
                        : ''
                }
            </div>
        `;

        const updateBtn = formRoot.querySelector(
            'input[type="submit"][name="update"].zc-live-primary-btn, input[type="submit"][value="Update"].zc-live-primary-btn, input[type="submit"][value="Update"]'
        );
        const rawHolder = updateBtn?.closest('.form-action-container, .zc-live-btn-wrp, div, p') || null;
        const updateHolder = rawHolder && rawHolder !== formRoot && formRoot.contains(rawHolder) ? rawHolder : updateBtn;
        if (!bar.parentElement) {
            if (updateHolder && updateHolder.parentElement && formRoot.contains(updateHolder)) {
                updateHolder.parentElement.insertBefore(bar, updateHolder);
            } else {
                formRoot.appendChild(bar);
            }
        }

        const searchBtn = bar.querySelector('[data-inline-action="search-top"]');
        if (searchBtn) {
            searchBtn.onclick = () => runAllSlotsAutoFill({ forceOverwrite: true });
        }
        const stopSearchBtn = bar.querySelector('[data-inline-action="stop-fill"]');
        if (stopSearchBtn) {
            stopSearchBtn.onclick = async () => {
                state.runToken += 1;
                state.isRunning = false;
                const freshQueues = (await loadQueueData()).queues;
                renderPollingPanel(detectFormSlotRows(), freshQueues);
                notifyUser('Polling auto-fill stopped.', 'info', 2000);
            };
        }
        const replayToggleBtn = bar.querySelector('[data-inline-action="toggle-replay"]');
        if (replayToggleBtn) {
            replayToggleBtn.onclick = () => {
                if (state.replayActive) {
                    stopReplayLoop('user_stopped');
                } else {
                    startReplayLoop();
                }
            };
        }
    }

    /**
     * Renders the Polling Automation Assistant panel on Course_Registration_Page_18_Regulation.
     */
    function renderPollingPanel(detectedRows, queues, { isCompleted = false } = {}) {
        renderInlineFormBar(detectedRows, { isCompleted });

        const queuedSlotCount = Object.keys(queues).length;
        const subtitle = isCompleted
            ? 'Registration completed'
            : state.replayActive
                ? `Replaying Update every 0.5s (${state.replayAttempts} sent)`
                : state.isRunning
                    ? 'Searching dropdowns...'
                    : detectedRows.length > 0
                        ? `${detectedRows.length} slot row(s) ready · ${queuedSlotCount} queue(s)`
                        : 'Waiting for active polling rows';

        const body = ensurePanel('Polling Auto-Fill', subtitle);
        if (!body) return;

        const rowSlots = detectedRows.map((r) => r.slot);
        const allSlots = Array.from(new Set([...rowSlots, ...Object.keys(queues)])).sort();

        let contentHtml = '';
        if (allSlots.length === 0) {
            contentHtml = `
                <div class="unfugly-poll-empty">
                    No queues saved yet. Visit <strong>My Electives</strong> to queue courses per slot before polling begins.
                </div>
            `;
        } else {
            const cardsHtml = allSlots
                .map((slot) => {
                    const rowInfo = detectedRows.find((r) => r.slot === slot);
                    const slotQueue = queues[slot] || [];
                    const st = state.slotStatuses[slot];

                    let pillClass = '';
                    let pillText = '';
                    if (st) {
                        pillText = st.text;
                        if (st.status === 'selected') pillClass = 'is-success';
                        else if (st.status === 'running') pillClass = 'is-running';
                        else if (st.status === 'error') pillClass = 'is-error';
                    } else if (!rowInfo) {
                        pillText = 'Not on form';
                    } else if (rowInfo.currentSelection) {
                        pillClass = 'is-success';
                        pillText = `Form: ${rowInfo.currentSelection}`;
                    } else if (slotQueue.length === 0) {
                        pillText = 'No queue';
                    } else {
                        pillText = `${slotQueue.length} queued`;
                    }

                    const activeIdx = st && typeof st.activeIndex === 'number' ? st.activeIndex : -1;
                    const canSkipNext = Boolean(rowInfo && slotQueue.length > activeIdx + 1 && activeIdx >= 0);

                    const queuePreview =
                        slotQueue.length > 0
                            ? slotQueue
                                  .slice(0, 4)
                                  .map((c, idx) => {
                                      const prefix = idx === activeIdx ? '>' : `#${idx + 1}`;
                                      return `<span style="color:${idx === activeIdx ? '#93c5fd' : '#94a3b8'};font-weight:${idx === activeIdx ? '700' : '500'};">${prefix} ${escapeHtml(c.courseCode)}</span>`;
                                  })
                                  .join(' · ') + (slotQueue.length > 4 ? ` +${slotQueue.length - 4}` : '')
                            : '<span style="color:#64748b;">No courses queued for this slot</span>';

                    return `
                        <div class="unfugly-poll-card" style="flex-direction:column;align-items:stretch;gap:7px;">
                            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                                <div style="display:flex;align-items:center;gap:7px;min-width:0;">
                                    <span class="unfugly-poll-rank">Slot ${escapeHtml(slot)}</span>
                                    <span class="unfugly-poll-status-pill ${pillClass}">${escapeHtml(pillText)}</span>
                                </div>
                                <div style="display:flex;align-items:center;gap:4px;">
                                    <button type="button" class="unfugly-poll-btn unfugly-poll-btn-sm" data-run-slot="${escapeHtml(slot)}" ${!rowInfo || slotQueue.length === 0 || state.isRunning ? 'disabled' : ''} title="Search and select top available course for Slot ${escapeHtml(slot)}">
                                        ${svgIcon('play', 11)}
                                        <span>Fill</span>
                                    </button>
                                    <button type="button" class="unfugly-poll-btn unfugly-poll-btn-sm" data-next-slot="${escapeHtml(slot)}" ${!canSkipNext || state.isRunning ? 'disabled' : ''} title="Skip current and try next course in queue">
                                        ${svgIcon('skipForward', 11)}
                                        <span>Next</span>
                                    </button>
                                </div>
                            </div>
                            <div style="font-size:10.5px;line-height:1.4;word-break:break-word;">${queuePreview}</div>
                        </div>
                    `;
                })
                .join('');

            contentHtml = `<div class="unfugly-poll-list">${cardsHtml}</div>`;
        }

        const noRowsNotice = isCompleted
            ? `<div style="display:flex;align-items:flex-start;gap:7px;padding:8px 10px;border-radius:8px;background:rgba(16,185,129,0.12);border:1px solid rgba(16,185,129,0.35);color:#6ee7b7;font-size:11px;">
                   ${svgIcon('check', 14)}
                   <span>Course registration is already completed for this account. View your confirmed courses below.</span>
               </div>`
            : detectedRows.length === 0
                ? `<div style="display:flex;align-items:flex-start;gap:7px;padding:8px 10px;border-radius:8px;background:rgba(245,158,11,0.1);border:1px solid rgba(245,158,11,0.3);color:#fcd34d;font-size:11px;">
                       ${svgIcon('alert', 14)}
                       <span>No active slot rows detected on the form (polling may be closed or still loading). Click <strong>Search Top Priority</strong> once rows appear, then click the single bottom <strong>Update</strong> button.</span>
                   </div>`
                : `<div style="display:flex;align-items:flex-start;gap:7px;padding:8px 10px;border-radius:8px;background:rgba(16,185,129,0.1);border:1px solid rgba(16,185,129,0.28);color:#a7f3d0;font-size:11px;">
                       ${svgIcon('check', 14)}
                       <span>Selections do not auto-submit. All slots are submitted together by Zoho&apos;s single bottom <strong>Update</strong> button.</span>
                   </div>`;

        const cap = state.capturedCall;
        const capPillClass =
            state.replayLastStatusTone === 'success'
                ? 'is-success'
                : state.replayLastStatusTone === 'running'
                    ? 'is-running'
                    : state.replayLastStatusTone === 'error'
                        ? 'is-error'
                        : '';
        const capShortUrl = cap ? String(cap.url).replace(/^https?:\/\/[^/]+/i, '') : '';
        const replayBoxHtml = `
            <div class="unfugly-poll-replay-box">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                    <div style="display:flex;align-items:center;gap:6px;min-width:0;">
                        ${svgIcon('radio', 13)}
                        <strong style="font-size:11.5px;color:#ffffff;">Update API Capture &amp; 0.5s Replay</strong>
                    </div>
                    <span class="unfugly-poll-status-pill ${capPillClass}" data-replay-pill>
                        ${escapeHtml(state.replayLastStatusText || (cap ? 'Captured' : 'Waiting'))}
                    </span>
                </div>
                ${
                    cap
                        ? `<div style="font-size:10.5px;color:#cbd5e1;line-height:1.4;word-break:break-word;">
                               <div><strong style="color:#93c5fd;">${escapeHtml(cap.method)}</strong> <span style="color:#94a3b8;">${escapeHtml(capShortUrl)}</span></div>
                               <div style="margin-top:2px;">${escapeHtml(cap.summary || 'PE_OE_Registration payload')}</div>
                           </div>
                           <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:10.5px;color:#94a3b8;">
                               <span data-replay-stats>Attempts: ${state.replayAttempts} · In-flight: ${state.replayInFlightCount}</span>
                               <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;margin:0;color:#cbd5e1;">
                                   <input type="checkbox" id="unfugly-poll-autoreplay-submit" ${state.autoReplayOnSubmit ? 'checked' : ''} />
                                   <span>Auto-replay on Update</span>
                               </label>
                               <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;margin:0;color:#cbd5e1;">
                                   <input type="checkbox" id="unfugly-poll-autostop" ${state.replayAutoStop ? 'checked' : ''} />
                                   <span>Auto-stop on success</span>
                               </label>
                           </div>
                           <div class="unfugly-poll-replay-log" data-replay-log>${
                               state.replayHistory.length > 0
                                   ? state.replayHistory.map((line) => `<div>${escapeHtml(line)}</div>`).join('')
                                   : escapeHtml(cap.lastOutcome ? `Last: ${cap.lastOutcome}` : 'Ready to replay every 0.5s if portal hangs.')
                           }</div>
                           <div style="display:flex;align-items:center;gap:6px;">
                               ${
                                   state.replayActive
                                       ? `<button type="button" class="unfugly-poll-btn unfugly-poll-btn-danger" style="flex:1;" data-action="stop-replay">
                                              ${svgIcon('stop', 12)}
                                              <span>Stop Replay</span>
                                          </button>`
                                       : `<button type="button" class="unfugly-poll-btn unfugly-poll-btn-primary" data-action="start-replay">
                                              ${svgIcon('repeat', 12)}
                                              <span>Replay Every 0.5s</span>
                                          </button>`
                               }
                               <button type="button" class="unfugly-poll-btn unfugly-poll-btn-sm" data-action="single-replay" ${state.replayActive ? 'disabled' : ''} title="Send one replay request now">
                                   ${svgIcon('play', 11)}
                                   <span>Once</span>
                               </button>
                               <button type="button" class="unfugly-poll-btn unfugly-poll-btn-sm" data-action="clear-capture" ${state.replayActive ? 'disabled' : ''} title="Clear captured Update call">
                                   ${svgIcon('trash', 11)}
                               </button>
                           </div>`
                        : `<div style="display:flex;flex-direction:column;gap:6px;font-size:11px;color:#94a3b8;line-height:1.4;">
                               <span>On clicking <strong>Update</strong>, Unfugly replays the same request every 0.5s so you don&apos;t have to keep clicking manually. If a course is unavailable, replay stops and picks the next priority course.</span>
                               <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;margin:0;color:#cbd5e1;font-size:10.5px;">
                                   <input type="checkbox" id="unfugly-poll-autoreplay-submit" ${state.autoReplayOnSubmit ? 'checked' : ''} />
                                   <span>Auto-replay every 0.5s when Update is clicked</span>
                               </label>
                           </div>`
                }
            </div>
        `;

        body.innerHTML = `
            ${noRowsNotice}
            ${
                isCompleted
                    ? ''
                    : `<div class="unfugly-poll-checkbox-row">
                           <label>
                               <input type="checkbox" id="unfugly-poll-overwrite" ${!state.overwriteExisting ? 'checked' : ''} />
                               <span>Skip overwriting already chosen slots on initial open</span>
                           </label>
                       </div>`
            }
            ${contentHtml}
            ${isCompleted ? '' : replayBoxHtml}
            <div class="unfugly-poll-footer">
                ${
                    isCompleted
                        ? `<button type="button" class="unfugly-poll-btn unfugly-poll-btn-primary" data-action="goto-confirmation">
                               <span>View Confirmation</span>
                               ${svgIcon('arrowRight', 13)}
                           </button>`
                        : state.isRunning
                            ? `<button type="button" class="unfugly-poll-btn unfugly-poll-btn-danger" style="flex:1;" data-action="stop-fill">
                                   ${svgIcon('stop', 13)}
                                   <span>Stop Search</span>
                               </button>`
                            : `<button type="button" class="unfugly-poll-btn unfugly-poll-btn-primary" data-action="run-all">
                                   ${svgIcon('search', 13)}
                                   <span>Search Top Priority</span>
                               </button>`
                }
                <button type="button" class="unfugly-poll-btn" data-action="goto-electives" title="Edit Queues on My Electives">
                    ${svgIcon('refresh', 12)}
                    <span>Edit Queues</span>
                </button>
            </div>
        `;

        const overwriteInput = body.querySelector('#unfugly-poll-overwrite');
        if (overwriteInput) {
            overwriteInput.checked = !state.overwriteExisting;
            overwriteInput.onchange = () => {
                state.overwriteExisting = !overwriteInput.checked;
            };
        }

        const runAllBtn = body.querySelector('[data-action="run-all"]');
        if (runAllBtn) {
            runAllBtn.onclick = () => runAllSlotsAutoFill({ forceOverwrite: true });
        }

        const autoReplaySubmitInput = body.querySelector('#unfugly-poll-autoreplay-submit');
        if (autoReplaySubmitInput) {
            autoReplaySubmitInput.onchange = () => {
                state.autoReplayOnSubmit = Boolean(autoReplaySubmitInput.checked);
                if (!state.autoReplayOnSubmit) {
                    clearAutoReplayGraceTimer();
                }
            };
        }

        const autoStopInput = body.querySelector('#unfugly-poll-autostop');
        if (autoStopInput) {
            autoStopInput.onchange = () => {
                state.replayAutoStop = Boolean(autoStopInput.checked);
            };
        }

        const startReplayBtn = body.querySelector('[data-action="start-replay"]');
        if (startReplayBtn) {
            startReplayBtn.onclick = () => startReplayLoop();
        }

        const stopReplayBtn = body.querySelector('[data-action="stop-replay"]');
        if (stopReplayBtn) {
            stopReplayBtn.onclick = () => stopReplayLoop('user_stopped');
        }

        const singleReplayBtn = body.querySelector('[data-action="single-replay"]');
        if (singleReplayBtn) {
            singleReplayBtn.onclick = () => sendSingleReplay();
        }

        const clearCaptureBtn = body.querySelector('[data-action="clear-capture"]');
        if (clearCaptureBtn) {
            clearCaptureBtn.onclick = async () => {
                stopReplayLoop('cleared', { skipRender: true });
                state.capturedCall = null;
                state.replayAttempts = 0;
                state.replayHistory = [];
                state.replayLastStatusText = '';
                state.replayLastStatusTone = 'neutral';
                await saveCapturedCall(null);
                renderPollingPanel(detectFormSlotRows(), (await loadQueueData()).queues);
            };
        }

        const stopBtn = body.querySelector('[data-action="stop-fill"]');
        if (stopBtn) {
            stopBtn.onclick = () => {
                state.runToken += 1;
                state.isRunning = false;
                renderPollingPanel(detectFormSlotRows(), queues);
                notifyUser('Polling auto-fill stopped.', 'info', 2000);
            };
        }

        body.querySelectorAll('[data-run-slot]').forEach((btn) => {
            btn.onclick = async () => {
                if (state.isRunning) return;
                const slot = btn.getAttribute('data-run-slot');
                const freshRows = detectFormSlotRows();
                const rowInfo = freshRows.find((r) => r.slot === slot);
                const freshQueues = (await loadQueueData()).queues;
                if (!rowInfo) return;
                const myToken = ++state.runToken;
                state.isRunning = true;
                const ok = await fillSingleSlotRow(rowInfo, freshQueues[slot] || [], 0, myToken);
                state.isRunning = false;
                renderPollingPanel(detectFormSlotRows(), freshQueues);
                if (ok) highlightUpdateButton();
            };
        });

        body.querySelectorAll('[data-next-slot]').forEach((btn) => {
            btn.onclick = async () => {
                if (state.isRunning) return;
                const slot = btn.getAttribute('data-next-slot');
                const freshRows = detectFormSlotRows();
                const rowInfo = freshRows.find((r) => r.slot === slot);
                const freshQueues = (await loadQueueData()).queues;
                if (!rowInfo) return;
                const prevIdx = state.slotStatuses[slot]?.activeIndex ?? 0;
                const myToken = ++state.runToken;
                state.isRunning = true;
                const ok = await fillSingleSlotRow(rowInfo, freshQueues[slot] || [], prevIdx + 1, myToken);
                state.isRunning = false;
                renderPollingPanel(detectFormSlotRows(), freshQueues);
                if (ok) highlightUpdateButton();
            };
        });

        const confirmBtn = body.querySelector('[data-action="goto-confirmation"]');
        if (confirmBtn) {
            confirmBtn.onclick = () => {
                global.location.hash = '#Page:Course_Confirmation_Elective_Polling';
            };
        }

        const electivesBtn = body.querySelector('[data-action="goto-electives"]');
        if (electivesBtn) {
            electivesBtn.onclick = () => {
                global.location.hash = '#Page:My_Electives_18_or_21_Regulation';
            };
        }
    }

    /**
     * Checks whether Zoho's PE_OE_Registration onLoad workflow (actiontype: 2)
     * has finished disabling the read-only Slot dropdowns and populating options.
     */
    function isPollingWorkflowSettled(rows) {
        return Array.isArray(rows) && rows.some((r) => r.slotContainer?.classList.contains('select2-container-disabled'));
    }

    /**
     * Mounts the Polling Assistant when on Course_Registration_Page_18_Regulation / PE_OE_Registration.
     */
    async function handlePollingPage() {
        const hash = global.location.hash || '';
        if (!isPollingHash(hash)) return;

        if (state.activeMode === 'polling' && document.getElementById(PANEL_ID)) {
            if (isPollingCompletedView()) {
                stopReplayLoop('already_completed', { skipRender: true });
                state.capturedCall = null;
                await saveCapturedCall(null);
                renderPollingPanel([], (await loadQueueData()).queues, { isCompleted: true });
            } else if (!state.isRunning && !state.handlingUnavailable && !document.getElementById(INLINE_BAR_ID)) {
                renderPollingPanel(detectFormSlotRows(), (await loadQueueData()).queues);
            }
            return;
        }

        cleanup();
        ensureNetCaptureListeners();
        state.activeMode = 'polling';
        state.activeHash = hash;
        const myToken = state.runToken;

        // Restore previously captured Update API call for this NetID (in case portal hung & user reloaded)
        state.capturedCall = await loadCapturedCall();
        if (state.capturedCall && !state.replayLastStatusText) {
            state.replayLastStatusText = state.capturedCall.lastOutcome || 'Captured call ready';
        }

        // Wait for Zoho PE_OE_Registration form or container
        for (let attempt = 0; attempt < 40; attempt += 1) {
            if (state.runToken !== myToken || !isPollingHash(global.location.hash)) return;
            const formEl = document.querySelector(
                'form[name="PE_OE_Registration"], .zcform_PE_OE_Registration, #zc-viewcontainer_Course_Registration_Page_18_Regulation, #zc-viewcontainer_Course_Registration_Page_New_Regulation'
            );
            if (formEl) break;
            await delay(200);
        }

        if (state.runToken !== myToken || !isPollingHash(global.location.hash)) return;

        const { queues } = await loadQueueData();
        if (isPollingCompletedView()) {
            renderPollingPanel([], queues, { isCompleted: true });
            return;
        }

        let detectedRows = detectFormSlotRows();
        renderPollingPanel(detectedRows, queues);

        // Allow Zoho's onLoad workflow (actiontype: 2) and Select2 initialization to settle
        if (detectedRows.length === 0) {
            for (let attempt = 0; attempt < 10; attempt += 1) {
                if (state.runToken !== myToken || !isPollingHash(global.location.hash)) return;
                if (isPollingCompletedView()) {
                    renderPollingPanel([], (await loadQueueData()).queues, { isCompleted: true });
                    return;
                }
                await delay(250);
                detectedRows = detectFormSlotRows();
                if (detectedRows.length > 0) break;
            }
        }

        if (state.runToken !== myToken || !isPollingHash(global.location.hash)) return;

        if (detectedRows.length > 0) {
            // Wait for actiontype: 2 to finish disabling Slot and running clear + task 1005 append on Course_Code
            for (let attempt = 0; attempt < 15 && !isPollingWorkflowSettled(detectedRows); attempt += 1) {
                if (state.runToken !== myToken || !isPollingHash(global.location.hash)) return;
                await delay(150);
                detectedRows = detectFormSlotRows();
            }
            if (state.runToken !== myToken || !isPollingHash(global.location.hash)) return;
            await delay(150);
            if (state.runToken !== myToken || !isPollingHash(global.location.hash)) return;
            detectedRows = detectFormSlotRows();
        }

        const latestQueuesData = await loadQueueData();
        renderPollingPanel(detectedRows, latestQueuesData.queues);

        // Observe late-rendered subform rows if polling form loads slowly
        const watchTarget =
            document.querySelector('#zc-viewcontainer_Course_Registration_Page_18_Regulation, #zc-viewcontainer_Course_Registration_Page_New_Regulation') ||
            document.body;
        if (detectedRows.length === 0 && watchTarget && typeof MutationObserver !== 'undefined') {
            state.containerObserver = new MutationObserver(async () => {
                if (state.runToken !== myToken || state.isRunning || !isPollingHash(global.location.hash)) return;
                const lateRows = detectFormSlotRows();
                if (lateRows.length > 0) {
                    if (state.containerObserver) {
                        state.containerObserver.disconnect();
                        state.containerObserver = null;
                    }
                    await delay(500);
                    if (state.runToken !== myToken || !isPollingHash(global.location.hash)) return;
                    const settledRows = detectFormSlotRows();
                    const latestQueues = (await loadQueueData()).queues;
                    renderPollingPanel(settledRows, latestQueues);
                    const hasQueue = settledRows.some((r) => (latestQueues[r.slot] || []).length > 0);
                    if (settledRows.length > 0 && hasQueue && state.lastAutoFilledHash !== hash) {
                        state.lastAutoFilledHash = hash;
                        await runAllSlotsAutoFill({ forceOverwrite: false });
                    }
                }
            });
            state.containerObserver.observe(watchTarget, { childList: true, subtree: true });
        }

        // Automatically search & select queued courses if matching slot rows are present
        const hasMatchingQueue = detectedRows.some((r) => (latestQueuesData.queues[r.slot] || []).length > 0);
        if (detectedRows.length > 0 && hasMatchingQueue && state.lastAutoFilledHash !== hash) {
            state.lastAutoFilledHash = hash;
            await runAllSlotsAutoFill({ forceOverwrite: false });
        }
    }

    /**
     * Route dispatcher called by content.js handleCurrentPage().
     */
    function handleRoute(hash) {
        const targetHash = hash ?? (global.location?.hash || '');
        if (isElectivesHash(targetHash)) {
            return handleElectivesPage();
        }
        if (isPollingHash(targetHash)) {
            return handlePollingPage();
        }
        if (state.activeMode !== null || document.getElementById(PANEL_ID)) {
            cleanup();
        }
        return Promise.resolve();
    }

    const api = {
        handleRoute,
        handleElectivesPage,
        handlePollingPage,
        cleanup,
        isElectivesHash,
        isPollingHash,
        parseElectivesTable,
        detectFormSlotRows,
        doesOptionMatchCourseCode,
        selectCourseInRow,
        runAllSlotsAutoFill,
        loadQueueData,
        saveQueueData,
        loadCapturedCall,
        saveCapturedCall,
        classifyZohoSubmitResponse,
        startReplayLoop,
        stopReplayLoop,
        sendSingleReplay,
        toggleCourseInQueue,
        moveCourseInQueue,
        removeCourseFromQueue,
        clearSlotQueue,
        getStorageKey,
        getCapturedStorageKey,
        _state: state
    };

    global.UnfuglyPolling = api;

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
})(typeof window !== 'undefined' ? window : globalThis);
