// extension/sp/spFeedback.js
// Student Portal (sp.srmist.edu.in) Feedback Fast-Track.
// Inline card embedded inside .card.card-icon > .card-body beside the Feedback For table.
// Offers side-by-side Instant Fill (direct ids=3 POST) and Autofill (can review).

(function () {
    'use strict';

    if (window.__unfuglySpFeedbackInitialized) return;
    window.__unfuglySpFeedbackInitialized = true;

    const HERO_ROW_ID = 'unfugly-sp-feedback-hero-row';
    const PANEL_ID = 'unfugly-sp-feedback-panel';
    const INCREMENT_GUARD_PREFIX = 'unfuglySpFeedbackDone_';

    const CLOSE_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
    const BOLT_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>';
    const LIST_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>';

    const COLORS = {
        bg: '#161822',
        surface: '#202333',
        border: '#2e334a',
        accent: '#1E88E5',
        secondaryBg: '#2b3045',
        yellow: '#FBC02D',
        red: '#E57373',
        green: '#66BB6A',
        text: '#eef0f6',
        muted: '#9ca3b8'
    };

    const state = {
        dismissedForKey: null,
        confirmObserver: null,
        boundConfirmBtn: null,
        syncTimer: null,
        heroParent: null,
        summaryTable: null,
        isSubmitting: false,
        submittedKeys: new Set()
    };

    function getHelper() {
        return window.UnfuglyFeedback || null;
    }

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

    function getSubmitEndpoint() {
        return new URL('/srmiststudentportal/students/transaction/StaffAssessmentNewInner.jsp', window.location.origin).href;
    }

    function dispatchControlEvents(el) {
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function fillEmptyFields(ratingValue, commentText) {
        const pendingRatings = getRatingSelects().filter((s) => !s.value || s.value === '0');
        for (const selectEl of pendingRatings) {
            const hasOption = Array.from(selectEl.options).some((opt) => opt.value === ratingValue);
            if (!hasOption) continue;
            selectEl.value = ratingValue;
            dispatchControlEvents(selectEl);
        }

        const pendingRemarks = getRemarkTextareas().filter((t) => !t.value || t.value.trim() === '');
        for (const textareaEl of pendingRemarks) {
            textareaEl.value = commentText;
            dispatchControlEvents(textareaEl);
        }
    }

    function buildSpValidationSnapshot() {
        const ratingValues = getRatingSelects().map((s) => s.value);
        const remarks = getRemarkTextareas().map((t) => {
            const idxMatch = String(t.id || '').match(/txtRemarks_(\d+)/);
            const faculty = idxMatch
                ? (document.getElementById(`hdnRemarksEmpSub_${idxMatch[1]}`)?.value || '')
                : '';
            return { value: t.value, faculty };
        });
        return {
            displayFormat: getDisplayFormat(),
            ratingValues,
            remarks
        };
    }

    function serializeSpSubmitBody(form) {
        const params = new URLSearchParams();
        const formData = new FormData(form);
        formData.forEach((value, key) => {
            if (typeof value === 'string') {
                params.append(key, value);
            }
        });
        params.append('ids', '3');
        return params.toString();
    }

    function notifyToast(message, type = 'info') {
        if (typeof window.displayInfoMessage === 'function') {
            window.displayInfoMessage(message, 4000, type);
        }
    }

    function findSpFeedbackNavItem() {
        const active = document.querySelector('#accordionSidenav .nav-link.active, #accordionSidenav a.active');
        if (active && /feedback|assessment/i.test(active.textContent || '')) {
            return active;
        }
        const candidates = ['listId137', 'listId135', 'listId119'];
        for (const id of candidates) {
            const el = document.getElementById(id);
            if (!el) continue;
            if (/feedback|assessment/i.test(el.textContent || '')) {
                return el.querySelector('a') || el;
            }
        }
        return null;
    }

    function softReloadSpFeedback() {
        const navItem = findSpFeedbackNavItem();
        if (navItem && typeof navItem.click === 'function') {
            navItem.click();
            return;
        }
        const appraisalSelect = document.getElementById('cmbAppraisalType');
        if (appraisalSelect) {
            appraisalSelect.dispatchEvent(new Event('change', { bubbles: true }));
            return;
        }
        window.location.reload();
    }

    function recordSingleSubmissionIncrement(appraisalKey) {
        const fb = getHelper();
        const storageKey = `${INCREMENT_GUARD_PREFIX}${appraisalKey}`;
        const allowed = fb && typeof fb.claimIncrementOnce === 'function'
            ? fb.claimIncrementOnce(sessionStorage, storageKey)
            : (() => {
                try {
                    if (sessionStorage.getItem(storageKey) === '1') return false;
                    sessionStorage.setItem(storageKey, '1');
                } catch (_) {}
                return true;
            })();
        if (!allowed) return Promise.resolve(false);

        if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) {
            return Promise.resolve(false);
        }

        return new Promise((resolve) => {
            let settled = false;
            const finish = (ok) => {
                if (settled) return;
                settled = true;
                resolve(ok);
            };
            const timer = setTimeout(() => finish(false), 800);
            try {
                chrome.runtime.sendMessage({
                    action: 'increment_feedback_count',
                    source: 'sp_extension'
                }, () => {
                    void chrome.runtime.lastError;
                    clearTimeout(timer);
                    finish(true);
                });
            } catch (_) {
                clearTimeout(timer);
                finish(false);
            }
        });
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
        const heroRow = document.getElementById(HERO_ROW_ID);
        if (heroRow && heroRow.parentNode) {
            const parent = state.heroParent || heroRow.parentNode;
            if (state.summaryTable && state.summaryTable.parentNode !== parent) {
                parent.insertBefore(state.summaryTable, heroRow);
            }
            heroRow.remove();
        } else {
            const panel = document.getElementById(PANEL_ID);
            if (panel) panel.remove();
        }
        state.heroParent = null;
        state.summaryTable = null;
        state.isSubmitting = false;

        if (state.confirmObserver) {
            state.confirmObserver.disconnect();
            state.confirmObserver = null;
        }
        state.boundConfirmBtn = null;
    }

    function createPanel(form, appraisalKey) {
        const fb = getHelper();
        if (!fb) return null;

        const cardBody = form.querySelector('.card.card-icon > .card-body');
        const summaryTable = cardBody ? cardBody.querySelector('table') : null;
        if (!cardBody || !summaryTable) return null;

        const heroRow = document.createElement('div');
        heroRow.id = HERO_ROW_ID;
        heroRow.style.cssText = 'display:flex; flex-wrap:wrap; align-items:flex-start; gap:16px; width:100%; padding:8px 0; box-sizing:border-box;';

        const leftCol = document.createElement('div');
        leftCol.style.cssText = 'flex:1 1 320px; min-width:0;';

        cardBody.insertBefore(heroRow, summaryTable);
        leftCol.appendChild(summaryTable);
        heroRow.appendChild(leftCol);

        state.heroParent = cardBody;
        state.summaryTable = summaryTable;

        const panel = document.createElement('div');
        panel.id = PANEL_ID;
        panel.style.cssText = `
            flex: 1 1 380px;
            max-width: 500px;
            min-width: 280px;
            box-sizing: border-box;
            background: linear-gradient(160deg, ${COLORS.bg} 0%, #11131b 100%);
            color: ${COLORS.text};
            padding: 16px;
            border-radius: 12px;
            border: 1px solid ${COLORS.border};
            border-left: 4px solid ${COLORS.accent};
            font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            display: flex;
            flex-direction: column;
            gap: 12px;
            box-shadow: 0 6px 24px rgba(0, 0, 0, 0.22);
        `;

        const reopenBtn = document.createElement('button');
        reopenBtn.type = 'button';
        reopenBtn.textContent = 'Open Feedback Fast-Track';
        reopenBtn.style.cssText = `display:none; align-self:flex-start; background:${COLORS.bg}; color:${COLORS.text}; border:1px solid ${COLORS.border}; border-radius:8px; padding:8px 14px; font-size:12px; font-weight:600; cursor:pointer; font-family:inherit;`;
        reopenBtn.onclick = () => {
            reopenBtn.style.display = 'none';
            panel.style.display = 'flex';
        };

        // HEADER
        const header = document.createElement('div');
        header.style.cssText = 'display:flex; justify-content:space-between; align-items:center; gap:8px;';
        header.innerHTML = `<span style="font-weight:700; font-size:14px; letter-spacing:0.4px; color:${COLORS.text};">FEEDBACK FAST-TRACK</span>`;

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.title = 'Minimize';
        closeBtn.setAttribute('aria-label', 'Minimize Feedback Fast-Track');
        closeBtn.innerHTML = CLOSE_SVG;
        closeBtn.style.cssText = `display:inline-flex; align-items:center; justify-content:center; background:transparent; border:none; color:${COLORS.muted}; cursor:pointer; padding:4px; border-radius:4px;`;
        closeBtn.onclick = () => {
            state.dismissedForKey = appraisalKey;
            panel.style.display = 'none';
            reopenBtn.style.display = 'inline-flex';
        };
        header.appendChild(closeBtn);
        panel.appendChild(header);

        // RATING
        const ratingCol = document.createElement('div');
        ratingCol.style.cssText = 'display:flex; flex-direction:column; gap:5px;';
        const ratingLabel = document.createElement('label');
        ratingLabel.htmlFor = 'ufb-sp-rating';
        ratingLabel.textContent = 'Rating';
        ratingLabel.style.cssText = `font-size:11px; color:${COLORS.muted}; font-weight:600; text-transform:uppercase; letter-spacing:0.4px;`;

        const ratingSelect = document.createElement('select');
        ratingSelect.id = 'ufb-sp-rating';
        ratingSelect.style.cssText = `background:${COLORS.surface}; color:${COLORS.text}; border:1px solid ${COLORS.border}; border-radius:8px; padding:8px 10px; font-size:13px; outline:none; cursor:pointer;`;
        fb.RATING_LABELS.forEach((label) => {
            const option = document.createElement('option');
            option.value = label;
            option.textContent = label;
            if (label === fb.DEFAULT_RATING) option.selected = true;
            ratingSelect.appendChild(option);
        });

        const defaultNote = document.createElement('span');
        defaultNote.textContent = fb.DEFAULT_RATING_NOTE;
        defaultNote.style.cssText = `font-size:11px; color:${COLORS.muted}; font-style:italic;`;

        ratingCol.appendChild(ratingLabel);
        ratingCol.appendChild(ratingSelect);
        ratingCol.appendChild(defaultNote);
        panel.appendChild(ratingCol);

        // COMMENTS
        const commentBox = document.createElement('div');
        commentBox.style.cssText = 'display:flex; flex-direction:column; gap:5px;';
        const commentLabel = document.createElement('label');
        commentLabel.htmlFor = 'ufb-sp-comment';
        commentLabel.textContent = 'Comments';
        commentLabel.style.cssText = `font-size:11px; color:${COLORS.muted}; font-weight:600; text-transform:uppercase; letter-spacing:0.4px;`;

        const commentInput = document.createElement('textarea');
        commentInput.id = 'ufb-sp-comment';
        commentInput.rows = 2;
        commentInput.style.cssText = `background:${COLORS.surface}; color:${COLORS.text}; border:1px solid ${COLORS.border}; border-radius:8px; padding:9px 10px; font-size:12.5px; line-height:1.4; resize:vertical; outline:none; font-family:inherit;`;
        const syncCommentPlaceholder = () => {
            commentInput.placeholder = fb.PRESET_COMMENTS[ratingSelect.value] || fb.PRESET_COMMENTS[fb.DEFAULT_RATING];
        };
        syncCommentPlaceholder();
        ratingSelect.addEventListener('change', syncCommentPlaceholder);

        commentBox.appendChild(commentLabel);
        commentBox.appendChild(commentInput);
        panel.appendChild(commentBox);

        // STATUS
        const statusRow = document.createElement('div');
        statusRow.style.cssText = `display:flex; justify-content:space-between; align-items:center; border-top:1px solid ${COLORS.border}; padding-top:10px; gap:8px;`;
        const progLabel = document.createElement('span');
        progLabel.textContent = 'Ready';
        progLabel.style.cssText = `font-size:12px; font-weight:600; color:${COLORS.muted};`;
        statusRow.appendChild(progLabel);
        panel.appendChild(statusRow);

        // SIDE-BY-SIDE PRIMARY ACTIONS
        const actionRow = document.createElement('div');
        actionRow.style.cssText = 'display:flex; flex-wrap:wrap; gap:8px;';

        const makeActionBtn = (html, bg, color, border = 'none') => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.innerHTML = html;
            btn.style.cssText = `display:inline-flex; align-items:center; justify-content:center; gap:6px; flex:1 1 165px; min-height:38px; background:${bg}; color:${color}; border:${border}; padding:8px 12px; border-radius:8px; cursor:pointer; font-weight:600; font-size:12px; transition:filter 0.15s ease, opacity 0.15s ease;`;
            btn.onmouseover = () => { if (!btn.disabled) btn.style.filter = 'brightness(1.08)'; };
            btn.onmouseout = () => { btn.style.filter = 'none'; };
            return btn;
        };

        const instantBtn = makeActionBtn(`${BOLT_SVG}<span>Instant Fill (no review, 2-3s)</span>`, COLORS.accent, '#ffffff');
        const autofillBtn = makeActionBtn(`${LIST_SVG}<span>Autofill (can review)</span>`, COLORS.secondaryBg, COLORS.text, `1px solid ${COLORS.border}`);
        const resetBtn = makeActionBtn('Reset', COLORS.secondaryBg, COLORS.text, `1px solid ${COLORS.border}`);
        resetBtn.style.display = 'none';

        actionRow.appendChild(instantBtn);
        actionRow.appendChild(autofillBtn);
        actionRow.appendChild(resetBtn);
        panel.appendChild(actionRow);

        const setControlsLocked = (locked) => {
            instantBtn.disabled = locked;
            autofillBtn.disabled = locked;
            ratingSelect.disabled = locked;
            commentInput.disabled = locked;
            instantBtn.style.opacity = locked ? '0.6' : '1';
            autofillBtn.style.opacity = locked ? '0.6' : '1';
            instantBtn.style.cursor = locked ? 'not-allowed' : 'pointer';
            autofillBtn.style.cursor = locked ? 'not-allowed' : 'pointer';
        };

        const setUiState = (nextState, message) => {
            panel.dataset.ufbState = nextState;
            switch (nextState) {
                case 'idle':
                    instantBtn.style.display = 'inline-flex';
                    autofillBtn.style.display = 'inline-flex';
                    resetBtn.style.display = 'none';
                    setControlsLocked(false);
                    panel.style.borderLeftColor = COLORS.accent;
                    progLabel.textContent = message || 'Ready';
                    progLabel.style.color = COLORS.muted;
                    break;
                case 'waiting':
                    instantBtn.style.display = 'inline-flex';
                    autofillBtn.style.display = 'inline-flex';
                    resetBtn.style.display = 'none';
                    setControlsLocked(true);
                    panel.style.borderLeftColor = COLORS.border;
                    progLabel.textContent = message || 'Select a feedback option to load questions';
                    progLabel.style.color = COLORS.muted;
                    break;
                case 'submitting':
                    instantBtn.style.display = 'inline-flex';
                    autofillBtn.style.display = 'inline-flex';
                    resetBtn.style.display = 'none';
                    setControlsLocked(true);
                    panel.style.borderLeftColor = COLORS.yellow;
                    progLabel.textContent = message || 'Submitting...';
                    progLabel.style.color = COLORS.yellow;
                    break;
                case 'readyToReview':
                    instantBtn.style.display = 'inline-flex';
                    autofillBtn.style.display = 'none';
                    resetBtn.style.display = 'inline-flex';
                    setControlsLocked(false);
                    panel.style.borderLeftColor = COLORS.green;
                    progLabel.textContent = message || 'Ready to review - click Submit below';
                    progLabel.style.color = COLORS.green;
                    break;
                case 'submitted':
                    instantBtn.style.display = 'inline-flex';
                    autofillBtn.style.display = 'inline-flex';
                    resetBtn.style.display = 'none';
                    setControlsLocked(true);
                    panel.style.borderLeftColor = COLORS.green;
                    progLabel.textContent = message || 'Feedback submitted';
                    progLabel.style.color = COLORS.green;
                    break;
                case 'unsupported':
                    instantBtn.style.display = 'inline-flex';
                    autofillBtn.style.display = 'inline-flex';
                    resetBtn.style.display = 'none';
                    setControlsLocked(true);
                    panel.style.borderLeftColor = COLORS.yellow;
                    progLabel.textContent = message || 'Survey format - fill manually';
                    progLabel.style.color = COLORS.yellow;
                    break;
                case 'error':
                    instantBtn.style.display = 'inline-flex';
                    autofillBtn.style.display = 'inline-flex';
                    resetBtn.style.display = 'none';
                    setControlsLocked(false);
                    panel.style.borderLeftColor = COLORS.red;
                    progLabel.textContent = message || 'Error occurred';
                    progLabel.style.color = COLORS.red;
                    break;
            }
        };

        panel._unfuglySetUiState = setUiState;

        resetBtn.onclick = (e) => {
            e.preventDefault();
            setUiState('idle');
        };

        autofillBtn.onclick = (e) => {
            e.preventDefault();
            if (state.isSubmitting) return;
            if (getDisplayFormat() === '2') {
                setUiState('unsupported', 'Survey format - fill manually');
                return;
            }
            if (getRatingSelects().length === 0) {
                setUiState('waiting');
                return;
            }

            try {
                const ratingLabel = ratingSelect.value;
                const spRatingValue = fb.SP_RATING_VALUES[ratingLabel] || fb.SP_RATING_VALUES[fb.DEFAULT_RATING];
                const resolvedComment = fb.resolveFeedbackComment(ratingLabel, commentInput.value);

                fillEmptyFields(spRatingValue, resolvedComment);
                setUiState('readyToReview');

                const submitBtn = getSubmitButton();
                if (submitBtn && typeof submitBtn.scrollIntoView === 'function') {
                    submitBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
            } catch (err) {
                console.error('SP Autofill Error:', err);
                setUiState('error', err.message || 'Autofill error occurred');
            }
        };

        instantBtn.onclick = async (e) => {
            e.preventDefault();
            const activeKey = getAppraisalKey();
            if (state.isSubmitting || state.submittedKeys.has(activeKey)) return;

            if (getDisplayFormat() === '2') {
                setUiState('unsupported', 'Survey format - fill manually');
                return;
            }
            if (getRatingSelects().length === 0) {
                setUiState('waiting');
                return;
            }

            state.isSubmitting = true;
            setUiState('submitting', 'Submitting feedback...');

            try {
                const ratingLabel = ratingSelect.value;
                const spRatingValue = fb.SP_RATING_VALUES[ratingLabel] || fb.SP_RATING_VALUES[fb.DEFAULT_RATING];
                const resolvedComment = fb.resolveFeedbackComment(ratingLabel, commentInput.value);

                fillEmptyFields(spRatingValue, resolvedComment);

                const validation = fb.validateSpAssessment(buildSpValidationSnapshot());
                if (!validation.valid) {
                    throw new Error(validation.message);
                }

                const resp = await fetch(getSubmitEndpoint(), {
                    method: 'POST',
                    credentials: 'include',
                    headers: {
                        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                        'X-Requested-With': 'XMLHttpRequest'
                    },
                    body: serializeSpSubmitBody(form)
                });

                if (!resp.ok) {
                    throw new Error(`Portal returned HTTP ${resp.status}.`);
                }

                const data = await resp.json().catch(() => null);
                if (!data || Number(data.resultstatus) !== 1) {
                    throw new Error((data && data.result) || 'Feedback submission failed.');
                }

                state.submittedKeys.add(activeKey);
                setUiState('submitted', 'Feedback submitted - refreshing view...');
                notifyToast('Feedback submitted successfully.', 'success');
                await recordSingleSubmissionIncrement(activeKey);
                setTimeout(() => softReloadSpFeedback(), 900);
            } catch (err) {
                console.error('SP Instant Fill Error:', err);
                setUiState('error', err.message || 'Submission failed.');
                notifyToast(err.message || 'Feedback submission failed.', 'error');
            } finally {
                state.isSubmitting = false;
            }
        };

        heroRow.appendChild(panel);
        heroRow.appendChild(reopenBtn);
        return panel;
    }

    function syncPanelAvailability(panel) {
        if (!panel || !panel._unfuglySetUiState) return;
        const currentState = panel.dataset.ufbState;
        const activeKey = getAppraisalKey();
        if (state.isSubmitting || state.submittedKeys.has(activeKey)) return;

        const fmt = getDisplayFormat();
        if (fmt === '2') {
            if (currentState !== 'unsupported') {
                panel._unfuglySetUiState('unsupported', 'Survey format - fill manually');
            }
            return;
        }

        const hasQuestions = getRatingSelects().length > 0;
        if (!hasQuestions) {
            if (currentState !== 'waiting') {
                panel._unfuglySetUiState('waiting');
            }
        } else if (currentState === 'waiting' || currentState === 'unsupported' || !currentState) {
            panel._unfuglySetUiState('idle');
        }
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

        let panel = document.getElementById(PANEL_ID);
        if (!panel) {
            panel = createPanel(form, appraisalKey);
        }
        syncPanelAvailability(panel);
    }

    function scheduleSync() {
        if (state.syncTimer) clearTimeout(state.syncTimer);
        state.syncTimer = setTimeout(syncFeedbackAssistant, 120);
    }

    const observer = new MutationObserver((mutations) => {
        const onlySelf = mutations.every((m) => {
            const target = m.target;
            return target && typeof target.closest === 'function' && (target.closest(`#${PANEL_ID}`) || target.closest(`#${HERO_ROW_ID}`));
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
