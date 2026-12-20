import assert from 'node:assert/strict';
import {
    ENGINE_VERSION,
    WEIGHTS,
    LEVEL_LABELS,
    SUPPORTED_SUBJECT_PROFILES,
    computeWeightedScore,
    scoreToLevel,
    resolveSubjectProfile,
    assessQuestionQuality,
    classifyQuestion,
} from './difficulty_classification_engine.mjs';

const tests = [];
function t(name, fn) {
    try { fn(); tests.push({ name, status: 'PASS' }); }
    catch (err) { tests.push({ name, status: 'FAIL', error: err.message }); }
}

t('Weights sum strictly to 1.00', () => {
    const sum = WEIGHTS.C + WEIGHTS.R + WEIGHTS.A + WEIGHTS.M + WEIGHTS.I + WEIGHTS.P;
    assert.ok(Math.abs(sum - 1.0) < 1e-12, `sum=${sum}`);
});

t('All 9 subject profiles defined', () => {
    assert.equal(SUPPORTED_SUBJECT_PROFILES.length, 9);
    for (const p of ['Physics', 'Physical Chemistry', 'Organic Chemistry', 'Inorganic Chemistry', 'Botany', 'Zoology', 'Mathematics', 'Logical Reasoning', 'English Proficiency']) {
        assert.ok(SUPPORTED_SUBJECT_PROFILES.includes(p));
    }
});

t('Full-precision calculation & exact boundaries', () => {
    assert.equal(scoreToLevel(1.0), 1);
    assert.equal(scoreToLevel(1.7999999), 1);
    assert.equal(scoreToLevel(1.8), 2);
    assert.equal(scoreToLevel(2.5999999), 2);
    assert.equal(scoreToLevel(2.6), 3);
    assert.equal(scoreToLevel(3.3999999), 3);
    assert.equal(scoreToLevel(3.4), 4);
    assert.equal(scoreToLevel(4.1999999), 4);
    assert.equal(scoreToLevel(4.2), 5);
    assert.equal(scoreToLevel(5.0), 5);
    const d = computeWeightedScore({ C: 2.33, R: 1.77, A: 2.11, M: 1.55, I: 1.99, P: 1.23 });
    assert.equal(d, 0.25 * 2.33 + 0.25 * 1.77 + 0.20 * 2.11 + 0.15 * 1.55 + 0.10 * 1.99 + 0.05 * 1.23);
});

t('Chemistry branches resolve correctly', () => {
    assert.equal(resolveSubjectProfile({ subject: 'Chemistry', chapter: 'Chemical Kinetics' }), 'Physical Chemistry');
    assert.equal(resolveSubjectProfile({ subject: 'Chemistry', chapter: 'Aldehydes, Ketones and Carboxylic Acids' }), 'Organic Chemistry');
    assert.equal(resolveSubjectProfile({ subject: 'Chemistry', chapter: 'Coordination Compounds' }), 'Inorganic Chemistry');
});

t('Special rule: long routine calculation does NOT become Difficult', () => {
    const res = classifyQuestion({
        _id: 'r1', subject: 'Physics', chapter: 'Kinematics',
        question: 'A car travels with uniform speed v = 10 m/s for time t = 5 s, then 20 m/s for 6 s, then 15 m/s for 4 s, then 25 m/s for 3 s, then 30 m/s for 2 s. Find total distance.',
        options: ['300 m', '350 m', '365 m', '400 m'], correctOption: 'C',
        explanation: 'Directly substituting formula d = vt: d1 = 50, d2 = 120, d3 = 60, d4 = 75, d5 = 60. Total = 50+120+60+75+60 = 365 m.',
    });
    assert.ok(res.proposedLevel <= 2, `Expected <=2 for routine substitution, got ${res.proposedLevel}`);
});

t('Special rule: exam name JEE Advanced alone does NOT inflate Easy question', () => {
    const base = {
        _id: 'r2', subject: 'Chemistry', chapter: 'Some Basic Concepts in Chemistry',
        question: 'What is the SI unit of amount of substance?',
        options: ['Mole', 'Gram', 'Kilogram', 'Litre'], correctOption: 'A',
        explanation: 'The SI unit of amount of substance is mole.',
    };
    const rNeet = classifyQuestion({ ...base, targetExams: ['NEET'] });
    const rAdv = classifyQuestion({ ...base, targetExams: ['JEE_ADVANCED'] });
    assert.equal(rNeet.proposedLevel, 1);
    assert.equal(rAdv.proposedLevel, 1);
});

