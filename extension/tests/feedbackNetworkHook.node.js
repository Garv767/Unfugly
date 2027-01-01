'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const fb = require('../common/feedbackFastTrack.js');

const HOOK_PATH = path.join(__dirname, '..', 'academia', 'feedbackNetworkHook.js');
const VALID_OPTIONS_JSON = JSON.stringify({
    isSaturated: true,
    count: 5,
    data: [
        { id: '2727643000027208373', text: 'Average' },
        { id: '2727643000027208389', text: 'Excellent' },
        { id: '2727643000027208377', text: 'Good' },
        { id: '2727643000027208369', text: 'Poor' },
        { id: '2727643000027208385', text: 'Very Good' }
    ]
});

function createSandbox(networkHandler, fetchHandler) {
    const listeners = new Map();
    const emitted = [];
    const realXhrCalls = [];
    const fetchCalls = [];

    class FakeEvent {
        constructor(type) {
            this.type = type;
        }
    }

    class FakeCustomEvent extends FakeEvent {
        constructor(type, init = {}) {
            super(type);
            this.detail = init.detail;
        }
    }

    class FakeXHR {
        constructor() {
            this.readyState = 0;
            this.status = 0;
            this.statusText = '';
            this.responseText = '';
            this.response = '';
            this._listeners = new Map();
            this._headers = {};
            this._respHeaders = {};
            this.onreadystatechange = null;
        }
        addEventListener(type, fn) {
            if (!this._listeners.has(type)) this._listeners.set(type, []);
            this._listeners.get(type).push(fn);
        }
        dispatchEvent(ev) {
            if (ev.type === 'readystatechange' && typeof this.onreadystatechange === 'function') {
                this.onreadystatechange(ev);
            }
            const list = this._listeners.get(ev.type) || [];
            for (const fn of list) fn.call(this, ev);
        }
        open(method, url) {
            this._method = method;
            this._url = url;
        }
        setRequestHeader(k, v) {
            this._headers[k] = v;
        }
        getResponseHeader(name) {
            const target = String(name || '').toLowerCase();
            for (const [k, v] of Object.entries(this._respHeaders)) {
                if (k.toLowerCase() === target) return v;
            }
            return null;
        }
        getAllResponseHeaders() {
            return Object.entries(this._respHeaders).map(([k, v]) => `${k}: ${v}`).join('\r\n');
        }
        send(body) {
            const call = { method: this._method, url: this._url, headers: { ...this._headers }, body };
            realXhrCalls.push(call);
            const result = networkHandler ? networkHandler(call, realXhrCalls.length) : { status: 200, text: '{}' };
            const finish = (res) => {
                this.readyState = 4;
                this.status = res.status;
                this.statusText = res.status === 200 ? 'OK' : 'ERR';
                this.responseText = res.text;
                this.response = res.text;
                this._respHeaders = res.headers || { 'Content-Type': 'application/json;charset=UTF-8' };
                this.dispatchEvent(new FakeEvent('readystatechange'));
                this.dispatchEvent(new FakeEvent('load'));
                this.dispatchEvent(new FakeEvent('loadend'));
            };
            if (result && typeof result.then === 'function') {
                result.then(finish);
            } else {
                queueMicrotask(() => finish(result));
            }
        }
    }

    const windowObj = {
        location: { href: 'https://academia.srmist.edu.in/#Course_Feedback', origin: 'https://academia.srmist.edu.in' },
        XMLHttpRequest: FakeXHR,
        Event: FakeEvent,
        CustomEvent: FakeCustomEvent,
        addEventListener(type, fn) {
            if (!listeners.has(type)) listeners.set(type, []);
            listeners.get(type).push(fn);
        },
        dispatchEvent(ev) {
            emitted.push(ev);
            const list = listeners.get(ev.type) || [];
            for (const fn of list) fn(ev);
        },
        fetch(url, init = {}) {
            fetchCalls.push({ url, init });
            if (fetchHandler) return fetchHandler(url, init);
            return Promise.resolve({
                status: 200,
                ok: true,
                text: () => Promise.resolve(JSON.stringify([{ msg2727643000043621013: 'Data Updated Successfully!' }])),
                clone() { return this; }
            });
        }
    };
    windowObj.globalThis = windowObj;

    const code = fs.readFileSync(HOOK_PATH, 'utf8');
    const context = vm.createContext({
        window: windowObj,
        globalThis: windowObj,
        XMLHttpRequest: FakeXHR,
        Event: FakeEvent,
        CustomEvent: FakeCustomEvent,
        URL,
        URLSearchParams,
        FormData: class FormData {},
        Headers: class Headers {},
        setTimeout,
        clearTimeout,
        queueMicrotask,
        Date,
        Object,
        Array,
        Set,
        Map,
        JSON,
        String,
        Number,
        Boolean,
        RegExp,
        Math,
        Promise
    });
    vm.runInContext(code, context);
    return { windowObj, emitted, realXhrCalls, fetchCalls };
}

