import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    CANONICAL_DIFFICULTY_LABELS,
    EXPLORER_DIFFICULTY_GROUPS,
    normalizeCanonicalDifficulty,
    validateDifficultyForPersistence,
    normalizeDifficultyForDisplay,
    getFiveLevelDifficultyKey,
    getDifficultyBadgeMeta,
    sortQuestionsByDifficulty,
} from '../src/lib/difficulty.js';
import {
    formatQuestionToCentralized,
    formatQuestionToLegacy,
    normalizeQuestion,
} from '../src/lib/questionFormatter.js';

const REPO_ROOT = process.cwd();
let passed = 0;
function test(name, fn) {
    fn();
    passed++;
    console.log(`PASS: ${name}`);
}

test('All 5 canonical labels accepted by persistence validator', () => {
    for (const lbl of CANONICAL_DIFFICULTY_LABELS) {
        const res = validateDifficultyForPersistence(lbl, { required: true });
        assert.equal(res.ok, true);
        assert.equal(res.value, lbl);
        assert.equal(res.error, null);
    }
});

test('Legacy & underscore compatibility keys normalize cleanly at boundary', () => {
    const cases = [
        ['Medium', 'Moderate'],
        ['medium', 'Moderate'],
        ['Hard', 'Difficult'],
        ['hard', 'Difficult'],
        ['Very Hard', 'Very Difficult'],
        ['VERY_DIFFICULT', 'Very Difficult'],
        ['Extremely Hard', 'Extremely Difficult'],
        ['EXTREMELY_DIFFICULT', 'Extremely Difficult'],
    ];
    for (const [inp, exp] of cases) {
        const res = validateDifficultyForPersistence(inp, { required: true });
        assert.equal(res.ok, true);
        assert.equal(res.value, exp);
    }
});

test('Missing/null/empty never silently become Moderate in persistence', () => {
    for (const inp of [null, undefined, '', '   ']) {
        const opt = validateDifficultyForPersistence(inp, { required: false });
        assert.equal(opt.ok, true);
        assert.equal(opt.value, null);
        const req = validateDifficultyForPersistence(inp, { required: true });
        assert.equal(req.ok, false);
        assert.equal(req.value, null);
        assert.ok(req.error.length > 0);
    }
});

test('Invalid values are rejected explicitly (never converted to Moderate)', () => {
    for (const bad of ['SuperEasy', 'Extreme', 'Level9', 99, {}, []]) {
        const r1 = validateDifficultyForPersistence(bad, { required: false });
        assert.equal(r1.ok, false);
        assert.equal(r1.value, null);
        const r2 = validateDifficultyForPersistence(bad, { required: true });
        assert.equal(r2.ok, false);
        assert.equal(r2.value, null);
    }
});

test('UI display fallback stays strictly separate from stored values', () => {
    assert.equal(normalizeDifficultyForDisplay(null), 'Unspecified');
    assert.equal(normalizeDifficultyForDisplay('Bogus', 'Moderate'), 'Moderate');
    assert.equal(normalizeDifficultyForDisplay('Very Difficult'), 'Very Difficult');
    assert.equal(normalizeCanonicalDifficulty(null), null);
    assert.equal(normalizeCanonicalDifficulty('Bogus'), null);
});

test('Formatters never mutate missing/invalid into Moderate or mutate input', () => {
    const rawMissing = Object.freeze({ question: 'Q?', options: ['a', 'b', 'c', 'd'], correctOption: 'a' });
    const rawInvalid = Object.freeze({ question: 'Q?', options: ['a', 'b', 'c', 'd'], correctOption: 'a', difficulty: 'InvalidX' });
    assert.equal(formatQuestionToCentralized(rawMissing).difficulty, null);
    assert.equal(formatQuestionToCentralized(rawInvalid).difficulty, null);
    assert.equal(formatQuestionToLegacy(rawMissing).difficulty, null);
    assert.equal(formatQuestionToLegacy(rawInvalid).difficulty, null);
    assert.equal(normalizeQuestion(rawMissing).difficulty, null);
    assert.equal(normalizeQuestion(rawInvalid).difficulty, null);
});

test('API route /api/tests emits canonical Moderate (no uppercase MODERATE)', () => {
    const src = fs.readFileSync(path.join(REPO_ROOT, 'src/app/api/tests/route.js'), 'utf8');
    assert.equal(src.includes("'MODERATE'"), false);
    assert.equal(src.includes("difficulty: 'Moderate'"), true);
    assert.equal(src.includes('normalizeCanonicalDifficulty'), true);
});

test('AI prompt uses canonical 5-level terminology (no Hard difficulty)', () => {
    const src = fs.readFileSync(path.join(REPO_ROOT, 'src/app/api/admin/ai-questions/route.js'), 'utf8');
    assert.equal(src.includes('Hard difficulty (JEE/NEET advanced level)'), false);
    for (const lbl of CANONICAL_DIFFICULTY_LABELS) {
        assert.equal(src.includes(`"${lbl}"`), true, `Missing "${lbl}" definition in AI prompt`);
    }
});

