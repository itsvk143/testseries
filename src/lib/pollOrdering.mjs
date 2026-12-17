/**
 * Deterministic 5-level Difficulty & Diagram-Priority Ordering Engine for PollTest.
 * Used by pollCore.mjs, /api/poll/questions, and audit/migration scripts.
 */

export const POLL_SIZE = 20;

export const DIFFICULTY_LABELS = {
    5: 'Extremely Difficult',
    4: 'Very Difficult',
    3: 'Difficult',
    2: 'Moderate',
    1: 'Easy',
};

export function hasMeaningfulImage(q) {
    const img = String(q?.image || q?.img || '').trim();
    if (img && img !== 'null' && img !== 'undefined') return true;
    const text = String(q?.question || q?.text || '');
    return /<svg[\s>]/i.test(text) || /<img[\s>]/i.test(text) || /!\[[^\]]*\]\([^)]+\)/.test(text);
}

export function classifyDiagram(q) {
    if (typeof q?.hasDiagram === 'boolean' && typeof q?.diagramPriority === 'number') {
        return {
            hasDiagram: q.hasDiagram,
            diagramType: q.diagramType || (q.hasDiagram ? 'IMAGE' : 'NONE'),
            diagramPriority: q.diagramPriority,
        };
    }

    const text = `${q?.question || q?.text || ''} ${q?.explanation || ''}`.toLowerCase();
    const hasImg = hasMeaningfulImage(q);
    const hasTable =
        /\|[^\n]+\|[^\n]+\n\|[\s:-]+\|/m.test(String(q?.question || q?.text || '')) ||
        /<table[\s>]/i.test(text);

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

export function classifyDifficulty(q) {
    if (
        typeof q?.difficultyScore === 'number' &&
        q.difficultyScore >= 1 &&
        q.difficultyScore <= 5 &&
        typeof q?.reasoningComplexity === 'number'
    ) {
        return {
            difficultyScore: q.difficultyScore,
            difficultyLevel: q.difficultyLevel || DIFFICULTY_LABELS[q.difficultyScore],
            reasoningComplexity: q.reasoningComplexity,
        };
    }

    const rawDiff = String(q?.difficulty || q?.level || '').trim().toLowerCase();
    const qType = String(q?.questionType || q?.type || '').trim().toLowerCase();
    const text = String(q?.question || q?.text || '');
    const exp = String(q?.explanation || '');
    const lower = text.toLowerCase();
    const examStr = `${q?.exam || ''} ${(q?.targetExams || []).join(' ')}`.toLowerCase();

    let base = 2;
    if (/extremely/.test(rawDiff)) base = 5;
    else if (/very\s*difficult|very\s*hard/.test(rawDiff)) base = 4;
    else if (/difficult|hard/.test(rawDiff)) base = 3;
    else if (/easy/.test(rawDiff)) base = 1;
    else if (/medium|moderate/.test(rawDiff)) base = 2;

    let complexity = 0;
    if (/jee\s*advance/i.test(examStr)) complexity += 2;
    if (/numerical|integer|numeric/.test(qType)) complexity += 1;
    if (/assertion/.test(qType) || (/assertion/i.test(lower) && /reason/i.test(lower))) complexity += 1;
    if (/how many of the (following|above|underlisted) statements|consider the following statements|select the correct.*statements/i.test(lower)) complexity += 2;
    if (/match\s+(list|column)/i.test(lower)) complexity += 1;

    const latexCount = (text.match(/\\(frac|int|sum|lim|sqrt|matrix|det|vec|partial|oint|rightleftharpoons)/g) || []).length;
    if (latexCount >= 3) complexity += 2;
    else if (latexCount >= 1) complexity += 1;

    if (text.length > 320 || exp.length > 450) complexity += 1;
    if (/simultaneously|respectively|ratio of|percentage change|minimum value|maximum value|locus|differential equation|thermodynamic|equilibrium constant|nernst|half-life/i.test(lower)) {
        complexity += 1;
    }

    let score = base;
    if (base === 5) {
        score = 5;
    } else if (base === 4) {
        score = complexity >= 5 ? 5 : 4;
    } else if (base === 3) {
        if (complexity >= 5) score = 5;
        else if (complexity >= 3) score = 4;
        else score = 3;
    } else if (base === 2) {
        if (complexity >= 5) score = 4;
        else if (complexity >= 3) score = 3;
        else score = 2;
    } else {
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

export function enrichQuestionForOrdering(q) {
    const diff = classifyDifficulty(q);
    const diag = classifyDiagram(q);
    return {
        ...q,
        _idStr: q?._id?.toString?.() || String(q?.id || ''),
        ...diff,
        ...diag,
    };
}

export function compareQuestionsForPoll(a, b) {
    if (b.difficultyScore !== a.difficultyScore) return b.difficultyScore - a.difficultyScore;
    if (b.diagramPriority !== a.diagramPriority) return b.diagramPriority - a.diagramPriority;
    if (b.reasoningComplexity !== a.reasoningComplexity) return b.reasoningComplexity - a.reasoningComplexity;
    return String(a._idStr || '').localeCompare(String(b._idStr || ''));
}

export function sortSubtopicQuestionsForPolls(questions) {
    const enriched = (questions || []).map(enrichQuestionForOrdering);
    enriched.sort(compareQuestionsForPoll);
    return enriched;
}

export function getPollDifficultyLabel(avgScore) {
    if (avgScore >= 4.2) return 'Extremely Difficult';
    if (avgScore >= 3.4) return 'Very Difficult';
    if (avgScore >= 2.5) return 'Difficult';
    if (avgScore >= 1.7) return 'Moderate';
    return 'Easy';
}
