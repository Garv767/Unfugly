// extension/academia/feedbackNetworkHook.js
// MAIN-world network hook for SRM Academia Student_Feedback_Form.
// - Captures workflow/Student_Feedback_Form (and fieldoptions fallback) for Instant Fill.
// - Coalesces and caches the first valid rating fieldoptions response (95-123 calls -> 1 call).
// - Executes same-origin /edit POST commands for Instant Fill.
// - Observes genuine manual /edit POST completions for single +1 count tracking.

(function (global) {
    'use strict';

    if (global.__UNFUGLY_FEEDBACK_NET_HOOK__) {
        return;
    }
    global.__UNFUGLY_FEEDBACK_NET_HOOK__ = true;

    const WORKFLOW_EVENT = 'unfugly:feedback-workflow-captured';
    const REQUEST_SNAPSHOT_EVENT = 'unfugly:feedback-request-snapshot';
    const SUBMIT_COMMAND_EVENT = 'unfugly:feedback-submit-command';
    const SUBMIT_RESULT_EVENT = 'unfugly:feedback-submit-result';
    const EDIT_RESPONSE_EVENT = 'unfugly:feedback-edit-response';
    const FILL_COMMAND_EVENT = 'unfugly:feedback-fill-command';
    const FILL_RESULT_EVENT = 'unfugly:feedback-fill-result';
    const CLEAR_COMMAND_EVENT = 'unfugly:feedback-clear-command';
    const CLEAR_RESULT_EVENT = 'unfugly:feedback-clear-result';

    const RATING_LABELS = ['Poor', 'Average', 'Good', 'Very Good', 'Excellent'];
    const RATING_FIELDS = new Set([
        'Punctuality',
        'Sincerity',
        'Subject_Knowledge',
        'Lecture_Preparation',
        'Communication_Presentation_Skills',
        'Coverage_of_Syllabus_as_per_Schedule',
        'Controlling_of_the_Classes',
        'Standard_of_Test_Questions',
        'Discussion_of_Test_Questions',
        'Fairness_in_valuation',
        'Interaction_Approachability',
        'Helping_for_Clarification_of_Doubts',
        'Knowledge_Gained_at_Present_on_the_Subject',
        'Overall_Rating_of_the_Teacher',
        'Knowledge_on_Laboratory_Course',
        'Skills_for_Explanation_Demonstration_of_the_Experiments',
        'Coverage_of_Experiments_as_per_Schedule',
        'Discussion_on_Experiments_Procedure_Results_Analysis',
        'Fairness_in_Evaluation_of_Observation_Record',
        'Availability_During_Practical_Periods',
        'Knowledge_Gained_at_Present_on_the_Laboratory_Course'
    ]);

    const state = {
        latestSnapshot: null,
        cachedRatingOptionsText: null,
        inFlightRatingRequest: false,
        pendingRatingQueue: [],
        internalFetchDepth: 0
    };

    function emit(eventName, detail) {
        try {
            global.dispatchEvent(new CustomEvent(eventName, { detail }));
        } catch (_) {}
    }

    function resolveUrl(rawUrl) {
        try {
            return new URL(String(rawUrl || ''), global.location?.href || 'https://academia.srmist.edu.in/').href;
        } catch (_) {
            return String(rawUrl || '');
        }
    }

    function serializeBody(body) {
        if (body == null) return '';
        if (typeof body === 'string') return body;
        if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) {
            return body.toString();
        }
        if (typeof FormData !== 'undefined' && body instanceof FormData) {
            const params = new URLSearchParams();
            body.forEach((value, key) => {
                if (typeof value === 'string') params.append(key, value);
            });
            return params.toString();
        }
        return String(body);
    }

    function isWorkflowUrl(url) {
        return /\/academia-academic-services\/workflow\/Student_Feedback_Form(?:[?#]|$)/i.test(url);
    }

    function isRatingFieldOptionsUrl(url) {
        const match = String(url || '').match(/\/form\/Student_Feedback_Form\/fieldoptions\/([^/?#]+)(?:[?#]|$)/i);
        if (!match) return false;
        return RATING_FIELDS.has(match[1]);
    }

    function isEditSubmitUrl(url) {
        return /\/academia-academic-services\/form\/Student_Feedback_Form\/edit(?:[?#]|$)/i.test(url);
    }

    function isValidRatingOptionsText(text) {
        if (!text) return false;
        try {
            const parsed = JSON.parse(text);
            if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.data)) return false;
            const texts = new Set(parsed.data.map((item) => String(item?.text || '').trim()));
            return RATING_LABELS.every((label) => texts.has(label));
        } catch (_) {
            return false;
        }
    }

    function extractPkValue(bodyText) {
        try {
            return (new URLSearchParams(String(bodyText || '')).get('pkValue') || '').trim();
        } catch (_) {
            return '';
        }
    }

    function recordSnapshot(source, url, bodyText) {
        if (!bodyText) return;
        // Prefer real workflow snapshots; only let fieldoptions fill in if no workflow snapshot exists
        if (source === 'fieldoptions' && state.latestSnapshot && state.latestSnapshot.source === 'workflow') {
            return;
        }
        const detail = {
            source,
            url,
            body: bodyText,
            pkValue: extractPkValue(bodyText),
            capturedAtMs: Date.now()
        };
        state.latestSnapshot = detail;
        emit(WORKFLOW_EVENT, detail);
    }

    function fulfillCachedXhr(xhr, responseText) {
        const contentType = 'application/json;charset=UTF-8';
        const respValue = xhr.responseType === 'json' ? JSON.parse(responseText) : responseText;

        try {
            Object.defineProperty(xhr, 'readyState', { configurable: true, get: () => 4 });
            Object.defineProperty(xhr, 'status', { configurable: true, get: () => 200 });
            Object.defineProperty(xhr, 'statusText', { configurable: true, get: () => 'OK' });
            Object.defineProperty(xhr, 'responseText', { configurable: true, get: () => responseText });
            Object.defineProperty(xhr, 'response', { configurable: true, get: () => respValue });
            xhr.getResponseHeader = (name) => {
                if (String(name || '').toLowerCase() === 'content-type') return contentType;
                return null;
            };
            xhr.getAllResponseHeaders = () => `content-type: ${contentType}\r\n`;
        } catch (_) {
            return false;
        }

        queueMicrotask(() => {
            const fire = (type) => {
                try {
                    const ev = new Event(type);
                    if (type === 'readystatechange' && typeof xhr.onreadystatechange === 'function') {
                        xhr.onreadystatechange(ev);
                    }
                    xhr.dispatchEvent(ev);
                } catch (_) {}
            };
            fire('readystatechange');
            fire('load');
            fire('loadend');
        });
        return true;
    }

    function flushPendingQueue(origSend, cachedText) {
        const pending = state.pendingRatingQueue.splice(0, state.pendingRatingQueue.length);
        for (const item of pending) {
            if (cachedText && fulfillCachedXhr(item.xhr, cachedText)) {
                continue;
            }
            origSend.apply(item.xhr, item.args);
        }
    }

    if (typeof global.XMLHttpRequest === 'function' && global.XMLHttpRequest.prototype) {
        const origOpen = global.XMLHttpRequest.prototype.open;
        const origSend = global.XMLHttpRequest.prototype.send;

        global.XMLHttpRequest.prototype.open = function (method, url) {
            this.__unfuglyFeedbackMeta = {
                method: String(method || 'GET').toUpperCase(),
                url: resolveUrl(url)
            };
            return origOpen.apply(this, arguments);
        };

        global.XMLHttpRequest.prototype.send = function (body) {
            const meta = this.__unfuglyFeedbackMeta;
            if (!meta || meta.method !== 'POST') {
                return origSend.apply(this, arguments);
            }

            const bodyText = serializeBody(body);

            if (isWorkflowUrl(meta.url)) {
                recordSnapshot('workflow', meta.url, bodyText);
                return origSend.apply(this, arguments);
            }

            if (isRatingFieldOptionsUrl(meta.url)) {
                recordSnapshot('fieldoptions', meta.url, bodyText);

                if (state.cachedRatingOptionsText) {
                    if (fulfillCachedXhr(this, state.cachedRatingOptionsText)) {
                        return undefined;
                    }
                }

                if (state.inFlightRatingRequest) {
                    state.pendingRatingQueue.push({ xhr: this, args: Array.from(arguments) });
                    return undefined;
                }

                state.inFlightRatingRequest = true;
                let settled = false;
                const finish = (cachedText) => {
                    if (settled) return;
                    settled = true;
                    state.inFlightRatingRequest = false;
                    if (cachedText) {
                        state.cachedRatingOptionsText = cachedText;
                    }
                    flushPendingQueue(origSend, cachedText);
                };

                this.addEventListener('load', () => {
                    let respText = '';
                    try {
                        respText = typeof this.responseText === 'string' ? this.responseText : '';
                    } catch (_) {}
                    if (this.status === 200 && isValidRatingOptionsText(respText)) {
                        finish(respText);
                    } else {
                        finish(null);
                    }
                });
                this.addEventListener('error', () => finish(null));
                this.addEventListener('abort', () => finish(null));
                this.addEventListener('timeout', () => finish(null));

                return origSend.apply(this, arguments);
            }

            if (isEditSubmitUrl(meta.url)) {
                const pkValue = extractPkValue(bodyText);
                let reported = false;
                const reportOnce = (outcome) => {
                    if (reported) return;
                    reported = true;
                    emit(EDIT_RESPONSE_EVENT, {
                        url: meta.url,
                        pkValue,
                        ...outcome
                    });
                };

                this.addEventListener('load', () => {
                    let respText = '';
                    try {
                        respText = typeof this.responseText === 'string' ? this.responseText : '';
                    } catch (_) {}
                    reportOnce({
                        status: this.status || 0,
                        ok: this.status >= 200 && this.status < 300,
                        responseText: respText,
                        error: ''
                    });
                });
                this.addEventListener('error', () => {
                    reportOnce({ status: this.status || 0, ok: false, responseText: '', error: 'Network error' });
                });
                this.addEventListener('timeout', () => {
                    reportOnce({ status: 0, ok: false, responseText: '', error: 'Request timed out' });
                });
                this.addEventListener('abort', () => {
                    reportOnce({ status: 0, ok: false, responseText: '', error: 'Request aborted' });
                });
            }

            return origSend.apply(this, arguments);
        };
    }

    if (typeof global.fetch === 'function') {
        const origFetch = global.fetch;
        global.fetch = function (input, init = {}) {
            if (state.internalFetchDepth > 0) {
                return origFetch.apply(this, arguments);
            }

            const rawUrl = typeof input === 'string' ? input : input?.url || '';
            const absUrl = resolveUrl(rawUrl);
            const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();

            if (method === 'POST' && isWorkflowUrl(absUrl)) {
                recordSnapshot('workflow', absUrl, serializeBody(init?.body));
            } else if (method === 'POST' && isEditSubmitUrl(absUrl)) {
                const pkValue = extractPkValue(serializeBody(init?.body));
                const promise = origFetch.apply(this, arguments);
                if (promise && typeof promise.then === 'function') {
                    promise.then(
                        async (resp) => {
                            let respText = '';
                            try {
                                respText = await resp.clone().text();
                            } catch (_) {}
                            emit(EDIT_RESPONSE_EVENT, {
                                url: absUrl,
                                pkValue,
                                status: resp.status || 0,
                                ok: Boolean(resp.ok),
                                responseText: respText,
                                error: ''
                            });
                        },
                        (err) => {
                            emit(EDIT_RESPONSE_EVENT, {
                                url: absUrl,
                                pkValue,
                                status: 0,
                                ok: false,
                                responseText: '',
                                error: (err && err.message) || 'Network error'
                            });
                        }
                    );
                }
                return promise;
            }

            return origFetch.apply(this, arguments);
        };
    }

    global.addEventListener('hashchange', () => {
        const hash = String(global.location?.hash || '');
        if (!hash.includes('#Course_Feedback')) {
            state.latestSnapshot = null;
        }
    });

    global.addEventListener(REQUEST_SNAPSHOT_EVENT, () => {
        if (state.latestSnapshot) {
            emit(WORKFLOW_EVENT, state.latestSnapshot);
        }
    });

    function isEmptySelect2Label(label) {
        const trimmed = String(label ?? '').trim();
        return !trimmed || /^(?:-*\s*select\s*-*|none)$/i.test(trimmed);
    }

    function isRatingContainerClass(className) {
        const match = String(className || '').match(/zc-Enter_Your_Feedback_Here_(?:Theory|Practical)-([A-Za-z0-9_]+)/);
        if (!match) return false;
        return RATING_FIELDS.has(match[1]);
    }

    global.addEventListener(FILL_COMMAND_EVENT, (ev) => {
        const detail = ev && ev.detail;
        if (!detail || !detail.ratingId || !detail.ratingLabel) return;

        const requestId = detail.requestId || '';
        const jq = global.jQuery || global.$ || null;
        if (typeof jq !== 'function' || !global.document || typeof global.document.querySelectorAll !== 'function') {
            emit(FILL_RESULT_EVENT, {
                requestId,
                usedDirectSelect2: false,
                updatedCount: 0,
                remainingEmptyCount: -1
            });
            return;
        }

        let updatedCount = 0;
        let remainingEmptyCount = 0;
        let touchedSelect2 = false;

        const rows = Array.from(global.document.querySelectorAll('div.subformRow'));
        for (const row of rows) {
            const containers = Array.from(row.querySelectorAll('.select2-container'));
            for (const container of containers) {
                if (!isRatingContainerClass(container.className)) continue;
                const chosenSpan = container.querySelector('.select2-chosen');
                const currentText = chosenSpan ? String(chosenSpan.textContent || '').trim() : '';
                if (!isEmptySelect2Label(currentText)) continue;

                const targetInput = container.nextElementSibling;
                if (!targetInput || typeof targetInput.matches !== 'function' || !targetInput.matches('input, select')) {
                    remainingEmptyCount += 1;
                    continue;
                }

                try {
                    const $el = jq(targetInput);
                    if (!$el || typeof $el.data !== 'function' || !$el.data('select2') || typeof $el.select2 !== 'function') {
                        remainingEmptyCount += 1;
                        continue;
                    }
                    touchedSelect2 = true;
                    $el.select2('data', { id: String(detail.ratingId), text: String(detail.ratingLabel) }, true);

                    const updatedText = chosenSpan ? String(chosenSpan.textContent || '').trim() : '';
                    if (updatedText === String(detail.ratingLabel)) {
                        updatedCount += 1;
                    } else {
                        remainingEmptyCount += 1;
                    }
                } catch (_) {
                    remainingEmptyCount += 1;
                }
            }
        }

        emit(FILL_RESULT_EVENT, {
            requestId,
            usedDirectSelect2: touchedSelect2 || updatedCount > 0,
            updatedCount,
            remainingEmptyCount
        });
    });

    global.addEventListener(CLEAR_COMMAND_EVENT, (ev) => {
        const detail = ev && ev.detail;
        const requestId = (detail && detail.requestId) || '';
        const jq = global.jQuery || global.$ || null;
        if (typeof jq !== 'function' || !global.document || typeof global.document.querySelectorAll !== 'function') {
            emit(CLEAR_RESULT_EVENT, { requestId, clearedCount: 0 });
            return;
        }

        let clearedCount = 0;
        const rows = Array.from(global.document.querySelectorAll('div.subformRow'));
        for (const row of rows) {
            const containers = Array.from(row.querySelectorAll('.select2-container'));
            for (const container of containers) {
                if (!isRatingContainerClass(container.className)) continue;
                const chosenSpan = container.querySelector('.select2-chosen');
                const currentText = chosenSpan ? String(chosenSpan.textContent || '').trim() : '';
                if (isEmptySelect2Label(currentText)) continue;

                const targetInput = container.nextElementSibling;
                if (!targetInput || typeof targetInput.matches !== 'function' || !targetInput.matches('input, select')) {
                    continue;
                }
                try {
                    const $el = jq(targetInput);
                    if (!$el || typeof $el.data !== 'function' || !$el.data('select2') || typeof $el.select2 !== 'function') {
                        continue;
                    }
                    $el.select2('data', null, true);
                    clearedCount += 1;
                } catch (_) {}
            }
        }

        emit(CLEAR_RESULT_EVENT, { requestId, clearedCount });
    });

    global.addEventListener(SUBMIT_COMMAND_EVENT, async (ev) => {
        const detail = ev && ev.detail;
        if (!detail || !detail.url || !detail.body) return;

        const requestId = detail.requestId || '';
        state.internalFetchDepth += 1;
        let fetchPromise;
        try {
            fetchPromise = global.fetch(String(detail.url), {
                method: 'POST',
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                    'X-Requested-With': 'XMLHttpRequest'
                },
                body: String(detail.body)
            });
        } finally {
            state.internalFetchDepth = Math.max(0, state.internalFetchDepth - 1);
        }

        try {
            const resp = await fetchPromise;
            let respText = '';
            try {
                respText = await resp.text();
            } catch (_) {}
            emit(SUBMIT_RESULT_EVENT, {
                requestId,
                status: resp.status || 0,
                ok: Boolean(resp.ok),
                responseText: respText,
                error: ''
            });
        } catch (err) {
            emit(SUBMIT_RESULT_EVENT, {
                requestId,
                status: 0,
                ok: false,
                responseText: '',
                error: (err && err.message) || 'Network error'
            });
        }
    });
})(typeof window !== 'undefined' ? window : globalThis);
