'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
    SCORE_BANDS,
    SCORE_SORT_OPTIONS,
    CANONICAL_DIFFICULTY_LABELS,
    validateCustomScoreRange,
    validateEditableDifficultyScore,
    validateScoreEditReason,
    parseScoreStatus,
} from '../../lib/difficultyScore';
import { getDifficultyBadgeMeta } from '../../lib/difficulty';

const CARD_STYLE = {
    background: 'rgba(15, 23, 42, 0.72)',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: '12px',
    padding: '12px 14px',
};

const INPUT_STYLE = {
    background: 'rgba(15, 23, 42, 0.92)',
    border: '1px solid rgba(255, 255, 255, 0.14)',
    color: '#f8fafc',
    borderRadius: '8px',
    padding: '7px 10px',
    fontSize: '0.8rem',
    outline: 'none',
    width: '100%',
    minWidth: 0,
};

function getScoreIndicatorColor(item) {
    if (item.scoreStatus === 'NOT_SCORED') return { color: '#94a3b8', bg: 'rgba(148,163,184,0.14)', border: 'rgba(148,163,184,0.35)', bar: '#64748b' };
    if (item.scoreStatus === 'INVALID_SCORE') return { color: '#fca5a5', bg: 'rgba(239,68,68,0.18)', border: 'rgba(239,68,68,0.45)', bar: '#ef4444' };
    const meta = getDifficultyBadgeMeta(item.expectedClassification);
    return { color: meta.color, bg: meta.bg, border: `${meta.border}66`, bar: meta.color };
}

function getScoreBandColor(key, group) {
    if (key === 'INVALID_SCORE') return { color: '#fca5a5', bar: '#ef4444', bg: 'rgba(239,68,68,0.22)' };
    if (key === 'NOT_SCORED') return { color: '#94a3b8', bar: '#64748b', bg: 'rgba(148,163,184,0.22)' };
    if (group === 'EASY') return { color: '#34d399', bar: '#10b981', bg: 'rgba(16,185,129,0.22)' };
    if (group === 'MODERATE') return { color: '#fbbf24', bar: '#f59e0b', bg: 'rgba(245,158,11,0.22)' };
    if (group === 'DIFFICULT') return { color: '#f87171', bar: '#ef4444', bg: 'rgba(239,68,68,0.22)' };
    if (group === 'VERY_DIFFICULT') return { color: '#fb923c', bar: '#f97316', bg: 'rgba(249,115,22,0.22)' };
    return { color: '#c084fc', bar: '#a855f7', bg: 'rgba(168,85,247,0.22)' };
}

function formatScoreExact(item) {
    if (item.scoreStatus === 'NOT_SCORED') return 'Not Scored';
    if (item.scoreStatus === 'INVALID_SCORE') return 'Invalid Score';
    const parsed = parseScoreStatus(item.difficultyScore);
    if (parsed.status !== 'SCORED') return item.scoreDisplay || 'Invalid Score';
    // Show exact unrounded stored value (no rounding of decimal precision!)
    return `${parsed.displayText} / 5.00`;
}

