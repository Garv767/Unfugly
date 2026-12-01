// extension/common/storageSchema.js
// Shared unified camelCase schema helpers, IST dd/mm/yyyy hh:mm:ss:ms formatter,
// and lightweight analytics tracker for SP & Academia content scripts.

(function (global) {
    /**
     * Formats current time in IST as "dd/mm/yyyy hh:mm:ss:ms".
     */
    function getIstTimestamp() {
        const now = new Date();
        const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
        const pad2 = (n) => String(n).padStart(2, '0');
        const pad3 = (n) => String(n).padStart(3, '0');
        const dd = pad2(ist.getDate());
        const mm = pad2(ist.getMonth() + 1);
        const yyyy = ist.getFullYear();
        const hh = pad2(ist.getHours());
        const min = pad2(ist.getMinutes());
        const ss = pad2(ist.getSeconds());
        const ms = pad3(now.getMilliseconds());
        return `${dd}/${mm}/${yyyy} ${hh}:${min}:${ss}:${ms}`;
    }

    /**
     * Resolves room & faculty for a (courseCode, slot) pair using course-level defaults
     * with optional per-slot slotOverrides.
     */
    function resolveCourseSlotMeta(courses, courseCode, slotCode) {
        if (!courses || !courseCode) return { title: '', credit: '', faculty: '', room: '' };
        const c = courses[courseCode] || courses[courseCode.replace(/[TPJLNM]$/, '')] || null;
        if (!c) return { title: '', credit: '', faculty: '', room: '' };

        const slotTok = (slotCode || '').split(/[\/,\s]+/)[0]?.trim().toUpperCase();
        const ov = (slotTok && c.slotOverrides && c.slotOverrides[slotTok]) ? c.slotOverrides[slotTok] : null;
        return {
            title: c.title || '',
            credit: c.credit || '',
            faculty: (ov && ov.faculty) ? ov.faculty : (c.faculty || ''),
            room: (ov && ov.room) ? ov.room : (c.room || '')
        };
    }

    /**
     * Tracks a lightweight UI analytics event via background service worker.
     */
    function trackUnfuglyEvent(eventType, source, netId, meta = {}) {
        try {
            if (!eventType || !chrome?.runtime?.sendMessage) return;
            chrome.runtime.sendMessage({
                action: 'track_analytics',
                eventType,
                source,
                netId: netId || '',
                meta
            });
        } catch (_) {}
    }

    global.UnfuglySchema = {
        getIstTimestamp,
        resolveCourseSlotMeta,
        trackUnfuglyEvent
    };
})(typeof window !== 'undefined' ? window : self);
