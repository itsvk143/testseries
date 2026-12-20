'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
    SCORE_BANDS,
    SCORE_SORT_OPTIONS,
    CANONICAL_DIFFICULTY_LABELS,
    validateCustomScoreRange,
} from '../../lib/difficultyScore';
import { getDifficultyBadgeMeta } from '../../lib/difficulty';

const CARD_STYLE = {
    background: 'rgba(15, 23, 42, 0.72)',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: '10px',
    padding: '12px 14px',
};

const INPUT_STYLE = {
    background: 'rgba(15, 23, 42, 0.9)',
    border: '1px solid rgba(255, 255, 255, 0.14)',
    color: '#f8fafc',
    borderRadius: '8px',
    padding: '7px 10px',
    fontSize: '0.82rem',
    outline: 'none',
    width: '100%',
};

function ScoreStatusBadge({ item }) {
    if (item.scoreStatus === 'NOT_SCORED') {
        return <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '6px', background: 'rgba(148,163,184,0.16)', color: '#94a3b8', border: '1px solid rgba(148,163,184,0.35)', fontWeight: 600 }}>Not Scored</span>;
    }
    if (item.scoreStatus === 'INVALID_SCORE') {
        return <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '6px', background: 'rgba(239,68,68,0.18)', color: '#fca5a5', border: '1px solid rgba(239,68,68,0.45)', fontWeight: 700 }}>Invalid Score</span>;
    }
    const meta = getDifficultyBadgeMeta(item.expectedClassification);
    return (
        <span style={{ fontSize: '0.88rem', fontWeight: 700, color: meta.color, fontVariantNumeric: 'tabular-nums' }}>
            {item.scoreDisplay}
        </span>
    );
}

function ClassificationBadge({ difficulty, isMismatch }) {
    const meta = getDifficultyBadgeMeta(difficulty);
    return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <span style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: '6px',
                background: meta.bg,
                color: meta.color,
                border: `1px solid ${meta.border}55`,
                whiteSpace: 'nowrap',
            }}>
                {meta.emoji} {difficulty || 'Unspecified'}
            </span>
            {isMismatch && (
                <span
                    title="Stored difficulty label disagrees with expected canonical band for difficultyScore"
                    style={{
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        padding: '2px 6px',
                        borderRadius: '5px',
                        background: 'rgba(245, 158, 11, 0.2)',
                        color: '#fbbf24',
                        border: '1px solid rgba(245, 158, 11, 0.5)',
                        whiteSpace: 'nowrap',
                    }}
                >
                    ⚠ Mismatch
                </span>
            )}
        </span>
    );
}

