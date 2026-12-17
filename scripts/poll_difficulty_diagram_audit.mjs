import dotenv from 'dotenv';
dotenv.config({ path: '/Users/laxmikumari/Desktop/web/testseries/.env.local' });

import fs from 'node:fs';
import path from 'node:path';
import { MongoClient } from 'mongodb';

const SUBJECTS = ['Physics', 'Chemistry', 'Botany', 'Zoology', 'Mathematics'];
const POLL_SIZE = 20;

const DIFFICULTY_LABELS = {
    5: 'Extremely Difficult',
    4: 'Very Difficult',
    3: 'Difficult',
    2: 'Moderate',
    1: 'Easy',
};

function hasMeaningfulImage(q) {
    const img = String(q.image || q.img || '').trim();
    if (img && img !== 'null' && img !== 'undefined') return true;
    const text = String(q.question || q.text || '');
    if (/<svg[\s>]/i.test(text) || /<img[\s>]/i.test(text) || /!\[[^\]]*\]\([^)]+\)/.test(text)) {
        return true;
    }
    return false;
}

function classifyDiagram(q) {
    const text = `${q.question || q.text || ''} ${q.explanation || ''}`.toLowerCase();
    const hasImg = hasMeaningfulImage(q);
    const hasTable = /\|[^\n]+\|[^\n]+\n\|[\s:-]+\|/m.test(String(q.question || q.text || '')) || /<table[\s>]/i.test(text);

    if (hasImg) {
        if (/circuit|ray|lens|mirror|fbd|free[- ]body|pulley|block|magnetic|wave|apparatus|cell|anatomy|nephron|heart|brain|flower|stamen|embryo|t\.s\.|l\.s\./i.test(text)) {
            return { hasDiagram: true, diagramType: 'COMPLEX_DIAGRAM', diagramPriority: 4 };
        }
        if (/graph|plot|curve|slope|vs\b|v-t|p-v|x-t|a-t|spectra|distribution/i.test(text)) {
            return { hasDiagram: true, diagramType: 'GRAPH', diagramPriority: 3 };
        }
        if (/structure|isomer|iupac|bond|orbital|geometry|hybridi|compound|molecule/i.test(text)) {
            return { hasDiagram: true, diagramType: 'STRUCTURE', diagramPriority: 2 };
        }
        return { hasDiagram: true, diagramType: 'IMAGE', diagramPriority: 1 };
    }

    if (hasTable && /match|list\s*-?\s*i|column\s*-?\s*i/i.test(text)) {
        return { hasDiagram: false, diagramType: 'TABLE_MATCH', diagramPriority: 0 };
    }

    return { hasDiagram: false, diagramType: 'NONE', diagramPriority: 0 };
}

function classifyDifficulty(q) {
    const rawDiff = String(q.difficulty || q.level || '').trim().toLowerCase();
    const qType = String(q.questionType || q.type || '').trim().toLowerCase();
    const text = String(q.question || q.text || '');
    const exp = String(q.explanation || '');
    const lower = text.toLowerCase();
    const examStr = `${q.exam || ''} ${(q.targetExams || []).join(' ')}`.toLowerCase();

    // Base score from existing label
    let base = 2;
    if (/extremely/.test(rawDiff)) base = 5;
    else if (/very\s*difficult|very\s*hard/.test(rawDiff)) base = 4;
    else if (/difficult|hard/.test(rawDiff)) base = 3;
    else if (/easy/.test(rawDiff)) base = 1;
    else if (/medium|moderate/.test(rawDiff)) base = 2;

    // Independent reasoning & complexity signals
    let complexity = 0;
    if (/jee\s*advance/i.test(examStr)) complexity += 2;
    if (/numerical|integer|numeric/.test(qType)) complexity += 1;
    if (/assertion/.test(qType) || (/assertion/i.test(lower) && /reason/i.test(lower))) complexity += 1;
    if (/how many of the (following|above|underlisted) statements|consider the following statements|select the correct.*statements/i.test(lower)) complexity += 2;
    if (/match\s+(list|column)/i.test(lower)) complexity += 1;

    // Multi-step mathematical / conceptual depth
    const latexCount = (text.match(/\\(frac|int|sum|lim|sqrt|matrix|det|vec|partial|oint|rightleftharpoons)/g) || []).length;
    if (latexCount >= 3) complexity += 2;
    else if (latexCount >= 1) complexity += 1;

    if (text.length > 320 || exp.length > 450) complexity += 1;
    if (/simultaneously|respectively|ratio of|percentage change|minimum value|maximum value|locus|differential equation|thermodynamic|equilibrium constant|nernst|half-life/i.test(lower)) {
        complexity += 1;
    }

    let score = base;
    if (base >= 3) {
        if (complexity >= 5) score = 5;
        else if (complexity >= 3) score = 4;
        else score = 3;
    } else if (base === 2) {
        if (complexity >= 5) score = 4;
        else if (complexity >= 3) score = 3;
        else score = 2;
    } else {
        // Easy base: only promote if clearly multi-step complex
        if (complexity >= 5) score = 3;
        else if (complexity >= 3) score = 2;
        else score = 1;
    }

    score = Math.max(1, Math.min(5, score));
    return {
        difficultyScore: score,
        difficultyLevel: DIFFICULTY_LABELS[score],
        reasoningComplexity: Math.min(10, complexity),
    };
}

