/**
 * Canonical 5-level difficulty classification utilities for PollTest.in.
 * Pure ES module — safe for both Node.js scripts and Next.js client/server code.
 */

export const CANONICAL_DIFFICULTY_LABELS = Object.freeze([
    'Easy',
    'Moderate',
    'Difficult',
    'Very Difficult',
    'Extremely Difficult',
]);

export const DIFFICULTY_LEVEL_BY_LABEL = Object.freeze({
    Easy: 1,
    Moderate: 2,
    Difficult: 3,
    'Very Difficult': 4,
    'Extremely Difficult': 5,
});

export const DIFFICULTY_LABEL_BY_LEVEL = Object.freeze({
    1: 'Easy',
    2: 'Moderate',
    3: 'Difficult',
    4: 'Very Difficult',
    5: 'Extremely Difficult',
});

export const EXPLORER_DIFFICULTY_GROUPS = Object.freeze([
    Object.freeze({
        key: 'EASY',
        label: 'Easy',
        shortLabel: 'EASY',
        emoji: '🟢',
        color: '#34d399',
        strongColor: '#10b981',
        bg: 'rgba(16,185,129,0.2)',
        border: '#10b981',
        activeBg: 'linear-gradient(135deg, rgba(16,185,129,0.28), rgba(5,150,105,0.16))',
        activeShadow: '0 0 16px rgba(16,185,129,0.3)',
        pillBg: 'rgba(16,185,129,0.25)',
        activeBadgeBg: '#059669',
    }),
    Object.freeze({
        key: 'MODERATE',
        label: 'Moderate',
        shortLabel: 'MODERATE',
        emoji: '🟡',
        color: '#fbbf24',
        strongColor: '#f59e0b',
        bg: 'rgba(245,158,11,0.2)',
        border: '#f59e0b',
        activeBg: 'linear-gradient(135deg, rgba(245,158,11,0.28), rgba(217,119,6,0.16))',
        activeShadow: '0 0 16px rgba(245,158,11,0.3)',
        pillBg: 'rgba(245,158,11,0.25)',
        activeBadgeBg: '#d97706',
    }),
    Object.freeze({
        key: 'DIFFICULT',
        label: 'Difficult',
        shortLabel: 'DIFFICULT',
        emoji: '🔴',
        color: '#f87171',
        strongColor: '#ef4444',
        bg: 'rgba(239,68,68,0.2)',
        border: '#ef4444',
        activeBg: 'linear-gradient(135deg, rgba(239,68,68,0.28), rgba(220,38,38,0.16))',
        activeShadow: '0 0 16px rgba(239,68,68,0.3)',
        pillBg: 'rgba(239,68,68,0.25)',
        activeBadgeBg: '#dc2626',
    }),
    Object.freeze({
        key: 'VERY_DIFFICULT',
        label: 'Very Difficult',
        shortLabel: 'VERY DIFFICULT',
        emoji: '🟠',
        color: '#fb923c',
        strongColor: '#f97316',
        bg: 'rgba(249,115,22,0.2)',
        border: '#f97316',
        activeBg: 'linear-gradient(135deg, rgba(249,115,22,0.28), rgba(234,88,12,0.16))',
        activeShadow: '0 0 16px rgba(249,115,22,0.3)',
        pillBg: 'rgba(249,115,22,0.25)',
        activeBadgeBg: '#ea580c',
    }),
    Object.freeze({
        key: 'EXTREMELY_DIFFICULT',
        label: 'Extremely Difficult',
        shortLabel: 'EXTREMELY DIFFICULT',
        emoji: '🟣',
        color: '#c084fc',
        strongColor: '#a855f7',
        bg: 'rgba(168,85,247,0.2)',
        border: '#a855f7',
        activeBg: 'linear-gradient(135deg, rgba(168,85,247,0.28), rgba(147,51,234,0.16))',
        activeShadow: '0 0 16px rgba(168,85,247,0.3)',
        pillBg: 'rgba(168,85,247,0.25)',
        activeBadgeBg: '#9333ea',
    }),
]);

export const UNSPECIFIED_BADGE_META = Object.freeze({
    key: 'UNSPECIFIED',
    label: 'Unspecified',
    shortLabel: 'UNSPECIFIED',
    emoji: '⚪',
    color: '#94a3b8',
    strongColor: '#64748b',
    bg: 'rgba(148,163,184,0.18)',
    border: '#64748b',
    activeBg: 'rgba(148,163,184,0.22)',
    activeShadow: 'none',
    pillBg: 'rgba(148,163,184,0.2)',
    activeBadgeBg: '#475569',
});

const GROUP_BY_LABEL = Object.freeze(
    Object.fromEntries(EXPLORER_DIFFICULTY_GROUPS.map((g) => [g.label, g]))
);

const GROUP_BY_KEY = Object.freeze(
    Object.fromEntries(EXPLORER_DIFFICULTY_GROUPS.map((g) => [g.key, g]))
);

const NORMALIZATION_LOOKUP = Object.freeze({
    easy: 'Easy',
    moderate: 'Moderate',
    medium: 'Moderate',
    med: 'Moderate',
    difficult: 'Difficult',
    hard: 'Difficult',
    'very difficult': 'Very Difficult',
    very_difficult: 'Very Difficult',
    'very hard': 'Very Difficult',
    'extremely difficult': 'Extremely Difficult',
    extremely_difficult: 'Extremely Difficult',
    'extremely hard': 'Extremely Difficult',
});