export default function UnifiedQuestionExplorer({
    globalSubjects = [],
    stats = {},
    staticChapterMap = {},
    legacyUmbrellas,
    excludedNeetChapters,
    difficultyGroups = [],
    LatexRenderer,
    onEditQuestion,
    onOpenMappingModal,
    onUnlinkQuestion,
    onUpdateDifficulty,
    onRefreshStats,
    refreshToken = 0,
    initialFilters = {},
}) {
    // Academic navigation filters (empty string / 'ALL' = whole question bank)
    const [subject, setSubject] = useState(initialFilters.subject || 'ALL');
    const [chapter, setChapter] = useState(initialFilters.chapter || 'ALL');
    const [subtopic, setSubtopic] = useState(initialFilters.subtopic || 'ALL');

    // Unified difficulty, score, mapping, status, search & sort filters
    const [typeFilter, setTypeFilter] = useState('ALL');
    const [difficultyFilter, setDifficultyFilter] = useState('ALL');
    const [scoreBand, setScoreBand] = useState(initialFilters.scoreBand || 'ALL');
    const [mappingFilter, setMappingFilter] = useState('ALL');
    const [testFilter, setTestFilter] = useState('ALL');
    const [statusFilter, setStatusFilter] = useState('ALL');
    const [mismatchOnly, setMismatchOnly] = useState(Boolean(initialFilters.mismatchOnly));

    const [minInput, setMinInput] = useState('');
    const [maxInput, setMaxInput] = useState('');
    const [appliedCustomRange, setAppliedCustomRange] = useState({ min: '', max: '' });
    const [rangeError, setRangeError] = useState('');

    const [searchInput, setSearchInput] = useState('');
    const [appliedSearch, setAppliedSearch] = useState('');

    const [sort, setSort] = useState('score_asc');
    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(25);

    // UI state
    const [analyticsOpen, setAnalyticsOpen] = useState(true);
    const [expandedTestPills, setExpandedTestPills] = useState({});
    const [selectedQuestion, setSelectedQuestion] = useState(null);
    const [detailLoading, setDetailLoading] = useState(false);

    // Individual Difficulty Score Edit Modal state
    const [scoreEditQuestion, setScoreEditQuestion] = useState(null);
    const [scoreEditInput, setScoreEditInput] = useState('');
    const [scoreEditReason, setScoreEditReason] = useState('');
    const [scoreEditError, setScoreEditError] = useState('');
    const [scoreEditConflict, setScoreEditConflict] = useState(false);
    const [scoreEditSaving, setScoreEditSaving] = useState(false);
    const [scoreEditSuccessBanner, setScoreEditSuccessBanner] = useState(null);

    // Immutable Score Modification History Modal state
    const [historyQuestion, setHistoryQuestion] = useState(null);
    const [historyEntries, setHistoryEntries] = useState([]);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [historyError, setHistoryError] = useState('');

    // Server response state
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [items, setItems] = useState([]);
    const [pagination, setPagination] = useState({ page: 1, limit: 25, totalItems: 0, totalPages: 1 });
    const [wholeBankSummary, setWholeBankSummary] = useState(null);
    const [filteredSummary, setFilteredSummary] = useState(null);
    const [filteredDistribution, setFilteredDistribution] = useState([]);
    const [filteredCounts, setFilteredCounts] = useState(null);
    const [facets, setFacets] = useState({ statuses: [], questionTypes: [] });
    const [timingsMs, setTimingsMs] = useState(null);
    const [localRefreshTick, setLocalRefreshTick] = useState(0);
    const [forceCacheBust, setForceCacheBust] = useState(false);

    const fetchUnifiedData = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const params = new URLSearchParams({
                page: String(page),
                limit: String(limit),
                subject,
                chapter,
                subtopic,
                type: typeFilter,
                difficulty: difficultyFilter,
                scoreBand,
                mappingStatus: mappingFilter,
                filterTestId: testFilter,
                status: statusFilter,
                sort,
                mismatchOnly: String(mismatchOnly),
                includeAnalytics: 'true',
                includeExplorerFacets: 'true',
            });
            if (appliedCustomRange.min !== '') params.set('minScore', appliedCustomRange.min);
            if (appliedCustomRange.max !== '') params.set('maxScore', appliedCustomRange.max);
            if (appliedSearch) params.set('search', appliedSearch);
            if (forceCacheBust) params.set('refreshCache', '1');

            const res = await fetch(`/api/admin/difficulty-scores?${params.toString()}`, { cache: 'no-store' });
            const data = await res.json();
            if (!res.ok) {
                setError(data?.error || `Failed to load explorer data (${res.status})`);
                setItems([]);
                return;
            }
            setItems(data.items || []);
            setPagination(data.pagination || { page: 1, limit, totalItems: 0, totalPages: 1 });
            if (data.wholeBankSummary) setWholeBankSummary(data.wholeBankSummary);
            setFilteredSummary(data.filteredSummary || null);
            setFilteredDistribution(data.filteredDistribution || []);
            setFilteredCounts(data.filteredCounts || null);
            if (data.facets) setFacets(data.facets);
            setTimingsMs(data.timingsMs || null);
            if (forceCacheBust) setForceCacheBust(false);
        } catch (err) {
            setError(String(err?.message || 'Network error while loading Question Bank Explorer.'));
        } finally {
            setLoading(false);
        }
    }, [
        page, limit, subject, chapter, subtopic, typeFilter, difficultyFilter,
        scoreBand, mappingFilter, testFilter, statusFilter, sort, mismatchOnly,
        appliedCustomRange, appliedSearch, localRefreshTick, refreshToken, forceCacheBust,
    ]);

    useEffect(() => {
        fetchUnifiedData();
    }, [fetchUnifiedData]);

    // Refresh Explorer whenever parent triggers an edit/map/unlink refresh
    useEffect(() => {
        if (refreshToken > 0) setForceCacheBust(true);
    }, [refreshToken]);

    const activeSummary = filteredSummary || wholeBankSummary || {
        total: 0, scored: 0, notScored: 0, invalid: 0, mismatches: 0,
        Easy: 0, Moderate: 0, Difficult: 0, 'Very Difficult': 0, 'Extremely Difficult': 0,
    };

    const maxDistCount = useMemo(() => {
        return Math.max(1, ...filteredDistribution.map((d) => d.count || 0));
    }, [filteredDistribution]);

    const activeFilterChips = useMemo(() => {
        const chips = [];
        if (subject !== 'ALL') chips.push({ key: 'subject', label: `Subject: ${subject}`, clear: () => { setSubject('ALL'); setChapter('ALL'); setSubtopic('ALL'); setPage(1); } });
        if (chapter !== 'ALL') chips.push({ key: 'chapter', label: `Chapter: ${chapter === '__uncategorized__' ? 'Uncategorized' : chapter}`, clear: () => { setChapter('ALL'); setSubtopic('ALL'); setPage(1); } });
        if (subtopic !== 'ALL') chips.push({ key: 'subtopic', label: `Subtopic: ${subtopic}`, clear: () => { setSubtopic('ALL'); setPage(1); } });
        if (typeFilter !== 'ALL') chips.push({ key: 'type', label: `Type: ${typeFilter}`, clear: () => { setTypeFilter('ALL'); setPage(1); } });
        if (difficultyFilter !== 'ALL') chips.push({ key: 'difficulty', label: `Difficulty: ${difficultyFilter}`, clear: () => { setDifficultyFilter('ALL'); setPage(1); } });
        if (scoreBand !== 'ALL') chips.push({ key: 'scoreBand', label: `Score Band: ${scoreBand}`, clear: () => { setScoreBand('ALL'); setPage(1); } });
        if (appliedCustomRange.min !== '' || appliedCustomRange.max !== '') {
            chips.push({
                key: 'range',
                label: `Score Range: ${appliedCustomRange.min || '1.00'}–${appliedCustomRange.max || '5.00'}`,
                clear: () => { setMinInput(''); setMaxInput(''); setAppliedCustomRange({ min: '', max: '' }); setRangeError(''); setPage(1); },
            });
        }
        if (mappingFilter !== 'ALL') chips.push({ key: 'mapping', label: `Mapping: ${mappingFilter === 'ASSIGNED' ? 'Mapped' : 'Unassigned'}`, clear: () => { setMappingFilter('ALL'); setPage(1); } });
        if (testFilter !== 'ALL') chips.push({ key: 'test', label: `Test: ${testFilter}`, clear: () => { setTestFilter('ALL'); setPage(1); } });
        if (statusFilter !== 'ALL') chips.push({ key: 'status', label: `Status: ${statusFilter}`, clear: () => { setStatusFilter('ALL'); setPage(1); } });
        if (mismatchOnly) chips.push({ key: 'mismatch', label: 'Mismatches Only', clear: () => { setMismatchOnly(false); setPage(1); } });
        if (appliedSearch) chips.push({ key: 'search', label: `Search: "${appliedSearch}"`, clear: () => { setSearchInput(''); setAppliedSearch(''); setPage(1); } });
        return chips;
    }, [subject, chapter, subtopic, typeFilter, difficultyFilter, scoreBand, appliedCustomRange, mappingFilter, testFilter, statusFilter, mismatchOnly, appliedSearch]);

    const handleApplyCustomRange = () => {
        const validation = validateCustomScoreRange(minInput, maxInput);
        if (!validation.ok) {
            setRangeError(validation.error);
            return;
        }
        setRangeError('');
        setAppliedCustomRange({ min: minInput.trim(), max: maxInput.trim() });
        setPage(1);
    };

    const handleClearCustomRange = () => {
        setMinInput('');
        setMaxInput('');
        setRangeError('');
        setAppliedCustomRange({ min: '', max: '' });
        setPage(1);
    };

    const handleResetAllFilters = () => {
        setSubject('ALL');
        setChapter('ALL');
        setSubtopic('ALL');
        setTypeFilter('ALL');
        setDifficultyFilter('ALL');
        setScoreBand('ALL');
        setMappingFilter('ALL');
        setTestFilter('ALL');
        setStatusFilter('ALL');
        setMismatchOnly(false);
        setMinInput('');
        setMaxInput('');
        setAppliedCustomRange({ min: '', max: '' });
        setRangeError('');
        setSearchInput('');
        setAppliedSearch('');
        setSort('score_asc');
        setPage(1);
    };

    const openDetail = async (item) => {
        setSelectedQuestion(item);
        setDetailLoading(true);
        try {
            const res = await fetch(`/api/admin/difficulty-scores?id=${encodeURIComponent(item.id)}`, { cache: 'no-store' });
            if (res.ok) {
                const data = await res.json();
                if (data.item) setSelectedQuestion(data.item);
            }
        } finally {
            setDetailLoading(false);
        }
    };

    const openScoreEditor = (item) => {
        setScoreEditQuestion(item);
        const existing = item.scoreStatus === 'SCORED' && item.difficultyScore !== null && item.difficultyScore !== undefined
            ? String(item.difficultyScore)
            : '';
        setScoreEditInput(existing);
        setScoreEditReason('');
        setScoreEditError('');
        setScoreEditConflict(false);
        setScoreEditSaving(false);
    };

    const closeScoreEditor = () => {
        if (scoreEditSaving) return;
        setScoreEditQuestion(null);
        setScoreEditInput('');
        setScoreEditReason('');
        setScoreEditError('');
        setScoreEditConflict(false);
    };

    const openScoreHistory = async (item) => {
        setHistoryQuestion(item);
        setHistoryEntries([]);
        setHistoryError('');
        setHistoryLoading(true);
        try {
            const res = await fetch(`/api/admin/difficulty-scores/edit?questionId=${encodeURIComponent(item.id)}`, { cache: 'no-store' });
            const data = await res.json();
            if (!res.ok) {
                setHistoryError(data?.error || `Failed to load history (${res.status}).`);
                return;
            }
            setHistoryEntries(Array.isArray(data.history) ? data.history : []);
        } catch (err) {
            setHistoryError(String(err?.message || 'Network error while loading history.'));
        } finally {
            setHistoryLoading(false);
        }
    };

    const liveScoreEditValidation = useMemo(() => {
        if (!scoreEditQuestion) return { ok: false, error: null, classification: null, bandKey: null, value: null };
        if (String(scoreEditInput).trim() === '') return { ok: false, error: null, classification: null, bandKey: null, value: null };
        return validateEditableDifficultyScore(scoreEditInput);
    }, [scoreEditQuestion, scoreEditInput]);

    const handleSaveScoreEdit = async () => {
        if (!scoreEditQuestion || scoreEditSaving) return;
        const scoreCheck = validateEditableDifficultyScore(scoreEditInput);
        if (!scoreCheck.ok) {
            setScoreEditError(scoreCheck.error);
            return;
        }
        const reasonCheck = validateScoreEditReason(scoreEditReason);
        if (!reasonCheck.ok) {
            setScoreEditError(reasonCheck.error);
            return;
        }

        setScoreEditSaving(true);
        setScoreEditError('');
        setScoreEditConflict(false);
        try {
            const prevScoreVal = scoreEditQuestion.scoreStatus === 'NOT_SCORED'
                ? null
                : (scoreEditQuestion.difficultyScore ?? null);
            const res = await fetch('/api/admin/difficulty-scores/edit', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    questionId: scoreEditQuestion.id,
                    newScore: scoreCheck.value,
                    reason: reasonCheck.reason,
                    hasExpectedPreviousScore: true,
                    expectedPreviousScore: prevScoreVal,
                    expectedPreviousDifficulty: scoreEditQuestion.difficulty ?? null,
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                setScoreEditError(data?.error || `Failed to save score (${res.status}).`);
                if (res.status === 409) setScoreEditConflict(true);
                return;
            }

            setScoreEditSuccessBanner({
                questionId: data.questionId,
                previousScore: data.previousScore,
                newScore: data.newScore,
                previousClassification: data.previousClassification,
                newClassification: data.newClassification,
                modifiedAt: data.modifiedAt,
                auditLogId: data.auditLogId,
            });
            setScoreEditQuestion(null);
            setScoreEditInput('');
            setScoreEditReason('');
            setForceCacheBust(true);
            setLocalRefreshTick((t) => t + 1);
            if (onRefreshStats) onRefreshStats();
        } catch (err) {
            setScoreEditError(String(err?.message || 'Network error while saving score.'));
        } finally {
            setScoreEditSaving(false);
        }
    };

    const handleDeleteQuestion = async (q) => {
        if (!confirm('Are you sure you want to delete this question?')) return;
        const res = await fetch('/api/questions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                testId: 'global',
                question: { id: q.id, _id: q._id },
                action: 'DELETE',
            }),
        });
        if (res.ok) {
            setForceCacheBust(true);
            setLocalRefreshTick((t) => t + 1);
            if (onRefreshStats) onRefreshStats();
        }
    };

    const handleInlineDifficultyChange = async (qId, newDiff) => {
        if (!onUpdateDifficulty) return;
        await onUpdateDifficulty(qId, newDiff);
        setForceCacheBust(true);
        setLocalRefreshTick((t) => t + 1);
    };

    const handleInlineUnlink = async (qId, testId, title) => {
        if (!onUnlinkQuestion) return;
        await onUnlinkQuestion(qId, testId, title);
        setForceCacheBust(true);
        setLocalRefreshTick((t) => t + 1);
    };

    // Sidebar chapter entries for selected subject (preserving live counts, hiding stale 0-count aliases)
    const sidebarChapters = useMemo(() => {
        if (subject === 'ALL') return { entries: [], uncategorizedCount: 0 };
        const subData = stats[subject] || {};
        const uncategorizedCount = subData._uncategorized || 0;
        const configuredOrder = subData._order || staticChapterMap[subject] || [];
        const seenKeys = new Set();
        let chapterEntries = [];

        if (subData._order && subData._order.length > 0) {
            for (const ch of subData._order) {
                if (legacyUmbrellas?.has(ch.toLowerCase()) || excludedNeetChapters?.has(ch.toLowerCase())) continue;
                seenKeys.add(ch);
                chapterEntries.push([ch, subData._chapters?.[ch]?.total ?? subData[ch] ?? 0]);
            }
        } else {
            for (const ch of configuredOrder) {
                if (legacyUmbrellas?.has(ch.toLowerCase()) || excludedNeetChapters?.has(ch.toLowerCase())) continue;
                const cnt = subData._chapters?.[ch]?.total ?? subData[ch] ?? 0;
                if (cnt > 0) {
                    seenKeys.add(ch);
                    chapterEntries.push([ch, cnt]);
                }
            }
        }

        const liveChapterKeys = Object.keys(subData._chapters || subData)
            .filter((k) => !k.startsWith('_') && !seenKeys.has(k) && !legacyUmbrellas?.has(k.toLowerCase()) && !excludedNeetChapters?.has(k.toLowerCase()));
        const extraEntries = liveChapterKeys
            .map((k) => [k, subData._chapters?.[k]?.total ?? subData[k] ?? 0])
            .filter(([, cnt]) => cnt > 0)
            .sort((a, b) => b[1] - a[1]);
        return { entries: [...chapterEntries, ...extraEntries], uncategorizedCount };
    }, [subject, stats, staticChapterMap, legacyUmbrellas, excludedNeetChapters]);

    const typeCounts = filteredCounts?.typeCounts || { total: activeSummary.total, mcq: 0, num: 0, ar: 0 };
    const mappingCounts = filteredCounts?.mappingCounts || { assigned: 0, unassigned: 0 };
    const subtopicsList = filteredCounts?.subtopics || [];
    const availableTestsList = filteredCounts?.availableTests || [];
    const isUnfiltered = activeFilterChips.length === 0;

    return (
        <div style={{ marginTop: '18px', width: '100%' }}>
            <style>{`
                .uqe-shell { display: grid; grid-template-columns: 290px minmax(0, 1fr); gap: 20px; align-items: start; }
                .uqe-sidebar { display: flex; flex-direction: column; gap: 14px; position: sticky; top: 16px; }
                .uqe-summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(112px, 1fr)); gap: 8px; }
                .uqe-dist-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(165px, 1fr)); gap: 8px; }
                .uqe-type-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(128px, 1fr)); gap: 10px; }
                .uqe-filter-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(155px, 1fr)); gap: 10px; }
                .uqe-options-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
                @media (max-width: 1024px) {
                    .uqe-shell { grid-template-columns: 1fr; }
                    .uqe-sidebar { position: static; }
                }
                @media (max-width: 640px) {
                    .uqe-options-grid { grid-template-columns: 1fr; }
                    .uqe-summary-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
                    .uqe-dist-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
                }
            `}</style>

            <div className="uqe-shell">
                {/* LEFT SIDEBAR: Subject → Chapter → Subtopic */}
                <div className="uqe-sidebar">
                    <div style={{ background: 'rgba(255,255,255,0.02)', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.08)', padding: '14px' }}>
                        <h3 style={{ margin: '0 0 10px 0', fontSize: '0.96rem', color: '#818cf8', fontWeight: 700 }}>Subjects</h3>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <button
                                onClick={() => { setSubject('ALL'); setChapter('ALL'); setSubtopic('ALL'); setPage(1); }}
                                style={{
                                    width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                                    background: subject === 'ALL' ? 'rgba(99,102,241,0.2)' : 'transparent',
                                    border: `1px solid ${subject === 'ALL' ? 'rgba(99,102,241,0.5)' : 'transparent'}`,
                                    color: subject === 'ALL' ? '#fff' : '#cbd5e1',
                                    padding: '9px 12px', borderRadius: '8px', cursor: 'pointer', fontSize: '0.86rem',
                                    fontWeight: subject === 'ALL' ? 700 : 500,
                                }}
                            >
                                <span>🌐 All Subjects</span>
                                <span style={{ fontSize: '0.73rem', background: 'rgba(255,255,255,0.08)', padding: '2px 8px', borderRadius: '12px', color: '#cbd5e1', fontVariantNumeric: 'tabular-nums' }}>
                                    {(wholeBankSummary?.total ?? 0).toLocaleString()}
                                </span>
                            </button>

                            {globalSubjects.map((sub) => {
                                const subData = stats[sub] || {};
                                const totalCount = subData._total || 0;
                                const isSelected = subject === sub;
                                return (
                                    <div key={sub}>
                                        <button
                                            onClick={() => { setSubject(sub); setChapter('ALL'); setSubtopic('ALL'); setPage(1); }}
                                            style={{
                                                width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                                                background: isSelected ? 'rgba(99,102,241,0.16)' : 'transparent',
                                                border: `1px solid ${isSelected ? 'rgba(99,102,241,0.45)' : 'transparent'}`,
                                                color: isSelected ? '#fff' : '#94a3b8',
                                                padding: '8px 12px', borderRadius: '8px', cursor: 'pointer', textAlign: 'left',
                                                fontSize: '0.85rem', fontWeight: isSelected ? 700 : 400,
                                            }}
                                        >
                                            <span>{sub}</span>
                                            <span style={{ fontSize: '0.72rem', background: 'rgba(255,255,255,0.08)', padding: '2px 8px', borderRadius: '12px', color: '#cbd5e1', fontVariantNumeric: 'tabular-nums' }}>
                                                {totalCount.toLocaleString()}
                                            </span>
                                        </button>
                                        {isSelected && subData._types && (
                                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '4px', marginTop: '5px', padding: '0 4px' }}>
                                                <span style={{ fontSize: '0.66rem', background: 'rgba(16,185,129,0.1)', color: '#10b981', padding: '2px 4px', borderRadius: '4px', textAlign: 'center', border: '1px solid rgba(16,185,129,0.2)' }}>MCQ {subData._types.MCQ || 0}</span>
                                                <span style={{ fontSize: '0.66rem', background: 'rgba(59,130,246,0.1)', color: '#60a5fa', padding: '2px 4px', borderRadius: '4px', textAlign: 'center', border: '1px solid rgba(59,130,246,0.2)' }}>Num {subData._types.NUMERICAL || 0}</span>
                                                <span style={{ fontSize: '0.66rem', background: 'rgba(245,158,11,0.1)', color: '#fbbf24', padding: '2px 4px', borderRadius: '4px', textAlign: 'center', border: '1px solid rgba(245,158,11,0.2)' }}>AR {subData._types.ASSERTION_REASON || 0}</span>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {subject !== 'ALL' && (
                        <div style={{ background: 'rgba(255,255,255,0.02)', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.08)', padding: '14px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                                <h3 style={{ margin: 0, fontSize: '0.92rem', color: '#14b8a6', fontWeight: 700 }}>Chapters in {subject}</h3>
                                {chapter !== 'ALL' && (
                                    <button onClick={() => { setChapter('ALL'); setSubtopic('ALL'); setPage(1); }} style={{ background: 'transparent', border: 'none', color: '#94a3b8', fontSize: '0.72rem', cursor: 'pointer', textDecoration: 'underline' }}>
                                        All
                                    </button>
                                )}
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', maxHeight: '320px', overflowY: 'auto' }}>
                                <button
                                    onClick={() => { setChapter('ALL'); setSubtopic('ALL'); setPage(1); }}
                                    style={{
                                        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                                        background: chapter === 'ALL' ? 'rgba(20,184,166,0.18)' : 'transparent',
                                        border: `1px solid ${chapter === 'ALL' ? 'rgba(20,184,166,0.45)' : 'transparent'}`,
                                        color: chapter === 'ALL' ? '#fff' : '#cbd5e1',
                                        padding: '7px 10px', borderRadius: '8px', cursor: 'pointer', textAlign: 'left', fontSize: '0.79rem',
                                        fontWeight: chapter === 'ALL' ? 700 : 400,
                                    }}
                                >
                                    <span>All Chapters</span>
                                    <span style={{ fontSize: '0.68rem', color: '#14b8a6', fontVariantNumeric: 'tabular-nums' }}>{(stats[subject]?._total || 0).toLocaleString()}</span>
                                </button>
                                {sidebarChapters.entries.map(([ch, count]) => (
                                    <button
                                        key={ch}
                                        onClick={() => { setChapter(ch); setSubtopic('ALL'); setPage(1); }}
                                        style={{
                                            display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px',
                                            background: chapter === ch ? 'rgba(20,184,166,0.16)' : 'transparent',
                                            border: `1px solid ${chapter === ch ? 'rgba(20,184,166,0.45)' : 'transparent'}`,
                                            color: chapter === ch ? '#fff' : '#cbd5e1',
                                            padding: '7px 10px', borderRadius: '8px', cursor: 'pointer', textAlign: 'left', fontSize: '0.78rem',
                                            fontWeight: chapter === ch ? 700 : 400,
                                        }}
                                    >
                                        <span style={{ flex: 1, lineHeight: 1.25 }}>{ch}</span>
                                        <span style={{ fontSize: '0.68rem', background: 'rgba(20,184,166,0.18)', border: '1px solid rgba(20,184,166,0.35)', padding: '1px 6px', borderRadius: '10px', color: '#14b8a6', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{count}</span>
                                    </button>
                                ))}
                                {sidebarChapters.uncategorizedCount > 0 && (
                                    <button
                                        onClick={() => { setChapter('__uncategorized__'); setSubtopic('ALL'); setPage(1); }}
                                        style={{
                                            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                                            background: chapter === '__uncategorized__' ? 'rgba(100,116,139,0.2)' : 'transparent',
                                            border: `1px solid ${chapter === '__uncategorized__' ? 'rgba(100,116,139,0.45)' : 'transparent'}`,
                                            color: '#94a3b8', padding: '7px 10px', borderRadius: '8px', cursor: 'pointer', fontSize: '0.78rem', fontStyle: 'italic',
                                        }}
                                    >
                                        <span>Uncategorized</span>
                                        <span>{sidebarChapters.uncategorizedCount}</span>
                                    </button>
                                )}
                            </div>
                        </div>
                    )}

                    {chapter !== 'ALL' && subtopicsList.length > 0 && (
                        <div style={{ background: 'rgba(255,255,255,0.02)', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.08)', padding: '14px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                <h3 style={{ margin: 0, fontSize: '0.9rem', color: '#38bdf8', fontWeight: 700 }}>Subtopics</h3>
                                <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>{subtopicsList.length} total</span>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', maxHeight: '280px', overflowY: 'auto' }}>
                                <button
                                    onClick={() => { setSubtopic('ALL'); setPage(1); }}
                                    style={{
                                        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                                        background: subtopic === 'ALL' ? 'rgba(56,189,248,0.2)' : 'transparent',
                                        border: `1px solid ${subtopic === 'ALL' ? 'rgba(56,189,248,0.5)' : 'transparent'}`,
                                        color: subtopic === 'ALL' ? '#38bdf8' : '#cbd5e1',
                                        padding: '6px 10px', borderRadius: '8px', cursor: 'pointer', fontSize: '0.76rem', fontWeight: subtopic === 'ALL' ? 700 : 400,
                                    }}
                                >
                                    <span>All Subtopics</span>
                                    <span>{filteredCounts?.chapterTotal ?? activeSummary.total}</span>
                                </button>
                                {subtopicsList.map(([stName, cnt]) => (
                                    <button
                                        key={stName}
                                        onClick={() => { setSubtopic(stName); setPage(1); }}
                                        style={{
                                            display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px',
                                            background: subtopic === stName ? 'rgba(56,189,248,0.2)' : 'transparent',
                                            border: `1px solid ${subtopic === stName ? 'rgba(56,189,248,0.5)' : 'transparent'}`,
                                            color: subtopic === stName ? '#38bdf8' : '#94a3b8',
                                            padding: '6px 10px', borderRadius: '8px', cursor: 'pointer', textAlign: 'left', fontSize: '0.76rem',
                                            fontWeight: subtopic === stName ? 700 : 400,
                                        }}
                                    >
                                        <span style={{ flex: 1, lineHeight: 1.25 }}>{stName}</span>
                                        <span style={{ fontSize: '0.68rem', color: '#cbd5e1' }}>{cnt}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* RIGHT MAIN AREA: Unified Question Bank Explorer + Integrated Difficulty Score Analytics */}
                <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    {/* Header Banner */}
                    <div style={{ ...CARD_STYLE, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                        <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.76rem', color: '#94a3b8', marginBottom: '4px', flexWrap: 'wrap' }}>
                                <span>{subject === 'ALL' ? 'All Subjects' : subject}</span>
                                {chapter !== 'ALL' && (<><span>›</span><span style={{ color: '#14b8a6' }}>{chapter === '__uncategorized__' ? 'Uncategorized' : chapter}</span></>)}
                                {subtopic !== 'ALL' && (<><span>›</span><span style={{ color: '#38bdf8', fontWeight: 700 }}>{subtopic}</span></>)}
                            </div>
                            <h2 style={{ margin: 0, fontSize: '1.25rem', color: '#f8fafc', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                <span>{chapter !== 'ALL' ? (chapter === '__uncategorized__' ? 'Uncategorized Questions' : chapter) : subject !== 'ALL' ? subject : 'Question Bank Explorer'}</span>
                                <span style={{ fontSize: '0.84rem', color: '#94a3b8', fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>
                                    {pagination.totalItems.toLocaleString()} {isUnfiltered ? 'total questions' : `matching of ${(wholeBankSummary?.total ?? pagination.totalItems).toLocaleString()}`}
                                </span>
                            </h2>
                            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '4px' }}>
                                Unified Admin Explorer · Read-only analytics · Individual audited score editing · Exact stored precision
                                {timingsMs && <span> · Query: {timingsMs.query} ms</span>}
                            </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <button
                                onClick={() => setAnalyticsOpen((o) => !o)}
                                style={{
                                    background: 'rgba(99,102,241,0.16)', border: '1px solid rgba(99,102,241,0.45)',
                                    color: '#c7d2fe', borderRadius: '8px', padding: '7px 12px', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer',
                                }}
                            >
                                {analyticsOpen ? '▾ Hide Analytics' : '▸ Show Analytics'}
                            </button>
                            <button
                                onClick={handleResetAllFilters}
                                style={{
                                    background: 'rgba(239,68,68,0.14)', border: '1px solid rgba(239,68,68,0.4)',
                                    color: '#fca5a5', borderRadius: '8px', padding: '7px 12px', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer',
                                }}
                            >
                                Reset All Filters
                            </button>
                        </div>
                    </div>

                    {/* Question Type & Mapping Segregation Cards */}
                    <div className="uqe-type-grid">
                        {[
                            { id: 'ALL', label: 'All Questions', value: typeCounts.total, icon: '📚', color: '#818cf8', active: typeFilter === 'ALL' && mappingFilter === 'ALL', onClick: () => { setTypeFilter('ALL'); setPage(1); } },
                            { id: 'MCQ', label: 'MCQ', value: typeCounts.mcq, icon: '📝', color: '#34d399', active: typeFilter === 'MCQ', onClick: () => { setTypeFilter(typeFilter === 'MCQ' ? 'ALL' : 'MCQ'); setPage(1); } },
                            { id: 'NUMERICAL', label: 'Numerical', value: typeCounts.num, icon: '🔢', color: '#60a5fa', active: typeFilter === 'NUMERICAL', onClick: () => { setTypeFilter(typeFilter === 'NUMERICAL' ? 'ALL' : 'NUMERICAL'); setPage(1); } },
                            { id: 'ASSERTION_REASON', label: 'Assertion–Reason', value: typeCounts.ar, icon: '⚖️', color: '#fbbf24', active: typeFilter === 'ASSERTION_REASON', onClick: () => { setTypeFilter(typeFilter === 'ASSERTION_REASON' ? 'ALL' : 'ASSERTION_REASON'); setPage(1); } },
                            { id: 'ASSIGNED', label: 'Mapped in Tests', value: mappingCounts.assigned, icon: '🗺️', color: '#10b981', active: mappingFilter === 'ASSIGNED', onClick: () => { setMappingFilter(mappingFilter === 'ASSIGNED' ? 'ALL' : 'ASSIGNED'); setPage(1); } },
                            { id: 'UNASSIGNED', label: 'Unassigned', value: mappingCounts.unassigned, icon: '⚪', color: '#fb7185', active: mappingFilter === 'UNASSIGNED', onClick: () => { setMappingFilter(mappingFilter === 'UNASSIGNED' ? 'ALL' : 'UNASSIGNED'); setPage(1); } },
                        ].map((card) => (
                            <button
                                key={card.id}
                                onClick={card.onClick}
                                style={{
                                    ...CARD_STYLE,
                                    textAlign: 'left', cursor: 'pointer',
                                    borderColor: card.active ? card.color : 'rgba(255,255,255,0.08)',
                                    background: card.active ? `${card.color}20` : CARD_STYLE.background,
                                }}
                            >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.7rem', color: card.color, fontWeight: 700, textTransform: 'uppercase' }}>
                                    <span>{card.label}</span>
                                    <span>{card.icon}</span>
                                </div>
                                <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#f8fafc', marginTop: '4px', fontVariantNumeric: 'tabular-nums' }}>
                                    {Number(card.value || 0).toLocaleString()}
                                </div>
                            </button>
                        ))}
                    </div>

                    {/* COLLAPSIBLE: Integrated Difficulty Score Summary & 11-Band Proportional Distribution */}
                    {analyticsOpen && (
                        <div style={{ ...CARD_STYLE, display: 'flex', flexDirection: 'column', gap: '14px', borderColor: 'rgba(99,102,241,0.28)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#e2e8f0' }}>
                                    📊 Difficulty Score Summary &amp; Audit {isUnfiltered ? '(Whole Question Bank)' : '(Dynamically Filtered Dataset)'}
                                </div>
                                {mismatchOnly && (
                                    <button onClick={() => { setMismatchOnly(false); setPage(1); }} style={{ background: 'transparent', border: 'none', color: '#fbbf24', fontSize: '0.74rem', cursor: 'pointer', textDecoration: 'underline' }}>
                                        Clear Mismatch Audit Filter
                                    </button>
                                )}
                            </div>

                            {/* 10 Dynamic Summary Metric Cards */}
                            <div className="uqe-summary-grid">
                                {[
                                    { label: 'Total Questions', value: activeSummary.total, color: '#818cf8', onClick: null, active: false },
                                    { label: 'Scored', value: activeSummary.scored, color: '#38bdf8', onClick: null, active: false },
                                    { label: 'Unscored', value: activeSummary.notScored, color: '#94a3b8', onClick: () => { setScoreBand(scoreBand === 'NOT_SCORED' ? 'ALL' : 'NOT_SCORED'); setPage(1); }, active: scoreBand === 'NOT_SCORED' },
                                    { label: 'Invalid Scores', value: activeSummary.invalid, color: '#f87171', onClick: () => { setScoreBand(scoreBand === 'INVALID_SCORE' ? 'ALL' : 'INVALID_SCORE'); setPage(1); }, active: scoreBand === 'INVALID_SCORE' },
                                    { label: 'Easy', value: activeSummary.Easy, color: '#34d399', onClick: () => { setDifficultyFilter(difficultyFilter === 'Easy' ? 'ALL' : 'Easy'); setPage(1); }, active: difficultyFilter === 'Easy' },
                                    { label: 'Moderate', value: activeSummary.Moderate, color: '#fbbf24', onClick: () => { setDifficultyFilter(difficultyFilter === 'Moderate' ? 'ALL' : 'Moderate'); setPage(1); }, active: difficultyFilter === 'Moderate' },
                                    { label: 'Difficult', value: activeSummary.Difficult, color: '#f87171', onClick: () => { setDifficultyFilter(difficultyFilter === 'Difficult' ? 'ALL' : 'Difficult'); setPage(1); }, active: difficultyFilter === 'Difficult' },
                                    { label: 'Very Difficult', value: activeSummary['Very Difficult'], color: '#fb923c', onClick: () => { setDifficultyFilter(difficultyFilter === 'Very Difficult' ? 'ALL' : 'Very Difficult'); setPage(1); }, active: difficultyFilter === 'Very Difficult' },
                                    { label: 'Extremely Difficult', value: activeSummary['Extremely Difficult'], color: '#c084fc', onClick: () => { setDifficultyFilter(difficultyFilter === 'Extremely Difficult' ? 'ALL' : 'Extremely Difficult'); setPage(1); }, active: difficultyFilter === 'Extremely Difficult' },
                                    { label: 'Mismatches', value: activeSummary.mismatches, color: '#f59e0b', onClick: () => { setMismatchOnly((v) => !v); setPage(1); }, active: mismatchOnly },
                                ].map((m) => (
                                    <button
                                        key={m.label}
                                        type="button"
                                        disabled={!m.onClick}
                                        onClick={m.onClick || undefined}
                                        style={{
                                            textAlign: 'left',
                                            background: m.active ? `${m.color}22` : 'rgba(255,255,255,0.025)',
                                            border: `1px solid ${m.active ? m.color : 'rgba(255,255,255,0.07)'}`,
                                            borderRadius: '8px', padding: '8px 10px',
                                            cursor: m.onClick ? 'pointer' : 'default',
                                        }}
                                    >
                                        <div style={{ fontSize: '0.64rem', color: '#94a3b8', fontWeight: 600 }}>{m.label}</div>
                                        <div style={{ fontSize: '1.12rem', fontWeight: 700, color: m.color, marginTop: '2px', fontVariantNumeric: 'tabular-nums' }}>
                                            {Number(m.value || 0).toLocaleString()}
                                        </div>
                                    </button>
                                ))}
                            </div>

                            {/* 11-Band Proportional Granular Score Distribution (Dynamically recalculated from current filtered dataset) */}
                            {filteredDistribution.length > 0 && (
                                <div style={{ borderTop: '1px solid rgba(255,255,255,0.07)', paddingTop: '12px' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                                        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#cbd5e1' }}>
                                            Granular Difficulty Score Distribution — 11 Exact Bands (Click to Filter)
                                        </span>
                                        {scoreBand !== 'ALL' && (
                                            <button onClick={() => { setScoreBand('ALL'); setPage(1); }} style={{ background: 'transparent', border: 'none', color: '#f87171', fontSize: '0.72rem', cursor: 'pointer', textDecoration: 'underline' }}>
                                                Clear Score Band ({scoreBand})
                                            </button>
                                        )}
                                    </div>
                                    <div className="uqe-dist-grid">
                                        {filteredDistribution.map((band) => {
                                            const active = scoreBand === band.key;
                                            const pctBar = band.count > 0 ? Math.max(3, (band.count / maxDistCount) * 100) : 0;
                                            const colors = getScoreBandColor(band.key, band.group);
                                            const share = activeSummary.total > 0 ? ((band.count / activeSummary.total) * 100).toFixed(1) : '0.0';
                                            return (
                                                <button
                                                    key={band.key}
                                                    type="button"
                                                    onClick={() => { setScoreBand(active ? 'ALL' : band.key); setPage(1); }}
                                                    style={{
                                                        textAlign: 'left',
                                                        background: active ? colors.bg : 'rgba(255,255,255,0.02)',
                                                        border: `1px solid ${active ? colors.color : 'rgba(255,255,255,0.08)'}`,
                                                        borderRadius: '8px', padding: '7px 10px', cursor: 'pointer', color: '#f8fafc',
                                                    }}
                                                >
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', fontWeight: 600 }}>
                                                        <span style={{ color: active ? colors.color : '#e2e8f0' }}>{band.label}</span>
                                                        <span style={{ color: active ? colors.color : '#cbd5e1', fontVariantNumeric: 'tabular-nums' }}>
                                                            {band.count.toLocaleString()} <span style={{ fontSize: '0.62rem', color: '#64748b' }}>({share}%)</span>
                                                        </span>
                                                    </div>
                                                    <div style={{ height: '5px', background: 'rgba(255,255,255,0.08)', borderRadius: '999px', marginTop: '5px', overflow: 'hidden' }}>
                                                        <div style={{ height: '100%', width: `${pctBar}%`, background: colors.bar, transition: 'width 0.2s ease' }} />
                                                    </div>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {/* UNIFIED FILTERS & SORTING TOOLBAR */}
                    <div style={{ ...CARD_STYLE, display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        <div className="uqe-filter-grid">
                            <label style={{ fontSize: '0.69rem', color: '#94a3b8', fontWeight: 600 }}>
                                DIFFICULTY CLASSIFICATION
                                <select style={{ ...INPUT_STYLE, marginTop: '4px' }} value={difficultyFilter} onChange={(e) => { setDifficultyFilter(e.target.value); setPage(1); }}>
                                    <option value="ALL">All Classifications</option>
                                    {CANONICAL_DIFFICULTY_LABELS.map((lbl) => (
                                        <option key={lbl} value={lbl}>{lbl}</option>
                                    ))}
                                    <option value="UNSPECIFIED">Unspecified</option>
                                </select>
                            </label>

                            <label style={{ fontSize: '0.69rem', color: '#94a3b8', fontWeight: 600 }}>
                                NUMERICAL SCORE BAND
                                <select style={{ ...INPUT_STYLE, marginTop: '4px' }} value={scoreBand} onChange={(e) => { setScoreBand(e.target.value); setPage(1); }}>
                                    <option value="ALL">All Scores</option>
                                    {SCORE_BANDS.map((b) => (
                                        <option key={b.key} value={b.key}>{b.label}</option>
                                    ))}
                                    <option value="NOT_SCORED">Not Scored</option>
                                    <option value="INVALID_SCORE">Invalid Score</option>
                                </select>
                            </label>

                            <label style={{ fontSize: '0.69rem', color: '#94a3b8', fontWeight: 600 }}>
                                TEST MAPPING
                                <select style={{ ...INPUT_STYLE, marginTop: '4px' }} value={mappingFilter} onChange={(e) => { setMappingFilter(e.target.value); setPage(1); }}>
                                    <option value="ALL">All ({mappingCounts.assigned + mappingCounts.unassigned})</option>
                                    <option value="ASSIGNED">Mapped ({mappingCounts.assigned})</option>
                                    <option value="UNASSIGNED">Unassigned ({mappingCounts.unassigned})</option>
                                </select>
                            </label>

                            <label style={{ fontSize: '0.69rem', color: '#94a3b8', fontWeight: 600 }}>
                                IN TEST
                                <select style={{ ...INPUT_STYLE, marginTop: '4px' }} value={testFilter} onChange={(e) => { setTestFilter(e.target.value); setPage(1); }}>
                                    <option value="ALL">Any Test ({availableTestsList.length})</option>
                                    {availableTestsList.slice(0, 300).map((t) => (
                                        <option key={t.testId} value={t.testId}>[{t.exam || 'TEST'}] {t.title}</option>
                                    ))}
                                </select>
                            </label>

                            <label style={{ fontSize: '0.69rem', color: '#94a3b8', fontWeight: 600 }}>
                                STATUS
                                <select style={{ ...INPUT_STYLE, marginTop: '4px' }} value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
                                    <option value="ALL">All Statuses</option>
                                    {(facets.statuses || []).map((st) => (
                                        <option key={st} value={st}>{st}</option>
                                    ))}
                                    <option value="inactive">Inactive / Archived</option>
                                </select>
                            </label>

                            <label style={{ fontSize: '0.69rem', color: '#94a3b8', fontWeight: 600 }}>
                                SORT BY (FULL DATASET)
                                <select style={{ ...INPUT_STYLE, marginTop: '4px' }} value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}>
                                    {SCORE_SORT_OPTIONS.map((opt) => (
                                        <option key={opt.key} value={opt.key}>{opt.label}</option>
                                    ))}
                                </select>
                            </label>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'flex-end', borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '10px' }}>
                            <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                                <label style={{ fontSize: '0.69rem', color: '#94a3b8', width: '106px' }}>
                                    Min Score
                                    <input type="number" step="any" min="1" max="5" placeholder="1.00" style={{ ...INPUT_STYLE, marginTop: '4px' }} value={minInput} onChange={(e) => setMinInput(e.target.value)} />
                                </label>
                                <label style={{ fontSize: '0.69rem', color: '#94a3b8', width: '106px' }}>
                                    Max Score
                                    <input type="number" step="any" min="1" max="5" placeholder="5.00" style={{ ...INPUT_STYLE, marginTop: '4px' }} value={maxInput} onChange={(e) => setMaxInput(e.target.value)} />
                                </label>
                                <button onClick={handleApplyCustomRange} style={{ background: '#4f46e5', color: '#fff', border: 'none', borderRadius: '8px', padding: '7px 11px', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer' }}>Apply Filter</button>
                                <button onClick={handleClearCustomRange} style={{ background: 'rgba(255,255,255,0.06)', color: '#cbd5e1', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '8px', padding: '7px 11px', fontSize: '0.76rem', cursor: 'pointer' }}>Clear Filter</button>
                            </div>

                            <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-end', flex: 1, minWidth: '220px' }}>
                                <label style={{ fontSize: '0.69rem', color: '#94a3b8', flex: 1 }}>
                                    Search Question Text or Question ID
                                    <input
                                        type="text"
                                        placeholder="Enter text, chapter, or exact Question ID..."
                                        style={{ ...INPUT_STYLE, marginTop: '4px' }}
                                        value={searchInput}
                                        onChange={(e) => setSearchInput(e.target.value)}
                                        onKeyDown={(e) => { if (e.key === 'Enter') { setAppliedSearch(searchInput.trim()); setPage(1); } }}
                                    />
                                </label>
                                <button onClick={() => { setAppliedSearch(searchInput.trim()); setPage(1); }} style={{ background: 'rgba(56,189,248,0.18)', color: '#7dd3fc', border: '1px solid rgba(56,189,248,0.4)', borderRadius: '8px', padding: '7px 12px', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer' }}>
                                    Search
                                </button>
                            </div>

                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.76rem', color: '#fbbf24', cursor: 'pointer', paddingBottom: '6px', fontWeight: 600 }}>
                                <input type="checkbox" checked={mismatchOnly} onChange={(e) => { setMismatchOnly(e.target.checked); setPage(1); }} />
                                ⚠ Mismatches Only ({activeSummary.mismatches})
                            </label>
                        </div>

                        {rangeError && (
                            <div style={{ fontSize: '0.76rem', color: '#fca5a5', background: 'rgba(239,68,68,0.14)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: '6px', padding: '6px 10px' }}>
                                ⚠ {rangeError}
                            </div>
                        )}

                        {activeFilterChips.length > 0 && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                                <span style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 600 }}>Active:</span>
                                {activeFilterChips.map((chip) => (
                                    <button
                                        key={chip.key}
                                        onClick={chip.clear}
                                        style={{
                                            display: 'inline-flex', alignItems: 'center', gap: '5px',
                                            background: 'rgba(99,102,241,0.2)', border: '1px solid rgba(99,102,241,0.45)',
                                            color: '#c7d2fe', borderRadius: '999px', padding: '2px 9px', fontSize: '0.7rem', cursor: 'pointer',
                                        }}
                                    >
                                        <span>{chip.label}</span>
                                        <span style={{ opacity: 0.8 }}>✕</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {error && (
                        <div style={{ ...CARD_STYLE, color: '#fca5a5', borderColor: 'rgba(239,68,68,0.45)' }}>⚠ {error}</div>
                    )}

                    {scoreEditSuccessBanner && (
                        <div style={{ ...CARD_STYLE, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', background: 'rgba(16,185,129,0.14)', borderColor: 'rgba(16,185,129,0.45)', color: '#a7f3d0', fontSize: '0.8rem' }}>
                            <div>
                                ✓ Score updated for <code>{scoreEditSuccessBanner.questionId}</code>:{' '}
                                <strong>{scoreEditSuccessBanner.previousScore ?? 'Not Scored'}</strong> → <strong>{scoreEditSuccessBanner.newScore}</strong>{' '}
                                ({scoreEditSuccessBanner.previousClassification || 'Unspecified'} → <strong>{scoreEditSuccessBanner.newClassification}</strong>)
                                {' · '}Audit ID: <code>{scoreEditSuccessBanner.auditLogId}</code>
                            </div>
                            <button onClick={() => setScoreEditSuccessBanner(null)} style={{ background: 'transparent', border: 'none', color: '#a7f3d0', cursor: 'pointer', fontSize: '0.82rem' }}>✕</button>
                        </div>
                    )}

                    {/* Top Pagination Status Bar */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', fontSize: '0.78rem', color: '#cbd5e1', padding: '0 2px' }}>
                        <div>
                            Showing <strong>{items.length}</strong> of <strong>{pagination.totalItems.toLocaleString()}</strong> matching questions · Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Per page:</span>
                            <select value={limit} onChange={(e) => { setLimit(Number(e.target.value)); setPage(1); }} style={{ ...INPUT_STYLE, width: 'auto', padding: '4px 8px' }}>
                                <option value={25}>25</option>
                                <option value={50}>50</option>
                                <option value={100}>100</option>
                            </select>
                        </div>
                    </div>

                    {/* UNIFIED QUESTION CARDS */}
                    {loading ? (
                        <div style={{ ...CARD_STYLE, textAlign: 'center', padding: '44px', color: '#94a3b8' }}>
                            Loading questions &amp; live score analytics...
                        </div>
                    ) : items.length === 0 ? (
                        <div style={{ ...CARD_STYLE, textAlign: 'center', padding: '44px', color: '#94a3b8' }}>
                            <p style={{ margin: 0, fontSize: '0.96rem' }}>No questions match the selected filters.</p>
                            <button onClick={handleResetAllFilters} style={{ marginTop: '12px', background: 'transparent', border: '1px solid #6366f1', color: '#818cf8', padding: '6px 14px', borderRadius: '8px', cursor: 'pointer', fontSize: '0.8rem' }}>
                                Reset All Filters
                            </button>
                        </div>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                            {items.map((q, idx) => {
                                const qType = (q.type || q.questionType || 'MCQ').toUpperCase();
                                const isAR = qType.includes('ASSERTION');
                                const isNum = qType.includes('NUMERIC');
                                const typeBadgeColor = isAR ? '#f59e0b' : isNum ? '#3b82f6' : '#10b981';
                                const typeBadgeBg = isAR ? 'rgba(245,158,11,0.15)' : isNum ? 'rgba(59,130,246,0.15)' : 'rgba(16,185,129,0.15)';
                                const typeBadgeLabel = isAR ? 'Assertion–Reason' : isNum ? 'Numerical' : 'MCQ';

                                const dMeta = getDifficultyBadgeMeta(q.difficulty);
                                const scoreColors = getScoreIndicatorColor(q);
                                const scoreNum = q.scoreStatus === 'SCORED' ? Number(q.difficultyScore) : null;
                                const scorePct = scoreNum !== null && Number.isFinite(scoreNum) ? Math.min(100, Math.max(0, ((scoreNum - 1) / 4) * 100)) : 0;
                                const displayIdx = (pagination.page - 1) * pagination.limit + idx + 1;

                                return (
                                    <div key={q.id} style={{ background: 'rgba(15,23,42,0.68)', border: `1px solid ${q.isMismatch ? 'rgba(245,158,11,0.45)' : 'rgba(255,255,255,0.08)'}`, borderRadius: '12px', padding: '16px 18px' }}>
                                        {/* Top Metadata & Action Row */}
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px', marginBottom: '10px' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                                                <span style={{ fontSize: '0.84rem', color: '#818cf8', fontWeight: 700 }}>Question #{displayIdx}</span>
                                                <span style={{ fontSize: '0.67rem', color: '#64748b', fontFamily: 'monospace' }}>ID: {q.id}</span>
                                                <span style={{ fontSize: '0.69rem', background: typeBadgeBg, color: typeBadgeColor, border: `1px solid ${typeBadgeColor}44`, padding: '2px 8px', borderRadius: '6px', fontWeight: 700 }}>{typeBadgeLabel}</span>
                                                <span style={{ fontSize: '0.69rem', background: dMeta.bg, color: dMeta.color, border: `1.5px solid ${dMeta.border}`, padding: '2px 8px', borderRadius: '6px', fontWeight: 700 }}>
                                                    {dMeta.emoji} {dMeta.shortLabel}
                                                </span>

                                                {/* Prominent Numerical Difficulty Score Indicator */}
                                                <span
                                                    style={{
                                                        display: 'inline-flex', alignItems: 'center', gap: '6px',
                                                        fontSize: '0.72rem', background: scoreColors.bg, color: scoreColors.color,
                                                        border: `1px solid ${scoreColors.border}`, padding: '2px 9px', borderRadius: '6px',
                                                        fontWeight: 700, fontVariantNumeric: 'tabular-nums',
                                                    }}
                                                    title={q.expectedClassification ? `Expected band: ${q.expectedClassification}` : 'No numeric score in [1.00, 5.00]'}
                                                >
                                                    <span>Difficulty Score: {formatScoreExact(q)}</span>
                                                    {scoreNum !== null && (
                                                        <span style={{ display: 'inline-block', width: '40px', height: '5px', background: 'rgba(255,255,255,0.12)', borderRadius: '999px', overflow: 'hidden' }}>
                                                            <span style={{ display: 'block', height: '100%', width: `${scorePct}%`, background: scoreColors.bar }} />
                                                        </span>
                                                    )}
                                                </span>

                                                {q.isMismatch && (
                                                    <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 7px', borderRadius: '6px', background: 'rgba(245,158,11,0.22)', color: '#fbbf24', border: '1px solid rgba(245,158,11,0.55)' }}>
                                                        ⚠ Mismatch (Expected: {q.expectedClassification})
                                                    </span>
                                                )}

                                                <span style={{ fontSize: '0.66rem', background: 'rgba(255,255,255,0.06)', color: '#94a3b8', padding: '2px 7px', borderRadius: '6px' }}>
                                                    {q.status}
                                                </span>
                                            </div>

                                            {/* Actions */}
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'rgba(15,23,42,0.85)', padding: '3px 7px', borderRadius: '6px', border: `1px solid ${dMeta.border}55` }}>
                                                    <span style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 600 }}>Level:</span>
                                                    <select
                                                        value={dMeta.key === 'UNSPECIFIED' ? '' : dMeta.key}
                                                        onChange={(e) => { if (e.target.value) handleInlineDifficultyChange(q.id, e.target.value); }}
                                                        style={{ background: 'transparent', border: 'none', color: dMeta.color, fontSize: '0.7rem', fontWeight: 700, cursor: 'pointer', outline: 'none' }}
                                                    >
                                                        {dMeta.key === 'UNSPECIFIED' && <option value="" style={{ background: '#0f172a', color: '#94a3b8' }}>Unspecified</option>}
                                                        {difficultyGroups.map((g) => (
                                                            <option key={g.key} value={g.key} style={{ background: '#0f172a', color: g.color }}>{g.emoji} {g.label}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <button onClick={() => openScoreEditor(q)} style={{ background: 'rgba(16,185,129,0.18)', border: '1px solid rgba(16,185,129,0.45)', color: '#6ee7b7', borderRadius: '6px', padding: '4px 9px', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}>Edit Score</button>
                                                <button onClick={() => openScoreHistory(q)} style={{ background: 'rgba(56,189,248,0.14)', border: '1px solid rgba(56,189,248,0.38)', color: '#7dd3fc', borderRadius: '6px', padding: '4px 9px', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer' }}>History</button>
                                                <button onClick={() => openDetail(q)} style={{ background: 'rgba(99,102,241,0.18)', border: '1px solid rgba(99,102,241,0.4)', color: '#c7d2fe', borderRadius: '6px', padding: '4px 9px', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer' }}>Analyze</button>
                                                <button onClick={() => onEditQuestion && onEditQuestion(q)} style={{ background: 'transparent', border: '1px solid #475569', color: '#cbd5e1', borderRadius: '6px', padding: '4px 9px', fontSize: '0.72rem', cursor: 'pointer' }}>Edit</button>
                                                <button onClick={() => handleDeleteQuestion(q)} style={{ background: 'transparent', border: '1px solid rgba(239,68,68,0.45)', color: '#f87171', borderRadius: '6px', padding: '4px 9px', fontSize: '0.72rem', cursor: 'pointer' }}>Delete</button>
                                            </div>
                                        </div>

                                        {/* Hierarchy Breadcrumb */}
                                        <div style={{ fontSize: '0.73rem', color: '#94a3b8', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                            <span style={{ color: '#cbd5e1', fontWeight: 500 }}>{q.subjectProfile || q.subject}</span>
                                            <span>→</span>
                                            <span style={{ color: '#cbd5e1', fontWeight: 500 }}>{q.chapter}</span>
                                            {q.subtopic && q.subtopic !== 'Unspecified' && (
                                                <><span>→</span><span style={{ color: '#2dd4bf', fontWeight: 500 }}>{q.subtopic}</span></>
                                            )}
                                        </div>

                                        {/* Test Mapping Strip */}
                                        <div style={{ margin: '6px 0 10px 0', padding: '7px 10px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                                                <span style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase' }}>🗺️ Test Mapping:</span>
                                                {q.assignedTests && q.assignedTests.length > 0 ? (
                                                    <>
                                                        <button
                                                            type="button"
                                                            onClick={() => onOpenMappingModal && onOpenMappingModal(q)}
                                                            style={{ fontSize: '0.66rem', background: 'rgba(16,185,129,0.15)', color: '#34d399', border: '1px solid rgba(16,185,129,0.35)', padding: '2px 7px', borderRadius: '10px', fontWeight: 700, cursor: 'pointer' }}
                                                        >
                                                            {q.assignedTests.length} {q.assignedTests.length === 1 ? 'Test' : 'Tests'} ↗
                                                        </button>
                                                        {(expandedTestPills[q.id] ? q.assignedTests : q.assignedTests.slice(0, 3)).map((t) => {
                                                            const examColor = t.exam?.includes('NEET') ? '#10b981' : t.exam?.includes('JEE') ? '#3b82f6' : '#8b5cf6';
                                                            return (
                                                                <span key={t.testId} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.69rem', background: 'rgba(30,41,59,0.75)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '6px', padding: '2px 6px', color: '#e2e8f0' }}>
                                                                    <span style={{ fontSize: '0.6rem', fontWeight: 700, color: examColor }}>{t.exam || 'TEST'}</span>
                                                                    <span style={{ maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</span>
                                                                    <button onClick={() => handleInlineUnlink(q.id, t.testId, t.title)} title={`Unlink from ${t.title}`} style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '0 2px', fontSize: '0.7rem' }}>✕</button>
                                                                </span>
                                                            );
                                                        })}
                                                        {q.assignedTests.length > 3 && (
                                                            <button onClick={() => setExpandedTestPills((prev) => ({ ...prev, [q.id]: !prev[q.id] }))} style={{ background: 'transparent', border: 'none', color: '#38bdf8', fontSize: '0.69rem', cursor: 'pointer', textDecoration: 'underline' }}>
                                                                {expandedTestPills[q.id] ? 'Show less' : `+${q.assignedTests.length - 3} more`}
                                                            </button>
                                                        )}
                                                    </>
                                                ) : (
                                                    <span style={{ fontSize: '0.7rem', color: '#64748b', fontStyle: 'italic' }}>Not assigned to any test yet</span>
                                                )}
                                            </div>
                                            <button
                                                onClick={() => onOpenMappingModal && onOpenMappingModal(q)}
                                                style={{ background: 'rgba(99,102,241,0.18)', border: '1px solid rgba(99,102,241,0.4)', color: '#a5b4fc', borderRadius: '6px', padding: '3px 9px', fontSize: '0.7rem', fontWeight: 600, cursor: 'pointer' }}
                                            >
                                                ➕ Map to Test
                                            </button>
                                        </div>

                                        {/* Question Body */}
                                        <div style={{ color: '#f8fafc', lineHeight: 1.5, fontSize: '0.88rem', marginBottom: '8px', whiteSpace: 'pre-line' }}>
                                            {LatexRenderer ? <LatexRenderer text={q.text || q.question} /> : (q.text || q.question)}
                                        </div>

                                        {isNum ? (
                                            <div style={{ marginTop: '8px', padding: '6px 10px', background: 'rgba(59,130,246,0.1)', border: '1px solid rgba(59,130,246,0.3)', borderRadius: '6px', display: 'inline-flex', gap: '6px', fontSize: '0.78rem' }}>
                                                <span style={{ color: '#94a3b8' }}>Correct Numerical Value:</span>
                                                <strong style={{ color: '#60a5fa' }}>{q.correctOption ?? q.correctAnswer}</strong>
                                            </div>
                                        ) : (
                                            q.options && q.options.length > 0 && (
                                                <div className="uqe-options-grid" style={{ marginTop: '8px' }}>
                                                    {q.options.map((opt) => (
                                                        <span key={opt.id} style={{ fontSize: '0.79rem', color: opt.id === q.correctOption ? '#10b981' : '#cbd5e1', fontWeight: opt.id === q.correctOption ? 700 : 400, background: opt.id === q.correctOption ? 'rgba(16,185,129,0.1)' : 'transparent', padding: '4px 8px', borderRadius: '6px' }}>
                                                            ({String(opt.id).toUpperCase()}) {LatexRenderer ? <LatexRenderer text={opt.text} /> : opt.text}
                                                        </span>
                                                    ))}
                                                </div>
                                            )
                                        )}

                                        {q.explanation && (
                                            <div style={{ marginTop: '9px', paddingTop: '7px', borderTop: '1px dashed rgba(255,255,255,0.06)', fontSize: '0.78rem', color: '#94a3b8', lineHeight: 1.4 }}>
                                                <span style={{ color: '#818cf8', fontWeight: 600 }}>Explanation: </span>
                                                {LatexRenderer ? <LatexRenderer text={q.explanation} /> : q.explanation}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {/* Bottom Pagination */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', paddingTop: '6px' }}>
                        <button
                            disabled={page <= 1}
                            onClick={() => setPage((p) => Math.max(1, p - 1))}
                            style={{ ...INPUT_STYLE, width: 'auto', cursor: page <= 1 ? 'not-allowed' : 'pointer', opacity: page <= 1 ? 0.45 : 1 }}
                        >
                            ← Previous
                        </button>
                        <span style={{ fontSize: '0.78rem', color: '#94a3b8', fontVariantNumeric: 'tabular-nums' }}>
                            Page {pagination.page} of {pagination.totalPages} ({pagination.totalItems.toLocaleString()} matching)
                        </span>
                        <button
                            disabled={page >= pagination.totalPages}
                            onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                            style={{ ...INPUT_STYLE, width: 'auto', cursor: page >= pagination.totalPages ? 'not-allowed' : 'pointer', opacity: page >= pagination.totalPages ? 0.45 : 1 }}
                        >
                            Next →
                        </button>
                    </div>
                </div>
            </div>

            {/* EDIT DIFFICULTY SCORE Modal (Atomic, Audited, Canonical Classification Sync) */}
            {scoreEditQuestion && (
                <div onClick={closeScoreEditor} style={{ position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.82)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
                    <div onClick={(e) => e.stopPropagation()} style={{ background: '#0f172a', border: '1px solid rgba(16,185,129,0.35)', borderRadius: '14px', maxWidth: '560px', width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: '20px', color: '#f8fafc' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', gap: '8px' }}>
                            <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#6ee7b7' }}>✎ Edit Difficulty Score</h3>
                            <button onClick={closeScoreEditor} disabled={scoreEditSaving} style={{ background: 'transparent', border: '1px solid rgba(255,255,255,0.2)', color: '#cbd5e1', borderRadius: '6px', padding: '4px 10px', fontSize: '0.76rem', cursor: 'pointer' }}>
                                Cancel
                            </button>
                        </div>

                        {/* Read-only Question Context */}
                        <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '10px', padding: '12px', marginBottom: '14px', fontSize: '0.78rem', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                            <div style={{ gridColumn: '1 / -1' }}><span style={{ color: '#94a3b8' }}>Question ID:</span> <code style={{ color: '#e2e8f0' }}>{scoreEditQuestion.id}</code></div>
                            <div><span style={{ color: '#94a3b8' }}>Subject:</span> <strong style={{ color: '#e2e8f0' }}>{scoreEditQuestion.subjectProfile || scoreEditQuestion.subject}</strong></div>
                            <div><span style={{ color: '#94a3b8' }}>Chapter:</span> <strong style={{ color: '#e2e8f0' }}>{scoreEditQuestion.chapter}</strong></div>
                            <div style={{ gridColumn: '1 / -1' }}><span style={{ color: '#94a3b8' }}>Subtopic:</span> <strong style={{ color: '#2dd4bf' }}>{scoreEditQuestion.subtopic || 'Unspecified'}</strong></div>
                            <div><span style={{ color: '#94a3b8' }}>Existing Score:</span> <strong style={{ color: '#7dd3fc' }}>{formatScoreExact(scoreEditQuestion)}</strong></div>
                            <div><span style={{ color: '#94a3b8' }}>Existing Classification:</span> <strong style={{ color: '#fbbf24' }}>{scoreEditQuestion.difficulty || 'Unspecified'}</strong></div>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            <label style={{ fontSize: '0.76rem', color: '#cbd5e1', fontWeight: 600 }}>
                                New Difficulty Score (1.00–5.00, up to 2 decimal places)
                                <input
                                    type="text"
                                    inputMode="decimal"
                                    placeholder="e.g. 2.45"
                                    value={scoreEditInput}
                                    onChange={(e) => { setScoreEditInput(e.target.value); setScoreEditError(''); setScoreEditConflict(false); }}
                                    style={{ ...INPUT_STYLE, marginTop: '5px', fontSize: '0.96rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
                                    disabled={scoreEditSaving}
                                    autoFocus
                                />
                            </label>

                            {liveScoreEditValidation.ok && (
                                <div style={{ background: 'rgba(56,189,248,0.12)', border: '1px solid rgba(56,189,248,0.35)', borderRadius: '8px', padding: '9px 12px', fontSize: '0.78rem', color: '#e0f2fe' }}>
                                    Auto-updated Classification: <strong>{liveScoreEditValidation.classification}</strong> · Target Band: <strong>{liveScoreEditValidation.bandKey}</strong>
                                </div>
                            )}

                            {!liveScoreEditValidation.ok && liveScoreEditValidation.error && (
                                <div style={{ fontSize: '0.76rem', color: '#fca5a5', background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: '6px', padding: '6px 10px' }}>
                                    ⚠ {liveScoreEditValidation.error}
                                </div>
                            )}

                            <label style={{ fontSize: '0.76rem', color: '#cbd5e1', fontWeight: 600 }}>
                                Reason for Modification <span style={{ color: '#f87171' }}>*</span> (mandatory audit log)
                                <textarea
                                    rows={3}
                                    maxLength={500}
                                    placeholder="Explain why this score is being adjusted (e.g., recalibrated after faculty review of calculation steps)."
                                    value={scoreEditReason}
                                    onChange={(e) => { setScoreEditReason(e.target.value); setScoreEditError(''); }}
                                    style={{ ...INPUT_STYLE, marginTop: '5px', resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.4 }}
                                    disabled={scoreEditSaving}
                                />
                                <span style={{ display: 'block', textAlign: 'right', fontSize: '0.68rem', color: '#64748b', marginTop: '2px' }}>
                                    {scoreEditReason.trim().length}/500
                                </span>
                            </label>

                            {scoreEditError && (
                                <div style={{ fontSize: '0.78rem', color: '#fca5a5', background: 'rgba(239,68,68,0.16)', border: '1px solid rgba(239,68,68,0.45)', borderRadius: '8px', padding: '8px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                    <span>⚠ {scoreEditError}</span>
                                    {scoreEditConflict && (
                                        <button
                                            onClick={() => { closeScoreEditor(); setForceCacheBust(true); setLocalRefreshTick((t) => t + 1); }}
                                            style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.25)', color: '#fff', borderRadius: '6px', padding: '4px 9px', fontSize: '0.72rem', cursor: 'pointer' }}
                                        >
                                            Refresh Question
                                        </button>
                                    )}
                                </div>
                            )}

                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px', gap: '8px', flexWrap: 'wrap' }}>
                                <button
                                    type="button"
                                    onClick={() => { const q = scoreEditQuestion; closeScoreEditor(); openScoreHistory(q); }}
                                    style={{ background: 'transparent', border: '1px solid rgba(56,189,248,0.4)', color: '#7dd3fc', borderRadius: '8px', padding: '7px 12px', fontSize: '0.76rem', cursor: 'pointer' }}
                                >
                                    View Modification History
                                </button>
                                <div style={{ display: 'flex', gap: '8px' }}>
                                    <button type="button" onClick={closeScoreEditor} disabled={scoreEditSaving} style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.16)', color: '#cbd5e1', borderRadius: '8px', padding: '8px 14px', fontSize: '0.8rem', cursor: 'pointer' }}>
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleSaveScoreEdit}
                                        disabled={scoreEditSaving || !liveScoreEditValidation.ok || scoreEditReason.trim().length < 3}
                                        style={{
                                            background: (!liveScoreEditValidation.ok || scoreEditReason.trim().length < 3 || scoreEditSaving) ? 'rgba(16,185,129,0.25)' : '#059669',
                                            color: '#fff', border: 'none', borderRadius: '8px', padding: '8px 16px', fontSize: '0.8rem', fontWeight: 700,
                                            cursor: (!liveScoreEditValidation.ok || scoreEditReason.trim().length < 3 || scoreEditSaving) ? 'not-allowed' : 'pointer',
                                        }}
                                    >
                                        {scoreEditSaving ? 'Saving…' : 'Save Changes'}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* SCORE MODIFICATION HISTORY Modal (Immutable Audit Log) */}
            {historyQuestion && (
                <div onClick={() => setHistoryQuestion(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.82)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
                    <div onClick={(e) => e.stopPropagation()} style={{ background: '#0f172a', border: '1px solid rgba(56,189,248,0.35)', borderRadius: '14px', maxWidth: '720px', width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: '20px', color: '#f8fafc' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '8px' }}>
                            <div>
                                <h3 style={{ margin: 0, fontSize: '1.02rem', color: '#7dd3fc' }}>Score Modification History</h3>
                                <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '2px' }}>Question ID: <code>{historyQuestion.id}</code> · Immutable Audit Log</div>
                            </div>
                            <button onClick={() => setHistoryQuestion(null)} style={{ background: 'transparent', border: '1px solid rgba(255,255,255,0.2)', color: '#cbd5e1', borderRadius: '6px', padding: '4px 10px', fontSize: '0.76rem', cursor: 'pointer' }}>
                                Close
                            </button>
                        </div>

                        {historyLoading ? (
                            <div style={{ padding: '24px', textAlign: 'center', color: '#94a3b8', fontSize: '0.84rem' }}>Loading audit history…</div>
                        ) : historyError ? (
                            <div style={{ padding: '12px', color: '#fca5a5', background: 'rgba(239,68,68,0.14)', borderRadius: '8px', fontSize: '0.8rem' }}>⚠ {historyError}</div>
                        ) : historyEntries.length === 0 ? (
                            <div style={{ padding: '24px', textAlign: 'center', color: '#94a3b8', fontSize: '0.84rem' }}>No score modifications have been recorded for this question yet.</div>
                        ) : (
                            <div style={{ overflowX: 'auto' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem', minWidth: '580px' }}>
                                    <thead>
                                        <tr style={{ background: 'rgba(30,41,59,0.85)', textAlign: 'left', color: '#94a3b8' }}>
                                            <th style={{ padding: '8px' }}>Timestamp</th>
                                            <th style={{ padding: '8px' }}>Admin</th>
                                            <th style={{ padding: '8px' }}>Score Change</th>
                                            <th style={{ padding: '8px' }}>Classification Change</th>
                                            <th style={{ padding: '8px' }}>Reason &amp; Source</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {historyEntries.map((entry) => (
                                            <tr key={entry.id} style={{ borderTop: '1px solid rgba(255,255,255,0.08)', verticalAlign: 'top' }}>
                                                <td style={{ padding: '8px', whiteSpace: 'nowrap', color: '#cbd5e1' }}>{entry.modifiedAt ? new Date(entry.modifiedAt).toLocaleString() : '—'}</td>
                                                <td style={{ padding: '8px', color: '#e2e8f0' }}>{entry.adminEmail || entry.adminId || 'Unknown'}</td>
                                                <td style={{ padding: '8px', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                                                    <span style={{ color: '#94a3b8' }}>{entry.previousScore ?? 'Not Scored'}</span>
                                                    {' → '}
                                                    <strong style={{ color: '#6ee7b7' }}>{entry.newScore}</strong>
                                                </td>
                                                <td style={{ padding: '8px', whiteSpace: 'nowrap' }}>
                                                    <span style={{ color: '#94a3b8' }}>{entry.previousClassification || 'Unspecified'}</span>
                                                    {' → '}
                                                    <strong style={{ color: '#fbbf24' }}>{entry.newClassification}</strong>
                                                </td>
                                                <td style={{ padding: '8px', color: '#cbd5e1', maxWidth: '240px', wordBreak: 'break-word' }}>
                                                    <div>{entry.reason}</div>
                                                    {entry.source?.ip && <div style={{ fontSize: '0.66rem', color: '#64748b', marginTop: '3px' }}>IP: {entry.source.ip} · {entry.source.channel}</div>}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Individual Question DIFFICULTY ANALYSIS Modal */}
            {selectedQuestion && (
                <div onClick={() => setSelectedQuestion(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.78)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
                    <div onClick={(e) => e.stopPropagation()} style={{ background: '#0f172a', border: '1px solid rgba(255,255,255,0.14)', borderRadius: '14px', maxWidth: '640px', width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: '20px', color: '#f8fafc' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '8px' }}>
                            <h3 style={{ margin: 0, fontSize: '1.02rem' }}>DIFFICULTY ANALYSIS</h3>
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                <button onClick={() => { const q = selectedQuestion; setSelectedQuestion(null); openScoreEditor(q); }} style={{ background: 'rgba(16,185,129,0.2)', border: '1px solid rgba(16,185,129,0.5)', color: '#6ee7b7', borderRadius: '6px', padding: '4px 10px', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer' }}>
                                    Edit Score
                                </button>
                                <button onClick={() => { const q = selectedQuestion; setSelectedQuestion(null); openScoreHistory(q); }} style={{ background: 'rgba(56,189,248,0.16)', border: '1px solid rgba(56,189,248,0.42)', color: '#7dd3fc', borderRadius: '6px', padding: '4px 10px', fontSize: '0.76rem', cursor: 'pointer' }}>
                                    History
                                </button>
                                {onEditQuestion && (
                                    <button onClick={() => { const q = selectedQuestion; setSelectedQuestion(null); onEditQuestion(q); }} style={{ background: 'rgba(99,102,241,0.2)', border: '1px solid rgba(99,102,241,0.5)', color: '#c7d2fe', borderRadius: '6px', padding: '4px 10px', fontSize: '0.76rem', cursor: 'pointer' }}>
                                        Open Editor
                                    </button>
                                )}
                                <button onClick={() => setSelectedQuestion(null)} style={{ background: 'transparent', border: '1px solid rgba(255,255,255,0.2)', color: '#cbd5e1', borderRadius: '6px', padding: '4px 10px', fontSize: '0.76rem', cursor: 'pointer' }}>
                                    Close
                                </button>
                            </div>
                        </div>

                        {selectedQuestion.isMismatch && (
                            <div style={{ background: 'rgba(245,158,11,0.18)', border: '1px solid rgba(245,158,11,0.5)', color: '#fde68a', borderRadius: '8px', padding: '10px 12px', fontSize: '0.79rem', marginBottom: '12px' }}>
                                ⚠ <strong>Score / Classification Mismatch:</strong> Stored score <code>{selectedQuestion.scoreDisplay}</code> maps to <strong>{selectedQuestion.expectedClassification}</strong>, while stored difficulty label is <strong>{selectedQuestion.difficulty || 'Unspecified'}</strong>. Read-only warning — no automatic overwrite performed.
                            </div>
                        )}

                        <div style={{ fontSize: '0.84rem', color: '#e2e8f0', background: 'rgba(255,255,255,0.03)', borderRadius: '8px', padding: '10px 12px', marginBottom: '14px', lineHeight: 1.5 }}>
                            {LatexRenderer ? <LatexRenderer text={selectedQuestion.text || selectedQuestion.question} /> : (selectedQuestion.text || selectedQuestion.question)}
                        </div>

                        {detailLoading && <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginBottom: '8px' }}>Refreshing metadata...</div>}

                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.79rem' }}>
                            <tbody>
                                {[
                                    ['Question ID', selectedQuestion.id],
                                    ['Numerical Score', formatScoreExact(selectedQuestion)],
                                    ['Difficulty Classification', selectedQuestion.difficulty || 'Unspecified'],
                                    ['Score Status', selectedQuestion.scoreStatus === 'SCORED' ? 'Scored' : selectedQuestion.scoreStatus === 'NOT_SCORED' ? 'Not Scored' : 'Invalid'],
                                    ['Expected Classification', selectedQuestion.expectedClassification || 'N/A'],
                                    ['Classification Match', selectedQuestion.classificationMatch],
                                    ['Score Precision', selectedQuestion.scorePrecision === null ? 'N/A' : `${selectedQuestion.scorePrecision} decimal place(s)`],
                                    ['Test Mappings', selectedQuestion.assignedTests?.length ? `${selectedQuestion.assignedTests.length} test(s)` : 'Unassigned'],
                                    ['Last Updated', selectedQuestion.updatedAt ? new Date(selectedQuestion.updatedAt).toISOString() : 'Not recorded'],
                                    ['Scoring Metadata', selectedQuestion.scoringMetadata ? JSON.stringify(selectedQuestion.scoringMetadata) : 'None stored'],
                                ].map(([k, v]) => (
                                    <tr key={k} style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                                        <td style={{ padding: '7px 6px', color: '#94a3b8', width: '40%', fontWeight: 600 }}>{k}</td>
                                        <td style={{ padding: '7px 6px', color: '#f8fafc', wordBreak: 'break-word' }}>{String(v)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
}
