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
        q?.difficultyAuditedAt &&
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
    const text = String(q?.question || q?.text || '').trim();
    const exp = String(q?.explanation || '').trim();
    const subject = String(q?.subject || '').trim();
    const lower = text.toLowerCase();
    const expLower = exp.toLowerCase();

    // Respect explicit 5-level audited tags if already present
    if (/^extremely\s*difficult$/.test(rawDiff)) {
        return { difficultyScore: 5, difficultyLevel: DIFFICULTY_LABELS[5], reasoningComplexity: 8 };
    }

    let points = 0;
    const isDirectRecall =
        /^(which of the following is|what is the|the unit of|the dimensional formula of|who discovered|the value of|which one of the following|the chemical formula of|the iupac name of|identify the)/i.test(text) &&
        text.length < 150 &&
        !/assertion|statement|match|calculate|find the|ratio|minimum|maximum|integrate|differentiate/i.test(lower);

    if (!isDirectRecall) points += 1;

    const mathOps = (text.match(/\\(frac|int|sum|lim|sqrt|matrix|det|vec|partial|oint|rightleftharpoons|prod)/g) || []).length;
    const expMathOps = (exp.match(/\\(frac|int|sum|lim|sqrt|matrix|det|vec|partial|oint)/g) || []).length;
    if (mathOps >= 4 || expMathOps >= 6) points += 2.5;
    else if (mathOps >= 2 || expMathOps >= 3) points += 1.5;
    else if (mathOps >= 1 || /\d+(\.\d+)?\s*(m|kg|s|mol|k|v|a|ohm|hz|ev|j|pa|atm|cm|mm)\b/i.test(lower)) points += 0.75;

    if (/how many of the (following|above|underlisted) statements|consider the following statements|which of the (above|following) statements.*(correct|incorrect)/i.test(lower)) {
        points += 1.5;
    } else if (/assertion/.test(qType) || (/assertion/i.test(lower) && /reason/i.test(lower))) {
        points += 1.0;
    } else if (/match\s+(list|column)/i.test(lower)) {
        points += 0.75;
    }

    if (subject === 'Physics') {
        if (/simultaneously|moment of inertia|rolling without slipping|bernoulli|carnot|maxwell|kirchhoff|wheatstone|lcr|interference|diffraction|photoelectric|de broglie|binding energy/i.test(lower)) points += 1.0;
        if (/differential equation|integrate|locus|vector|cross product|dot product/i.test(expLower)) points += 1.0;
    } else if (subject === 'Chemistry') {
        if (/mechanism|rearrangement|stereoisomer|enantiomer|diastereomer|nernst|gibbs|equilibrium constant|degree of dissociation|buffer|solubility product|crystal field|molecular orbital/i.test(lower + ' ' + expLower)) points += 1.0;
    } else if (subject === 'Mathematics') {
        if (/differential equation|definite integral|area bounded|locus|argand|complex number|eigen|determinant|bayes|binomial distribution|shortest distance|normal to the/i.test(lower)) points += 1.25;
        if (exp.length > 450) points += 0.75;
    } else if (subject === 'Botany' || subject === 'Zoology') {
        if (/exception|incorrectly matched|sequence of|pathway|krebs|calvin|chemiosmotic|action potential|cardiac cycle|counter current|lac operon|transcription|translation|hardy-weinberg/i.test(lower)) points += 1.0;
    }

    if (exp.length > 650) points += 1.0;
    else if (exp.length > 300) points += 0.5;

    let score = 1;
    if (points >= 5.25) score = 5;
    else if (points >= 3.75) score = 4;
    else if (points >= 2.25) score = 3;
    else if (points >= 1.0) score = 2;
    else score = 1;

    return {
        difficultyScore: score,
        difficultyLevel: DIFFICULTY_LABELS[score],
        reasoningComplexity: Math.min(10, Math.round(points * 1.5)),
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
    const aDiag = a.hasDiagram ? 1 : 0;
    const bDiag = b.hasDiagram ? 1 : 0;
    if (bDiag !== aDiag) return bDiag - aDiag;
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
