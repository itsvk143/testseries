/**
 * Pure ES module for Admin-Only Difficulty Score banding, validation,
 * mismatch detection, and numeric sorting.
 * ZERO database dependencies. ZERO writes. NEVER import into student-facing bundles.
 */

import {
    CANONICAL_DIFFICULTY_LABELS,
    normalizeCanonicalDifficulty,
    getDifficultyRank,
} from './difficulty.js';

export const SCORE_BANDS = Object.freeze([
    Object.freeze({ key: '1.00-1.24', label: '1.00–1.24', min: 1.0, max: 1.25, maxInclusive: false, group: 'EASY' }),
    Object.freeze({ key: '1.25-1.49', label: '1.25–1.49', min: 1.25, max: 1.5, maxInclusive: false, group: 'EASY' }),
    Object.freeze({ key: '1.50-1.59', label: '1.50–1.59', min: 1.5, max: 1.6, maxInclusive: false, group: 'EASY' }),
    Object.freeze({ key: '1.60-1.69', label: '1.60–1.69', min: 1.6, max: 1.7, maxInclusive: false, group: 'EASY' }),
    Object.freeze({ key: '1.70-1.79', label: '1.70–1.79', min: 1.7, max: 1.8, maxInclusive: false, group: 'EASY' }),
    Object.freeze({ key: '1.80-2.59', label: '1.80–2.59', min: 1.8, max: 2.6, maxInclusive: false, group: 'MODERATE' }),
    Object.freeze({ key: '2.60-3.39', label: '2.60–3.39', min: 2.6, max: 3.4, maxInclusive: false, group: 'DIFFICULT' }),
    Object.freeze({ key: '3.40-4.19', label: '3.40–4.19', min: 3.4, max: 4.2, maxInclusive: false, group: 'VERY_DIFFICULT' }),
    Object.freeze({ key: '4.20-5.00', label: '4.20–5.00', min: 4.2, max: 5.0, maxInclusive: true, group: 'EXTREMELY_DIFFICULT' }),
]);

export const SCORE_FILTER_KEYS = Object.freeze([
    'ALL',
    ...SCORE_BANDS.map((b) => b.key),
    'NOT_SCORED',
    'INVALID_SCORE',
]);

export const SCORE_SORT_OPTIONS = Object.freeze([
    Object.freeze({ key: 'score_asc', label: 'Difficulty Score: Low to High' }),
    Object.freeze({ key: 'score_desc', label: 'Difficulty Score: High to Low' }),
    Object.freeze({ key: 'difficulty_asc', label: 'Difficulty: Easy to Extremely Difficult' }),
    Object.freeze({ key: 'difficulty_desc', label: 'Difficulty: Extremely Difficult to Easy' }),
    Object.freeze({ key: 'question_id', label: 'Question ID' }),
    Object.freeze({ key: 'recently_added', label: 'Recently Added' }),
    Object.freeze({ key: 'unscored_first', label: 'Unscored First' }),
    Object.freeze({ key: 'unscored_last', label: 'Unscored Last' }),
    Object.freeze({ key: 'mismatches_first', label: 'Mismatches First' }),
]);

const BAND_BY_KEY = Object.freeze(Object.fromEntries(SCORE_BANDS.map((b) => [b.key, b])));

/**
 * Classifies a numeric score in [1.00, 5.00] into its exact canonical label
 * using unrounded IEEE-754 interval boundaries.
 */
export function expectedDifficultyFromScore(score) {
    if (typeof score !== 'number' || !Number.isFinite(score) || score < 1.0 || score > 5.0) {
        return null;
    }
    if (score >= 4.2) return 'Extremely Difficult';
    if (score >= 3.4) return 'Very Difficult';
    if (score >= 2.6) return 'Difficult';
    if (score >= 1.8) return 'Moderate';
    return 'Easy';
}

/**
 * Returns the exact decimal precision (number of fractional digits) of a stored number.
 */
export function getScorePrecision(num) {
    if (typeof num !== 'number' || !Number.isFinite(num)) return null;
    const str = String(num);
    if (str.includes('e') || str.includes('E')) {
        const expParts = str.toLowerCase().split('e');
        const mant = expParts[0].split('.')[1]?.length || 0;
        const exp = Number(expParts[1] || 0);
        return Math.max(0, mant - exp);
    }
    const dot = str.indexOf('.');
    return dot === -1 ? 0 : str.length - dot - 1;
}

/**
 * Parses a raw stored difficultyScore value WITHOUT rounding or coercing strings.
 */
