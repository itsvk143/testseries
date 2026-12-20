import dotenv from 'dotenv';
dotenv.config({ path: '/Users/laxmikumari/Desktop/web/testseries/.env.local' });

import fs from 'node:fs';
import path from 'node:path';
import { MongoClient } from 'mongodb';

export const DIFFICULTY_LEVELS = {
    5: 'Extremely Difficult',
    4: 'Very Difficult',
    3: 'Difficult',
    2: 'Moderate',
    1: 'Easy',
};

const CORE_SUBJECTS = new Set(['Physics', 'Chemistry', 'Botany', 'Zoology', 'Mathematics']);

function parseExistingDifficulty(q) {
    const raw = q.difficulty ?? q.level;
    if (raw === undefined || raw === null || String(raw).trim() === '') {
        return { status: 'MISSING_TAG', score: null, label: null };
    }
    const s = String(raw).trim().toLowerCase();
    if (/^extremely\s*difficult$/.test(s)) return { status: 'VALID', score: 5, label: DIFFICULTY_LEVELS[5] };
    if (/^very\s*(difficult|hard)$/.test(s)) return { status: 'VALID', score: 4, label: DIFFICULTY_LEVELS[4] };
    if (/^(difficult|hard)$/.test(s)) return { status: 'VALID', score: 3, label: DIFFICULTY_LEVELS[3] };
    if (/^(moderate|medium)$/.test(s)) return { status: 'VALID', score: 2, label: DIFFICULTY_LEVELS[2] };
    if (/^easy$/.test(s)) return { status: 'VALID', score: 1, label: DIFFICULTY_LEVELS[1] };
    return { status: 'INVALID_TAG', score: null, label: String(raw).trim() };
}

/**
 * Independent content-based difficulty evaluator (does NOT blindly trust stored difficulty tags).
 */
export function evaluateQuestionDifficulty(q) {
    const text = String(q.question || q.text || '').trim();
    const exp = String(q.explanation || '').trim();
    const subject = String(q.subject || '').trim();
    const qType = String(q.questionType || q.type || '').toLowerCase();
    const lower = text.toLowerCase();
    const expLower = exp.toLowerCase();

    if (text.length < 10) {
        return { needsManualReview: true, score: null, label: null, reason: 'Question text missing or too short (<10 chars)' };
    }

    const isNumerical = /numerical|integer|numeric/.test(qType);
    if (!isNumerical && (!Array.isArray(q.options) || q.options.length < 2)) {
        return { needsManualReview: true, score: null, label: null, reason: 'Non-numerical question missing valid options' };
    }

    let points = 0;
    const reasons = [];

    // 1. Direct recall / definition indicators (keep low unless multi-concept)
    const isDirectRecall =
        /^(which of the following is|what is the|the unit of|the dimensional formula of|who discovered|the value of|which one of the following|the chemical formula of|the iupac name of|identify the)/i.test(text) &&
        text.length < 150 &&
        !/assertion|statement|match|calculate|find the|ratio|minimum|maximum|integrate|differentiate/i.test(lower);

    if (isDirectRecall) {
        points += 0;
        reasons.push('Direct recall / single-step identification');
    } else {
        points += 1;
    }

    // 2. Multi-step mathematical / LaTeX complexity
    const mathOps = (text.match(/\\(frac|int|sum|lim|sqrt|matrix|det|vec|partial|oint|rightleftharpoons|prod)/g) || []).length;
    const expMathOps = (exp.match(/\\(frac|int|sum|lim|sqrt|matrix|det|vec|partial|oint)/g) || []).length;
    if (mathOps >= 4 || expMathOps >= 6) {
        points += 2.5;
        reasons.push('Extensive multi-step mathematical/symbolic complexity');
    } else if (mathOps >= 2 || expMathOps >= 3) {
        points += 1.5;
        reasons.push('Multi-step mathematical calculation');
    } else if (mathOps >= 1 || /\d+(\.\d+)?\s*(m|kg|s|mol|k|v|a|ohm|hz|ev|j|pa|atm|cm|mm)\b/i.test(lower)) {
        points += 0.75;
        reasons.push('Quantitative / formula application');
    }

    // 3. Multi-statement / Assertion-Reason / Match-the-Following complexity
    if (/how many of the (following|above|underlisted) statements|consider the following statements|which of the (above|following) statements.*(correct|incorrect)/i.test(lower)) {
        points += 1.5;
        reasons.push('Multi-statement analytical evaluation');
    } else if (/assertion/.test(qType) || (/assertion/i.test(lower) && /reason/i.test(lower))) {
        points += 1.0;
        reasons.push('Assertion-Reasoning conceptual link');
    } else if (/match\s+(list|column)/i.test(lower)) {
        points += 0.75;
        reasons.push('Matrix/List matching');
    }

    // 4. Subject-specific depth signals
    if (subject === 'Physics') {
        if (/simultaneously|moment of inertia|rolling without slipping|bernoulli|carnot|maxwell|kirchhoff|wheatstone|lcr|interference|diffraction|photoelectric|de broglie|binding energy/i.test(lower)) {
            points += 1.0;
            reasons.push('Multi-principle Physics application');
        }
        if (/differential equation|integrate|locus|vector|cross product|dot product/i.test(expLower)) {
            points += 1.0;
            reasons.push('Calculus/vector derivation in solution');
        }
    } else if (subject === 'Chemistry') {
        if (/mechanism|rearrangement|stereoisomer|enantiomer|diastereomer|nernst|gibbs|equilibrium constant|degree of dissociation|buffer|solubility product|crystal field|molecular orbital/i.test(lower + ' ' + expLower)) {
            points += 1.0;
            reasons.push('Advanced Chemistry concept/mechanism');
        }
    } else if (subject === 'Mathematics') {
        if (/differential equation|definite integral|area bounded|locus|argand|complex number|eigen|determinant|bayes|binomial distribution|shortest distance|normal to the/i.test(lower)) {
            points += 1.25;
            reasons.push('Multi-step Mathematics reasoning');
        }
        if (exp.length > 450) {
            points += 0.75;
            reasons.push('Extended solution stages');
        }
    } else if (subject === 'Botany' || subject === 'Zoology') {
        if (/exception|incorrectly matched|sequence of|pathway|krebs|calvin|chemiosmotic|action potential|cardiac cycle|counter current|lac operon|transcription|translation|hardy-weinberg/i.test(lower)) {
            points += 1.0;
            reasons.push('Deep NCERT conceptual/process reasoning');
        }
    }

    // 5. Explanation length & multi-stage reasoning proxy
    if (exp.length > 650) {
        points += 1.0;
        reasons.push('Extensive multi-stage explanation');
    } else if (exp.length > 300) {
        points += 0.5;
    }

    // Map points to 1..5 scale
    let score = 1;
    if (points >= 5.25) score = 5;
    else if (points >= 3.75) score = 4;
    else if (points >= 2.25) score = 3;
    else if (points >= 1.0) score = 2;
    else score = 1;

    return {
        needsManualReview: false,
        score,
        label: DIFFICULTY_LEVELS[score],
        reason: reasons.slice(0, 3).join('; ') || 'Standard conceptual evaluation',
    };
}

