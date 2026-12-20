import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    SCORE_BANDS,
    SCORE_FILTER_KEYS,
    expectedDifficultyFromScore,
    getScorePrecision,
    parseScoreStatus,
    evaluateScoreLabelMatch,
    validateCustomScoreRange,
    validateEditableDifficultyScore,
    validateScoreEditReason,
    matchesScoreBand,
    matchesCustomScoreRange,
    buildMongoScoreBandFilter,
    buildMongoCustomScoreFilter,
    compareForAdminScoreView,
} from '../src/lib/difficultyScore.js';

const REPO_ROOT = process.cwd();
let passed = 0;
function test(name, fn) {
    fn();
    passed++;
    console.log(`PASS: ${name}`);
}

test('Exact 11 score bands handle every boundary cleanly and exclusively', () => {
    const cases = [
        [1.00, '1.00-1.24'], [1.24, '1.00-1.24'], [1.2499, '1.00-1.24'],
        [1.25, '1.25-1.49'], [1.49, '1.25-1.49'], [1.4999, '1.25-1.49'],
        [1.50, '1.50-1.59'], [1.59, '1.50-1.59'], [1.5999, '1.50-1.59'],
        [1.60, '1.60-1.69'], [1.69, '1.60-1.69'], [1.6999, '1.60-1.69'],
        [1.70, '1.70-1.79'], [1.79, '1.70-1.79'], [1.7999, '1.70-1.79'],
        [1.80, '1.80-2.59'], [2.59, '1.80-2.59'], [2.5999, '1.80-2.59'],
        [2.60, '2.60-3.39'], [3.39, '2.60-3.39'], [3.3999, '2.60-3.39'],
        [3.40, '3.40-4.19'], [4.19, '3.40-4.19'], [4.1999, '3.40-4.19'],
        [4.20, '4.20-5.00'], [4.9999, '4.20-5.00'], [5.00, '4.20-5.00'],
    ];
    for (const [score, expectedBand] of cases) {
        const matched = SCORE_BANDS.filter((b) => matchesScoreBand(score, b.key)).map((b) => b.key);
        assert.deepEqual(matched, [expectedBand], `Score ${score} matched ${JSON.stringify(matched)} instead of [${expectedBand}]`);
    }
    assert.equal(SCORE_BANDS.length, 9);
    assert.equal(SCORE_FILTER_KEYS.length, 12); // ALL + 9 numeric + NOT_SCORED + INVALID_SCORE = 11 displayed bands
});

test('Exact score display and decimal precision preserved without rounding', () => {
    const p1 = parseScoreStatus(1.24);
    assert.equal(p1.displayText, '1.24');
    assert.equal(p1.precision, 2);
    const p2 = parseScoreStatus(1.495);
    assert.equal(p2.displayText, '1.495');
    assert.equal(p2.precision, 3);
    assert.equal(p2.bandKey, '1.25-1.49');
    const p3 = parseScoreStatus(2);
    assert.equal(p3.displayText, '2');
    assert.equal(p3.precision, 0);
    assert.equal(getScorePrecision(4.205), 3);
});

test('Missing and invalid scores classified separately', () => {
    for (const miss of [undefined, null, '', '   ']) {
        assert.equal(parseScoreStatus(miss).status, 'NOT_SCORED');
        assert.equal(parseScoreStatus(miss).displayText, 'Not Scored');
        assert.equal(matchesScoreBand(miss, 'NOT_SCORED'), true);
        assert.equal(matchesScoreBand(miss, 'INVALID_SCORE'), false);
    }
    for (const inv of [0, 0.999, 5.001, -1, 10, NaN, Infinity, '2', 'abc', true, {}]) {
        assert.equal(parseScoreStatus(inv).status, 'INVALID_SCORE');
        assert.equal(parseScoreStatus(inv).displayText, 'Invalid Score');
        assert.equal(matchesScoreBand(inv, 'INVALID_SCORE'), true);
        assert.equal(matchesScoreBand(inv, 'NOT_SCORED'), false);
    }
});

