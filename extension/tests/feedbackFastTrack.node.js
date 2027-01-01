'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fb = require('../common/feedbackFastTrack.js');

function createSampleWorkflowBody() {
    const params = new URLSearchParams();
    params.set('Enter_Your_Feedback_Here_Theory', JSON.stringify([
        {
            Registration_Number: '2727643000000000001',
            Course_Code: '2727643000000000101',
            Punctuality: '',
            Sincerity: '',
            Subject_Knowledge: '',
            Lecture_Preparation: '',
            Communication_Presentation_Skills: '',
            Coverage_of_Syllabus_as_per_Schedule: '',
            Controlling_of_the_Classes: '',
            Standard_of_Test_Questions: '',
            Discussion_of_Test_Questions: '',
            Fairness_in_valuation: '',
            Interaction_Approachability: '',
            Helping_for_Clarification_of_Doubts: '',
            Knowledge_Gained_at_Present_on_the_Subject: '',
            Overall_Rating_of_the_Teacher: '',
            Comments: '',
            'record::status': 'nochange',
            ID: '2727643000000000201',
            'row::key': 't::row_1'
        }
    ]));
    params.set('Enter_Your_Feedback_Here_Practical', JSON.stringify([
        {
            Registration_Number: '2727643000000000001',
            Course_Code: '2727643000000000102',
            Punctuality: '',
            Sincerity: '',
            Knowledge_on_Laboratory_Course: '',
            Skills_for_Explanation_Demonstration_of_the_Experiments: '',
            Coverage_of_Experiments_as_per_Schedule: '',
            Controlling_of_the_Classes: '',
            Discussion_on_Experiments_Procedure_Results_Analysis: '',
            Fairness_in_Evaluation_of_Observation_Record: '',
            Interaction_Approachability: '',
            Helping_for_Clarification_of_Doubts: '',
            Availability_During_Practical_Periods: '',
            Knowledge_Gained_at_Present_on_the_Laboratory_Course: '',
            Overall_Rating_of_the_Teacher: '',
            Comments: '',
            'record::status': 'nochange',
            ID: '2727643000000000202',
            'row::key': 't::row_1'
        }
    ]));
    params.set('Academic_Year', '2727643000369412002');
    params.set('Feedback_Number', '1');
    params.set('is_Completed', 'zc_unchecked');
    params.set('Section', '<section></section>');
    params.set('Registration_Number', '2727643000000000001');
    params.set('formid', '2727643000043621013');
    params.set('zccpn', 'sample-csrf-token');
    params.set('recType', '3');
    params.set('viewLinkName', 'Student_Feedback_Report');
    params.set('pkValue', '2727643000999999999');
    params.set('formAccessType', '3');
    params.set('actiontype', '2');
    return params.toString();
}

test('defaults to Poor with exact note and distinct preset comments', () => {
    assert.equal(fb.DEFAULT_RATING, 'Poor');
    assert.equal(fb.DEFAULT_RATING_NOTE, 'Yes, the default is Poor');
    assert.deepEqual(fb.RATING_LABELS, ['Poor', 'Average', 'Good', 'Very Good', 'Excellent']);
    const presets = fb.RATING_LABELS.map((label) => fb.PRESET_COMMENTS[label]);
    assert.ok(presets.every((s) => typeof s === 'string' && s.trim().length >= 15));
    assert.equal(new Set(presets).size, 5);
});

test('resolveFeedbackComment prefers trimmed user text and falls back to rating preset', () => {
    assert.equal(fb.resolveFeedbackComment('Excellent', '  Great class  '), 'Great class');
    assert.equal(fb.resolveFeedbackComment('Good', '   '), fb.PRESET_COMMENTS.Good);
    assert.equal(fb.resolveFeedbackComment('Unknown', ''), fb.PRESET_COMMENTS.Poor);
});

test('isAcademiaRatingFieldUrl matches 21 rating fields and ignores lookups', () => {
    assert.equal(fb.ACADEMIA_RATING_FIELDS.length, 21);
    for (const field of fb.ACADEMIA_RATING_FIELDS) {
        assert.equal(
            fb.isAcademiaRatingFieldUrl(`https://academia.srmist.edu.in/srm_university/academia-academic-services/form/Student_Feedback_Form/fieldoptions/${field}`),
            true,
            `Expected match for ${field}`
        );
    }
    assert.equal(
        fb.isAcademiaRatingFieldUrl('https://academia.srmist.edu.in/srm_university/academia-academic-services/form/Student_Feedback_Form/fieldoptions/Course_Code'),
        false
    );
    assert.equal(
        fb.isAcademiaRatingFieldUrl('https://academia.srmist.edu.in/srm_university/academia-academic-services/form/Student_Feedback_Form/fieldoptions/Registration_Number'),
        false
    );
    assert.equal(
        fb.isAcademiaRatingFieldUrl('https://academia.srmist.edu.in/srm_university/academia-academic-services/workflow/Student_Feedback_Form'),
        false
    );
});