async function main() {
    const client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    const db = client.db('testseries');

    const docs = await db.collection('questionBank').find(
        {},
        {
            projection: {
                _id: 1,
                subject: 1,
                chapter: 1,
                subtopic: 1,
                subTopic: 1,
                difficulty: 1,
                level: 1,
                difficultyScore: 1,
                difficultyLevel: 1,
                questionType: 1,
                type: 1,
                question: 1,
                text: 1,
                options: 1,
                explanation: 1,
                image: 1,
                img: 1,
                status: 1,
                exam: 1,
                targetExams: 1,
            },
        }
    ).toArray();

    const outDir = '/Users/laxmikumari/Desktop/web/testseries/reports/difficulty-tag-audit';
    fs.mkdirSync(outDir, { recursive: true });

    const beforeDist = { 'Extremely Difficult': 0, 'Very Difficult': 0, 'Difficult': 0, 'Moderate': 0, 'Easy': 0, 'Missing/Invalid': 0 };
    const afterDist = { 'Extremely Difficult': 0, 'Very Difficult': 0, 'Difficult': 0, 'Moderate': 0, 'Easy': 0, 'Manual Review': 0 };

    const stats = {
        totalQuestionBankRecords: docs.length,
        eligibleCoreAudited: 0,
        nonCoreSkipped: 0,
        inactiveSkipped: 0,
        correctTags: 0,
        incorrectTags: 0,
        missingTags: 0,
        invalidTags: 0,
        needsManualReview: 0,
    };

    const bySubject = {};
    const byChapter = {};
    const correctionManifest = [];
    const manualReviewList = [];
    const backup = [];

    for (const q of docs) {
        const subject = String(q.subject || '').trim();
        const isInactive = q.status && String(q.status).toLowerCase() !== 'active';

        if (!CORE_SUBJECTS.has(subject)) {
            stats.nonCoreSkipped += 1;
            continue;
        }
        if (isInactive) {
            stats.inactiveSkipped += 1;
            continue;
        }

        stats.eligibleCoreAudited += 1;
        const chapter = String(q.chapter || 'Unassigned').trim() || 'Unassigned';
        const subtopic = String(q.subtopic || q.subTopic || 'Unassigned').trim() || 'Unassigned';

        if (!bySubject[subject]) {
            bySubject[subject] = { total: 0, correct: 0, incorrect: 0, missing: 0, invalid: 0, manualReview: 0 };
        }
        const chKey = `${subject}::${chapter}`;
        if (!byChapter[chKey]) {
            byChapter[chKey] = { subject, chapter, total: 0, correct: 0, incorrect: 0, missing: 0, invalid: 0, manualReview: 0 };
        }

        bySubject[subject].total += 1;
        byChapter[chKey].total += 1;

        const existing = parseExistingDifficulty(q);
        if (existing.label && beforeDist[existing.label] !== undefined) {
            beforeDist[existing.label] += 1;
        } else {
            beforeDist['Missing/Invalid'] += 1;
        }

        backup.push({
            _id: q._id.toString(),
            difficulty: q.difficulty ?? null,
            level: q.level ?? null,
            difficultyScore: q.difficultyScore ?? null,
            difficultyLevel: q.difficultyLevel ?? null,
        });

        const evaluated = evaluateQuestionDifficulty(q);
        if (evaluated.needsManualReview) {
            stats.needsManualReview += 1;
            bySubject[subject].manualReview += 1;
            byChapter[chKey].manualReview += 1;
            afterDist['Manual Review'] += 1;
            manualReviewList.push({
                questionId: q._id.toString(),
                subject,
                chapter,
                subtopic,
                existingDifficulty: existing.label,
                reason: evaluated.reason,
            });
            continue;
        }

        afterDist[evaluated.label] += 1;

        if (existing.status === 'MISSING_TAG') {
            stats.missingTags += 1;
            bySubject[subject].missing += 1;
            byChapter[chKey].missing += 1;
            correctionManifest.push({
                questionId: q._id.toString(),
                subject,
                chapter,
                subtopic,
                oldDifficulty: { score: null, label: null },
                newDifficulty: { score: evaluated.score, label: evaluated.label },
                auditStatus: 'MISSING_TAG',
                reason: evaluated.reason,
            });
        } else if (existing.status === 'INVALID_TAG') {
            stats.invalidTags += 1;
            bySubject[subject].invalid += 1;
            byChapter[chKey].invalid += 1;
            correctionManifest.push({
                questionId: q._id.toString(),
                subject,
                chapter,
                subtopic,
                oldDifficulty: { score: null, label: existing.label },
                newDifficulty: { score: evaluated.score, label: evaluated.label },
                auditStatus: 'INVALID_TAG',
                reason: evaluated.reason,
            });
        } else if (existing.score === evaluated.score) {
            stats.correctTags += 1;
            bySubject[subject].correct += 1;
            byChapter[chKey].correct += 1;
        } else {
            stats.incorrectTags += 1;
            bySubject[subject].incorrect += 1;
            byChapter[chKey].incorrect += 1;
            correctionManifest.push({
                questionId: q._id.toString(),
                subject,
                chapter,
                subtopic,
                oldDifficulty: { score: existing.score, label: existing.label },
                newDifficulty: { score: evaluated.score, label: evaluated.label },
                auditStatus: 'INCORRECT_TAG',
                reason: evaluated.reason,
            });
        }
    }

    const summary = {
        generatedAt: new Date().toISOString(),
        stats,
        beforeDistribution: beforeDist,
        afterDistribution: afterDist,
        bySubject,
        totalProposedCorrections: correctionManifest.length,
    };

    fs.writeFileSync(path.join(outDir, 'overall-audit-summary.json'), JSON.stringify(summary, null, 2));
    fs.writeFileSync(path.join(outDir, 'chapter-wise-report.json'), JSON.stringify(Object.values(byChapter), null, 2));
    fs.writeFileSync(path.join(outDir, 'correction-manifest.json'), JSON.stringify(correctionManifest));
    fs.writeFileSync(path.join(outDir, 'manual-review-flagged.json'), JSON.stringify(manualReviewList, null, 2));
    fs.writeFileSync(path.join(outDir, 'pre_difficulty_audit_backup_20261217.json'), JSON.stringify(backup));

    console.log('DIFFICULTY_TAG_AUDIT_COMPLETE:', JSON.stringify(summary, null, 2));
    await client.close();
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