t('Special rule: short high-concept question scores higher than direct recall', () => {
    const recall = classifyQuestion({
        _id: 's1', subject: 'Physics', chapter: 'Units',
        question: 'What is the SI unit of torque?',
        options: ['N m', 'N', 'J/s', 'W'], correctOption: 'A', explanation: 'Torque has unit N m.',
    });
    const deep = classifyQuestion({
        _id: 's2', subject: 'Physics', chapter: 'Rotational Motion',
        question: 'Find the instantaneous centre of rotation of a coupled rolling cylinder in a non-inertial pseudo force frame using symmetry and conservation of angular momentum.',
        options: ['A', 'B', 'C', 'D'], correctOption: 'A',
        explanation: 'Using a non-inertial frame with pseudo force, simultaneous torque balance and conservation of angular momentum give the non-obvious instantaneous centre via symmetry and boundary condition.',
    });
    assert.ok(deep.proposedLevel === null || deep.proposedLevel > recall.proposedLevel);
    assert.ok(deep.evaluators.C.score > recall.evaluators.C.score + 1.0);
});

t('Special rule: AR format alone does NOT auto-inflate empty recall', () => {
    const res = classifyQuestion({
        _id: 'ar1', subject: 'Botany', chapter: 'Cell',
        question: 'Assertion (A): Water is liquid. Reason (R): Water has H2O formula.',
        options: ['A', 'B', 'C', 'D'], correctOption: 'A', explanation: 'Simple factual statement.',
    });
    assert.equal(res.proposedLevel, 1);
});

t('Special rule: defective/ambiguous questions are held, never inflated', () => {
    const bad = classifyQuestion({
        _id: 'q1', subject: 'Mathematics', chapter: 'Calculus',
        question: 'Find ???? [object Object]', options: ['1', '2'], correctOption: '1', explanation: 'Broken.',
    });
    assert.equal(bad.qualityStatus, 'INVALID_QUESTION');
    assert.equal(bad.proposedDifficulty, null);
    assert.equal(bad.manualReviewRequired, true);

    const amb = classifyQuestion({
        _id: 'q2', subject: 'Chemistry', chapter: 'Equilibrium',
        question: 'Which option is correct for Kp?', options: ['A', 'B', 'C', 'D'], correctOption: 'A',
        explanation: 'Note: this question is ambiguous and both options A and B may apply.',
    });
    assert.equal(amb.qualityStatus, 'AMBIGUOUS');
    assert.equal(amb.proposedDifficulty, null);
});

t('Special rule: Bio/Inorganic recall does NOT get Physics calculation penalty', () => {
    const res = classifyQuestion({
        _id: 'bio1', subject: 'Botany', chapter: 'Biological Classification',
        question: 'Identify the fungus used in bread making.',
        options: ['Yeast', 'Penicillium', 'Aspergillus', 'Mucor'], correctOption: 'A',
        explanation: 'Saccharomyces cerevisiae (yeast) is used in bread making.',
    });
    assert.equal(res.dimensions.calculationAnalyticalBurden, 1);
    assert.equal(res.proposedDifficulty, LEVEL_LABELS[1]);
});

t('Output contains ALL 19 required fields', () => {
    const res = classifyQuestion({
        _id: 'f1', subject: 'Mathematics', chapter: 'Integration',
        question: 'Evaluate \\int_0^\\pi \\frac{x \\sin x}{1+\\cos^2 x} dx.',
        options: ['pi^2/4', 'pi^2/2', 'pi/4', 'pi'], correctOption: 'A',
        explanation: 'Using King\'s property, substitute x -> pi - x and combine.',
        targetExams: ['JEE_MAIN'],
    });
    for (const k of ['questionId', 'subject', 'chapter', 'subtopic', 'examTags', 'existingDifficulty', 'dimensions', 'weightedFinalScore', 'proposedDifficulty', 'explanation', 'mainReason', 'confidence', 'disagreementStatus', 'qualityStatus', 'evaluators']) {
        assert.ok(Object.prototype.hasOwnProperty.call(res, k), `Missing field: ${k}`);
    }
    for (const dk of ['conceptualDepth', 'reasoningComplexity', 'applicationNovelty', 'calculationAnalyticalBurden', 'conceptIntegration', 'precisionInterpretation']) {
        assert.ok(Object.prototype.hasOwnProperty.call(res.dimensions, dk), `Missing dim: ${dk}`);
    }
});

const passed = tests.filter((x) => x.status === 'PASS').length;
const failed = tests.filter((x) => x.status === 'FAIL').length;
console.log(JSON.stringify({ engineVersion: ENGINE_VERSION, total: tests.length, passed, failed, tests }, null, 2));
if (failed > 0) process.exit(1);
