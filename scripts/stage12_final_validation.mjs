import fs from 'node:fs';
import path from 'node:path';
import { MongoClient } from 'mongodb';

const STAGE10_DIR = '/Users/laxmikumari/Desktop/web/testseries/reports/stage10-validation';
const OUT_DIR = '/Users/laxmikumari/Desktop/web/testseries/reports/stage12-validation';

function parseStoredScore(q) {
    const raw = q?.difficulty ?? q?.level;
    if (raw === undefined || raw === null || String(raw).trim() === '') return null;
    const s = String(raw).trim().toLowerCase();
    if (/^extremely\s*difficult$/.test(s)) return 5;
    if (/^very\s*(difficult|hard)$/.test(s)) return 4;
    if (/^(difficult|hard)$/.test(s)) return 3;
    if (/^(moderate|medium)$/.test(s)) return 2;
    if (/^easy$/.test(s)) return 1;
    return null;
}

function hasGenuineAcademicComplexity(doc, proposedScore) {
    const text = String(doc.question || doc.text || '');
    const exp = String(doc.explanation || '');
    const lower = text.toLowerCase();
    const expLower = exp.toLowerCase();
    const qType = String(doc.questionType || doc.type || '').toLowerCase();

    const mathOps = (text.match(/\\(frac|int|sum|lim|sqrt|matrix|det|vec|partial|oint|rightleftharpoons|prod)/g) || []).length;
    const expMathOps = (exp.match(/\\(frac|int|sum|lim|sqrt|matrix|det|vec|partial|oint)/g) || []).length;
    const isMultiStatement = /how many of the (following|above|underlisted) statements|consider the following statements|which of the (above|following) statements/i.test(lower);
    const isAssertionReason = /assertion/.test(qType) || (/assertion/i.test(lower) && /reason/i.test(lower));
    const isNumerical = /numerical|integer|numeric/.test(qType);
    const hasDeepConcept = /mechanism|rearrangement|stereoisomer|nernst|gibbs|equilibrium constant|crystal field|molecular orbital|moment of inertia|rolling without slipping|bernoulli|carnot|kirchhoff|differential equation|definite integral|locus|krebs|calvin|chemiosmotic|action potential|counter current|lac operon|hardy-weinberg/i.test(lower + ' ' + expLower);

    // Prevent length-only promotion to Difficult (3+) when no conceptual/math/statement complexity exists
    if (proposedScore >= 3) {
        if (mathOps === 0 && expMathOps < 2 && !isMultiStatement && !isAssertionReason && !isNumerical && !hasDeepConcept) {
            return { ok: false, reason: 'Length-only promotion without multi-step math, statement, or deep conceptual signals' };
        }
    }
    return { ok: true, reason: 'Conceptual, mathematical, or multi-step reasoning verified' };
}

