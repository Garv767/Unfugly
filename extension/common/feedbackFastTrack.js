// extension/common/feedbackFastTrack.js
// Shared constants, preset comments, payload builders, response parsers,
// and single-increment guard for Academia and Student Portal Feedback Fast-Track.

(function (global) {
    'use strict';

    const RATING_LABELS = ['Poor', 'Average', 'Good', 'Very Good', 'Excellent'];
    const DEFAULT_RATING = 'Poor';
    const DEFAULT_RATING_NOTE = 'Yes, the default is Poor';

    const PRESET_COMMENTS = {
        Poor: 'Needs significant improvement in clarity, pacing, and classroom engagement.',
        Average: 'Satisfactory teaching overall; clearer explanations and examples would help.',
        Good: 'Good teaching and syllabus coverage with clear explanations.',
        'Very Good': 'Very good lecture preparation, clarity, and support for doubts.',
        Excellent: 'Excellent subject knowledge, clear explanations, and very approachable.'
    };

    // Exact Zoho option IDs verified from unfugly-backend/hars/feedback_payload.har
    const ACADEMIA_OPTION_IDS = {
        Excellent: '2727643000027208389',
        'Very Good': '2727643000027208385',
        Good: '2727643000027208377',
        Average: '2727643000027208373',
        Poor: '2727643000027208369'
    };

    // Exact inverted value scale from StaffAssessmentNewInner.jsp <select class="clsAnswer">
    const SP_RATING_VALUES = {
        Excellent: '1',
        'Very Good': '2',
        Good: '3',
        Average: '4',
        Poor: '5'
    };

    // Exact 21 unique rating field names verified from feedback_payload.har
    const ACADEMIA_RATING_FIELDS = [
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
    ];

    const RATING_FIELD_SET = new Set(ACADEMIA_RATING_FIELDS);
    const NON_RATING_ROW_KEYS = new Set([
        'Registration_Number',
        'Course_Code',
        'Comments',
        'record::status',
        'ID',
        'row::key'
    ]);
    const TRANSIENT_SNAPSHOT_KEYS = [
        'actiontype',
        'searchVal',
        'noOfRecsInCache',
        'isFromSubForm',
        'childFieldLabelName',
        'subformName',
        'rowseqid'
    ];

    function isAcademiaRatingFieldUrl(rawUrl) {
        const url = String(rawUrl || '');
        const match = url.match(/\/form\/Student_Feedback_Form\/fieldoptions\/([^/?#]+)(?:[?#]|$)/i);
        if (!match) return false;
        return RATING_FIELD_SET.has(match[1]);
    }

    function isValidRatingOptionsPayload(payload) {
        if (!payload || typeof payload !== 'object' || !Array.isArray(payload.data)) {
            return false;
        }
        const texts = new Set(payload.data.map((item) => String(item?.text || '').trim()));
        return RATING_LABELS.every((label) => texts.has(label));
    }

    function isEmptyFeedbackChoice(label) {
        const trimmed = String(label ?? '').trim();
        return !trimmed || /^(?:-*\s*select\s*-*|none)$/i.test(trimmed);
    }

    function resolveFeedbackComment(ratingLabel, userComment) {
        const trimmed = String(userComment ?? '').trim();
        if (trimmed) return trimmed;
        return PRESET_COMMENTS[ratingLabel] || PRESET_COMMENTS[DEFAULT_RATING];
    }

    function fillSubformRows(rawJson, ratingId, commentUsed) {
        if (!rawJson) return { rows: [], count: 0 };
        let parsed;
        try {
            parsed = JSON.parse(rawJson);
        } catch (err) {
            throw new Error(`Invalid subform JSON: ${err.message}`);
        }
        if (!Array.isArray(parsed)) {
            throw new Error('Subform payload must be an array.');
        }

        const updatedRows = parsed.map((row) => {
            if (!row || typeof row !== 'object') return row;
            const next = { ...row };
            Object.keys(next).forEach((key) => {
                if (NON_RATING_ROW_KEYS.has(key)) return;
                next[key] = ratingId;
            });
            next.Comments = commentUsed;
            if (!next['record::status']) {
                next['record::status'] = 'nochange';
            }
            return next;
        });

        return { rows: updatedRows, count: updatedRows.length };
    }

    function buildAcademiaEditBody(capturedBody, ratingLabel, commentText, optionsMap) {
        const raw = String(capturedBody || '').trim();
        if (!raw) {
            throw new Error('Feedback form snapshot not captured yet. Reload #Course_Feedback and try again.');
        }

        const params = new URLSearchParams(raw);
        for (const key of TRANSIENT_SNAPSHOT_KEYS) {
            params.delete(key);
        }

        const formId = (params.get('formid') || '').trim();
        const pkValue = (params.get('pkValue') || '').trim();
        if (!formId || !pkValue) {
            throw new Error('Incomplete feedback form metadata (missing formid or pkValue).');
        }

        const effectiveRating = RATING_LABELS.includes(ratingLabel) ? ratingLabel : DEFAULT_RATING;
        const ratingId = (optionsMap && optionsMap[effectiveRating]) || ACADEMIA_OPTION_IDS[effectiveRating];
        if (!ratingId) {
            throw new Error(`Missing option ID for rating "${effectiveRating}".`);
        }

        const commentUsed = resolveFeedbackComment(effectiveRating, commentText);

        let theoryCount = 0;
        let practicalCount = 0;
        if (params.has('Enter_Your_Feedback_Here_Theory')) {
            const theoryRes = fillSubformRows(params.get('Enter_Your_Feedback_Here_Theory'), ratingId, commentUsed);
            theoryCount = theoryRes.count;
            params.set('Enter_Your_Feedback_Here_Theory', JSON.stringify(theoryRes.rows));
        }
        if (params.has('Enter_Your_Feedback_Here_Practical')) {
            const pracRes = fillSubformRows(params.get('Enter_Your_Feedback_Here_Practical'), ratingId, commentUsed);
            practicalCount = pracRes.count;
            params.set('Enter_Your_Feedback_Here_Practical', JSON.stringify(pracRes.rows));
        }

        if (theoryCount + practicalCount === 0) {
            throw new Error('No feedback course rows found in form snapshot.');
        }

        if (!params.has('is_Completed')) {
            params.set('is_Completed', 'zc_unchecked');
        }

        return {
            body: params.toString(),
            pkValue,
            theoryCount,
            practicalCount,
            ratingId,
            commentUsed
        };
    }

    function parseAcademiaEditResponse(status, ok, responseText) {
        const text = String(responseText || '').trim();
        if (!ok || status < 200 || status >= 300) {
            return {
                success: false,
                cancelled: false,
                message: status === 0 ? 'Network error while submitting feedback.' : `Portal returned HTTP ${status}.`
            };
        }
        if (!text) {
            return {
                success: false,
                cancelled: false,
                message: 'Empty response from Academia.'
            };
        }
        if (/^<!doctype|^<html|\/accounts\/signin|login\?serviceurl/i.test(text)) {
            return {
                success: false,
                cancelled: false,
                message: 'Session expired. Please sign in to Academia again.'
            };
        }

        let parsed;
        try {
            parsed = JSON.parse(text);
        } catch (_) {
            if (/updated successfully|successfully completed|data updated/i.test(text)) {
                return { success: true, cancelled: false, message: 'Feedback submitted successfully.' };
            }
            return {
                success: false,
                cancelled: false,
                message: 'Unexpected response format from Academia.'
            };
        }

        if (Array.isArray(parsed)) {
            let cancelled = false;
            const alerts = [];
            let successMsg = '';

            for (const entry of parsed) {
                if (!entry || typeof entry !== 'object') continue;
                for (const [key, value] of Object.entries(entry)) {
                    if (key.startsWith('scriptCancelSubmit') && value === true) {
                        cancelled = true;
                    } else if (key.startsWith('alert') && Array.isArray(value)) {
                        for (const item of value) {
                            const flattened = Array.isArray(item) ? item.join(' ') : String(item || '');
                            const cleaned = flattened.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
                            if (cleaned) alerts.push(cleaned);
                        }
                    } else if ((key.startsWith('msg') || key.startsWith('success')) && typeof value === 'string' && value.trim()) {
                        successMsg = value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
                    }
                }
            }

            if (cancelled || alerts.length > 0) {
                return {
                    success: false,
                    cancelled,
                    message: alerts[0] || 'Portal rejected the feedback submission.'
                };
            }

            return {
                success: true,
                cancelled: false,
                message: successMsg || 'Feedback submitted successfully.'
            };
        }

        return {
            success: true,
            cancelled: false,
            message: 'Feedback submitted successfully.'
        };
    }

    function validateSpAssessment(snapshot) {
        const displayFormat = String(snapshot?.displayFormat || '1').trim();
        if (displayFormat === '2') {
            return { valid: false, message: 'Survey format - fill manually.' };
        }

        const ratingValues = Array.isArray(snapshot?.ratingValues) ? snapshot.ratingValues : [];
        if (ratingValues.length === 0) {
            return { valid: false, message: 'No feedback questions loaded yet.' };
        }
        for (let i = 0; i < ratingValues.length; i += 1) {
            const val = String(ratingValues[i] ?? '').trim();
            if (!val || val === '0') {
                return { valid: false, message: `Select a rating for item #${i + 1}.` };
            }
        }

        const remarks = Array.isArray(snapshot?.remarks) ? snapshot.remarks : [];
        for (let i = 0; i < remarks.length; i += 1) {
            const item = remarks[i] || {};
            if (!String(item.value ?? '').trim()) {
                const who = String(item.faculty || '').trim();
                return {
                    valid: false,
                    message: who ? `Provide Remarks for Faculty ${who}` : `Provide Remarks for item #${i + 1}.`
                };
            }
        }

        return { valid: true, message: '' };
    }

    function claimIncrementOnce(storage, key) {
        if (!key) return false;
        try {
            if (storage && typeof storage.getItem === 'function' && storage.getItem(key) === '1') {
                return false;
            }
            if (storage && typeof storage.setItem === 'function') {
                storage.setItem(key, '1');
            }
            return true;
        } catch (_) {
            return true;
        }
    }

    const api = {
        RATING_LABELS,
        DEFAULT_RATING,
        DEFAULT_RATING_NOTE,
        PRESET_COMMENTS,
        ACADEMIA_OPTION_IDS,
        SP_RATING_VALUES,
        ACADEMIA_RATING_FIELDS,
        isAcademiaRatingFieldUrl,
        isValidRatingOptionsPayload,
        isEmptyFeedbackChoice,
        resolveFeedbackComment,
        buildAcademiaEditBody,
        parseAcademiaEditResponse,
        validateSpAssessment,
        claimIncrementOnce
    };

    global.UnfuglyFeedback = api;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
})(typeof window !== 'undefined' ? window : globalThis);