function compareQuestions(a, b) {
    if (b.difficultyScore !== a.difficultyScore) return b.difficultyScore - a.difficultyScore;
    if (b.diagramPriority !== a.diagramPriority) return b.diagramPriority - a.diagramPriority;
    if (b.reasoningComplexity !== a.reasoningComplexity) return b.reasoningComplexity - a.reasoningComplexity;
    return a._idStr.localeCompare(b._idStr);
}

function scorePoll(questions) {
    const n = questions.length || 1;
    let sum = 0;
    const counts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let diagramCount = 0;
    let complexDiagramCount = 0;
    let reasoningSum = 0;

    for (const q of questions) {
        sum += q.difficultyScore;
        counts[q.difficultyScore] = (counts[q.difficultyScore] || 0) + 1;
        if (q.hasDiagram) diagramCount += 1;
        if (q.diagramPriority >= 3) complexDiagramCount += 1;
        reasoningSum += q.reasoningComplexity;
    }

    const avgDifficultyScore = Number((sum / n).toFixed(4));
    const pctExt = (counts[5] / n) * 100;
    const pctVery = (counts[4] / n) * 100;
    const pctHardPlus = ((counts[5] + counts[4] + counts[3]) / n) * 100;
    const diagramPct = Number(((diagramCount / n) * 100).toFixed(2));

    return {
        avgDifficultyScore,
        counts,
        pctExt,
        pctVery,
        pctHardPlus,
        diagramCount,
        complexDiagramCount,
        diagramPct,
        avgReasoning: Number((reasoningSum / n).toFixed(4)),
    };
}

function comparePolls(pa, pb) {
    if (pb.metrics.avgDifficultyScore !== pa.metrics.avgDifficultyScore) {
        return pb.metrics.avgDifficultyScore - pa.metrics.avgDifficultyScore;
    }
    if (pb.metrics.pctExt !== pa.metrics.pctExt) return pb.metrics.pctExt - pa.metrics.pctExt;
    if (pb.metrics.pctVery !== pa.metrics.pctVery) return pb.metrics.pctVery - pa.metrics.pctVery;
    if (pb.metrics.pctHardPlus !== pa.metrics.pctHardPlus) return pb.metrics.pctHardPlus - pa.metrics.pctHardPlus;
    if (pb.metrics.complexDiagramCount !== pa.metrics.complexDiagramCount) {
        return pb.metrics.complexDiagramCount - pa.metrics.complexDiagramCount;
    }
    if (pb.metrics.avgReasoning !== pa.metrics.avgReasoning) {
        return pb.metrics.avgReasoning - pa.metrics.avgReasoning;
    }
    return pa.originalPollIndex - pb.originalPollIndex;
}