test('Persistence API routes validate difficulty and avoid Moderate fallback', () => {
    const qApi = fs.readFileSync(path.join(REPO_ROOT, 'src/app/api/questions/route.js'), 'utf8');
    assert.equal(qApi.includes('validateDifficultyForPersistence'), true);
    const rApi = fs.readFileSync(path.join(REPO_ROOT, 'src/app/api/reports/route.js'), 'utf8');
    assert.equal(rApi.includes("fallback: 'Moderate'"), false);
    assert.equal(rApi.includes('fallback: null'), true);
    const auditEng = fs.readFileSync(path.join(REPO_ROOT, 'src/lib/testAuditEngine.js'), 'utf8');
    assert.equal(auditEng.includes("fallback: 'Moderate'"), false);
});

test('Five-level explorer grouping is mutually exclusive and lossless', () => {
    assert.deepEqual(
        EXPLORER_DIFFICULTY_GROUPS.map((g) => g.key),
        ['EASY', 'MODERATE', 'DIFFICULT', 'VERY_DIFFICULT', 'EXTREMELY_DIFFICULT']
    );
    const pool = [
        { id: 1, difficulty: 'Easy' },
        { id: 2, difficulty: 'Moderate' },
        { id: 3, difficulty: 'Medium' },
        { id: 4, difficulty: 'Difficult' },
        { id: 5, difficulty: 'hard' },
        { id: 6, difficulty: 'Very Difficult' },
        { id: 7, difficulty: 'Extremely Difficult' },
        { id: 8, difficulty: null },
        { id: 9, difficulty: 'UnknownTag' },
    ];
    const buckets = {};
    for (const q of pool) {
        const k = getFiveLevelDifficultyKey(q.difficulty);
        if (!buckets[k]) buckets[k] = [];
        buckets[k].push(q.id);
    }
    assert.deepEqual(buckets.EASY, [1]);
    assert.deepEqual(buckets.MODERATE, [2, 3]);
    assert.deepEqual(buckets.DIFFICULT, [4, 5]);
    assert.deepEqual(buckets.VERY_DIFFICULT, [6]);
    assert.deepEqual(buckets.EXTREMELY_DIFFICULT, [7]);
    assert.deepEqual(buckets.UNSPECIFIED, [8, 9]);
    const total = Object.values(buckets).reduce((a, b) => a + b.length, 0);
    assert.equal(total, pool.length);
    assert.equal(getDifficultyBadgeMeta('VERY_DIFFICULT').label, 'Very Difficult');
    assert.equal(getDifficultyBadgeMeta('EXTREMELY_DIFFICULT').label, 'Extremely Difficult');
});

test('Admin explorer, QuestionMappingModal, and TestMappingPanel support 5 levels', () => {
    const adminPage = fs.readFileSync(path.join(REPO_ROOT, 'src/app/admin/page.js'), 'utf8');
    assert.equal(adminPage.includes('EXPLORER_DIFFICULTY_GROUPS'), true);
    assert.equal(adminPage.includes('VERY_DIFFICULT'), true);
    assert.equal(adminPage.includes('EXTREMELY_DIFFICULT'), true);
    assert.equal(adminPage.includes('validateDifficultyForPersistence'), true);
    const explorerPage = fs.readFileSync(path.join(REPO_ROOT, 'src/app/admin/UnifiedQuestionExplorer.js'), 'utf8');
    assert.equal(explorerPage.includes("setDifficultyFilter('ALL')"), true);
    assert.equal(explorerPage.includes('CANONICAL_DIFFICULTY_LABELS'), true);

    const qModal = fs.readFileSync(path.join(REPO_ROOT, 'src/app/admin/QuestionMappingModal.js'), 'utf8');
    assert.equal(qModal.includes('getFiveLevelDifficultyKey'), true);
    assert.equal(qModal.includes('EXPLORER_DIFFICULTY_GROUPS'), true);

    const tPanel = fs.readFileSync(path.join(REPO_ROOT, 'src/app/admin/TestMappingPanel.js'), 'utf8');
    assert.equal(tPanel.includes('getFiveLevelDifficultyKey'), true);
    assert.equal(tPanel.includes('EXPLORER_DIFFICULTY_GROUPS'), true);
    assert.equal(tPanel.includes("form.difficulty || 'MODERATE'"), false);
});

test('Sorting asc, desc, diagram-first, and unspecified-last verified', () => {
    const sample = [
        { id: 'u', difficulty: null, hasDiagram: false },
        { id: 'e', difficulty: 'Easy', hasDiagram: false },
        { id: 'ed', difficulty: 'Extremely Difficult', hasDiagram: false },
        { id: 'vd', difficulty: 'Very Difficult', hasDiagram: true },
        { id: 'm', difficulty: 'Moderate', hasDiagram: false },
        { id: 'd', difficulty: 'Difficult', hasDiagram: false },
    ];
    assert.deepEqual(sortQuestionsByDifficulty(sample, { direction: 'asc' }).map((x) => x.id), ['e', 'm', 'd', 'vd', 'ed', 'u']);
    assert.deepEqual(sortQuestionsByDifficulty(sample, { direction: 'desc' }).map((x) => x.id), ['ed', 'vd', 'd', 'm', 'e', 'u']);
    assert.deepEqual(sortQuestionsByDifficulty(sample, { direction: 'desc', diagramFirst: true }).map((x) => x.id), ['vd', 'ed', 'd', 'm', 'e', 'u']);
});

console.log(`ALL_STAGE42_REMEDIATION_TESTS_PASSED (${passed}/${passed})`);