function sendXhr(windowObj, method, url, body = '') {
    return new Promise((resolve) => {
        const xhr = new windowObj.XMLHttpRequest();
        let stateFourSeen = false;
        xhr.onreadystatechange = () => {
            if (xhr.readyState === 4) stateFourSeen = true;
        };
        xhr.addEventListener('load', () => {
            resolve({
                status: xhr.status,
                responseText: xhr.responseText,
                contentType: xhr.getResponseHeader('Content-Type'),
                stateFourSeen
            });
        });
        xhr.open(method, url);
        xhr.setRequestHeader('Content-Type', 'application/x-www-form-urlencoded; charset=UTF-8');
        xhr.send(body);
    });
}

test('hook covers all 21 rating fields from feedbackFastTrack.js', () => {
    const code = fs.readFileSync(HOOK_PATH, 'utf8');
    for (const field of fb.ACADEMIA_RATING_FIELDS) {
        assert.ok(code.includes(field), `Missing rating field ${field} in feedbackNetworkHook.js`);
    }
});

test('captures workflow payload and answers late snapshot requests', async () => {
    const { windowObj, emitted } = createSandbox(() => ({ status: 200, text: '[]' }));
    const wfBody = 'formid=2727643000043621013&pkValue=111&actiontype=2';
    await sendXhr(windowObj, 'POST', 'https://academia.srmist.edu.in/srm_university/academia-academic-services/workflow/Student_Feedback_Form', wfBody);

    const captured = emitted.filter((e) => e.type === 'unfugly:feedback-workflow-captured');
    assert.equal(captured.length, 1);
    assert.equal(captured[0].detail.source, 'workflow');
    assert.equal(captured[0].detail.body, wfBody);

    windowObj.dispatchEvent(new windowObj.CustomEvent('unfugly:feedback-request-snapshot'));
    const reEmitted = emitted.filter((e) => e.type === 'unfugly:feedback-workflow-captured');
    assert.equal(reEmitted.length, 2);

    // Leaving #Course_Feedback clears stale snapshot so re-entry cannot reuse old pkValue/zccpn
    windowObj.location.hash = '#WELCOME';
    windowObj.dispatchEvent(new windowObj.Event('hashchange'));
    windowObj.dispatchEvent(new windowObj.CustomEvent('unfugly:feedback-request-snapshot'));
    assert.equal(emitted.filter((e) => e.type === 'unfugly:feedback-workflow-captured').length, 2);
});

test('coalesces 5 concurrent rating fieldoptions calls into 1 real call and caches subsequent calls', async () => {
    let releaseFirst;
    const gate = new Promise((r) => { releaseFirst = r; });
    const { windowObj, realXhrCalls } = createSandbox(async () => {
        await gate;
        return { status: 200, text: VALID_OPTIONS_JSON };
    });

    const base = 'https://academia.srmist.edu.in/srm_university/academia-academic-services/form/Student_Feedback_Form/fieldoptions/';
    const p1 = sendXhr(windowObj, 'POST', `${base}Punctuality`, 'formid=1&pkValue=2');
    const p2 = sendXhr(windowObj, 'POST', `${base}Sincerity`, 'formid=1&pkValue=2');
    const p3 = sendXhr(windowObj, 'POST', `${base}Subject_Knowledge`, 'formid=1&pkValue=2');
    const p4 = sendXhr(windowObj, 'POST', `${base}Lecture_Preparation`, 'formid=1&pkValue=2');
    const p5 = sendXhr(windowObj, 'POST', `${base}Overall_Rating_of_the_Teacher`, 'formid=1&pkValue=2');

    assert.equal(realXhrCalls.length, 1);
    releaseFirst();
    const results = await Promise.all([p1, p2, p3, p4, p5]);
    assert.equal(realXhrCalls.length, 1);
    for (const r of results) {
        assert.equal(r.status, 200);
        assert.equal(r.stateFourSeen, true);
        assert.equal(r.responseText, VALID_OPTIONS_JSON);
        assert.match(r.contentType, /application\/json/i);
    }

    const r6 = await sendXhr(windowObj, 'POST', `${base}Availability_During_Practical_Periods`, 'formid=1&pkValue=2');
    assert.equal(realXhrCalls.length, 1);
    assert.equal(r6.responseText, VALID_OPTIONS_JSON);
});