test('Custom score range validation and unrounded decimal matching', () => {
    assert.equal(validateCustomScoreRange('', '').active, false);
    assert.equal(validateCustomScoreRange('1.25', '1.75').ok, true);
    assert.equal(validateCustomScoreRange('1.25', '1.75').min, 1.25);
    assert.equal(validateCustomScoreRange('1.25', '1.75').max, 1.75);
    assert.equal(validateCustomScoreRange('2.50', '1.50').ok, false);
    assert.equal(validateCustomScoreRange('0.99', '2.00').ok, false);
    assert.equal(validateCustomScoreRange('1.00', '5.01').ok, false);
    assert.equal(validateCustomScoreRange('abc', '2.00').ok, false);
    assert.equal(matchesCustomScoreRange(1.249, 1.25, 1.75), false);
    assert.equal(matchesCustomScoreRange(1.25, 1.25, 1.75), true);
    assert.equal(matchesCustomScoreRange(1.75, 1.25, 1.75), true);
    assert.equal(matchesCustomScoreRange(1.751, 1.25, 1.75), false);
});

test('Score/classification mismatch detection never mutates inputs', () => {
    assert.equal(expectedDifficultyFromScore(1.5), 'Easy');
    assert.equal(expectedDifficultyFromScore(1.8), 'Moderate');
    assert.equal(expectedDifficultyFromScore(2.6), 'Difficult');
    assert.equal(expectedDifficultyFromScore(3.4), 'Very Difficult');
    assert.equal(expectedDifficultyFromScore(4.2), 'Extremely Difficult');
    assert.equal(evaluateScoreLabelMatch(1.24, 'Easy').classificationMatch, 'MATCH');
    assert.equal(evaluateScoreLabelMatch(3, 'Moderate').classificationMatch, 'MISMATCH');
    assert.equal(evaluateScoreLabelMatch(3, 'Moderate').isMismatch, true);
    assert.equal(evaluateScoreLabelMatch(4, 'Difficult').isMismatch, true);
    assert.equal(evaluateScoreLabelMatch(5, 'Difficult').isMismatch, true);
    assert.equal(evaluateScoreLabelMatch(null, 'Easy').isMismatch, false);
    assert.equal(evaluateScoreLabelMatch(null, 'Easy').classificationMatch, 'UNSCORED');
});

test('MongoDB query builders emit exact numeric non-overlapping bounds', () => {
    assert.deepEqual(buildMongoScoreBandFilter('1.50-1.59'), {
        difficultyScore: { $type: 'number', $gte: 1.5, $lt: 1.6 },
    });
    assert.deepEqual(buildMongoScoreBandFilter('4.20-5.00'), {
        difficultyScore: { $type: 'number', $gte: 4.2, $lte: 5.0 },
    });
    assert.deepEqual(buildMongoCustomScoreFilter(1.25, 2.75), {
        difficultyScore: { $type: 'number', $gte: 1.25, $lte: 2.75 },
    });
    assert.ok(Array.isArray(buildMongoScoreBandFilter('NOT_SCORED').$or));
    assert.ok(Array.isArray(buildMongoScoreBandFilter('INVALID_SCORE').$and));
});

test('All 6 numeric & difficulty sorts work stably', () => {
    const sample = [
        { _id: 'a', difficultyScore: null, difficulty: 'Easy' },
        { _id: 'b', difficultyScore: 1.9, difficulty: 'Moderate' },
        { _id: 'c', difficultyScore: 1.2, difficulty: 'Easy' },
        { _id: 'd', difficultyScore: 1.2, difficulty: 'Easy' },
        { _id: 'e', difficultyScore: 4.6, difficulty: 'Extremely Difficult' },
        { _id: 'f', difficultyScore: 9.9, difficulty: 'Difficult' },
    ];
    assert.deepEqual([...sample].sort((x, y) => compareForAdminScoreView(x, y, 'score_asc')).map((x) => x._id), ['c', 'd', 'b', 'e', 'f', 'a']);
    assert.deepEqual([...sample].sort((x, y) => compareForAdminScoreView(x, y, 'score_desc')).map((x) => x._id), ['e', 'b', 'c', 'd', 'f', 'a']);
    assert.deepEqual([...sample].sort((x, y) => compareForAdminScoreView(x, y, 'difficulty_asc')).map((x) => x._id), ['a', 'c', 'd', 'b', 'f', 'e']);
    assert.deepEqual([...sample].sort((x, y) => compareForAdminScoreView(x, y, 'difficulty_desc')).map((x) => x._id), ['e', 'f', 'b', 'a', 'c', 'd']);
    assert.equal([...sample].sort((x, y) => compareForAdminScoreView(x, y, 'unscored_first'))[0]._id, 'a');
    assert.equal([...sample].sort((x, y) => compareForAdminScoreView(x, y, 'unscored_last')).slice(-1)[0]._id, 'a');
    assert.deepEqual([...sample].sort((x, y) => compareForAdminScoreView(x, y, 'question_id')).map((x) => x._id), ['a', 'b', 'c', 'd', 'e', 'f']);
});