export function parseScoreStatus(raw) {
    if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) {
        return {
            status: 'NOT_SCORED',
            numericValue: null,
            displayText: 'Not Scored',
            precision: null,
            bandKey: 'NOT_SCORED',
            expectedClassification: null,
        };
    }

    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 1.0 || raw > 5.0) {
        return {
            status: 'INVALID_SCORE',
            numericValue: null,
            displayText: 'Invalid Score',
            precision: null,
            bandKey: 'INVALID_SCORE',
            expectedClassification: null,
        };
    }

    const band = SCORE_BANDS.find((b) =>
        b.maxInclusive ? raw >= b.min && raw <= b.max : raw >= b.min && raw < b.max
    );

    return {
        status: 'SCORED',
        numericValue: raw,
        displayText: String(raw),
        precision: getScorePrecision(raw),
        bandKey: band ? band.key : 'INVALID_SCORE',
        expectedClassification: expectedDifficultyFromScore(raw),
    };
}

/**
 * Checks whether stored difficultyScore matches stored difficulty label without mutating either.
 */
export function evaluateScoreLabelMatch(rawScore, storedDifficulty) {
    const parsed = parseScoreStatus(rawScore);
    const normalizedStored = normalizeCanonicalDifficulty(storedDifficulty, { fallback: null });

    if (parsed.status === 'NOT_SCORED') {
        return {
            ...parsed,
            normalizedStoredDifficulty: normalizedStored,
            classificationMatch: 'UNSCORED',
            isMismatch: false,
        };
    }
    if (parsed.status === 'INVALID_SCORE') {
        return {
            ...parsed,
            normalizedStoredDifficulty: normalizedStored,
            classificationMatch: 'INVALID',
            isMismatch: false,
        };
    }
    if (!normalizedStored) {
        return {
            ...parsed,
            normalizedStoredDifficulty: null,
            classificationMatch: 'UNKNOWN_LABEL',
            isMismatch: true,
        };
    }

    const isMatch = parsed.expectedClassification === normalizedStored;
    return {
        ...parsed,
        normalizedStoredDifficulty: normalizedStored,
        classificationMatch: isMatch ? 'MATCH' : 'MISMATCH',
        isMismatch: !isMatch,
    };
}

/**
 * Validates custom decimal score range inputs. Never rounds.
 */
export function validateCustomScoreRange(minRaw, maxRaw) {
    const minEmpty = minRaw === undefined || minRaw === null || String(minRaw).trim() === '';
    const maxEmpty = maxRaw === undefined || maxRaw === null || String(maxRaw).trim() === '';
    if (minEmpty && maxEmpty) return { ok: true, active: false, min: null, max: null, error: null };

    const min = minEmpty ? 1.0 : Number(String(minRaw).trim());
    const max = maxEmpty ? 5.0 : Number(String(maxRaw).trim());

    if (!Number.isFinite(min) || !Number.isFinite(max)) {
        return { ok: false, active: false, min: null, max: null, error: 'Minimum and maximum scores must be valid decimal numbers.' };
    }
    if (min < 1.0 || min > 5.0) {
        return { ok: false, active: false, min: null, max: null, error: 'Minimum score must be between 1.00 and 5.00.' };
    }
    if (max < 1.0 || max > 5.0) {
        return { ok: false, active: false, min: null, max: null, error: 'Maximum score must be between 1.00 and 5.00.' };
    }
    if (min > max) {
        return { ok: false, active: false, min: null, max: null, error: 'Minimum score must not exceed maximum score.' };
    }
    return { ok: true, active: true, min, max, error: null };
}

const EDITABLE_SCORE_FORMAT_RE = /^\d+(?:\.\d{1,2})?$/;

/**
 * Strictly validates an admin-edited numerical difficulty score:
 * - Required, non-empty numeric value (no signs, whitespace, scientific notation, or coercion)
 * - Range: 1.00 to 5.00 inclusive
 * - Maximum precision: 2 decimal places
 * Reuses expectedDifficultyFromScore() — zero duplicate classification logic.
 */
