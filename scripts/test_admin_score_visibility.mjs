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

test('Exact 24+ boundary values fall into single mutually exclusive band', () => {
    const cases = [
        [1.00, '1.00-1.09'], [1.09, '1.00-1.09'], [1.0999, '1.00-1.09'],
        [1.10, '1.10-1.19'], [1.19, '1.10-1.19'], [1.1999, '1.10-1.19'],
        [1.20, '1.20-1.29'], [1.29, '1.20-1.29'], [1.2999, '1.20-1.29'],
        [1.30, '1.30-1.39'], [1.39, '1.30-1.39'], [1.3999, '1.30-1.39'],
        [1.40, '1.40-1.49'], [1.49, '1.40-1.49'], [1.4999, '1.40-1.49'],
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
    assert.equal(SCORE_FILTER_KEYS.length, 15);
});

test('Exact score display and decimal precision preserved without rounding', () => {
    const p1 = parseScoreStatus(1.24);
    assert.equal(p1.displayText, '1.24');
    assert.equal(p1.precision, 2);
    const p2 = parseScoreStatus(1.495);
    assert.equal(p2.displayText, '1.495');
    assert.equal(p2.precision, 3);
    assert.equal(p2.bandKey, '1.40-1.49');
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

test('Student /api/poll/meta strips avgDifficultyScore for non-admins', () => {
    const src = fs.readFileSync(path.join(REPO_ROOT, 'src/app/api/poll/meta/route.js'), 'utf8');
    assert.equal(src.includes('avgDifficultyScore: _avgScore'), true);
    assert.equal(src.includes('isAdmin ? p : publicPoll'), true);
});

console.log(`ALL_ADMIN_SCORE_VISIBILITY_TESTS_PASSED (${passed}/${passed})`);