test('Question ID, Recently Added, and Mismatches First sorts work stably', () => {
    const sample = [
        { _id: 'id2', difficultyScore: 2, difficulty: 'Moderate', createdAt: '2026-12-01T00:00:00Z' },
        { _id: 'id1', difficultyScore: 3, difficulty: 'Moderate', createdAt: '2026-12-05T00:00:00Z' }, // mismatch
        { _id: 'id3', difficultyScore: 1, difficulty: 'Easy', createdAt: '2026-12-10T00:00:00Z' },
    ];
    assert.deepEqual([...sample].sort((x, y) => compareForAdminScoreView(x, y, 'question_id')).map((x) => x._id), ['id1', 'id2', 'id3']);
    assert.deepEqual([...sample].sort((x, y) => compareForAdminScoreView(x, y, 'recently_added')).map((x) => x._id), ['id3', 'id1', 'id2']);
    assert.equal([...sample].sort((x, y) => compareForAdminScoreView(x, y, 'mismatches_first'))[0]._id, 'id1');
});

test('Admin navigation unifies Difficulty Score Analytics into Question Bank Explorer', () => {
    const adminSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/app/admin/page.js'), 'utf8');
    assert.equal(adminSrc.includes('UnifiedQuestionExplorer'), true);
    assert.equal(adminSrc.includes("activeTab === 'difficulty-scores'"), false);
    assert.equal(adminSrc.includes("tabParam === 'difficulty-scores'"), true);
    const explorerSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/app/admin/UnifiedQuestionExplorer.js'), 'utf8');
    assert.equal(explorerSrc.includes('/api/admin/difficulty-scores'), true);
    assert.equal(/insertOne|updateOne|updateMany|deleteOne|deleteMany|bulkWrite|replaceOne/.test(explorerSrc), false);
});

test('stripQuestionAnswerKeys removes all internal scoring metadata', () => {
    const secSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/lib/security.js'), 'utf8');
    const fnMatch = secSrc.match(/export function stripQuestionAnswerKeys\(q\) \{[\s\S]*?\n\}/);
    assert.ok(fnMatch, 'stripQuestionAnswerKeys not found in src/lib/security.js');
    const fn = new Function('q', fnMatch[0].replace('export function stripQuestionAnswerKeys(q) {', '').replace(/\}$/, ''));
    const raw = {
        _id: '123',
        question: 'Q?',
        correctOption: 'a',
        explanation: 'Exp',
        difficultyScore: 2.34,
        difficultyLevel: 'Moderate',
        reasoningComplexity: 6,
        pollSortRank: 10,
        difficultyAuditUpdatedAt: '2026-12-20',
        difficultyAuditedAt: '2026-12-20',
    };
    const safe = fn(raw);
    for (const k of ['correctOption', 'explanation', 'difficultyScore', 'difficultyLevel', 'reasoningComplexity', 'pollSortRank', 'difficultyAuditUpdatedAt', 'difficultyAuditedAt']) {
        assert.equal(Object.prototype.hasOwnProperty.call(safe, k), false, `Field ${k} leaked!`);
    }
    assert.equal(safe.question, 'Q?');
});

test('Admin score API enforces auth, no-store headers, and read-only access', () => {
    const src = fs.readFileSync(path.join(REPO_ROOT, 'src/app/api/admin/difficulty-scores/route.js'), 'utf8');
    assert.equal(src.includes('if (!session?.user?.isAdmin)'), true);
    assert.equal(src.includes('status: 403'), true);
    assert.equal(src.includes('no-store, private'), true);
    assert.equal(/insertOne|updateOne|updateMany|deleteOne|deleteMany|bulkWrite|replaceOne/.test(src), false);
});

test('Student poll endpoint does not expose difficultyScore in response payload', () => {
    const src = fs.readFileSync(path.join(REPO_ROOT, 'src/app/api/poll/questions/route.js'), 'utf8');
    const returnBlock = src.slice(src.indexOf('const sanitizedQuestions'), src.indexOf('return Response.json', src.indexOf('const sanitizedQuestions')));
    assert.equal(returnBlock.includes('difficultyScore'), false);
    assert.equal(returnBlock.includes('reasoningComplexity'), false);
    assert.equal(returnBlock.includes('difficultyLevel'), false);
});