export default function DifficultyScorePanel() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [items, setItems] = useState([]);
    const [pagination, setPagination] = useState({ page: 1, limit: 25, totalItems: 0, totalPages: 1 });
    const [wholeBankSummary, setWholeBankSummary] = useState(null);
    const [wholeBankDistribution, setWholeBankDistribution] = useState([]);
    const [filteredSummary, setFilteredSummary] = useState(null);
    const [facets, setFacets] = useState({ subjects: [], chapters: [], subtopics: [], questionTypes: [], statuses: [] });
    const [timingsMs, setTimingsMs] = useState(null);

    // Filter state
    const [subject, setSubject] = useState('ALL');
    const [chapter, setChapter] = useState('ALL');
    const [subtopic, setSubtopic] = useState('ALL');
    const [difficulty, setDifficulty] = useState('ALL');
    const [status, setStatus] = useState('ALL');
    const [qType, setQType] = useState('ALL');
    const [scoreBand, setScoreBand] = useState('ALL');
    const [minInput, setMinInput] = useState('');
    const [maxInput, setMaxInput] = useState('');
    const [appliedCustomRange, setAppliedCustomRange] = useState({ min: '', max: '' });
    const [rangeError, setRangeError] = useState('');
    const [mismatchOnly, setMismatchOnly] = useState(false);
    const [searchInput, setSearchInput] = useState('');
    const [appliedSearch, setAppliedSearch] = useState('');
    const [sort, setSort] = useState('score_asc');
    const [page, setPage] = useState(1);

    // Detail modal state
    const [selectedQuestion, setSelectedQuestion] = useState(null);
    const [detailLoading, setDetailLoading] = useState(false);

    const fetchScores = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const params = new URLSearchParams({
                page: String(page),
                limit: '25',
                subject,
                chapter,
                subtopic,
                difficulty,
                status,
                type: qType,
                scoreBand,
                sort,
                mismatchOnly: String(mismatchOnly),
                includeAnalytics: 'true',
            });
            if (appliedCustomRange.min !== '') params.set('minScore', appliedCustomRange.min);
            if (appliedCustomRange.max !== '') params.set('maxScore', appliedCustomRange.max);
            if (appliedSearch) params.set('search', appliedSearch);

            const res = await fetch(`/api/admin/difficulty-scores?${params.toString()}`, { cache: 'no-store' });
            const data = await res.json();
            if (!res.ok) {
                setError(data?.error || `Request failed (${res.status})`);
                setItems([]);
                return;
            }
            setItems(data.items || []);
            setPagination(data.pagination || { page: 1, limit: 25, totalItems: 0, totalPages: 1 });
            if (data.wholeBankSummary) setWholeBankSummary(data.wholeBankSummary);
            if (data.wholeBankDistribution) setWholeBankDistribution(data.wholeBankDistribution);
            setFilteredSummary(data.filteredSummary || null);
            if (data.facets) setFacets(data.facets);
            setTimingsMs(data.timingsMs || null);
        } catch (err) {
            setError(String(err.message || 'Network error'));
        } finally {
            setLoading(false);
        }
    }, [page, subject, chapter, subtopic, difficulty, status, qType, scoreBand, sort, mismatchOnly, appliedCustomRange, appliedSearch]);

    useEffect(() => {
        fetchScores();
    }, [fetchScores]);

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

    const handleResetAll = () => {
        setSubject('ALL');
        setChapter('ALL');
        setSubtopic('ALL');
        setDifficulty('ALL');
        setStatus('ALL');
        setQType('ALL');
        setScoreBand('ALL');
        setMinInput('');
        setMaxInput('');
        setRangeError('');
        setAppliedCustomRange({ min: '', max: '' });
        setMismatchOnly(false);
        setSearchInput('');
        setAppliedSearch('');
        setSort('score_asc');
        setPage(1);
    };

    const toggleHeaderSort = () => {
        setSort((prev) => (prev === 'score_asc' ? 'score_desc' : 'score_asc'));
        setPage(1);
    };

    const maxDistCount = Math.max(1, ...wholeBankDistribution.map((d) => d.count));

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', color: '#f8fafc' }}>
            {/* Header Banner */}
            <div style={{ ...CARD_STYLE, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                    <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700 }}>
                        📊 Question Difficulty Score Analytics &amp; Browser
                    </h2>
                    <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '4px' }}>
                        Admin-Only · Read-Only (zero question-bank writes) · Exact stored precision (no rounding)
                        {timingsMs && <span> · Query: {timingsMs.query} ms</span>}
                    </div>
                </div>
                <button
                    onClick={handleResetAll}
                    style={{
                        background: 'rgba(239,68,68,0.14)',
                        border: '1px solid rgba(239,68,68,0.4)',
                        color: '#fca5a5',
                        borderRadius: '8px',
                        padding: '6px 12px',
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                        fontWeight: 600,
                    }}
                >
                    Reset All Filters
                </button>
            </div>

            {/* Whole-Bank Summary Cards */}
            {wholeBankSummary && (
                <div>
                    <div style={{ fontSize: '0.74rem', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px', fontWeight: 600 }}>
                        Whole Question Bank Summary (Unfiltered)
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: '10px' }}>
                        {[
                            { label: 'Total Questions', value: wholeBankSummary.total, color: '#818cf8' },
                            { label: 'Scored', value: wholeBankSummary.scored, color: '#38bdf8' },
                            { label: 'Unscored', value: wholeBankSummary.notScored, color: '#94a3b8' },
                            { label: 'Invalid Scores', value: wholeBankSummary.invalid, color: '#f87171' },
                            { label: 'Easy', value: wholeBankSummary.Easy, color: '#34d399' },
                            { label: 'Moderate', value: wholeBankSummary.Moderate, color: '#fbbf24' },
                            { label: 'Difficult', value: wholeBankSummary.Difficult, color: '#f87171' },
                            { label: 'Very Difficult', value: wholeBankSummary['Very Difficult'], color: '#fb923c' },
                            { label: 'Extremely Difficult', value: wholeBankSummary['Extremely Difficult'], color: '#c084fc' },
                            { label: 'Mismatches', value: wholeBankSummary.mismatches, color: '#f59e0b' },
                        ].map((c) => (
                            <div key={c.label} style={CARD_STYLE}>
                                <div style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 600 }}>{c.label}</div>
                                <div style={{ fontSize: '1.25rem', fontWeight: 700, color: c.color, marginTop: '3px', fontVariantNumeric: 'tabular-nums' }}>
                                    {Number(c.value || 0).toLocaleString()}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Interactive Granular Score Distribution */}
            {wholeBankDistribution.length > 0 && (
                <div style={CARD_STYLE}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                        <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#e2e8f0' }}>
                            Granular Score Distribution (Click any band to filter — Whole Question Bank)
                        </div>
                        {scoreBand !== 'ALL' && (
                            <button
                                onClick={() => { setScoreBand('ALL'); setPage(1); }}
                                style={{ background: 'transparent', border: 'none', color: '#f87171', fontSize: '0.74rem', cursor: 'pointer', textDecoration: 'underline' }}
                            >
                                Clear Band Filter ({scoreBand})
                            </button>
                        )}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '8px' }}>
                        {wholeBankDistribution.map((band) => {
                            const active = scoreBand === band.key;
                            const pctBar = band.count > 0 ? Math.max(3, (band.count / maxDistCount) * 100) : 0;
                            return (
                                <button
                                    key={band.key}
                                    onClick={() => { setScoreBand(active ? 'ALL' : band.key); setPage(1); }}
                                    style={{
                                        textAlign: 'left',
                                        background: active ? 'rgba(99,102,241,0.22)' : 'rgba(255,255,255,0.025)',
                                        border: `1px solid ${active ? '#818cf8' : 'rgba(255,255,255,0.08)'}`,
                                        borderRadius: '8px',
                                        padding: '8px 10px',
                                        cursor: 'pointer',
                                        color: '#f8fafc',
                                    }}
                                >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', fontWeight: 600 }}>
                                        <span>{band.label}</span>
                                        <span style={{ color: active ? '#a5b4fc' : '#cbd5e1', fontVariantNumeric: 'tabular-nums' }}>
                                            {band.count.toLocaleString()}
                                        </span>
                                    </div>
                                    <div style={{ height: '5px', background: 'rgba(255,255,255,0.08)', borderRadius: '999px', marginTop: '6px', overflow: 'hidden' }}>
                                        <div style={{ height: '100%', width: `${pctBar}%`, background: active ? '#818cf8' : band.key === 'INVALID_SCORE' ? '#ef4444' : band.key === 'NOT_SCORED' ? '#64748b' : '#38bdf8' }} />
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Filters Toolbar */}
            <div style={{ ...CARD_STYLE, display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px' }}>
                    <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                        FILTER BY DIFFICULTY SCORE
                        <select style={{ ...INPUT_STYLE, marginTop: '4px' }} value={scoreBand} onChange={(e) => { setScoreBand(e.target.value); setPage(1); }}>
                            <option value="ALL">All Scores</option>
                            {SCORE_BANDS.map((b) => (
                                <option key={b.key} value={b.key}>{b.label}</option>
                            ))}
                            <option value="NOT_SCORED">Not Scored</option>
                            <option value="INVALID_SCORE">Invalid Score</option>
                        </select>
                    </label>

                    <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                        FILTER BY DIFFICULTY
                        <select style={{ ...INPUT_STYLE, marginTop: '4px' }} value={difficulty} onChange={(e) => { setDifficulty(e.target.value); setPage(1); }}>
                            <option value="ALL">All</option>
                            {CANONICAL_DIFFICULTY_LABELS.map((lbl) => (
                                <option key={lbl} value={lbl}>{lbl}</option>
                            ))}
                        </select>
                    </label>

                    <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                        Subject
                        <select style={{ ...INPUT_STYLE, marginTop: '4px' }} value={subject} onChange={(e) => { setSubject(e.target.value); setChapter('ALL'); setSubtopic('ALL'); setPage(1); }}>
                            <option value="ALL">All Subjects</option>
                            {(facets.subjects || []).map((s) => (
                                <option key={s} value={s}>{s}</option>
                            ))}
                        </select>
                    </label>

                    <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                        Chapter
                        <select style={{ ...INPUT_STYLE, marginTop: '4px' }} value={chapter} onChange={(e) => { setChapter(e.target.value); setSubtopic('ALL'); setPage(1); }}>
                            <option value="ALL">All Chapters</option>
                            {(facets.chapters || []).map((c) => (
                                <option key={c} value={c}>{c}</option>
                            ))}
                        </select>
                    </label>

                    <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                        Subtopic
                        <select style={{ ...INPUT_STYLE, marginTop: '4px' }} value={subtopic} onChange={(e) => { setSubtopic(e.target.value); setPage(1); }}>
                            <option value="ALL">All Subtopics</option>
                            {(facets.subtopics || []).map((st) => (
                                <option key={st} value={st}>{st}</option>
                            ))}
                        </select>
                    </label>

                    <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                        Status
                        <select style={{ ...INPUT_STYLE, marginTop: '4px' }} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
                            <option value="ALL">All Statuses</option>
                            {(facets.statuses || []).map((st) => (
                                <option key={st} value={st}>{st}</option>
                            ))}
                            <option value="inactive">Inactive / Archived</option>
                        </select>
                    </label>

                    <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                        Question Type
                        <select style={{ ...INPUT_STYLE, marginTop: '4px' }} value={qType} onChange={(e) => { setQType(e.target.value); setPage(1); }}>
                            <option value="ALL">All Types</option>
                            {(facets.questionTypes || []).map((t) => (
                                <option key={t} value={t}>{t}</option>
                            ))}
                        </select>
                    </label>

                    <label style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                        Sort By
                        <select style={{ ...INPUT_STYLE, marginTop: '4px' }} value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}>
                            {SCORE_SORT_OPTIONS.map((opt) => (
                                <option key={opt.key} value={opt.key}>{opt.label}</option>
                            ))}
                        </select>
                    </label>
                </div>

                {/* Custom Score Range + Search + Mismatch toggle */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'flex-end', borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '12px' }}>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                        <label style={{ fontSize: '0.72rem', color: '#94a3b8', width: '115px' }}>
                            Min Score (1–5)
                            <input
                                type="number"
                                step="any"
                                min="1"
                                max="5"
                                placeholder="1.00"
                                style={{ ...INPUT_STYLE, marginTop: '4px' }}
                                value={minInput}
                                onChange={(e) => setMinInput(e.target.value)}
                            />
                        </label>
                        <label style={{ fontSize: '0.72rem', color: '#94a3b8', width: '115px' }}>
                            Max Score (1–5)
                            <input
                                type="number"
                                step="any"
                                min="1"
                                max="5"
                                placeholder="5.00"
                                style={{ ...INPUT_STYLE, marginTop: '4px' }}
                                value={maxInput}
                                onChange={(e) => setMaxInput(e.target.value)}
                            />
                        </label>
                        <button
                            onClick={handleApplyCustomRange}
                            style={{ background: '#4f46e5', color: 'white', border: 'none', borderRadius: '8px', padding: '8px 12px', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}
                        >
                            Apply Filter
                        </button>
                        <button
                            onClick={handleClearCustomRange}
                            style={{ background: 'rgba(255,255,255,0.06)', color: '#cbd5e1', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '8px', padding: '8px 12px', fontSize: '0.78rem', cursor: 'pointer' }}
                        >
                            Clear Filter
                        </button>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end', flex: 1, minWidth: '220px' }}>
                        <label style={{ fontSize: '0.72rem', color: '#94a3b8', flex: 1 }}>
                            Search (question text, chapter, ID)
                            <input
                                type="text"
                                placeholder="Search..."
                                style={{ ...INPUT_STYLE, marginTop: '4px' }}
                                value={searchInput}
                                onChange={(e) => setSearchInput(e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Enter') { setAppliedSearch(searchInput.trim()); setPage(1); } }}
                            />
                        </label>
                        <button
                            onClick={() => { setAppliedSearch(searchInput.trim()); setPage(1); }}
                            style={{ background: 'rgba(56,189,248,0.18)', color: '#7dd3fc', border: '1px solid rgba(56,189,248,0.4)', borderRadius: '8px', padding: '8px 12px', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}
                        >
                            Search
                        </button>
                    </div>

                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: '#fbbf24', cursor: 'pointer', paddingBottom: '7px' }}>
                        <input
                            type="checkbox"
                            checked={mismatchOnly}
                            onChange={(e) => { setMismatchOnly(e.target.checked); setPage(1); }}
                        />
                        Mismatches Only
                    </label>
                </div>

                {rangeError && (
                    <div style={{ fontSize: '0.78rem', color: '#fca5a5', background: 'rgba(239,68,68,0.14)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: '6px', padding: '6px 10px' }}>
                        ⚠ {rangeError}
                    </div>
                )}
            </div>

            {/* Filtered Results Bar */}
            {filteredSummary && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', fontSize: '0.8rem', color: '#cbd5e1' }}>
                    <div>
                        <strong>Filtered Results:</strong> {filteredSummary.total.toLocaleString()} questions
                        {' · '}Scored: {filteredSummary.scored.toLocaleString()}
                        {' · '}Unscored: {filteredSummary.notScored.toLocaleString()}
                        {' · '}Invalid: {filteredSummary.invalid.toLocaleString()}
                        {' · '}Mismatches: <span style={{ color: '#fbbf24' }}>{filteredSummary.mismatches.toLocaleString()}</span>
                    </div>
                    <div>
                        Page {pagination.page} of {pagination.totalPages}
                    </div>
                </div>
            )}

            {error && (
                <div style={{ ...CARD_STYLE, color: '#fca5a5', borderColor: 'rgba(239,68,68,0.45)' }}>
                    ⚠ {error}
                </div>
            )}

            {/* Responsive Question Table */}
            <div style={{ ...CARD_STYLE, padding: 0, overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', minWidth: '760px' }}>
                    <thead>
                        <tr style={{ background: 'rgba(30,41,59,0.85)', textAlign: 'left', color: '#94a3b8', fontSize: '0.72rem', textTransform: 'uppercase' }}>
                            <th style={{ padding: '10px 12px' }}>Question</th>
                            <th style={{ padding: '10px 12px' }}>Subject / Chapter</th>
                            <th
                                style={{ padding: '10px 12px', cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}
                                onClick={toggleHeaderSort}
                                title="Click to toggle ascending / descending numeric sort"
                            >
                                Difficulty Score {sort === 'score_asc' ? '▲' : sort === 'score_desc' ? '▼' : '↕'}
                            </th>
                            <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Difficulty Classification</th>
                            <th style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <tr>
                                <td colSpan={5} style={{ padding: '24px', textAlign: 'center', color: '#94a3b8' }}>Loading questions…</td>
                            </tr>
                        ) : items.length === 0 ? (
                            <tr>
                                <td colSpan={5} style={{ padding: '24px', textAlign: 'center', color: '#94a3b8' }}>No questions match the selected filters.</td>
                            </tr>
                        ) : (
                            items.map((item) => (
                                <tr key={item.id} style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                                    <td style={{ padding: '10px 12px', maxWidth: '340px' }}>
                                        <div style={{ color: '#e2e8f0', lineHeight: 1.4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                                            {item.question || '(Empty question text)'}
                                        </div>
                                        <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: '3px' }}>
                                            ID: {item.id} · {item.questionType} · {item.status}
                                        </div>
                                    </td>
                                    <td style={{ padding: '10px 12px', color: '#cbd5e1', fontSize: '0.76rem' }}>
                                        <div style={{ fontWeight: 600 }}>{item.subjectProfile}</div>
                                        <div style={{ color: '#94a3b8' }}>{item.chapter}</div>
                                    </td>
                                    <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                                        <ScoreStatusBadge item={item} />
                                    </td>
                                    <td style={{ padding: '10px 12px' }}>
                                        <ClassificationBadge difficulty={item.difficulty} isMismatch={item.isMismatch} />
                                    </td>
                                    <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                                        <button
                                            onClick={() => openDetail(item)}
                                            style={{
                                                background: 'rgba(99,102,241,0.18)',
                                                color: '#c7d2fe',
                                                border: '1px solid rgba(99,102,241,0.4)',
                                                borderRadius: '6px',
                                                padding: '5px 10px',
                                                fontSize: '0.74rem',
                                                fontWeight: 600,
                                                cursor: 'pointer',
                                            }}
                                        >
                                            Analyze
                                        </button>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {/* Pagination */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <button
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    style={{ ...INPUT_STYLE, width: 'auto', cursor: page <= 1 ? 'not-allowed' : 'pointer', opacity: page <= 1 ? 0.45 : 1 }}
                >
                    ← Previous
                </button>
                <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                    Showing {items.length} of {pagination.totalItems.toLocaleString()} (Page {pagination.page}/{pagination.totalPages})
                </span>
                <button
                    disabled={page >= pagination.totalPages}
                    onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                    style={{ ...INPUT_STYLE, width: 'auto', cursor: page >= pagination.totalPages ? 'not-allowed' : 'pointer', opacity: page >= pagination.totalPages ? 0.45 : 1 }}
                >
                    Next →
                </button>
            </div>

            {/* Individual Question DIFFICULTY ANALYSIS Modal */}
            {selectedQuestion && (
                <div
                    onClick={() => setSelectedQuestion(null)}
                    style={{
                        position: 'fixed',
                        inset: 0,
                        background: 'rgba(2,6,23,0.78)',
                        zIndex: 1000,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '16px',
                    }}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            background: '#0f172a',
                            border: '1px solid rgba(255,255,255,0.14)',
                            borderRadius: '14px',
                            maxWidth: '640px',
                            width: '100%',
                            maxHeight: '90vh',
                            overflowY: 'auto',
                            padding: '20px',
                            color: '#f8fafc',
                        }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                            <h3 style={{ margin: 0, fontSize: '1.02rem' }}>DIFFICULTY ANALYSIS</h3>
                            <button
                                onClick={() => setSelectedQuestion(null)}
                                style={{ background: 'transparent', border: '1px solid rgba(255,255,255,0.2)', color: '#cbd5e1', borderRadius: '6px', padding: '4px 10px', cursor: 'pointer' }}
                            >
                                Close
                            </button>
                        </div>

                        {selectedQuestion.isMismatch && (
                            <div style={{ background: 'rgba(245,158,11,0.18)', border: '1px solid rgba(245,158,11,0.5)', color: '#fde68a', borderRadius: '8px', padding: '10px 12px', fontSize: '0.8rem', marginBottom: '12px' }}>
                                ⚠ <strong>Score / Classification Mismatch:</strong> Stored score <code>{selectedQuestion.scoreDisplay}</code> maps to <strong>{selectedQuestion.expectedClassification}</strong>, but stored difficulty label is <strong>{selectedQuestion.difficulty || 'Unspecified'}</strong>. Read-only warning — no automatic overwrite performed.
                            </div>
                        )}

                        <div style={{ fontSize: '0.84rem', color: '#e2e8f0', background: 'rgba(255,255,255,0.03)', borderRadius: '8px', padding: '10px 12px', marginBottom: '14px', lineHeight: 1.5 }}>
                            {selectedQuestion.question || '(Empty question text)'}
                        </div>

                        {detailLoading && <div style={{ fontSize: '0.76rem', color: '#94a3b8', marginBottom: '10px' }}>Refreshing metadata…</div>}

                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                            <tbody>
                                {[
                                    ['Question ID', selectedQuestion.id],
                                    ['Numerical Score', selectedQuestion.scoreDisplay],
                                    ['Difficulty', selectedQuestion.difficulty || 'Unspecified'],
                                    ['Score Status', selectedQuestion.scoreStatus === 'SCORED' ? 'Scored' : selectedQuestion.scoreStatus === 'NOT_SCORED' ? 'Not Scored' : 'Invalid'],
                                    ['Expected Classification', selectedQuestion.expectedClassification || 'N/A'],
                                    ['Classification Match', selectedQuestion.classificationMatch],
                                    ['Score Precision', selectedQuestion.scorePrecision === null ? 'N/A' : `${selectedQuestion.scorePrecision} decimal place(s)`],
                                    ['Last Updated', selectedQuestion.updatedAt ? new Date(selectedQuestion.updatedAt).toISOString() : 'Not recorded'],
                                    ['Scoring Metadata', selectedQuestion.scoringMetadata ? JSON.stringify(selectedQuestion.scoringMetadata) : 'None stored'],
                                ].map(([k, v]) => (
                                    <tr key={k} style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                                        <td style={{ padding: '8px 6px', color: '#94a3b8', width: '40%', fontWeight: 600 }}>{k}</td>
                                        <td style={{ padding: '8px 6px', color: '#f8fafc', wordBreak: 'break-word' }}>{String(v)}</td>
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
