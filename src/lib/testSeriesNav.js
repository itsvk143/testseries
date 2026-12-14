'use client';

const NAV_CTX_PREFIX = 'polltest_nav_ctx_';
const VALID_TABS = new Set(['live', 'mock', 'part', 'pyq', 'subject', 'chapter', 'subtopic']);

export function inferTabFromTestId(testId) {
    const id = (testId || '').toUpperCase();
    if (!id) return null;
    if (id.includes('-LIVE-') || id.includes('-SUNDAY-')) return 'live';
    if (id.includes('-PART-')) return 'part';
    if (id.includes('-SUBJECT-')) return 'subject';
    if (id.includes('-CHAPTER-')) return 'chapter';
    if (id.includes('-SUBTOPIC')) return 'subtopic';
    if (id.includes('-PYQ-')) return 'pyq';
    if (id.includes('-MOCK-')) return 'mock';
    return null;
}

export function saveTestSeriesNavContext(exam, ctx) {
    if (!exam || typeof window === 'undefined') return;
    try {
        const existing = readTestSeriesNavContext(exam) || {};
        const merged = {
            ...existing,
            ...ctx,
            updatedAt: Date.now(),
        };
        window.sessionStorage.setItem(`${NAV_CTX_PREFIX}${exam}`, JSON.stringify(merged));
    } catch {}
}

export function readTestSeriesNavContext(exam) {
    if (!exam || typeof window === 'undefined') return null;
    try {
        const raw = window.sessionStorage.getItem(`${NAV_CTX_PREFIX}${exam}`);
        if (!raw) return null;
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

export function buildReturnUrl(exam, explicitTab, testId) {
    const safeExam = exam || 'neet';
    if (explicitTab && VALID_TABS.has(explicitTab)) {
        return `/test-series/${safeExam}?tab=${encodeURIComponent(explicitTab)}`;
    }
    const saved = readTestSeriesNavContext(safeExam);
    if (saved?.tab && VALID_TABS.has(saved.tab)) {
        return `/test-series/${safeExam}?tab=${encodeURIComponent(saved.tab)}`;
    }
    const inferred = inferTabFromTestId(testId);
    if (inferred) {
        return `/test-series/${safeExam}?tab=${encodeURIComponent(inferred)}`;
    }
    return `/test-series/${safeExam}`;
}