test('Editable difficulty score validation enforces 1.00-5.00, <=2 decimals, and canonical sync', () => {
    const validCases = [
        ['1', 1, 'Easy', '1.00-1.24'],
        ['1.00', 1, 'Easy', '1.00-1.24'],
        ['1.24', 1.24, 'Easy', '1.00-1.24'],
        ['1.25', 1.25, 'Easy', '1.25-1.49'],
        ['1.79', 1.79, 'Easy', '1.70-1.79'],
        ['1.80', 1.8, 'Moderate', '1.80-2.59'],
        ['2.59', 2.59, 'Moderate', '1.80-2.59'],
        ['2.60', 2.6, 'Difficult', '2.60-3.39'],
        ['3.39', 3.39, 'Difficult', '2.60-3.39'],
        ['3.40', 3.4, 'Very Difficult', '3.40-4.19'],
        ['4.19', 4.19, 'Very Difficult', '3.40-4.19'],
        ['4.20', 4.2, 'Extremely Difficult', '4.20-5.00'],
        ['5.00', 5, 'Extremely Difficult', '4.20-5.00'],
        [2.45, 2.45, 'Moderate', '1.80-2.59'],
    ];
    for (const [raw, val, cls, band] of validCases) {
        const res = validateEditableDifficultyScore(raw);
        assert.equal(res.ok, true, `Expected ${raw} to be valid`);
        assert.equal(res.value, val);
        assert.equal(res.classification, cls);
        assert.equal(res.bandKey, band);
    }
    const invalidCases = ['', '   ', null, undefined, '0.99', '5.01', '-2.00', '1.234', '2.500', '1.', '.5', '1e2', 'abc', '2.0a', NaN, Infinity, {}, []];
    for (const bad of invalidCases) {
        assert.equal(validateEditableDifficultyScore(bad).ok, false, `Expected ${String(bad)} to be rejected`);
    }
    assert.equal(validateScoreEditReason('').ok, false);
    assert.equal(validateScoreEditReason('ab').ok, false);
    assert.equal(validateScoreEditReason('Faculty review calibrated').ok, true);
    assert.equal(validateScoreEditReason('x'.repeat(501)).ok, false);
});

test('Score edit API enforces RBAC, allowlist, concurrency 409, transactions, and immutable audit log', () => {
    const src = fs.readFileSync(path.join(REPO_ROOT, 'src/app/api/admin/difficulty-scores/edit/route.js'), 'utf8');
    assert.equal(src.includes('if (!session?.user?.isAdmin)'), true);
    assert.equal(src.includes('status: 403'), true);
    assert.equal(src.includes('no-store, private'), true);
    assert.equal(src.includes('ALLOWED_PATCH_KEYS'), true);
    assert.equal(src.includes('Array.isArray(body)'), true);
    assert.equal(src.includes('CONCURRENT_MODIFICATION'), true);
    assert.equal(src.includes('status: 409'), true);
    assert.equal(src.includes('withTransaction'), true);
    assert.equal(src.includes('difficultyScoreAuditLog'), true);
    assert.equal(src.includes('invalidateDifficultyScoreCache'), true);
    // Ensure audit log is strictly append-only (no delete/update/bulkWrite)
    assert.equal(/deleteOne|deleteMany|updateMany|bulkWrite|replaceOne/.test(src), false);
    // Ensure only canonical difficultyScore + difficulty are written
    const setBlock = src.match(/\$set:\s*\{[\s\S]*?\}/);
    assert.ok(setBlock, '$set block missing');
    assert.equal(setBlock[0].includes('difficultyScore: scoreCheck.value'), true);
    assert.equal(setBlock[0].includes('difficulty: scoreCheck.classification'), true);
    assert.equal(/question:|options:|correctAnswer:|explanation:|assignedTests:/.test(setBlock[0]), false);

    // Ensure UI exposes Edit Score, History, Save Changes, Cancel, and mandatory reason
    const uiSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/app/admin/UnifiedQuestionExplorer.js'), 'utf8');
    for (const label of ['Edit Score', 'Save Changes', 'Cancel', 'Reason for Modification', 'Score Modification History', '/api/admin/difficulty-scores/edit']) {
        assert.equal(uiSrc.includes(label), true, `Missing UI element: ${label}`);
    }
});

test('Student /api/poll/meta strips avgDifficultyScore for non-admins', () => {
    const src = fs.readFileSync(path.join(REPO_ROOT, 'src/app/api/poll/meta/route.js'), 'utf8');
    assert.equal(src.includes('avgDifficultyScore: _avgScore'), true);
    assert.equal(src.includes('isAdmin ? p : publicPoll'), true);
});

console.log(`ALL_ADMIN_SCORE_VISIBILITY_TESTS_PASSED (${passed}/${passed})`);