test('does not intercept non-rating fieldoptions lookups', async () => {
    const { windowObj, realXhrCalls } = createSandbox(() => ({ status: 200, text: '{"data":[{"id":"1","text":"21CSC301T"}]}' }));
    const base = 'https://academia.srmist.edu.in/srm_university/academia-academic-services/form/Student_Feedback_Form/fieldoptions/';
    await sendXhr(windowObj, 'POST', `${base}Course_Code`, 'formid=1');
    await sendXhr(windowObj, 'POST', `${base}Registration_Number`, 'formid=1');
    assert.equal(realXhrCalls.length, 2);
});

test('falls back cleanly without caching when first rating fieldoptions fails', async () => {
    let releaseFirst;
    const gate = new Promise((r) => { releaseFirst = r; });
    const { windowObj, realXhrCalls } = createSandbox(async (_call, callNo) => {
        if (callNo === 1) {
            await gate;
            return { status: 500, text: 'error' };
        }
        return { status: 200, text: VALID_OPTIONS_JSON };
    });

    const base = 'https://academia.srmist.edu.in/srm_university/academia-academic-services/form/Student_Feedback_Form/fieldoptions/';
    const p1 = sendXhr(windowObj, 'POST', `${base}Punctuality`, 'formid=1');
    const p2 = sendXhr(windowObj, 'POST', `${base}Sincerity`, 'formid=1');
    assert.equal(realXhrCalls.length, 1);
    releaseFirst();
    const [r1, r2] = await Promise.all([p1, p2]);
    assert.equal(r1.status, 500);
    assert.equal(r2.status, 200);
    assert.equal(realXhrCalls.length, 2);
});

test('executes submit command via fetch without double-emitting edit observer event', async () => {
    const { windowObj, emitted, fetchCalls } = createSandbox(() => ({ status: 200, text: '[]' }));
    windowObj.dispatchEvent(new windowObj.CustomEvent('unfugly:feedback-submit-command', {
        detail: {
            requestId: 'req_1',
            url: 'https://academia.srmist.edu.in/srm_university/academia-academic-services/form/Student_Feedback_Form/edit',
            body: 'formid=1&pkValue=999'
        }
    }));
    await new Promise((r) => setTimeout(r, 10));

    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0].init.credentials, 'include');
    assert.equal(fetchCalls[0].init.headers['X-Requested-With'], 'XMLHttpRequest');
    assert.equal(fetchCalls[0].init.headers['Content-Type'], 'application/x-www-form-urlencoded; charset=UTF-8');

    const submitResults = emitted.filter((e) => e.type === 'unfugly:feedback-submit-result');
    assert.equal(submitResults.length, 1);
    assert.equal(submitResults[0].detail.requestId, 'req_1');
    assert.equal(submitResults[0].detail.ok, true);
    assert.equal(emitted.filter((e) => e.type === 'unfugly:feedback-edit-response').length, 0);
});

test('emits unfugly:feedback-edit-response for genuine manual /edit XHR', async () => {
    const { windowObj, emitted } = createSandbox(() => ({ status: 200, text: '[{"msg1":"ok"}]' }));
    await sendXhr(
        windowObj,
        'POST',
        'https://academia.srmist.edu.in/srm_university/academia-academic-services/form/Student_Feedback_Form/edit',
        'formid=1&pkValue=42'
    );
    const editEvents = emitted.filter((e) => e.type === 'unfugly:feedback-edit-response');
    assert.equal(editEvents.length, 1);
    assert.equal(editEvents[0].detail.pkValue, '42');
    assert.equal(editEvents[0].detail.status, 200);
});