/**
 * Returns true if value is one of the 5 exact canonical labels.
 */
export function isValidCanonicalDifficulty(value) {
    return typeof value === 'string' && Object.prototype.hasOwnProperty.call(DIFFICULTY_LEVEL_BY_LABEL, value);
}

/**
 * Normalizes canonical and legacy difficulty strings to the 5-level canonical set.
 * Compatibility boundary:
 * - Easy / easy / EASY => 'Easy'
 * - Moderate / moderate / Medium / medium => 'Moderate'
 * - Difficult / difficult / Hard / hard => 'Difficult'
 * - Very Difficult / very_difficult / Very Hard => 'Very Difficult'
 * - Extremely Difficult / extremely_difficult / Extremely Hard => 'Extremely Difficult'
 * - Missing / unknown values return `options.fallback` (defaults to `null` — never silently coerces).
 */
export function normalizeCanonicalDifficulty(raw, options = {}) {
    const fallback = Object.prototype.hasOwnProperty.call(options, 'fallback') ? options.fallback : null;
    if (raw === null || raw === undefined) return fallback;
    if (typeof raw === 'number' && Number.isInteger(raw) && DIFFICULTY_LABEL_BY_LEVEL[raw]) {
        return DIFFICULTY_LABEL_BY_LEVEL[raw];
    }
    if (typeof raw !== 'string') return fallback;
    const cleaned = raw.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!cleaned) return fallback;
    return NORMALIZATION_LOOKUP[cleaned] ?? fallback;
}

/**
 * Validates and normalizes a difficulty value for storage/persistence.
 * - Never converts missing or invalid values into 'Moderate'.
 * - Empty / null / undefined returns { ok: true, value: null } when !required, else { ok: false, error }.
 * - Invalid non-empty values always return { ok: false, error }.
 */
export function validateDifficultyForPersistence(raw, { required = false } = {}) {
    const isEmpty = raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '');
    if (isEmpty) {
        if (required) {
            return {
                ok: false,
                value: null,
                error: `Difficulty is required. Allowed canonical values: ${CANONICAL_DIFFICULTY_LABELS.join(', ')}.`,
            };
        }
        return { ok: true, value: null, error: null };
    }

    const normalized = normalizeCanonicalDifficulty(raw, { fallback: null });
    if (!normalized) {
        return {
            ok: false,
            value: null,
            error: `Invalid difficulty "${String(raw)}". Allowed canonical values: ${CANONICAL_DIFFICULTY_LABELS.join(', ')}.`,
        };
    }

    return { ok: true, value: normalized, error: null };
}

/**
 * Display-only helper for UI rendering. Never use for persistence or API storage.
 */
export function normalizeDifficultyForDisplay(raw, fallback = 'Unspecified') {
    return normalizeCanonicalDifficulty(raw, { fallback });
}

/**
 * Returns one of the 5 mutually exclusive explorer keys or 'UNSPECIFIED'.
 */
export function getFiveLevelDifficultyKey(raw) {
    const canonical = normalizeCanonicalDifficulty(raw, { fallback: null });
    if (!canonical) return 'UNSPECIFIED';
    return GROUP_BY_LABEL[canonical]?.key || 'UNSPECIFIED';
}

/**
 * Returns badge styling metadata for any canonical, legacy, or missing difficulty value.
 */
export function getDifficultyBadgeMeta(raw) {
    const key = typeof raw === 'string' && GROUP_BY_KEY[raw] ? raw : getFiveLevelDifficultyKey(raw);
    return GROUP_BY_KEY[key] || UNSPECIFIED_BADGE_META;
}

/**
 * Returns numeric rank 1..5 for canonical or legacy difficulty values, or 0 if invalid/missing.
 */
export function getDifficultyRank(raw) {
    const canonical = normalizeCanonicalDifficulty(raw, { fallback: null });
    return canonical ? DIFFICULTY_LEVEL_BY_LABEL[canonical] : 0;
}

/**
 * Comparator for sorting by canonical 5-level difficulty order.
 * Ascending: Easy -> Moderate -> Difficult -> Very Difficult -> Extremely Difficult.
 * Descending: Extremely Difficult -> Very Difficult -> Difficult -> Moderate -> Easy.
 * Unknown/missing values sort last in both directions.
 */
export function compareDifficulty(a, b, direction = 'asc') {
    const ra = getDifficultyRank(a);
    const rb = getDifficultyRank(b);
    if (ra === 0 && rb === 0) return 0;
    if (ra === 0) return 1;
    if (rb === 0) return -1;
    return direction === 'desc' ? rb - ra : ra - rb;
}

/**
 * Sorts an array of question objects by canonical difficulty order,
 * optionally preserving diagram-first priority ahead of difficulty.
 */
export function sortQuestionsByDifficulty(items, { direction = 'asc', field = 'difficulty', diagramFirst = false } = {}) {
    return [...(items || [])].sort((a, b) => {
        if (diagramFirst) {
            const ad = a?.hasDiagram ? 1 : 0;
            const bd = b?.hasDiagram ? 1 : 0;
            if (bd !== ad) return bd - ad;
        }
        return compareDifficulty(a?.[field], b?.[field], direction);
    });
}