test('isValidRatingOptionsPayload validates all 5 rating texts', () => {
    assert.equal(fb.isValidRatingOptionsPayload({
        isSaturated: true,
        count: 5,
        data: [
            { id: '2727643000027208373', text: 'Average' },
            { id: '2727643000027208389', text: 'Excellent' },
            { id: '2727643000027208377', text: 'Good' },
            { id: '2727643000027208369', text: 'Poor' },
            { id: '2727643000027208385', text: 'Very Good' }
        ]
    }), true);
    assert.equal(fb.isValidRatingOptionsPayload({ data: [{ id: '1', text: '21CSC301T' }] }), false);
    assert.equal(fb.isValidRatingOptionsPayload(null), false);
});

test('buildAcademiaEditBody strips workflow/fieldoptions keys and populates all ratings + comments', () => {
    const wf = new URLSearchParams(createSampleWorkflowBody());
    wf.set('searchVal', '');
    wf.set('noOfRecsInCache', '0');
    wf.set('isFromSubForm', 'true');
    wf.set('childFieldLabelName', 'Punctuality');
    wf.set('subformName', 'Enter_Your_Feedback_Here_Theory');
    wf.set('rowseqid', 't::row_1');

    const result = fb.buildAcademiaEditBody(wf.toString(), 'Poor', '');
    const out = new URLSearchParams(result.body);

    for (const forbidden of ['actiontype', 'searchVal', 'noOfRecsInCache', 'isFromSubForm', 'childFieldLabelName', 'subformName', 'rowseqid']) {
        assert.equal(out.has(forbidden), false, `Did not expect ${forbidden}`);
    }
    assert.equal(out.get('is_Completed'), 'zc_unchecked');
    assert.equal(out.get('pkValue'), '2727643000999999999');
    assert.equal(result.ratingId, fb.ACADEMIA_OPTION_IDS.Poor);
    assert.equal(result.commentUsed, fb.PRESET_COMMENTS.Poor);
    assert.equal(result.theoryCount, 1);
    assert.equal(result.practicalCount, 1);

    const theory = JSON.parse(out.get('Enter_Your_Feedback_Here_Theory'));
    assert.equal(theory[0]['record::status'], 'nochange');
    assert.equal(theory[0].ID, '2727643000000000201');
    assert.equal(theory[0].Course_Code, '2727643000000000101');
    assert.equal(theory[0]['row::key'], 't::row_1');
    assert.equal(theory[0].Punctuality, fb.ACADEMIA_OPTION_IDS.Poor);
    assert.equal(theory[0].Overall_Rating_of_the_Teacher, fb.ACADEMIA_OPTION_IDS.Poor);
    assert.equal(theory[0].Comments, fb.PRESET_COMMENTS.Poor);

    const prac = JSON.parse(out.get('Enter_Your_Feedback_Here_Practical'));
    assert.equal(prac[0]['record::status'], 'nochange');
    assert.equal(prac[0].Availability_During_Practical_Periods, fb.ACADEMIA_OPTION_IDS.Poor);
    assert.equal(prac[0].Comments, fb.PRESET_COMMENTS.Poor);
});

test('buildAcademiaEditBody preserves unknown future metadata keys in subform rows', () => {
    const wf = new URLSearchParams(createSampleWorkflowBody());
    const theory = JSON.parse(wf.get('Enter_Your_Feedback_Here_Theory'));
    theory[0].Faculty_Internal_Meta = 'keep-me';
    wf.set('Enter_Your_Feedback_Here_Theory', JSON.stringify(theory));

    const result = fb.buildAcademiaEditBody(wf.toString(), 'Good', 'Nice class');
    const out = new URLSearchParams(result.body);
    const updatedTheory = JSON.parse(out.get('Enter_Your_Feedback_Here_Theory'));
    assert.equal(updatedTheory[0].Faculty_Internal_Meta, 'keep-me');
    assert.equal(updatedTheory[0].Punctuality, fb.ACADEMIA_OPTION_IDS.Good);
});

test('buildAcademiaEditBody throws when required meta or rows are missing', () => {
    assert.throws(() => fb.buildAcademiaEditBody('', 'Poor', 'ok'));
    assert.throws(() => fb.buildAcademiaEditBody('formid=123', 'Poor', 'ok'));
    const emptyRows = new URLSearchParams(createSampleWorkflowBody());
    emptyRows.set('Enter_Your_Feedback_Here_Theory', '[]');
    emptyRows.set('Enter_Your_Feedback_Here_Practical', '[]');
    assert.throws(() => fb.buildAcademiaEditBody(emptyRows.toString(), 'Poor', 'ok'));
});