test('fills empty Select2 rating controls concurrently via jQuery select2(data) without opening popup', () => {
    const { windowObj, emitted } = createSandbox(() => ({ status: 200, text: '[]' }));
    const calls = [];
    const makeControl = (fieldClass, chosenText) => {
        const chosen = { textContent: chosenText };
        const input = {
            value: chosenText === '-Select-' ? '' : 'existing',
            __field: fieldClass,
            __chosen: chosen,
            matches: (sel) => sel === 'input, select'
        };
        const container = {
            className: `select2-container ${fieldClass} form-choice-field`,
            nextElementSibling: input,
            querySelector: (sel) => (sel.includes('select2-chosen') ? chosen : null)
        };
        return { container, input, chosen };
    };

    const emptyRow1 = makeControl('zc-Enter_Your_Feedback_Here_Theory-Punctuality', '-Select-');
    const filledRow1 = makeControl('zc-Enter_Your_Feedback_Here_Theory-Sincerity', 'Excellent');
    const emptyRow2 = makeControl('zc-Enter_Your_Feedback_Here_Practical-Availability_During_Practical_Periods', 'Select');
    const nonRating = makeControl('zc-Registration_Number', '-Select-');

    const rows = [
        { querySelectorAll: () => [emptyRow1.container, filledRow1.container] },
        { querySelectorAll: () => [emptyRow2.container] }
    ];
    windowObj.document = {
        querySelectorAll: (sel) => (sel === 'div.subformRow' ? rows : [nonRating.container])
    };
    windowObj.jQuery = (el) => ({
        data: (key) => (key === 'select2' ? {} : null),
        select2: (method, payload, triggerChange) => {
            calls.push({ field: el.__field, method, payload, triggerChange });
            if (method === 'data' && payload) {
                el.value = payload.id;
                el.__chosen.textContent = payload.text;
            }
        }
    });

    windowObj.dispatchEvent(new windowObj.CustomEvent('unfugly:feedback-fill-command', {
        detail: { requestId: 'fill_1', ratingId: '2727643000027208369', ratingLabel: 'Poor' }
    }));

    assert.equal(calls.length, 2);
    assert.deepEqual(
        calls.map((c) => c.field),
        [
            'zc-Enter_Your_Feedback_Here_Theory-Punctuality',
            'zc-Enter_Your_Feedback_Here_Practical-Availability_During_Practical_Periods'
        ]
    );
    assert.equal(emptyRow1.chosen.textContent, 'Poor');
    assert.equal(emptyRow1.input.value, '2727643000027208369');
    assert.equal(filledRow1.chosen.textContent, 'Excellent');
    assert.equal(calls[0].triggerChange, true);

    const res = emitted.find((e) => e.type === 'unfugly:feedback-fill-result');
    assert.ok(res);
    assert.equal(res.detail.requestId, 'fill_1');
    assert.equal(res.detail.usedDirectSelect2, true);
    assert.equal(res.detail.updatedCount, 2);
    assert.equal(res.detail.remainingEmptyCount, 0);
});

test('clears filled Select2 rating controls via jQuery select2(data, null, true)', () => {
    const { windowObj, emitted } = createSandbox(() => ({ status: 200, text: '[]' }));
    const chosen = { textContent: 'Poor' };
    const input = {
        value: '2727643000027208369',
        matches: (sel) => sel === 'input, select'
    };
    const container = {
        className: 'select2-container zc-Enter_Your_Feedback_Here_Theory-Punctuality',
        nextElementSibling: input,
        querySelector: (sel) => (sel.includes('select2-chosen') ? chosen : null)
    };
    windowObj.document = {
        querySelectorAll: (sel) => (sel === 'div.subformRow' ? [{ querySelectorAll: () => [container] }] : [])
    };
    const calls = [];
    windowObj.jQuery = (el) => ({
        data: (key) => (key === 'select2' ? {} : null),
        select2: (method, payload, triggerChange) => {
            calls.push({ method, payload, triggerChange });
            if (method === 'data' && payload === null) {
                el.value = '';
                chosen.textContent = '-Select-';
            }
        }
    });

    windowObj.dispatchEvent(new windowObj.CustomEvent('unfugly:feedback-clear-command', {
        detail: { requestId: 'clear_1' }
    }));

    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, 'data');
    assert.equal(calls[0].payload, null);
    assert.equal(calls[0].triggerChange, true);
    assert.equal(input.value, '');
    assert.equal(chosen.textContent, '-Select-');
    const res = emitted.find((e) => e.type === 'unfugly:feedback-clear-result');
    assert.ok(res);
    assert.equal(res.detail.clearedCount, 1);
});
