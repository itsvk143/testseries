import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    CANONICAL_DIFFICULTY_LABELS,
    DIFFICULTY_LEVEL_BY_LABEL,
    DIFFICULTY_LABEL_BY_LEVEL,
    isValidCanonicalDifficulty,
    normalizeCanonicalDifficulty,
    getDifficultyRank,
    compareDifficulty,
    sortQuestionsByDifficulty,
} from '../src/lib/difficulty.js';
import {
    normalizeQuestion,
    formatQuestionToLegacy,
    formatQuestionToCentralized,
} from '../src/lib/questionFormatter.js';
import { DIFFICULTY_LABELS, sortSubtopicQuestionsForPolls } from '../src/lib/pollOrdering.mjs';

const REPO_ROOT = process.cwd();
let passed = 0;

function test(name, fn) {
    fn();
    passed++;
    console.log(`PASS: ${name}`);
}

test('Canonical 5 labels match exact specification', () => {
    assert.deepEqual(CANONICAL_DIFFICULTY_LABELS, [
        'Easy',
        'Moderate',
        'Difficult',
        'Very Difficult',
        'Extremely Difficult',
    ]);
    for (const lbl of CANONICAL_DIFFICULTY_LABELS) {
        assert.equal(isValidCanonicalDifficulty(lbl), true);
        assert.equal(normalizeCanonicalDifficulty(lbl), lbl);
        assert.equal(DIFFICULTY_LABEL_BY_LEVEL[DIFFICULTY_LEVEL_BY_LABEL[lbl]], lbl);
    }
});

test('Legacy normalization maps Medium/Hard/case variants cleanly', () => {
    assert.equal(normalizeCanonicalDifficulty('Medium'), 'Moderate');
    assert.equal(normalizeCanonicalDifficulty('medium'), 'Moderate');
    assert.equal(normalizeCanonicalDifficulty('  MEDIUM  '), 'Moderate');
    assert.equal(normalizeCanonicalDifficulty('Hard'), 'Difficult');
    assert.equal(normalizeCanonicalDifficulty('hard'), 'Difficult');
    assert.equal(normalizeCanonicalDifficulty('Very Hard'), 'Very Difficult');
    assert.equal(normalizeCanonicalDifficulty('very   difficult'), 'Very Difficult');
    assert.equal(normalizeCanonicalDifficulty('Extremely Hard'), 'Extremely Difficult');
    assert.equal(normalizeCanonicalDifficulty('easy'), 'Easy');
    assert.equal(normalizeCanonicalDifficulty('EASY'), 'Easy');
});

test('Very Difficult and Extremely Difficult are preserved (never collapsed)', () => {
    assert.equal(normalizeCanonicalDifficulty('Very Difficult'), 'Very Difficult');
    assert.equal(normalizeCanonicalDifficulty('Extremely Difficult'), 'Extremely Difficult');
    assert.equal(getDifficultyRank('Very Difficult'), 4);
    assert.equal(getDifficultyRank('Extremely Difficult'), 5);
});

test('Invalid and missing labels return explicit fallback (default null)', () => {
    assert.equal(normalizeCanonicalDifficulty(null), null);
    assert.equal(normalizeCanonicalDifficulty(undefined), null);
    assert.equal(normalizeCanonicalDifficulty(''), null);
    assert.equal(normalizeCanonicalDifficulty('   '), null);
    assert.equal(normalizeCanonicalDifficulty('InvalidLabel'), null);
    assert.equal(normalizeCanonicalDifficulty({}), null);
    assert.equal(normalizeCanonicalDifficulty([]), null);
    assert.equal(normalizeCanonicalDifficulty(99), null);
    assert.equal(normalizeCanonicalDifficulty('InvalidLabel', { fallback: 'Unknown' }), 'Unknown');
    assert.equal(getDifficultyRank('InvalidLabel'), 0);
    assert.equal(isValidCanonicalDifficulty('Medium'), false);
    assert.equal(isValidCanonicalDifficulty('Hard'), false);
});

test('Numeric scores 1..5 map to exact canonical labels', () => {
    assert.equal(normalizeCanonicalDifficulty(1), 'Easy');
    assert.equal(normalizeCanonicalDifficulty(2), 'Moderate');
    assert.equal(normalizeCanonicalDifficulty(3), 'Difficult');
    assert.equal(normalizeCanonicalDifficulty(4), 'Very Difficult');
    assert.equal(normalizeCanonicalDifficulty(5), 'Extremely Difficult');
});

test('formatQuestionToCentralized preserves all 5 canonical labels and normalizes legacy', () => {
    const base = { question: 'Test Q', options: ['a', 'b', 'c', 'd'], correctOption: 'a' };
    for (const lbl of CANONICAL_DIFFICULTY_LABELS) {
        const res = formatQuestionToCentralized({ ...base, difficulty: lbl });
        assert.equal(res.difficulty, lbl, `Expected ${lbl}, got ${res.difficulty}`);
    }
    assert.equal(formatQuestionToCentralized({ ...base, difficulty: 'Medium' }).difficulty, 'Moderate');
    assert.equal(formatQuestionToCentralized({ ...base, difficulty: 'medium' }).difficulty, 'Moderate');
    assert.equal(formatQuestionToCentralized({ ...base, difficulty: 'Hard' }).difficulty, 'Difficult');
    assert.equal(formatQuestionToCentralized({ ...base, difficulty: 'hard' }).difficulty, 'Difficult');
    assert.equal(formatQuestionToCentralized({ ...base, difficulty: undefined }).difficulty, null);
});

