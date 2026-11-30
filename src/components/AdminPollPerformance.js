'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';

function formatDateTime(value) {
    if (!value) return '—';
    const d = new Date(value);
    if (isNaN(d.getTime())) return '—';
    const dateStr = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    const timeStr = d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
    return `${dateStr}, ${timeStr}`;
}

function formatDuration(secs) {
    const s = Number(secs) || 0;
    if (s <= 0) return '—';
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}m ${rem}s`;
}

export default function AdminPollPerformance({ studentId: fixedStudentId = null, embedded = false }) {
    // Student directory state (used when fixedStudentId is not provided)
    const [students, setStudents] = useState([]);
    const [loadingStudents, setLoadingStudents] = useState(!fixedStudentId);
    const [studentSearch, setStudentSearch] = useState('');
    const [studentSort, setStudentSort] = useState('completed_desc');
    const [selectedStudentId, setSelectedStudentId] = useState(fixedStudentId || null);

    // Selected student's hierarchical poll progress state
    const [studentData, setStudentData] = useState(null);
    const [loadingDetail, setLoadingDetail] = useState(false);
    const [error, setError] = useState('');

    // Filters & sorting inside student Poll Performance view
    const [subjectFilter, setSubjectFilter] = useState('ALL');
    const [chapterFilter, setChapterFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'COMPLETED' | 'NOT_ATTEMPTED' | 'UNAVAILABLE'
    const [scoreRangeFilter, setScoreRangeFilter] = useState('ALL'); // 'ALL' | '0-20' | '21-40' | '41-60' | '61-80' | 'CUSTOM'
    const [customMinScore, setCustomMinScore] = useState('');
    const [customMaxScore, setCustomMaxScore] = useState('');
    const [sortBy, setSortBy] = useState('default'); // 'default' | 'latest_desc' | 'latest_asc' | 'score_desc' | 'score_asc'

    // Expandable chapters state: map of `${subject}::${chapter}` -> boolean
    const [expandedChapters, setExpandedChapters] = useState({});

    // Attempt history modal state
    const [historyModalPoll, setHistoryModalPoll] = useState(null);

    const activeStudentId = fixedStudentId || selectedStudentId;

    const fetchStudentsList = useCallback(async () => {
        setLoadingStudents(true);
        setError('');
        try {
            const res = await fetch('/api/admin/student-poll-progress', { cache: 'no-store' });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to load students poll summary');
            setStudents(Array.isArray(data.students) ? data.students : []);
        } catch (err) {
            setError(err.message || 'Failed to load students');
        } finally {
            setLoadingStudents(false);
        }
    }, []);

    const fetchStudentDetail = useCallback(async (sid) => {
        if (!sid) return;
        setLoadingDetail(true);
        setError('');
        try {
            const res = await fetch(`/api/admin/student-poll-progress?studentId=${encodeURIComponent(sid)}`, { cache: 'no-store' });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to load student poll performance');
            setStudentData(data);

            // Auto-expand chapters that already have completed/attempted polls
            const autoExpanded = {};
            for (const sub of data.subjects || []) {
                for (const ch of sub.chapters || []) {
                    if (ch.completedPolls > 0) {
                        autoExpanded[`${sub.subject}::${ch.chapter}`] = true;
                    }
                }
            }
            setExpandedChapters(autoExpanded);
        } catch (err) {
            setError(err.message || 'Failed to load poll details');
        } finally {
            setLoadingDetail(false);
        }
    }, []);

    useEffect(() => {
        if (!fixedStudentId) {
            fetchStudentsList();
        }
    }, [fixedStudentId, fetchStudentsList]);

    useEffect(() => {
        if (activeStudentId) {
            fetchStudentDetail(activeStudentId);
        } else {
            setStudentData(null);
        }
    }, [activeStudentId, fetchStudentDetail]);

    // Filter & sort directory student list
    const filteredStudents = useMemo(() => {
        const q = studentSearch.trim().toLowerCase();
        let list = students.filter(s => {
            if (!q) return true;
            return (
                (s.name || '').toLowerCase().includes(q) ||
                (s.email || '').toLowerCase().includes(q) ||
                (s.studentCode || '').toLowerCase().includes(q)
            );
        });

        list = [...list].sort((a, b) => {
            if (studentSort === 'completed_desc') {
                if (b.completedPolls !== a.completedPolls) return b.completedPolls - a.completedPolls;
                return (b.averageScore ?? -1) - (a.averageScore ?? -1);
            }
            if (studentSort === 'score_desc') {
                return (b.averageScore ?? -1) - (a.averageScore ?? -1);
            }
            if (studentSort === 'latest_desc') {
                return new Date(b.lastAttemptAt || 0).getTime() - new Date(a.lastAttemptAt || 0).getTime();
            }
            return (a.name || '').localeCompare(b.name || '');
        });

        return list;
    }, [students, studentSearch, studentSort]);

    // Derive chapters dropdown options for selected subject
    const availableChapterNames = useMemo(() => {
        if (!studentData?.subjects) return [];
        const names = new Set();
        for (const sub of studentData.subjects) {
            if (subjectFilter !== 'ALL' && sub.subject !== subjectFilter) continue;
            for (const ch of sub.chapters || []) {
                names.add(ch.chapter);
            }
        }
        return [...names].sort((a, b) => a.localeCompare(b));
    }, [studentData, subjectFilter]);

    // Apply filters and sorting to Subject -> Chapter -> Polls hierarchy
    const filteredSubjects = useMemo(() => {
        if (!studentData?.subjects) return [];

        let minScore = null;
        let maxScore = null;
        if (scoreRangeFilter === '0-20') { minScore = 0; maxScore = 20; }
        else if (scoreRangeFilter === '21-40') { minScore = 21; maxScore = 40; }
        else if (scoreRangeFilter === '41-60') { minScore = 41; maxScore = 60; }
        else if (scoreRangeFilter === '61-80') { minScore = 61; maxScore = 80; }
        else if (scoreRangeFilter === 'CUSTOM') {
            minScore = customMinScore !== '' ? Number(customMinScore) : null;
            maxScore = customMaxScore !== '' ? Number(customMaxScore) : null;
        }

        const chSearchLower = chapterFilter.trim().toLowerCase();

        const result = [];
        for (const sub of studentData.subjects) {
            if (subjectFilter !== 'ALL' && sub.subject !== subjectFilter) continue;

            const filteredChapters = [];
            for (const ch of sub.chapters || []) {
                if (chSearchLower && !ch.chapter.toLowerCase().includes(chSearchLower)) continue;

                let matchingPolls = (ch.polls || []).filter(p => {
                    if (statusFilter === 'COMPLETED' && !p.isCompleted) return false;
                    if (statusFilter === 'NOT_ATTEMPTED' && p.isCompleted) return false;
                    if (statusFilter === 'UNAVAILABLE' && !(p.isCompleted && p.scoreUnavailable)) return false;

                    if (minScore !== null || maxScore !== null) {
                        if (typeof p.latestScore !== 'number' || p.scoreUnavailable) return false;
                        if (minScore !== null && p.latestScore < minScore) return false;
                        if (maxScore !== null && p.latestScore > maxScore) return false;
                    }
                    return true;
                });

                if (sortBy !== 'default' && matchingPolls.length > 1) {
                    matchingPolls = [...matchingPolls].sort((a, b) => {
                        if (sortBy === 'latest_desc') {
                            return new Date(b.latestAttemptAt || 0).getTime() - new Date(a.latestAttemptAt || 0).getTime();
                        }
                        if (sortBy === 'latest_asc') {
                            const ta = a.latestAttemptAt ? new Date(a.latestAttemptAt).getTime() : Infinity;
                            const tb = b.latestAttemptAt ? new Date(b.latestAttemptAt).getTime() : Infinity;
                            return ta - tb;
                        }
                        if (sortBy === 'score_desc') {
                            return (b.latestScore ?? -1) - (a.latestScore ?? -1);
                        }
                        if (sortBy === 'score_asc') {
                            const sa = typeof a.latestScore === 'number' ? a.latestScore : Infinity;
                            const sb = typeof b.latestScore === 'number' ? b.latestScore : Infinity;
                            return sa - sb;
                        }
                        return a.pollNumber - b.pollNumber;
                    });
                }

                if (matchingPolls.length > 0) {
                    filteredChapters.push({
                        ...ch,
                        polls: matchingPolls
                    });
                }
            }

            if (sortBy !== 'default' && filteredChapters.length > 1) {
                filteredChapters.sort((a, b) => {
                    if (sortBy === 'latest_desc') {
                        const maxA = Math.max(0, ...a.polls.map(p => p.latestAttemptAt ? new Date(p.latestAttemptAt).getTime() : 0));
                        const maxB = Math.max(0, ...b.polls.map(p => p.latestAttemptAt ? new Date(p.latestAttemptAt).getTime() : 0));
                        return maxB - maxA;
                    }
                    if (sortBy === 'score_desc') {
                        return (b.averageScore ?? -1) - (a.averageScore ?? -1);
                    }
                    if (sortBy === 'score_asc') {
                        const sa = typeof a.averageScore === 'number' ? a.averageScore : Infinity;
                        const sb = typeof b.averageScore === 'number' ? b.averageScore : Infinity;
                        return sa - sb;
                    }
                    return 0;
                });
            }

            if (filteredChapters.length > 0) {
                result.push({
                    ...sub,
                    chapters: filteredChapters
                });
            }
        }

        return result;
    }, [studentData, subjectFilter, chapterFilter, statusFilter, scoreRangeFilter, customMinScore, customMaxScore, sortBy]);

    const toggleChapter = (subjectName, chapterName) => {
        const key = `${subjectName}::${chapterName}`;
        setExpandedChapters(prev => ({ ...prev, [key]: !prev[key] }));
    };

    const handleExpandAllFiltered = (expand) => {
        const next = { ...expandedChapters };
        for (const sub of filteredSubjects) {
            for (const ch of sub.chapters) {
                next[`${sub.subject}::${ch.chapter}`] = expand;
            }
        }
        setExpandedChapters(next);
    };

    const resetDetailFilters = () => {
        setSubjectFilter('ALL');
        setChapterFilter('');
        setStatusFilter('ALL');
        setScoreRangeFilter('ALL');
        setCustomMinScore('');
        setCustomMaxScore('');
        setSortBy('default');
    };

    const cardBg = {
        background: 'rgba(15, 23, 42, 0.72)',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        borderRadius: '16px',
        padding: embedded ? '20px' : '24px',
        color: '#f8fafc',
        marginTop: embedded ? '28px' : '0'
    };

    const inputStyle = {
        background: 'rgba(255, 255, 255, 0.06)',
        border: '1px solid rgba(255, 255, 255, 0.14)',
        color: '#f8fafc',
        borderRadius: '9px',
        padding: '8px 12px',
        fontSize: '0.85rem',
        outline: 'none'
    };

    const selectStyle = {
        ...inputStyle,
        background: '#1e293b',
        cursor: 'pointer'
    };

    // =========================================================================
    // VIEW 1: STUDENT DIRECTORY SELECTOR (Only when no student is selected yet)
    // =========================================================================
    if (!activeStudentId) {
        return (
            <div style={cardBg}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '20px' }}>
                    <div>
                        <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span>🗳️</span> Student Poll Test Performance
                        </h2>
                        <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#94a3b8' }}>
                            Select any student to view Subject → Chapter → Poll marks, attempt counts, and attempt history.
                        </p>
                    </div>
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                        <input
                            type="text"
                            value={studentSearch}
                            onChange={(e) => setStudentSearch(e.target.value)}
                            placeholder="Search student name, email, or code..."
                            style={{ ...inputStyle, minWidth: '250px' }}
                        />
                        <select value={studentSort} onChange={(e) => setStudentSort(e.target.value)} style={selectStyle}>
                            <option value="completed_desc">Sort: Most Polls Completed</option>
                            <option value="score_desc">Sort: Highest Avg Score</option>
                            <option value="latest_desc">Sort: Latest Poll Attempt</option>
                            <option value="name_asc">Sort: Name A–Z</option>
                        </select>
                        <button
                            type="button"
                            onClick={fetchStudentsList}
                            style={{ ...inputStyle, cursor: 'pointer', background: 'rgba(139, 92, 246, 0.2)', borderColor: 'rgba(139, 92, 246, 0.4)', color: '#c4b5fd', fontWeight: '700' }}
                        >
                            ↻ Refresh
                        </button>
                    </div>
                </div>

                {error && (
                    <div style={{ padding: '12px 16px', background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.4)', borderRadius: '10px', color: '#fca5a5', marginBottom: '16px' }}>
                        {error}
                    </div>
                )}

                {loadingStudents ? (
                    <div style={{ padding: '3rem', textAlign: 'center', color: '#94a3b8' }}>
                        Loading student Poll summaries...
                    </div>
                ) : filteredStudents.length === 0 ? (
                    <div style={{ padding: '3rem', textAlign: 'center', color: '#94a3b8' }}>
                        No students matched your search.
                    </div>
                ) : (
                    <div style={{ overflowX: 'auto' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                            <thead>
                                <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.12)', color: '#94a3b8', textAlign: 'left' }}>
                                    <th style={{ padding: '10px 12px' }}>Student</th>
                                    <th style={{ padding: '10px 12px' }}>Exam</th>
                                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>Completed Polls</th>
                                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>Total Attempts</th>
                                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>Avg Latest Score</th>
                                    <th style={{ padding: '10px 12px' }}>Last Poll Attempt</th>
                                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredStudents.map(st => (
                                    <tr
                                        key={st._id}
                                        onClick={() => setSelectedStudentId(st._id)}
                                        style={{
                                            borderBottom: '1px solid rgba(255,255,255,0.06)',
                                            cursor: 'pointer',
                                            transition: 'background 0.15s'
                                        }}
                                        onMouseEnter={e => e.currentTarget.style.background = 'rgba(139, 92, 246, 0.08)'}
                                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                    >
                                        <td style={{ padding: '12px' }}>
                                            <div style={{ fontWeight: '700', color: '#f8fafc', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                <span>{st.name}</span>
                                                {st.isAdmin && (
                                                    <span style={{ fontSize: '0.68rem', padding: '1px 6px', borderRadius: '6px', background: 'rgba(139,92,246,0.2)', color: '#c4b5fd' }}>ADMIN</span>
                                                )}
                                                {st.studentCode && (
                                                    <span style={{ fontSize: '0.68rem', padding: '1px 6px', borderRadius: '6px', background: 'rgba(255,255,255,0.07)', color: '#cbd5e1', fontFamily: 'monospace' }}>{st.studentCode}</span>
                                                )}
                                            </div>
                                            <div style={{ fontSize: '0.78rem', color: '#94a3b8' }}>{st.email}</div>
                                        </td>
                                        <td style={{ padding: '12px' }}>
                                            <span style={{ fontSize: '0.76rem', fontWeight: '700', padding: '3px 8px', borderRadius: '6px', background: 'rgba(99, 102, 241, 0.16)', color: '#a5b4fc' }}>
                                                {st.examDisplay}
                                            </span>
                                        </td>
                                        <td style={{ padding: '12px', textAlign: 'right', fontWeight: '700', color: st.completedPolls > 0 ? '#34d399' : '#64748b' }}>
                                            {st.completedPolls}
                                        </td>
                                        <td style={{ padding: '12px', textAlign: 'right', color: '#cbd5e1' }}>
                                            {st.totalAttempts}
                                        </td>
                                        <td style={{ padding: '12px', textAlign: 'right', fontWeight: '700' }}>
                                            {typeof st.averageScore === 'number' ? (
                                                <span style={{ color: '#c084fc' }}>{st.averageScore}/80 <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>({st.averagePercentage}%)</span></span>
                                            ) : st.completedPolls > 0 ? (
                                                <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>Score Unavailable</span>
                                            ) : '—'}
                                        </td>
                                        <td style={{ padding: '12px', color: '#94a3b8', fontSize: '0.8rem' }}>
                                            {formatDateTime(st.lastAttemptAt)}
                                        </td>
                                        <td style={{ padding: '12px', textAlign: 'right' }}>
                                            <button
                                                type="button"
                                                onClick={(e) => { e.stopPropagation(); setSelectedStudentId(st._id); }}
                                                style={{
                                                    padding: '6px 12px',
                                                    borderRadius: '8px',
                                                    border: '1px solid rgba(168, 85, 247, 0.45)',
                                                    background: 'rgba(168, 85, 247, 0.16)',
                                                    color: '#e9d5ff',
                                                    fontSize: '0.78rem',
                                                    fontWeight: '700',
                                                    cursor: 'pointer'
                                                }}
                                            >
                                                View Polls →
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        );
    }

    // =========================================================================
    // VIEW 2: SELECTED STUDENT POLL PERFORMANCE (Hierarchy + Filters + History)
    // =========================================================================
    const studentInfo = studentData?.student;
    const summary = studentData?.summary;

    return (
        <div style={cardBg}>
            {/* Header Bar */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '20px' }}>
                <div>
                    {!fixedStudentId && (
                        <button
                            type="button"
                            onClick={() => {
                                setSelectedStudentId(null);
                                resetDetailFilters();
                            }}
                            style={{
                                background: 'rgba(255,255,255,0.06)',
                                border: '1px solid rgba(255,255,255,0.16)',
                                color: '#cbd5e1',
                                padding: '6px 12px',
                                borderRadius: '8px',
                                cursor: 'pointer',
                                fontSize: '0.8rem',
                                fontWeight: '600',
                                marginBottom: '10px'
                            }}
                        >
                            ← All Students
                        </button>
                    )}
                    <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span>🗳️</span> Poll Test Performance
                        {studentInfo && !embedded && (
                            <span style={{ fontSize: '0.95rem', fontWeight: '600', color: '#c4b5fd' }}>
                                — {studentInfo.name} ({studentInfo.email})
                            </span>
                        )}
                    </h2>
                    <p style={{ margin: '4px 0 0 0', fontSize: '0.82rem', color: '#94a3b8' }}>
                        Latest evaluated attempt marks per Poll (+4 / 0 scheme, Max 80 marks). Read-only admin view.
                    </p>
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                        type="button"
                        onClick={() => handleExpandAllFiltered(true)}
                        style={{ ...inputStyle, cursor: 'pointer', fontSize: '0.78rem', fontWeight: '600' }}
                    >
                        Expand Filtered
                    </button>
                    <button
                        type="button"
                        onClick={() => handleExpandAllFiltered(false)}
                        style={{ ...inputStyle, cursor: 'pointer', fontSize: '0.78rem', fontWeight: '600' }}
                    >
                        Collapse All
                    </button>
                    <button
                        type="button"
                        onClick={() => fetchStudentDetail(activeStudentId)}
                        disabled={loadingDetail}
                        style={{ ...inputStyle, cursor: 'pointer', background: 'rgba(139, 92, 246, 0.2)', borderColor: 'rgba(139, 92, 246, 0.4)', color: '#c4b5fd', fontWeight: '700' }}
                    >
                        {loadingDetail ? 'Refreshing...' : '↻ Refresh'}
                    </button>
                </div>
            </div>

            {error && (
                <div style={{ padding: '12px 16px', background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.4)', borderRadius: '10px', color: '#fca5a5', marginBottom: '16px' }}>
                    {error}
                </div>
            )}

            {loadingDetail && !studentData ? (
                <div style={{ padding: '3rem', textAlign: 'center', color: '#94a3b8' }}>
                    Loading student Poll performance...
                </div>
            ) : (
                <>
                    {/* Overall Summary Cards */}
                    {summary && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px', marginBottom: '20px' }}>
                            <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', padding: '14px' }}>
                                <div style={{ fontSize: '0.74rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: '700' }}>Polls Completed</div>
                                <div style={{ fontSize: '1.4rem', fontWeight: '800', color: '#34d399', marginTop: '4px' }}>
                                    {summary.completedPolls} <span style={{ fontSize: '0.85rem', color: '#64748b' }}>/ {summary.totalAvailablePolls}</span>
                                </div>
                            </div>
                            <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', padding: '14px' }}>
                                <div style={{ fontSize: '0.74rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: '700' }}>Avg Latest Score</div>
                                <div style={{ fontSize: '1.4rem', fontWeight: '800', color: '#c084fc', marginTop: '4px' }}>
                                    {typeof summary.averageScore === 'number' ? `${summary.averageScore}/80` : '—'}
                                </div>
                                {typeof summary.averagePercentage === 'number' && (
                                    <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>{summary.averagePercentage}%</div>
                                )}
                            </div>
                            <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', padding: '14px' }}>
                                <div style={{ fontSize: '0.74rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: '700' }}>Total Attempts</div>
                                <div style={{ fontSize: '1.4rem', fontWeight: '800', color: '#38bdf8', marginTop: '4px' }}>
                                    {summary.totalAttempts}
                                </div>
                            </div>
                            <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', padding: '14px' }}>
                                <div style={{ fontSize: '0.74rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: '700' }}>Last Poll Attempt</div>
                                <div style={{ fontSize: '0.92rem', fontWeight: '700', color: '#e2e8f0', marginTop: '6px' }}>
                                    {formatDateTime(summary.latestActivityAt)}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Subject Quick Summary Cards */}
                    {studentData?.subjects?.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '18px' }}>
                            <button
                                type="button"
                                onClick={() => setSubjectFilter('ALL')}
                                style={{
                                    padding: '8px 14px',
                                    borderRadius: '10px',
                                    border: subjectFilter === 'ALL' ? '1px solid #a855f7' : '1px solid rgba(255,255,255,0.1)',
                                    background: subjectFilter === 'ALL' ? 'rgba(168, 85, 247, 0.22)' : 'rgba(255,255,255,0.04)',
                                    color: subjectFilter === 'ALL' ? '#e9d5ff' : '#cbd5e1',
                                    fontSize: '0.82rem',
                                    fontWeight: '700',
                                    cursor: 'pointer'
                                }}
                            >
                                All Subjects ({summary?.completedPolls || 0})
                            </button>
                            {studentData.subjects.map(sub => {
                                const active = subjectFilter === sub.subject;
                                return (
                                    <button
                                        key={sub.subject}
                                        type="button"
                                        onClick={() => setSubjectFilter(active ? 'ALL' : sub.subject)}
                                        style={{
                                            padding: '8px 14px',
                                            borderRadius: '10px',
                                            border: active ? '1px solid #a855f7' : '1px solid rgba(255,255,255,0.1)',
                                            background: active ? 'rgba(168, 85, 247, 0.22)' : 'rgba(255,255,255,0.04)',
                                            color: active ? '#e9d5ff' : '#cbd5e1',
                                            fontSize: '0.82rem',
                                            fontWeight: '700',
                                            cursor: 'pointer',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '6px'
                                        }}
                                    >
                                        <span>{sub.icon}</span>
                                        <span>{sub.subject}</span>
                                        <span style={{ color: sub.completedPolls > 0 ? '#34d399' : '#64748b' }}>
                                            ({sub.completedPolls}/{sub.totalPolls})
                                        </span>
                                        {typeof sub.averageScore === 'number' && (
                                            <span style={{ fontSize: '0.75rem', color: '#c084fc' }}>• Avg {sub.averageScore}/80</span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {/* Filter & Sort Controls */}
                    <div style={{
                        background: 'rgba(255,255,255,0.03)',
                        border: '1px solid rgba(255,255,255,0.08)',
                        borderRadius: '12px',
                        padding: '14px',
                        marginBottom: '20px',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '10px',
                        alignItems: 'flex-end'
                    }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <label style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: '700' }}>CHAPTER</label>
                            <select
                                value={chapterFilter}
                                onChange={(e) => setChapterFilter(e.target.value)}
                                style={{ ...selectStyle, maxWidth: '230px' }}
                            >
                                <option value="">All Chapters</option>
                                {availableChapterNames.map(chName => (
                                    <option key={chName} value={chName}>{chName}</option>
                                ))}
                            </select>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <label style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: '700' }}>STATUS</label>
                            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={selectStyle}>
                                <option value="ALL">All Polls</option>
                                <option value="COMPLETED">Completed / Attempted</option>
                                <option value="NOT_ATTEMPTED">Not Attempted</option>
                                <option value="UNAVAILABLE">Score Unavailable</option>
                            </select>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <label style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: '700' }}>SCORE RANGE</label>
                            <select value={scoreRangeFilter} onChange={(e) => setScoreRangeFilter(e.target.value)} style={selectStyle}>
                                <option value="ALL">All Scores</option>
                                <option value="61-80">61 – 80</option>
                                <option value="41-60">41 – 60</option>
                                <option value="21-40">21 – 40</option>
                                <option value="0-20">0 – 20</option>
                                <option value="CUSTOM">Custom Range</option>
                            </select>
                        </div>

                        {scoreRangeFilter === 'CUSTOM' && (
                            <>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                    <label style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: '700' }}>MIN</label>
                                    <input
                                        type="number"
                                        min="0"
                                        max="80"
                                        value={customMinScore}
                                        onChange={e => setCustomMinScore(e.target.value)}
                                        placeholder="0"
                                        style={{ ...inputStyle, width: '74px' }}
                                    />
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                    <label style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: '700' }}>MAX</label>
                                    <input
                                        type="number"
                                        min="0"
                                        max="80"
                                        value={customMaxScore}
                                        onChange={e => setCustomMaxScore(e.target.value)}
                                        placeholder="80"
                                        style={{ ...inputStyle, width: '74px' }}
                                    />
                                </div>
                            </>
                        )}

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <label style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: '700' }}>SORT BY</label>
                            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} style={selectStyle}>
                                <option value="default">Default (Subject / Poll #)</option>
                                <option value="latest_desc">Latest Attempt (Newest First)</option>
                                <option value="latest_asc">Latest Attempt (Oldest First)</option>
                                <option value="score_desc">Latest Score (Highest First)</option>
                                <option value="score_asc">Latest Score (Lowest First)</option>
                            </select>
                        </div>

                        {(subjectFilter !== 'ALL' || chapterFilter || statusFilter !== 'ALL' || scoreRangeFilter !== 'ALL' || sortBy !== 'default') && (
                            <button
                                type="button"
                                onClick={resetDetailFilters}
                                style={{
                                    padding: '8px 14px',
                                    borderRadius: '9px',
                                    border: '1px solid rgba(239, 68, 68, 0.35)',
                                    background: 'rgba(239, 68, 68, 0.14)',
                                    color: '#fca5a5',
                                    fontSize: '0.8rem',
                                    fontWeight: '700',
                                    cursor: 'pointer'
                                }}
                            >
                                ✕ Reset Filters
                            </button>
                        )}
                    </div>

                    {/* Subject -> Chapter -> Poll Hierarchical List */}
                    {filteredSubjects.length === 0 ? (
                        <div style={{ padding: '2.5rem', textAlign: 'center', color: '#94a3b8', background: 'rgba(255,255,255,0.02)', borderRadius: '12px' }}>
                            No polls match the selected filters.
                        </div>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                            {filteredSubjects.map(sub => (
                                <div key={sub.subject} style={{ border: '1px solid rgba(255,255,255,0.09)', borderRadius: '14px', overflow: 'hidden' }}>
                                    <div style={{
                                        background: 'rgba(30, 41, 59, 0.8)',
                                        padding: '12px 16px',
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        flexWrap: 'wrap',
                                        gap: '8px',
                                        borderBottom: '1px solid rgba(255,255,255,0.08)'
                                    }}>
                                        <div style={{ fontWeight: '800', fontSize: '1.02rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            <span>{sub.icon}</span>
                                            <span>{sub.subject}</span>
                                        </div>
                                        <div style={{ display: 'flex', gap: '12px', fontSize: '0.8rem', color: '#94a3b8' }}>
                                            <span>Completed: <strong style={{ color: '#34d399' }}>{sub.completedPolls}/{sub.totalPolls}</strong></span>
                                            <span>Attempts: <strong style={{ color: '#cbd5e1' }}>{sub.totalAttempts}</strong></span>
                                            {typeof sub.averageScore === 'number' && (
                                                <span>Avg: <strong style={{ color: '#c084fc' }}>{sub.averageScore}/80</strong></span>
                                            )}
                                        </div>
                                    </div>

                                    <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                        {sub.chapters.map(ch => {
                                            const chKey = `${sub.subject}::${ch.chapter}`;
                                            const isForceExpanded = Boolean(chapterFilter || statusFilter !== 'ALL' || scoreRangeFilter !== 'ALL');
                                            const isOpen = Boolean(expandedChapters[chKey] ?? isForceExpanded);

                                            return (
                                                <div key={ch.chapter} style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '10px', overflow: 'hidden' }}>
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleChapter(sub.subject, ch.chapter)}
                                                        style={{
                                                            width: '100%',
                                                            background: 'transparent',
                                                            border: 'none',
                                                            padding: '11px 14px',
                                                            color: '#f8fafc',
                                                            cursor: 'pointer',
                                                            display: 'flex',
                                                            justifyContent: 'space-between',
                                                            alignItems: 'center',
                                                            flexWrap: 'wrap',
                                                            gap: '8px',
                                                            textAlign: 'left'
                                                        }}
                                                    >
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '700', fontSize: '0.92rem' }}>
                                                            <span style={{ color: '#a78bfa', fontSize: '0.78rem' }}>{isOpen ? '▼' : '▶'}</span>
                                                            <span>{ch.chapter}</span>
                                                        </div>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '0.78rem', color: '#94a3b8' }}>
                                                            <span style={{
                                                                padding: '2px 8px',
                                                                borderRadius: '10px',
                                                                background: ch.completedPolls > 0 ? 'rgba(16, 185, 129, 0.14)' : 'rgba(255,255,255,0.05)',
                                                                color: ch.completedPolls > 0 ? '#34d399' : '#64748b',
                                                                fontWeight: '700'
                                                            }}>
                                                                {ch.completedPolls}/{ch.totalPolls} Completed
                                                            </span>
                                                            {typeof ch.averageScore === 'number' && (
                                                                <span style={{ color: '#c084fc', fontWeight: '700' }}>
                                                                    Avg {ch.averageScore}/80
                                                                </span>
                                                            )}
                                                        </div>
                                                    </button>

                                                    {isOpen && (
                                                        <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', overflowX: 'auto' }}>
                                                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                                                                <thead>
                                                                    <tr style={{ background: 'rgba(15, 23, 42, 0.5)', color: '#94a3b8', textAlign: 'left' }}>
                                                                        <th style={{ padding: '8px 14px' }}>Poll</th>
                                                                        <th style={{ padding: '8px 14px', textAlign: 'right' }}>Latest Marks</th>
                                                                        <th style={{ padding: '8px 14px', textAlign: 'right' }}>Attempts</th>
                                                                        <th style={{ padding: '8px 14px' }}>Status</th>
                                                                        <th style={{ padding: '8px 14px' }}>Last Attempt</th>
                                                                        <th style={{ padding: '8px 14px', textAlign: 'right' }}>Attempt History</th>
                                                                    </tr>
                                                                </thead>
                                                                <tbody>
                                                                    {ch.polls.map(p => (
                                                                        <tr key={p.pollId} style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                                                                            <td style={{ padding: '9px 14px', fontWeight: '700', color: '#e2e8f0' }}>
                                                                                Poll {p.pollNumber}
                                                                            </td>
                                                                            <td style={{ padding: '9px 14px', textAlign: 'right', fontWeight: '800', fontVariantNumeric: 'tabular-nums' }}>
                                                                                {p.isCompleted ? (
                                                                                    !p.scoreUnavailable && typeof p.latestScore === 'number' ? (
                                                                                        <span style={{ color: '#c084fc' }}>
                                                                                            {p.latestScore}/{p.totalMarks || 80}
                                                                                        </span>
                                                                                    ) : (
                                                                                        <span style={{ color: '#94a3b8', fontWeight: '600', fontSize: '0.78rem' }}>
                                                                                            Score Unavailable
                                                                                        </span>
                                                                                    )
                                                                                ) : '—'}
                                                                            </td>
                                                                            <td style={{ padding: '9px 14px', textAlign: 'right', color: '#cbd5e1', fontVariantNumeric: 'tabular-nums' }}>
                                                                                {p.attemptCount}
                                                                            </td>
                                                                            <td style={{ padding: '9px 14px' }}>
                                                                                {p.isCompleted ? (
                                                                                    <span style={{
                                                                                        display: 'inline-flex',
                                                                                        alignItems: 'center',
                                                                                        gap: '4px',
                                                                                        padding: '2px 8px',
                                                                                        borderRadius: '8px',
                                                                                        background: 'rgba(16, 185, 129, 0.16)',
                                                                                        color: '#34d399',
                                                                                        fontSize: '0.76rem',
                                                                                        fontWeight: '700'
                                                                                    }}>
                                                                                        ✓ Completed
                                                                                    </span>
                                                                                ) : (
                                                                                    <span style={{
                                                                                        display: 'inline-block',
                                                                                        padding: '2px 8px',
                                                                                        borderRadius: '8px',
                                                                                        background: 'rgba(148, 163, 184, 0.1)',
                                                                                        color: '#94a3b8',
                                                                                        fontSize: '0.76rem',
                                                                                        fontWeight: '600'
                                                                                    }}>
                                                                                        Not Attempted
                                                                                    </span>
                                                                                )}
                                                                            </td>
                                                                            <td style={{ padding: '9px 14px', color: '#94a3b8', fontSize: '0.8rem' }}>
                                                                                {p.isCompleted ? formatDateTime(p.latestAttemptAt) : '—'}
                                                                            </td>
                                                                            <td style={{ padding: '9px 14px', textAlign: 'right' }}>
                                                                                {Array.isArray(p.attempts) && p.attempts.length > 0 ? (
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={() => setHistoryModalPoll({ subject: sub.subject, chapter: ch.chapter, poll: p })}
                                                                                        style={{
                                                                                            padding: '4px 10px',
                                                                                            borderRadius: '7px',
                                                                                            border: '1px solid rgba(139, 92, 246, 0.4)',
                                                                                            background: 'rgba(139, 92, 246, 0.15)',
                                                                                            color: '#c4b5fd',
                                                                                            fontSize: '0.76rem',
                                                                                            fontWeight: '700',
                                                                                            cursor: 'pointer'
                                                                                        }}
                                                                                    >
                                                                                        📜 View History ({p.attempts.length})
                                                                                    </button>
                                                                                ) : (
                                                                                    <span style={{ color: '#475569', fontSize: '0.78rem' }}>—</span>
                                                                                )}
                                                                            </td>
                                                                        </tr>
                                                                    ))}
                                                                </tbody>
                                                            </table>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </>
            )}

            {/* Attempt History Modal */}
            {historyModalPoll && (
                <div
                    onClick={() => setHistoryModalPoll(null)}
                    style={{
                        position: 'fixed',
                        inset: 0,
                        background: 'rgba(0, 0, 0, 0.78)',
                        backdropFilter: 'blur(6px)',
                        zIndex: 2000,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '16px'
                    }}
                >
                    <div
                        onClick={e => e.stopPropagation()}
                        style={{
                            background: '#0f172a',
                            border: '1px solid rgba(255, 255, 255, 0.16)',
                            borderRadius: '16px',
                            padding: '24px',
                            width: '100%',
                            maxWidth: '640px',
                            maxHeight: '85vh',
                            overflowY: 'auto',
                            color: '#f8fafc',
                            boxShadow: '0 25px 50px -12px rgba(0,0,0,0.6)'
                        }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px', gap: '12px' }}>
                            <div>
                                <div style={{ fontSize: '0.76rem', color: '#a78bfa', fontWeight: '700', textTransform: 'uppercase' }}>
                                    {historyModalPoll.subject} • {historyModalPoll.chapter}
                                </div>
                                <h3 style={{ margin: '4px 0 0 0', fontSize: '1.25rem', fontWeight: '800' }}>
                                    Poll {historyModalPoll.poll.pollNumber} — Attempt History
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setHistoryModalPoll(null)}
                                style={{
                                    background: 'rgba(255,255,255,0.08)',
                                    border: 'none',
                                    color: '#cbd5e1',
                                    width: '30px',
                                    height: '30px',
                                    borderRadius: '50%',
                                    cursor: 'pointer',
                                    fontSize: '1rem'
                                }}
                            >
                                ✕
                            </button>
                        </div>

                        <div style={{
                            background: 'rgba(139, 92, 246, 0.12)',
                            border: '1px solid rgba(139, 92, 246, 0.35)',
                            borderRadius: '10px',
                            padding: '10px 14px',
                            marginBottom: '16px',
                            fontSize: '0.84rem',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: '8px'
                        }}>
                            <span>
                                Current Latest Score: <strong style={{ color: '#c084fc' }}>
                                    {typeof historyModalPoll.poll.latestScore === 'number'
                                        ? `${historyModalPoll.poll.latestScore}/${historyModalPoll.poll.totalMarks || 80}`
                                        : 'Score Unavailable'}
                                </strong>
                            </span>
                            <span style={{ color: '#94a3b8', fontSize: '0.76rem' }}>
                                Always reflects the latest evaluated attempt
                            </span>
                        </div>

                        <div style={{ overflowX: 'auto' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                                <thead>
                                    <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.12)', color: '#94a3b8', textAlign: 'left' }}>
                                        <th style={{ padding: '8px 10px' }}>Attempt</th>
                                        <th style={{ padding: '8px 10px', textAlign: 'right' }}>Marks</th>
                                        <th style={{ padding: '8px 10px', textAlign: 'right' }}>C / W / U</th>
                                        <th style={{ padding: '8px 10px', textAlign: 'right' }}>Accuracy</th>
                                        <th style={{ padding: '8px 10px', textAlign: 'right' }}>Time</th>
                                        <th style={{ padding: '8px 10px' }}>Date</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {historyModalPoll.poll.attempts.map((att, idx) => (
                                        <tr key={att._id || idx} style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                                            <td style={{ padding: '9px 10px', fontWeight: '700' }}>
                                                Attempt #{att.attemptNumber}
                                                {idx === 0 && (
                                                    <span style={{
                                                        marginLeft: '6px',
                                                        fontSize: '0.68rem',
                                                        padding: '1px 6px',
                                                        borderRadius: '6px',
                                                        background: 'rgba(16, 185, 129, 0.2)',
                                                        color: '#34d399'
                                                    }}>
                                                        Latest
                                                    </span>
                                                )}
                                            </td>
                                            <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: '800', color: '#c084fc' }}>
                                                {att.score}/{att.totalMarks || 80}
                                            </td>
                                            <td style={{ padding: '9px 10px', textAlign: 'right', color: '#cbd5e1', fontSize: '0.8rem' }}>
                                                <span style={{ color: '#34d399' }}>{att.correct ?? '—'}</span>
                                                {' / '}
                                                <span style={{ color: '#f87171' }}>{att.wrong ?? '—'}</span>
                                                {' / '}
                                                <span style={{ color: '#94a3b8' }}>{att.unattempted ?? '—'}</span>
                                            </td>
                                            <td style={{ padding: '9px 10px', textAlign: 'right', color: '#38bdf8' }}>
                                                {typeof att.accuracy === 'number' ? `${att.accuracy}%` : '—'}
                                            </td>
                                            <td style={{ padding: '9px 10px', textAlign: 'right', color: '#94a3b8' }}>
                                                {formatDuration(att.timeTakenSeconds)}
                                            </td>
                                            <td style={{ padding: '9px 10px', color: '#94a3b8', fontSize: '0.78rem' }}>
                                                {formatDateTime(att.submittedAt)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