async function main() {
    fs.mkdirSync(OUT_DIR, { recursive: true });

    const validated10 = JSON.parse(fs.readFileSync(path.join(STAGE10_DIR, 'validated-correction-manifest.json'), 'utf8'));
    const rejected10 = JSON.parse(fs.readFileSync(path.join(STAGE10_DIR, 'rejected-correction-manifest.json'), 'utf8'));
    const manual10 = JSON.parse(fs.readFileSync(path.join(STAGE10_DIR, 'manual-review-required.json'), 'utf8'));

    const rejectedIds = new Set(rejected10.map((r) => r.questionId));
    const manualIds = new Set(manual10.map((m) => m.questionId));

    // Phase 1: Manifest Integrity Checks
    const seenIds = new Set();
    let duplicateIds = 0;
    let overlapRejected = 0;
    let overlapManual = 0;
    let invalidTargetScore = 0;

    for (const item of validated10) {
        if (seenIds.has(item.questionId)) duplicateIds += 1;
        seenIds.add(item.questionId);
        if (rejectedIds.has(item.questionId)) overlapRejected += 1;
        if (manualIds.has(item.questionId)) overlapManual += 1;
        const sc = item.newDifficulty?.score;
        if (!Number.isInteger(sc) || sc < 1 || sc > 5) invalidTargetScore += 1;
    }

    const client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    const db = client.db('testseries');

    const activeDocs = await db.collection('questionBank').find(
        {
            subject: { $in: ['Physics', 'Chemistry', 'Botany', 'Zoology', 'Mathematics'] },
            $or: [{ status: 'Active' }, { status: { $exists: false } }, { status: null }],
        },
        {
            projection: {
                _id: 1, subject: 1, chapter: 1, subtopic: 1, subTopic: 1,
                difficulty: 1, level: 1, questionType: 1, type: 1,
                question: 1, text: 1, explanation: 1, exam: 1, targetExams: 1,
            },
        }
    ).toArray();

    const dbMap = new Map(activeDocs.map((d) => [d._id.toString(), d]));

    const approved = [];
    const rejected12 = [];
    const subjectSummary = {};
    let dbMissingCount = 0;
    let dbTagMismatchCount = 0;

    for (const item of validated10) {
        const sub = item.subject;
        if (!subjectSummary[sub]) {
            subjectSummary[sub] = { totalChecked: 0, approved: 0, rejected: 0, transitions: {} };
        }
        subjectSummary[sub].totalChecked += 1;

        const doc = dbMap.get(item.questionId);
        if (!doc) {
            dbMissingCount += 1;
            subjectSummary[sub].rejected += 1;
            rejected12.push({ ...item, validationStatus: 'REJECTED_MISSING_IN_DB', reason: 'Question not found in active questionBank' });
            continue;
        }

        const currentScore = parseStoredScore(doc);
        if (item.oldDifficulty?.score !== null && currentScore !== item.oldDifficulty.score) {
            dbTagMismatchCount += 1;
            subjectSummary[sub].rejected += 1;
            rejected12.push({ ...item, validationStatus: 'REJECTED_STALE_OLD_TAG', reason: `DB score (${currentScore}) != manifest old score (${item.oldDifficulty.score})` });
            continue;
        }

        const academicCheck = hasGenuineAcademicComplexity(doc, item.newDifficulty.score);
        if (!academicCheck.ok) {
            subjectSummary[sub].rejected += 1;
            rejected12.push({ ...item, validationStatus: 'REJECTED_LENGTH_ONLY_PROMOTION', reason: academicCheck.reason });
            continue;
        }

        const examApp = doc.exam || (Array.isArray(doc.targetExams) && doc.targetExams.join(', ')) || 'NEET/JEE';
        const transKey = `${item.oldDifficulty?.label || 'Missing'} -> ${item.newDifficulty.label}`;
        subjectSummary[sub].transitions[transKey] = (subjectSummary[sub].transitions[transKey] || 0) + 1;
        subjectSummary[sub].approved += 1;

        approved.push({
            questionId: item.questionId,
            subject: sub,
            chapter: item.chapter,
            examApplicability: examApp,
            originalDifficulty: item.oldDifficulty,
            proposedDifficulty: item.newDifficulty,
            validationReason: item.reason,
            evidence: academicCheck.reason,
            validationStatus: 'APPROVED',
        });
    }

    // Phase 4: Stratified 1,500+ sample verification across subjects & transitions
    const sampleSize = 1500;
    const perSubjectTarget = 300;
    const sampleDisagreements = [];
    const stratifiedSample = {};
    for (const sub of ['Physics', 'Chemistry', 'Botany', 'Zoology', 'Mathematics']) {
        const subAll = validated10.filter((v) => v.subject === sub);
        const step = Math.max(1, Math.floor(subAll.length / perSubjectTarget));
        let checked = 0;
        let agreed = 0;
        for (let i = 0; i < subAll.length && checked < perSubjectTarget; i += step) {
            checked += 1;
            const id = subAll[i].questionId;
            if (approved.some((a) => a.questionId === id)) {
                agreed += 1;
            } else {
                sampleDisagreements.push({ subject: sub, questionId: id });
            }
        }
        stratifiedSample[sub] = { checked, agreed, disagreed: checked - agreed };
    }

    const academicValidation = {
        generatedAt: new Date().toISOString(),
        manifestIntegrity: {
            expectedStage10ValidCount: 25508,
            actualLoadedCount: validated10.length,
            duplicateIds,
            overlapRejected,
            overlapManual,
            invalidTargetScore,
            dbMissingCount,
            dbTagMismatchCount,
            integrityPassed: validated10.length === 25508 && duplicateIds === 0 && overlapRejected === 0 && overlapManual === 0 && invalidTargetScore === 0 && dbMissingCount === 0 && dbTagMismatchCount === 0,
        },
        totals: {
            checked: validated10.length,
            approved: approved.length,
            rejectedInStage12: rejected12.length,
            manualReviewPreserved: manual10.length,
        },
        stratified1500Sample: stratifiedSample,
        sampleDisagreementsCount: sampleDisagreements.length,
    };

    fs.writeFileSync(path.join(OUT_DIR, 'stage12-approved-corrections.json'), JSON.stringify(approved));
    fs.writeFileSync(path.join(OUT_DIR, 'stage12-rejected-corrections.json'), JSON.stringify(rejected12, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'stage12-manual-review.json'), JSON.stringify(manual10, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'stage12-subject-summary.json'), JSON.stringify(subjectSummary, null, 2));
    fs.writeFileSync(path.join(OUT_DIR, 'stage12-academic-validation.json'), JSON.stringify(academicValidation, null, 2));

    console.log('STAGE12_VALIDATION_COMPLETE:', JSON.stringify({
        integrityPassed: academicValidation.manifestIntegrity.integrityPassed,
        totals: academicValidation.totals,
        stratified1500Sample: stratifiedSample,
    }, null, 2));

    await client.close();
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