test('normalizeQuestion and formatQuestionToLegacy emit canonical labels', () => {
    const base = { text: 'Sample', options: [{ id: 'a', text: '1' }, { id: 'b', text: '2' }], correctOption: 'a' };
    assert.equal(normalizeQuestion({ ...base, difficulty: 'Moderate' }).difficulty, 'Moderate');
    assert.equal(normalizeQuestion({ ...base, difficulty: 'Medium' }).difficulty, 'Moderate');
    assert.equal(normalizeQuestion({ ...base, difficulty: 'Hard' }).difficulty, 'Difficult');
    assert.equal(normalizeQuestion({ ...base, difficulty: 'Very Difficult' }).difficulty, 'Very Difficult');
    assert.equal(normalizeQuestion({ ...base, difficulty: 'Extremely Difficult' }).difficulty, 'Extremely Difficult');
    assert.equal(formatQuestionToLegacy({ ...base, difficulty: 'Medium' }).difficulty, 'Moderate');
    assert.equal(formatQuestionToLegacy({ ...base, difficulty: 'Hard' }).difficulty, 'Difficult');
    assert.equal(formatQuestionToLegacy({ ...base, difficulty: 'Extremely Difficult' }).difficulty, 'Extremely Difficult');
});

test('Sorting works ascending, descending, unknowns-last, and diagram-first', () => {
    const mixed = [
        { id: 'u', difficulty: 'Weird', hasDiagram: false },
        { id: 'e', difficulty: 'Easy', hasDiagram: false },
        { id: 'ed', difficulty: 'Extremely Difficult', hasDiagram: false },
        { id: 'm', difficulty: 'Medium', hasDiagram: false },
        { id: 'vd', difficulty: 'Very Difficult', hasDiagram: false },
        { id: 'd', difficulty: 'Hard', hasDiagram: false },
    ];
    const asc = sortQuestionsByDifficulty(mixed, { direction: 'asc' });
    assert.deepEqual(asc.map((x) => x.id), ['e', 'm', 'd', 'vd', 'ed', 'u']);
    const desc = sortQuestionsByDifficulty(mixed, { direction: 'desc' });
    assert.deepEqual(desc.map((x) => x.id), ['ed', 'vd', 'd', 'm', 'e', 'u']);

    const withDiag = [
        { id: 'ed-no', difficulty: 'Extremely Difficult', hasDiagram: false },
        { id: 'e-diag', difficulty: 'Easy', hasDiagram: true },
        { id: 'm-diag', difficulty: 'Moderate', hasDiagram: true },
    ];
    const diagDesc = sortQuestionsByDifficulty(withDiag, { direction: 'desc', diagramFirst: true });
    assert.deepEqual(diagDesc.map((x) => x.id), ['m-diag', 'e-diag', 'ed-no']);
    assert.equal(compareDifficulty('Easy', 'Moderate', 'asc') < 0, true);
    assert.equal(compareDifficulty('Very Difficult', 'Extremely Difficult', 'asc') < 0, true);
});

test('pollOrdering.mjs preserves all 5 canonical difficulty labels', () => {
    assert.deepEqual(DIFFICULTY_LABELS, {
        1: 'Easy',
        2: 'Moderate',
        3: 'Difficult',
        4: 'Very Difficult',
        5: 'Extremely Difficult',
    });
    const sorted = sortSubtopicQuestionsForPolls([
        { _id: '1', difficulty: 'Easy', question: 'What is the unit of force?' },
        { _id: '2', difficulty: 'Extremely Difficult', question: 'Solve.' },
    ]);
    assert.equal(sorted[0]._id, '2');
});

test('Admin page dropdowns & defaults use canonical 5-level labels', () => {
    const src = fs.readFileSync(path.join(REPO_ROOT, 'src/app/admin/page.js'), 'utf8');
    assert.equal(src.includes('<option value="Medium">'), false);
    assert.equal(src.includes('<option value="Hard">'), false);
    assert.equal(src.includes("difficulty: 'Medium'"), false);
    assert.equal(src.includes("|| 'Medium'"), false);
    for (const lbl of CANONICAL_DIFFICULTY_LABELS) {
        assert.equal(src.includes(`<option value="${lbl}">`), true, `Missing option ${lbl} in admin/page.js`);
    }
});

test('Active API/component files contain no legacy Medium defaults', () => {
    const files = [
        'src/lib/questionFormatter.js',
        'src/app/admin/TestManager.js',
        'src/app/api/reports/route.js',
        'src/components/QuestionReportModal.js',
        'src/components/AdminReportedQuestions.js',
        'src/lib/testAuditEngine.js',
    ];
    for (const f of files) {
        const content = fs.readFileSync(path.join(REPO_ROOT, f), 'utf8');
        assert.equal(content.includes("|| 'Medium'"), false, `Legacy default still in ${f}`);
        assert.equal(content.includes("['Easy', 'Medium', 'Difficult']"), false, `Legacy array still in ${f}`);
    }
});

test('Active static data files use canonical labels', () => {
    const customTests = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'src/data/tests/custom_tests.json'), 'utf8'));
    for (const [id, entry] of Object.entries(customTests)) {
        if (entry.difficulty) {
            assert.equal(isValidCanonicalDifficulty(entry.difficulty), true, `Non-canonical difficulty in custom_tests.json (${id}): ${entry.difficulty}`);
        }
    }
    const utilsSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/data/utils.js'), 'utf8');
    assert.equal(utilsSrc.includes("'Medium'"), false);
    assert.equal(utilsSrc.includes("'Hard'"), false);
});

console.log(`ALL_DIFFICULTY_STANDARDIZATION_TESTS_PASSED (${passed}/${passed})`);