export function validateEditableDifficultyScore(rawValue) {
    if (rawValue === undefined || rawValue === null) {
        return { ok: false, value: null, classification: null, bandKey: null, error: 'New difficulty score is required.' };
    }
    if (typeof rawValue !== 'string' && typeof rawValue !== 'number') {
        return { ok: false, value: null, classification: null, bandKey: null, error: 'Difficulty score must be a valid decimal number.' };
    }
    if (typeof rawValue === 'number' && !Number.isFinite(rawValue)) {
        return { ok: false, value: null, classification: null, bandKey: null, error: 'Difficulty score must be a finite number.' };
    }

    const str = String(rawValue).trim();
    if (str === '') {
        return { ok: false, value: null, classification: null, bandKey: null, error: 'New difficulty score is required.' };
    }
    if (!EDITABLE_SCORE_FORMAT_RE.test(str)) {
        return {
            ok: false,
            value: null,
            classification: null,
            bandKey: null,
            error: 'Enter a valid score between 1.00 and 5.00 with at most 2 decimal places.',
        };
    }

    const numeric = Number(str);
    if (!Number.isFinite(numeric) || numeric < 1.0 || numeric > 5.0) {
        return {
            ok: false,
            value: null,
            classification: null,
            bandKey: null,
            error: 'Difficulty score must be between 1.00 and 5.00.',
        };
    }

    const parsed = parseScoreStatus(numeric);
    const classification = expectedDifficultyFromScore(numeric);
    return {
        ok: true,
        value: numeric,
        displayValue: numeric.toFixed(2),
        classification,
        bandKey: parsed.bandKey,
        error: null,
    };
}

/**
 * Validates the mandatory reason for an admin difficulty score modification.
 */
export function validateScoreEditReason(rawReason) {
    if (typeof rawReason !== 'string') {
        return { ok: false, reason: '', error: 'Reason for modification is required.' };
    }
    const trimmed = rawReason.trim();
    if (trimmed.length < 3) {
        return { ok: false, reason: '', error: 'Please provide a clear reason (at least 3 characters).' };
    }
    if (trimmed.length > 500) {
        return { ok: false, reason: '', error: 'Reason must be 500 characters or fewer.' };
    }
    return { ok: true, reason: trimmed, error: null };
}

/**
 * Exact unrounded numeric membership check for any of the 15 score filter keys.
 */
export function matchesScoreBand(rawScore, bandKey) {
    if (!bandKey || bandKey === 'ALL') return true;
    const parsed = parseScoreStatus(rawScore);
    if (bandKey === 'NOT_SCORED') return parsed.status === 'NOT_SCORED';
    if (bandKey === 'INVALID_SCORE') return parsed.status === 'INVALID_SCORE';
    if (!BAND_BY_KEY[bandKey]) return false;
    return parsed.status === 'SCORED' && parsed.bandKey === bandKey;
}

/**
 * Exact unrounded numeric membership check for custom [min, max] range.
 */
export function matchesCustomScoreRange(rawScore, min, max) {
    const parsed = parseScoreStatus(rawScore);
    if (parsed.status !== 'SCORED') return false;
    return parsed.numericValue >= min && parsed.numericValue <= max;
}

/**
 * Builds an efficient MongoDB query fragment for any granular score band key.
 */
export function buildMongoScoreBandFilter(bandKey) {
    if (!bandKey || bandKey === 'ALL') return null;
    if (bandKey === 'NOT_SCORED') {
        return {
            $or: [
                { difficultyScore: { $exists: false } },
                { difficultyScore: null },
                { difficultyScore: '' },
            ],
        };
    }
    if (bandKey === 'INVALID_SCORE') {
        return {
            $and: [
                { difficultyScore: { $exists: true } },
                { difficultyScore: { $ne: null } },
                { difficultyScore: { $ne: '' } },
                {
                    $or: [
                        { difficultyScore: { $not: { $type: 'number' } } },
                        { difficultyScore: { $lt: 1.0 } },
                        { difficultyScore: { $gt: 5.0 } },
                    ],
                },
            ],
        };
    }
    const band = BAND_BY_KEY[bandKey];
    if (!band) return null;
    return {
        difficultyScore: {
            $type: 'number',
            $gte: band.min,
            ...(band.maxInclusive ? { $lte: band.max } : { $lt: band.max }),
        },
    };
}

/**
 * Builds an efficient MongoDB query fragment for custom [min, max] numeric range.
 */
export function buildMongoCustomScoreFilter(min, max) {
    return {
        difficultyScore: {
            $type: 'number',
            $gte: min,
            $lte: max,
        },
    };
}

/**
 * Stable comparator supporting all admin sort options (including Question ID,
 * Recently Added, Unscored First/Last, and Mismatches First).
 */
