// extension/sp/spFeedback.js
// Student Portal (sp.srmist.edu.in) Feedback Fast-Track
// Matches Academia's FEEDBACK FAST-TRACK workflow and styling.
// Dynamically detects all rating dropdowns and remark fields for any mix of
// theory, practical, or joint courses (StaffAssessmentNew.jsp / StaffAssessmentNewInner.jsp).

(function () {
    'use strict';

    if (window.__unfuglySpFeedbackInitialized) return;
    window.__unfuglySpFeedbackInitialized = true;

    const PANEL_ID = 'unfugly-sp-feedback-panel';
    const INCREMENT_GUARD_PREFIX = 'unfuglySpFeedbackDone_';

    // Exact inverted value scale from StaffAssessmentNewInner.jsp <select class="clsAnswer">
    const RATING_OPTIONS = [
        { value: '1', label: 'Excellent' },
        { value: '2', label: 'Very Good' },
        { value: '3', label: 'Good' },
        { value: '4', label: 'Average' },
        { value: '5', label: 'Poor' }
    ];

    const COLORS = {
        bg: '#1a1a2e',
        accent: '#337ab7',
        yellow: '#FBC02D',
        red: '#E57373',
        green: '#81C784',
        text: '#e0e0e0',
        muted: '#aaa'
    };

    const CLOSE_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';

    const unfuglyFill = {
        stopped: false
    };

    const state = {
        dismissedForKey: null,
        confirmObserver: null,
        boundConfirmBtn: null,
        syncTimer: null
    };

    function isLoginPage() {
        const href = window.location.href || '';
        return href.includes('youLogin.jsp') || Boolean(document.getElementById('LoginServlet') || document.querySelector('#loginForm, #captchaImg'));
    }

    function getFeedbackForm() {
        return document.getElementById('frmStaffAssessment');
    }

    function getDisplayFormat() {
        const input = document.getElementById('hdnDisplayFormat');
        return (input?.value || '1').trim();
    }

    function getAppraisalKey() {
        const controllerId = document.getElementById('hdnStaffAppraisalControllerId')?.value?.trim() || '0';
        const periodId = document.getElementById('hdnStaffAssessmentPeriodId')?.value?.trim() || '0';
        const typeId = document.getElementById('hdnAppraisalTypeId')?.value?.trim() || '0';
        return `${typeId}_${controllerId}_${periodId}`;
    }

    function getRatingSelects() {
        const form = getFeedbackForm();
        if (!form) return [];
        return Array.from(form.querySelectorAll('select.clsAnswer[id^="cmbAnswer_"]'));
    }

    function getRemarkTextareas() {
        const form = getFeedbackForm();
        if (!form) return [];
        return Array.from(form.querySelectorAll('textarea[id^="txtRemarks_"]'));
    }

    function getSubmitButton() {
        const form = getFeedbackForm();
        if (!form) return null;
        return form.querySelector('#btnSave') || document.getElementById('btnSave');
    }

    function dispatchControlEvents(el) {
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function recordSingleSubmissionIncrement(appraisalKey) {
        const storageKey = `${INCREMENT_GUARD_PREFIX}${appraisalKey}`;
        try {
            if (sessionStorage.getItem(storageKey) === '1') return;
            sessionStorage.setItem(storageKey, '1');
        } catch (_) {}

        try {
            if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
                chrome.runtime.sendMessage({
                    action: 'increment_feedback_count',
                    source: 'sp_extension'
                }, () => {
                    void chrome.runtime.lastError;
                });
            }
        } catch (_) {}
    }

    function watchSubmissionOutcome() {
        const confirmBtn = document.getElementById('btnConfirm');
        const loadingContainer = document.getElementById('divconfirmloading');

        if (confirmBtn && state.boundConfirmBtn !== confirmBtn) {
            state.boundConfirmBtn = confirmBtn;
            confirmBtn.addEventListener('click', () => {
                const activeKey = getAppraisalKey();
                if (!loadingContainer) return;
                if (state.confirmObserver) {
                    state.confirmObserver.disconnect();
                    state.confirmObserver = null;
                }
                const checkSuccess = () => {
                    if (loadingContainer.querySelector('.alert-success')) {
                        recordSingleSubmissionIncrement(activeKey);
                        if (state.confirmObserver) {
                            state.confirmObserver.disconnect();
                            state.confirmObserver = null;
                        }
                        return true;
                    }
                    return false;
                };
                if (checkSuccess()) return;
                state.confirmObserver = new MutationObserver(() => {
                    checkSuccess();
                });
                state.confirmObserver.observe(loadingContainer, {
                    childList: true,
                    subtree: true,
                    characterData: true
                });
            });
        }
    }

    function removePanel() {
        const panel = document.getElementById(PANEL_ID);
        if (panel) panel.remove();
        if (state.confirmObserver) {
            state.confirmObserver.disconnect();
            state.confirmObserver = null;
        }
        state.boundConfirmBtn = null;
    }

    function createPanel(appraisalKey) {
        const panel = document.createElement('div');
        panel.id = PANEL_ID;
        panel.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            z-index: 2147483647;
            background-color: ${COLORS.bg};
            color: ${COLORS.text};
            padding: 18px;
            border-radius: 10px;
            border-left: 5px solid ${COLORS.accent};
            width: 360px;
            max-width: calc(100vw - 24px);
            font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            display: flex;
            flex-direction: column;
            gap: 14px;
            box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
        `;

        // HEADER
        const header = document.createElement('div');
        header.style.cssText = 'display:flex; justify-content:space-between; align-items:center;';
        header.innerHTML = '<span style="font-weight:bold; font-size:15px; letter-spacing:0.5px;">FEEDBACK FAST-TRACK</span>';

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.title = 'Close';
        closeBtn.innerHTML = CLOSE_SVG;
        closeBtn.style.cssText = 'display:inline-flex; align-items:center; justify-content:center; background:transparent; border:none; color:inherit; cursor:pointer; padding:4px; opacity:0.7; transition:opacity 0.2s;';
        closeBtn.onmouseover = () => { closeBtn.style.opacity = '1'; };
        closeBtn.onmouseout = () => { closeBtn.style.opacity = '0.7'; };
        closeBtn.onclick = () => {
            state.dismissedForKey = appraisalKey;
            removePanel();
        };
        header.appendChild(closeBtn);
        panel.appendChild(header);

        // CONFIG SECTION
        const configGrid = document.createElement('div');
        configGrid.style.cssText = 'display:grid; grid-template-columns: 1fr 1fr; gap:12px;';

        const ratingCol = document.createElement('div');
        ratingCol.style.cssText = 'display:flex; flex-direction:column; gap:4px;';
        ratingCol.innerHTML = `<label style="font-size:11px; color:${COLORS.muted}; font-weight:bold; text-transform:uppercase;">Rating</label>`;
        const ratingSelect = document.createElement('select');
        ratingSelect.id = 'ufb-rating-select';
        ratingSelect.style.cssText = 'background:#2d2d44; color:white; border:1px solid #444; border-radius:4px; padding:6px; font-size:12px; outline:none;';
        RATING_OPTIONS.forEach((opt) => {
            const o = document.createElement('option');
            o.value = opt.value;
            o.textContent = opt.label;
            ratingSelect.appendChild(o);
        });
        ratingCol.appendChild(ratingSelect);
        configGrid.appendChild(ratingCol);
        panel.appendChild(configGrid);

        // COMMENTS
        const commentBox = document.createElement('div');
        commentBox.style.cssText = 'display:flex; flex-direction:column; gap:4px;';
        commentBox.innerHTML = `<label style="font-size:11px; color:${COLORS.muted}; font-weight:bold; text-transform:uppercase;">Comments</label>`;
        const commentInput = document.createElement('textarea');
        commentInput.id = 'ufb-remark-input';
        commentInput.placeholder = 'Automated feedback comments...';
        commentInput.rows = 2;
        commentInput.style.cssText = 'background:#2d2d44; color:white; border:1px solid #444; border-radius:4px; padding:8px; font-size:12px; resize:none; outline:none;';
        commentBox.appendChild(commentInput);
        panel.appendChild(commentBox);

        // STATUS SECTION
        const statusRow = document.createElement('div');
        statusRow.style.cssText = 'display:flex; justify-content:space-between; align-items:flex-end; border-top:1px solid #333; padding-top:12px;';
        const progLabel = document.createElement('span');
        progLabel.className = 'ufb-status-label';
        progLabel.textContent = 'Ready';
        progLabel.style.cssText = `font-size:12px; font-weight:bold; color:${COLORS.muted};`;
        statusRow.appendChild(progLabel);
        panel.appendChild(statusRow);

        // ACTION BUTTONS
        const actionRow = document.createElement('div');
        actionRow.style.cssText = 'display:flex; gap:8px;';

        const createBtn = (text, bg, textColor = '#1a1a2e') => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = text;
            b.style.cssText = `background:${bg}; color:${textColor}; border:none; padding:8px 16px; border-radius:6px; cursor:pointer; font-weight:bold; font-size:13px; flex:1; transition:filter 0.2s;`;
            b.onmouseover = () => { b.style.filter = 'brightness(1.1)'; };
            b.onmouseout = () => { b.style.filter = 'brightness(1)'; };
            return b;
        };

        const startBtn = createBtn('Start Autofill', '#d1d1e0');
        const stopBtn = createBtn('Stop', COLORS.red);
        const resetBtn = createBtn('Reset', COLORS.red);

        stopBtn.style.display = 'none';
        resetBtn.style.display = 'none';

        actionRow.appendChild(startBtn);
        actionRow.appendChild(stopBtn);
        actionRow.appendChild(resetBtn);
        panel.appendChild(actionRow);

        const setUiState = (nextState, message) => {
            switch (nextState) {
                case 'idle':
                    startBtn.style.display = 'block';
                    startBtn.textContent = 'Start Autofill';
                    startBtn.style.background = '#d1d1e0';
                    startBtn.style.color = '#1a1a2e';
                    startBtn.disabled = false;
                    stopBtn.style.display = 'none';
                    resetBtn.style.display = 'none';
                    panel.style.borderLeftColor = COLORS.accent;
                    progLabel.textContent = message || 'Ready';
                    progLabel.style.color = COLORS.muted;
                    break;
                case 'running':
                    startBtn.style.display = 'none';
                    stopBtn.style.display = 'block';
                    resetBtn.style.display = 'none';
                    panel.style.borderLeftColor = COLORS.yellow;
                    progLabel.textContent = message || 'Running';
                    progLabel.style.color = COLORS.yellow;
                    break;
                case 'stopped':
                    startBtn.style.display = 'block';
                    startBtn.textContent = 'Resume';
                    startBtn.style.background = COLORS.yellow;
                    startBtn.style.color = '#1a1a2e';
                    startBtn.disabled = false;
                    stopBtn.style.display = 'none';
                    resetBtn.style.display = 'block';
                    panel.style.borderLeftColor = COLORS.yellow;
                    progLabel.textContent = message || 'Paused';
                    progLabel.style.color = COLORS.yellow;
                    break;
                case 'finished':
                    startBtn.style.display = 'none';
                    stopBtn.style.display = 'none';
                    resetBtn.style.display = 'block';
                    panel.style.borderLeftColor = COLORS.green;
                    progLabel.textContent = message || 'Finished';
                    progLabel.style.color = COLORS.green;
                    break;
                case 'unsupported':
                    startBtn.style.display = 'block';
                    startBtn.textContent = 'Start Autofill';
                    startBtn.disabled = true;
                    startBtn.style.background = '#555';
                    startBtn.style.color = '#ccc';
                    stopBtn.style.display = 'none';
                    resetBtn.style.display = 'none';
                    panel.style.borderLeftColor = COLORS.yellow;
                    progLabel.textContent = message || 'Unsupported format';
                    progLabel.style.color = COLORS.yellow;
                    break;
            }
        };

        panel._unfuglySetUiState = setUiState;

        stopBtn.onclick = (e) => {
            e.preventDefault();
            unfuglyFill.stopped = true;
            setUiState('stopped');
        };

        resetBtn.onclick = (e) => {
            e.preventDefault();
            unfuglyFill.stopped = false;
            setUiState('idle');
        };

        startBtn.onclick = async (e) => {
            e.preventDefault();
            if (getDisplayFormat() === '2') {
                setUiState('unsupported', 'Survey format - fill manually');
                return;
            }

            const ratingValue = ratingSelect.value;
            const commentValue = commentInput.value.trim();
            const pendingRatings = getRatingSelects().filter(s => !s.value || s.value === '0');
            const pendingRemarks = commentValue
                ? getRemarkTextareas().filter(t => !t.value || t.value.trim() === '')
                : [];

            unfuglyFill.stopped = false;
            setUiState('running');

            try {
                for (const selectEl of pendingRatings) {
                    if (unfuglyFill.stopped) break;
                    const hasOption = Array.from(selectEl.options).some(opt => opt.value === ratingValue);
                    if (!hasOption) continue;
                    selectEl.value = ratingValue;
                    dispatchControlEvents(selectEl);
                }

                for (const textareaEl of pendingRemarks) {
                    if (unfuglyFill.stopped) break;
                    textareaEl.value = commentValue;
                    dispatchControlEvents(textareaEl);
                }

                if (!unfuglyFill.stopped) {
                    const emptyRemarksLeft = getRemarkTextareas().some(t => !t.value || t.value.trim() === '');
                    const submitBtn = getSubmitButton();
                    if (emptyRemarksLeft) {
                        setUiState('finished', 'Finished (add remarks before Submit)');
                    } else {
                        setUiState('finished');
                        if (submitBtn && typeof submitBtn.scrollIntoView === 'function') {
                            submitBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        }
                    }
                }
            } catch (err) {
                console.error('SP Autofill Error:', err);
                setUiState('stopped', 'Error Occurred');
                progLabel.style.color = COLORS.red;
            }
        };

        document.body.appendChild(panel);
        const fmt = getDisplayFormat();
        panel.dataset.displayFormat = fmt;
        if (fmt === '2') {
            setUiState('unsupported', 'Survey format - fill manually');
        }
        return panel;
    }

    function syncFeedbackAssistant() {
        if (isLoginPage()) {
            removePanel();
            return;
        }
        const form = getFeedbackForm();
        if (!form) {
            state.dismissedForKey = null;
            removePanel();
            return;
        }

        watchSubmissionOutcome();

        const appraisalKey = getAppraisalKey();
        if (state.dismissedForKey === appraisalKey) {
            return;
        }

        const existing = document.getElementById(PANEL_ID);
        if (!existing) {
            createPanel(appraisalKey);
        } else if (existing._unfuglySetUiState) {
            const fmt = getDisplayFormat();
            if (fmt === '2' && existing.dataset.displayFormat !== '2') {
                existing.dataset.displayFormat = '2';
                existing._unfuglySetUiState('unsupported', 'Survey format - fill manually');
            } else if (fmt !== '2' && existing.dataset.displayFormat === '2') {
                existing.dataset.displayFormat = fmt;
                existing._unfuglySetUiState('idle');
            }
        }
    }

    function scheduleSync() {
        if (state.syncTimer) clearTimeout(state.syncTimer);
        state.syncTimer = setTimeout(syncFeedbackAssistant, 120);
    }

    const observer = new MutationObserver((mutations) => {
        const onlySelf = mutations.every((m) => {
            const target = m.target;
            return target && typeof target.closest === 'function' && target.closest(`#${PANEL_ID}`);
        });
        if (onlySelf) return;
        scheduleSync();
    });

    function start() {
        syncFeedbackAssistant();
        observer.observe(document.body || document.documentElement, {
            childList: true,
            subtree: true
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start, { once: true });
    } else {
        start();
    }
})();