test('parseAcademiaEditResponse distinguishes success, script cancellation, alerts, HTTP errors, and login redirects', () => {
    const okResp = JSON.stringify([
        {},
        { msg2727643000043621013: 'Data Updated Successfully!' },
        { alert2727643000043621013: [] },
        { info2727643000043621013: {} },
        { scriptCancelSubmit2727643000043621013: false }
    ]);
    assert.equal(fb.parseAcademiaEditResponse(200, true, okResp).success, true);

    const realSuccessResp = '[{"success2727643000043621013":"Data updated Successfully!"},{},{},{"info2727643000043621013":{}},{"generatedjs2727643000043621013":"function doaction(recType)\\n{\\nopenWindowTask(\'#Page:Feedback_Polling_Page_2016_17\',\'same window\',\'null\');\\n}"},{"nexturl_rule2727643000043621013":{}},{"scriptCancelSubmit2727643000043621013":false}]';
    const parsedReal = fb.parseAcademiaEditResponse(200, true, realSuccessResp);
    assert.equal(parsedReal.success, true);
    assert.equal(parsedReal.message, 'Data updated Successfully!');

    const cancelResp = JSON.stringify([
        {},
        { alert2727643000043621013: [['Please enter comments for all courses.']] },
        { scriptCancelSubmit2727643000043621013: true }
    ]);
    const parsedCancel = fb.parseAcademiaEditResponse(200, true, cancelResp);
    assert.equal(parsedCancel.success, false);
    assert.equal(parsedCancel.cancelled, true);
    assert.match(parsedCancel.message, /comments/i);

    const midSemResp = '[{},{"msg2727643000043621013":""},{"alert2727643000043621013":[["You have to complete Mid-Sem Feedback Polling."]]},{"info2727643000043621013":{}},{"generatedjs2727643000043621013":"function doaction(recType) \\n {\\n\\n}"},{"nexturl_rule2727643000043621013":{}},{"scriptCancelSubmit2727643000043621013":true}]';
    const parsedMidSem = fb.parseAcademiaEditResponse(200, true, midSemResp);
    assert.equal(parsedMidSem.success, false);
    assert.equal(parsedMidSem.cancelled, true);
    assert.equal(parsedMidSem.message, 'You have to complete Mid-Sem Feedback Polling.');

    assert.equal(fb.parseAcademiaEditResponse(500, false, 'Internal error').success, false);
    assert.equal(fb.parseAcademiaEditResponse(200, true, '<html><form action="/accounts/signin"></form></html>').success, false);
    assert.equal(fb.parseAcademiaEditResponse(0, false, '').success, false);
});

test('validateSpAssessment enforces displayFormat, ratings, and remarks', () => {
    assert.equal(fb.validateSpAssessment({ displayFormat: '2', ratingValues: ['1'], remarks: [{ value: 'ok' }] }).valid, false);
    assert.equal(fb.validateSpAssessment({ displayFormat: '1', ratingValues: [], remarks: [] }).valid, false);
    assert.equal(fb.validateSpAssessment({ displayFormat: '1', ratingValues: ['1', '0'], remarks: [{ value: 'ok' }] }).valid, false);
    const missingRemark = fb.validateSpAssessment({
        displayFormat: '1',
        ratingValues: ['5', '5'],
        remarks: [{ value: '   ', faculty: 'Dr. Test' }]
    });
    assert.equal(missingRemark.valid, false);
    assert.match(missingRemark.message, /Dr\. Test/);
    assert.equal(fb.validateSpAssessment({
        displayFormat: '1',
        ratingValues: ['5', '5'],
        remarks: [{ value: 'Clear feedback.', faculty: 'Dr. Test' }]
    }).valid, true);
});

test('isEmptyFeedbackChoice detects Zoho placeholder variants and keeps real ratings', () => {
    for (const empty of ['', '   ', 'Select', '-Select-', '-- Select --', 'none', 'None', null, undefined]) {
        assert.equal(fb.isEmptyFeedbackChoice(empty), true, `Expected empty for ${JSON.stringify(empty)}`);
    }
    for (const label of fb.RATING_LABELS) {
        assert.equal(fb.isEmptyFeedbackChoice(label), false, `Expected filled for ${label}`);
    }
});

test('claimIncrementOnce returns true once per key and false thereafter', () => {
    const map = new Map();
    const storage = {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => map.set(k, String(v))
    };
    assert.equal(fb.claimIncrementOnce(storage, 'guard_123'), true);
    assert.equal(fb.claimIncrementOnce(storage, 'guard_123'), false);
    assert.equal(fb.claimIncrementOnce(storage, 'guard_456'), true);
});