export function compareForAdminScoreView(a, b, sortKey = 'score_asc') {
    const pa = parseScoreStatus(a?.difficultyScore);
    const pb = parseScoreStatus(b?.difficultyScore);
    const aValid = pa.status === 'SCORED';
    const bValid = pb.status === 'SCORED';
    const aUnscored = pa.status === 'NOT_SCORED';
    const bUnscored = pb.status === 'NOT_SCORED';
    const idA = String(a?._id ?? a?.id ?? '');
    const idB = String(b?._id ?? b?.id ?? '');
    const tie = () => idA.localeCompare(idB);

    switch (sortKey) {
        case 'score_desc': {
            if (aValid && bValid) return pb.numericValue !== pa.numericValue ? pb.numericValue - pa.numericValue : tie();
            if (aValid !== bValid) return aValid ? -1 : 1;
            if (aUnscored !== bUnscored) return aUnscored ? 1 : -1;
            return tie();
        }
        case 'difficulty_asc': {
            const ra = getDifficultyRank(a?.difficulty);
            const rb = getDifficultyRank(b?.difficulty);
            if (ra === 0 && rb === 0) return tie();
            if (ra === 0) return 1;
            if (rb === 0) return -1;
            return ra !== rb ? ra - rb : tie();
        }
        case 'difficulty_desc': {
            const ra = getDifficultyRank(a?.difficulty);
            const rb = getDifficultyRank(b?.difficulty);
            if (ra === 0 && rb === 0) return tie();
            if (ra === 0) return 1;
            if (rb === 0) return -1;
            return ra !== rb ? rb - ra : tie();
        }
        case 'question_id': {
            return tie();
        }
        case 'recently_added': {
            const da = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
            const db = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
            if (da !== db) return db - da;
            return idB.localeCompare(idA);
        }
        case 'mismatches_first': {
            const ma = evaluateScoreLabelMatch(a?.difficultyScore, a?.difficulty).isMismatch;
            const mb = evaluateScoreLabelMatch(b?.difficultyScore, b?.difficulty).isMismatch;
            if (ma !== mb) return ma ? -1 : 1;
            if (aValid && bValid) return pa.numericValue !== pb.numericValue ? pa.numericValue - pb.numericValue : tie();
            return tie();
        }
        case 'unscored_first': {
            if (aUnscored !== bUnscored) return aUnscored ? -1 : 1;
            if (aValid && bValid) return pa.numericValue !== pb.numericValue ? pa.numericValue - pb.numericValue : tie();
            return tie();
        }
        case 'unscored_last': {
            if (aUnscored !== bUnscored) return aUnscored ? 1 : -1;
            if (aValid && bValid) return pa.numericValue !== pb.numericValue ? pa.numericValue - pb.numericValue : tie();
            return tie();
        }
        case 'score_asc':
        default: {
            if (aValid && bValid) return pa.numericValue !== pb.numericValue ? pa.numericValue - pb.numericValue : tie();
            if (aValid !== bValid) return aValid ? -1 : 1;
            if (aUnscored !== bUnscored) return aUnscored ? 1 : -1;
            return tie();
        }
    }
}

/**
 * Resolves Chemistry into Physical/Organic/Inorganic alongside other subjects.
 */
export function resolveScoreSubjectProfile(doc) {
    const subj = String(doc?.subject || 'Unknown').trim();
    if (subj !== 'Chemistry') return subj;
    const ch = String(doc?.chapter || '').toLowerCase();
    const text = `${doc?.subtopic || doc?.subTopic || ''} ${doc?.question || ''}`.toLowerCase();
    if (/organic|hydrocarbon|haloalkane|haloarene|alcohol|phenol|ether|aldehyde|ketone|carboxylic|amine|biomolecule|polymer|reactive intermediate|name reaction|isomer|goc|basic principles of organic|purification/.test(ch)) {
        return 'Organic Chemistry';
    }
    if (/periodic|chemical bonding|s-block|p-block|d- and f-block|d-block|f-block|coordination|hydrogen|metallurgy|isolation|qualitative|inorganic|salt analysis/.test(ch)) {
        return 'Inorganic Chemistry';
    }
    if (/kinetics|thermodynamic|equilibrium|electrochem|redox|atomic|solution|solid state|surface chemistry|mole|basic concepts|gaseous|states of matter/.test(ch)) {
        return 'Physical Chemistry';
    }
    if (/carbocation|sn1|sn2|aldol|benzene|alkene|alkyne|enantiomer/.test(text)) return 'Organic Chemistry';
    if (/ligand|coordination|crystal field|periodic|oxide|halide/.test(text)) return 'Inorganic Chemistry';
    return 'Physical Chemistry';
}

export { CANONICAL_DIFFICULTY_LABELS };
