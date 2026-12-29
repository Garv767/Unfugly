// extension/academia/pollingNetworkHook.js
// MAIN-world network interceptor and exact-request 0.5s replay executor for SRM Academia elective polling.
// Runs in the page context (MAIN world) so captured & replayed POST requests preserve identical same-origin headers and cookies.

(function (global) {
    'use strict';

    if (global.__UNFUGLY_POLLING_NET_HOOK__) {
        return;
    }
    global.__UNFUGLY_POLLING_NET_HOOK__ = true;

    const CAPTURE_EVENT = 'unfugly:polling-api-captured';
    const RESPONSE_EVENT = 'unfugly:polling-api-response';
    const REPLAY_COMMAND_EVENT = 'unfugly:polling-replay-command';
    const MAX_RESPONSE_PREVIEW = 16384;
    const DEFAULT_INTERVAL_MS = 500;
    const DEFAULT_TIMEOUT_MS = 2500;
    const DEFAULT_MAX_IN_FLIGHT = 3;

    const FORBIDDEN_HEADER_RE =
        /^(accept-charset|accept-encoding|access-control-request-headers|access-control-request-method|connection|content-length|cookie|cookie2|date|dnt|expect|host|keep-alive|origin|referer|te|trailer|transfer-encoding|upgrade|via|proxy-.*|sec-.*)$/i;

    let captureSeq = 0;
    let internalFetchDepth = 0;

    const replayState = {
        active: false,
        sessionId: 0,
        timerId: null,
        attempts: 0,
        request: null,
        intervalMs: DEFAULT_INTERVAL_MS,
        timeoutMs: DEFAULT_TIMEOUT_MS,
        maxInFlight: DEFAULT_MAX_IN_FLIGHT,
        inFlight: new Set() // Set<{ controller: AbortController, startedAt: number, attempt: number }>
    };

    function emit(eventName, detail) {
        try {
            global.dispatchEvent(new CustomEvent(eventName, { detail }));
        } catch (_) {}
    }

    function resolveAbsoluteUrl(rawUrl) {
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
                if (typeof value === 'string') {
                    params.append(key, value);
                }
            });
            return params.toString();
        }
        return String(body);
    }

    function sanitizeHeaders(headersObj) {
        const clean = {};
        if (!headersObj || typeof headersObj !== 'object') return clean;
        Object.keys(headersObj).forEach((key) => {
            if (!FORBIDDEN_HEADER_RE.test(key)) {
                clean[key] = String(headersObj[key]);
            }
        });
        return clean;
    }

    function shouldCaptureRequest(method, absUrl, bodyText) {
        if (String(method || '').toUpperCase() !== 'POST') return false;
        const url = String(absUrl || '');
        if (!url) return false;

        // Ignore workflow / fieldoptions / analytics calls
        if (/\/workflow\/|\/fieldoptions\/|analytics|unfugly-backend/i.test(url)) {
            return false;
        }

        // Direct Zoho PE_OE_Registration submit/edit/add endpoint
        if (/\/form\/[^/?#]*PE_OE_Registration[^/?#]*\/(edit|add|bulkedit)(?:[/?#]|$)/i.test(url)) {
            return true;
        }

        // Generic SRM Academia Zoho form edit/add submit that carries polling subform/formid fields
        if (
            /academia-academic-services\/form\/[^/?#]+\/(edit|add|bulkedit)(?:[/?#]|$)/i.test(url) &&
            /Select_your_Courses_here|2727643000180708015|Course_Code/i.test(String(bodyText || ''))
        ) {
            return true;
        }

        return false;
    }

    function truncateText(text) {
        const str = String(text || '');
        return str.length > MAX_RESPONSE_PREVIEW ? str.slice(0, MAX_RESPONSE_PREVIEW) : str;
    }

    function emitCaptureAndTrack(method, rawUrl, headersObj, rawBody) {
        const absUrl = resolveAbsoluteUrl(rawUrl);
        const bodyText = serializeBody(rawBody);
        if (!shouldCaptureRequest(method, absUrl, bodyText)) {
            return null;
        }

        captureSeq += 1;
        const captureId = `cap_${Date.now()}_${captureSeq}`;
        const cleanHeaders = sanitizeHeaders(headersObj);
        if (!cleanHeaders['Content-Type'] && !cleanHeaders['content-type'] && bodyText) {
            cleanHeaders['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
        }

        emit(CAPTURE_EVENT, {
            captureId,
            url: absUrl,
            method: String(method || 'POST').toUpperCase(),
            headers: cleanHeaders,
            body: bodyText,
            capturedAtMs: Date.now()
        });

        return captureId;
    }

    // Wrap XMLHttpRequest (used by Zoho Creator jQuery.ajax)
    if (typeof global.XMLHttpRequest === 'function' && global.XMLHttpRequest.prototype) {
        const origOpen = global.XMLHttpRequest.prototype.open;
        const origSetHeader = global.XMLHttpRequest.prototype.setRequestHeader;
        const origSend = global.XMLHttpRequest.prototype.send;

        global.XMLHttpRequest.prototype.open = function (method, url) {
            this.__unfuglyMeta = {
                method: String(method || 'GET').toUpperCase(),
                url: String(url || ''),
                headers: {}
            };
            return origOpen.apply(this, arguments);
        };

        global.XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
            if (this.__unfuglyMeta && name) {
                this.__unfuglyMeta.headers[String(name)] = String(value);
            }
            return origSetHeader.apply(this, arguments);
        };

        global.XMLHttpRequest.prototype.send = function (body) {
            const meta = this.__unfuglyMeta;
            const captureId =
                meta && internalFetchDepth === 0
                    ? emitCaptureAndTrack(meta.method, meta.url, meta.headers, body)
                    : null;

            if (captureId) {
                const startedAt = Date.now();
                let reported = false;
                const reportOnce = (outcome) => {
                    if (reported) return;
                    reported = true;
                    emit(RESPONSE_EVENT, {
                        captureId,
                        isReplay: false,
                        sessionId: 0,
                        attempt: 0,
                        durationMs: Date.now() - startedAt,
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
                        aborted: false,
                        responseText: truncateText(respText),
                        error: ''
                    });
                });
                this.addEventListener('error', () => {
                    reportOnce({
                        status: this.status || 0,
                        ok: false,
                        aborted: false,
                        responseText: '',
                        error: 'Network error'
                    });
                });
                this.addEventListener('timeout', () => {
                    reportOnce({
                        status: 0,
                        ok: false,
                        aborted: true,
                        responseText: '',
                        error: 'Request timed out'
                    });
                });
                this.addEventListener('abort', () => {
                    reportOnce({
                        status: 0,
                        ok: false,
                        aborted: true,
                        responseText: '',
                        error: 'Request aborted'
                    });
                });
            }

            return origSend.apply(this, arguments);
        };
    }

    // Also wrap window.fetch defensively
    if (typeof global.fetch === 'function') {
        const origFetch = global.fetch;
        global.fetch = function (input, init = {}) {
            if (internalFetchDepth > 0) {
                return origFetch.apply(this, arguments);
            }

            const rawUrl = typeof input === 'string' ? input : input?.url || '';
            const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
            const headersObj = {};
            if (init && init.headers) {
                if (typeof Headers !== 'undefined' && init.headers instanceof Headers) {
                    init.headers.forEach((v, k) => {
                        headersObj[k] = v;
                    });
                } else if (typeof init.headers === 'object') {
                    Object.assign(headersObj, init.headers);
                }
            }

            const captureId = emitCaptureAndTrack(method, rawUrl, headersObj, init ? init.body : '');
            const startedAt = Date.now();
            const promise = origFetch.apply(this, arguments);

            if (captureId && promise && typeof promise.then === 'function') {
                promise.then(
                    async (resp) => {
                        let respText = '';
                        try {
                            respText = await resp.clone().text();
                        } catch (_) {}
                        emit(RESPONSE_EVENT, {
                            captureId,
                            isReplay: false,
                            sessionId: 0,
                            attempt: 0,
                            status: resp.status || 0,
                            ok: Boolean(resp.ok),
                            aborted: false,
                            responseText: truncateText(respText),
                            error: '',
                            durationMs: Date.now() - startedAt
                        });
                    },
                    (err) => {
                        emit(RESPONSE_EVENT, {
                            captureId,
                            isReplay: false,
                            sessionId: 0,
                            attempt: 0,
                            status: 0,
                            ok: false,
                            aborted: err && err.name === 'AbortError',
                            responseText: '',
                            error: (err && err.message) || 'Network error',
                            durationMs: Date.now() - startedAt
                        });
                    }
                );
            }

            return promise;
        };
    }

    function stopReplay(reason = 'stopped') {
        const hadActive = replayState.active || replayState.inFlight.size > 0;
        replayState.active = false;
        replayState.sessionId += 1;

        if (replayState.timerId !== null) {
            clearInterval(replayState.timerId);
            replayState.timerId = null;
        }

        replayState.inFlight.forEach((entry) => {
            try {
                entry.controller.abort();
            } catch (_) {}
        });
        replayState.inFlight.clear();

        if (hadActive) {
            emit(RESPONSE_EVENT, {
                captureId: '',
                isReplay: true,
                replayStopped: true,
                reason,
                sessionId: replayState.sessionId
            });
        }
    }

    async function fireReplayAttempt(sessionId, reqSnapshot, attemptNo, timeoutMs) {
        if (!reqSnapshot || !reqSnapshot.url || replayState.sessionId !== sessionId) return;

        // Abort oldest hung socket if too many requests are stalled simultaneously so HTTP/1.1 connections never stall
        while (replayState.inFlight.size >= replayState.maxInFlight) {
            const oldest = replayState.inFlight.values().next().value;
            if (!oldest) break;
            replayState.inFlight.delete(oldest);
            try {
                oldest.controller.abort();
            } catch (_) {}
        }

        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const flightEntry = {
            controller,
            startedAt: Date.now(),
            attempt: attemptNo
        };
        replayState.inFlight.add(flightEntry);

        let timeoutHandle = null;
        if (controller && timeoutMs > 0) {
            timeoutHandle = setTimeout(() => {
                try {
                    controller.abort();
                } catch (_) {}
            }, timeoutMs);
        }

        const fetchOptions = {
            method: reqSnapshot.method || 'POST',
            credentials: 'include',
            headers: sanitizeHeaders(reqSnapshot.headers),
            body: reqSnapshot.body || ''
        };
        if (controller) {
            fetchOptions.signal = controller.signal;
        }

        internalFetchDepth += 1;
        let fetchPromise;
        try {
            fetchPromise = global.fetch(reqSnapshot.url, fetchOptions);
        } finally {
            internalFetchDepth = Math.max(0, internalFetchDepth - 1);
        }

        try {
            const resp = await fetchPromise;
            let respText = '';
            try {
                respText = await resp.text();
            } catch (_) {}

            if (timeoutHandle !== null) clearTimeout(timeoutHandle);
            replayState.inFlight.delete(flightEntry);

            emit(RESPONSE_EVENT, {
                captureId: '',
                isReplay: true,
                sessionId,
                attempt: attemptNo,
                status: resp.status || 0,
                ok: Boolean(resp.ok),
                aborted: false,
                responseText: truncateText(respText),
                error: '',
                durationMs: Date.now() - flightEntry.startedAt,
                inFlightCount: replayState.inFlight.size
            });
        } catch (err) {
            if (timeoutHandle !== null) clearTimeout(timeoutHandle);
            replayState.inFlight.delete(flightEntry);

            const isAbort = Boolean(err && err.name === 'AbortError');
            emit(RESPONSE_EVENT, {
                captureId: '',
                isReplay: true,
                sessionId,
                attempt: attemptNo,
                status: 0,
                ok: false,
                aborted: isAbort,
                responseText: '',
                error: isAbort ? `Timeout after ${timeoutMs}ms` : (err && err.message) || 'Network error',
                durationMs: Date.now() - flightEntry.startedAt,
                inFlightCount: replayState.inFlight.size
            });
        }
    }

    global.addEventListener(REPLAY_COMMAND_EVENT, (ev) => {
        const detail = ev && ev.detail;
        if (!detail || typeof detail !== 'object') return;

        if (detail.command === 'stop') {
            stopReplay(detail.reason || 'user_stopped');
            return;
        }

        if (detail.command === 'single' && detail.request) {
            const sessionId = ++replayState.sessionId;
            const timeoutMs = Number(detail.timeoutMs) > 0 ? Number(detail.timeoutMs) : DEFAULT_TIMEOUT_MS;
            replayState.attempts += 1;
            fireReplayAttempt(sessionId, detail.request, replayState.attempts, timeoutMs);
            return;
        }

        if (detail.command === 'start' && detail.request) {
            stopReplay('restarted');
            const sessionId = ++replayState.sessionId;
            replayState.active = true;
            replayState.attempts = 0;
            replayState.request = {
                url: String(detail.request.url || ''),
                method: String(detail.request.method || 'POST').toUpperCase(),
                headers: sanitizeHeaders(detail.request.headers),
                body: String(detail.request.body || '')
            };
            replayState.intervalMs = Number(detail.intervalMs) >= 100 ? Number(detail.intervalMs) : DEFAULT_INTERVAL_MS;
            replayState.timeoutMs = Number(detail.timeoutMs) >= 500 ? Number(detail.timeoutMs) : DEFAULT_TIMEOUT_MS;
            replayState.maxInFlight = Number(detail.maxInFlight) >= 1 ? Number(detail.maxInFlight) : DEFAULT_MAX_IN_FLIGHT;

            const runTick = () => {
                if (!replayState.active || replayState.sessionId !== sessionId) return;
                replayState.attempts += 1;
                fireReplayAttempt(sessionId, replayState.request, replayState.attempts, replayState.timeoutMs);
            };

            runTick();
            replayState.timerId = setInterval(runTick, replayState.intervalMs);
        }
    });
})(typeof window !== 'undefined' ? window : globalThis);