async function main() {
    const client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    const db = client.db('testseries');

    const docs = await db
        .collection('questionBank')
        .find(
            { subject: { $in: SUBJECTS }, chapter: { $exists: true, $nin: ['', null] } },
            {
                projection: {
                    _id: 1,
                    subject: 1,
                    chapter: 1,
                    subtopic: 1,
                    subTopic: 1,
                    type: 1,
                    questionType: 1,
                    difficulty: 1,
                    level: 1,
                    exam: 1,
                    targetExams: 1,
                    question: 1,
                    text: 1,
                    image: 1,
                    img: 1,
                    explanation: 1,
                },
            }
        )
        .sort({ _id: 1 })
        .toArray();

    const bySubject = {};
    const byDifficulty = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    const diagramsBySubject = {};
    const subtopicGroups = new Map();

    for (const q of docs) {
        const sub = q.subject;
        const ch = String(q.chapter || '').trim();
        const st = String(q.subtopic || q.subTopic || '').trim();
        if (!ch || !st) continue;

        const diff = classifyDifficulty(q);
        const diag = classifyDiagram(q);

        bySubject[sub] = (bySubject[sub] || 0) + 1;
        byDifficulty[diff.difficultyScore] += 1;
        if (diag.hasDiagram) {
            diagramsBySubject[sub] = (diagramsBySubject[sub] || 0) + 1;
        }

        const key = `${sub}||${ch}||${st}`;
        if (!subtopicGroups.has(key)) {
            subtopicGroups.set(key, { subject: sub, chapter: ch, subtopic: st, questions: [] });
        }
        subtopicGroups.get(key).questions.push({
            _id: q._id,
            _idStr: q._id.toString(),
            ...diff,
            ...diag,
        });
    }

    let totalPolls = 0;
    let pollsReordered = 0;
    let questionsReordered = 0;
    let unresolvedTies = 0;
    let diagramsInPoll1 = 0;
    let diagramsInPoll2 = 0;
    let diagramsInOtherPolls = 0;
    const updates = [];

    for (const group of subtopicGroups.values()) {
        const qs = group.questions;
        const numPolls = Math.floor(qs.length / POLL_SIZE);
        const sortedAll = [...qs].sort(compareQuestions);

        // Assign into polls in descending difficulty order (Poll 1 = hardest 20, Poll 2 = next 20, ...)
        const polls = [];
        for (let p = 0; p < numPolls; p++) {
            const slice = sortedAll.slice(p * POLL_SIZE, (p + 1) * POLL_SIZE);
            slice.sort(compareQuestions);
            polls.push({
                originalPollIndex: p + 1,
                questions: slice,
                metrics: scorePoll(slice),
            });
        }

        // Sort polls deterministically descending
        const sortedPolls = [...polls].sort(comparePolls);
        for (let i = 0; i < sortedPolls.length; i++) {
            totalPolls += 1;
            const poll = sortedPolls[i];
            if (poll.originalPollIndex !== i + 1) pollsReordered += 1;
            if (i + 1 < sortedPolls.length && poll.metrics.avgDifficultyScore === sortedPolls[i + 1].metrics.avgDifficultyScore) {
                unresolvedTies += 1;
            }
            for (let qIdx = 0; qIdx < poll.questions.length; qIdx++) {
                const q = poll.questions[qIdx];
                if (i === 0 && q.hasDiagram) diagramsInPoll1 += 1;
                else if (i === 1 && q.hasDiagram) diagramsInPoll2 += 1;
                else if (i >= 2 && q.hasDiagram) diagramsInOtherPolls += 1;

                const rank = i * POLL_SIZE + (qIdx + 1);
                updates.push({
                    _idStr: q._idStr,
                    difficultyScore: q.difficultyScore,
                    difficultyLevel: q.difficultyLevel,
                    hasDiagram: q.hasDiagram,
                    diagramType: q.diagramType,
                    diagramPriority: q.diagramPriority,
                    reasoningComplexity: q.reasoningComplexity,
                    pollSortRank: rank,
                });
            }
        }

        // Remainder questions (outside complete 20-question polls) keep trailing rank
        const remainder = sortedAll.slice(numPolls * POLL_SIZE);
        remainder.forEach((q, rIdx) => {
            updates.push({
                _idStr: q._idStr,
                difficultyScore: q.difficultyScore,
                difficultyLevel: q.difficultyLevel,
                hasDiagram: q.hasDiagram,
                diagramType: q.diagramType,
                diagramPriority: q.diagramPriority,
                reasoningComplexity: q.reasoningComplexity,
                pollSortRank: numPolls * POLL_SIZE + rIdx + 1,
            });
        });

        // Count question order changes vs original _id order
        for (let idx = 0; idx < qs.length; idx++) {
            if (qs[idx]._idStr !== sortedAll[idx]._idStr) {
                questionsReordered += 1;
            }
        }
    }

    const outDir = '/Users/laxmikumari/Desktop/web/testseries/reports/poll-difficulty-reordering';
    fs.mkdirSync(outDir, { recursive: true });

    const baselineReport = {
        generatedAt: new Date().toISOString(),
        totalQuestionsAudited: updates.length,
        bySubject,
        subtopicsAudited: subtopicGroups.size,
        totalPolls,
        byDifficulty,
        diagramsBySubject,
        totalDiagramQuestions: Object.values(diagramsBySubject).reduce((a, b) => a + b, 0),
        diagramsInPoll1,
        diagramsInPoll2,
        diagramsInOtherPolls,
        pollsReordered,
        questionsReordered,
        unresolvedTies,
    };

    fs.writeFileSync(path.join(outDir, 'baseline-audit.json'), JSON.stringify(baselineReport, null, 2));
    fs.writeFileSync(path.join(outDir, 'proposed-updates.json'), JSON.stringify(updates));

    console.log('AUDIT_COMPLETE:', JSON.stringify(baselineReport, null, 2));
    await client.close();
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
