'use client';

import { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import {
    readPollMetaHierarchy,
    savePollMetaHierarchy,
    readSubjectHierarchy,
    saveSubjectHierarchy,
} from '@/lib/pollHierarchyDb';
import { dedupFetchJson, isSlowConnection } from '@/lib/perfFetch';
import styles from './page.module.css';

function applyProgressPatchToSubjectData(subjectData, patch) {
    if (!subjectData?.chapters || !patch?.pollId) return subjectData;
    const p = patch.progress;
    if (!p) return subjectData;

    let changed = false;
    const updatedChapters = subjectData.chapters.map(ch => {
        let chChanged = false;
        const updatedSubtopics = (ch.subtopics || []).map(st => {
            let stChanged = false;
            const updatedPolls = (st.polls || []).map(poll => {
                const matchBySubtopic = !p.subtopic || p.subtopic.toLowerCase() === st.subtopic?.toLowerCase();
                if (poll.pollId === patch.pollId || (
                    p.subject?.toLowerCase() === subjectData.subject?.toLowerCase() &&
                    p.chapter?.toLowerCase() === ch.chapter?.toLowerCase() &&
                    matchBySubtopic &&
                    Number(p.pollNumber) === Number(poll.pollNumber)
                )) {
                    stChanged = true;
                    chChanged = true;
                    changed = true;
                    return {
                        ...poll,
                        completed: true,
                        isCompleted: true,
                        latestScore: p.latestScore,
                        totalMarks: p.totalMarks || 80,
                        percentage: p.percentage,
                        scoreUnavailable: Boolean(p.scoreUnavailable),
                        attemptCount: p.attemptCount ?? poll.attemptCount ?? 1,
                        latestAttemptAt: p.latestAttemptAt || p.completedAt || new Date().toISOString()
                    };
                }
                return poll;
            });
            return stChanged
                ? { ...st, completedPolls: updatedPolls.filter(x => x.isCompleted).length, polls: updatedPolls }
                : st;
        });

        return chChanged
            ? {
                ...ch,
                completedPolls: updatedSubtopics.reduce((acc, s) => acc + (s.completedPolls || 0), 0),
                subtopics: updatedSubtopics
            }
            : ch;
    });

    return changed ? { ...subjectData, chapters: updatedChapters, fetchedAt: patch.updatedAt || subjectData.fetchedAt } : subjectData;
}

function formatExamLabel(exam) {
    if (!exam) return 'NEET';
    const upper = String(exam).toUpperCase();
    if (upper === 'JEE_MAIN' || upper === 'JEE MAIN') return 'JEE Main';
    return upper;
}

function PollPageContent() {
    const { data: session, status } = useSession();
    const router = useRouter();
    const searchParams = useSearchParams();
    const initialSubjectParam = searchParams.get('subject');
    const initialChapterParam = searchParams.get('chapter');
    const initialSubtopicParam = searchParams.get('subtopic');

    const [loading, setLoading] = useState(true);
    const [meta, setMeta] = useState(null);
    const [expandedSubjects, setExpandedSubjects] = useState({});
    const [expandedChapters, setExpandedChapters] = useState({});
    const [expandedSubtopics, setExpandedSubtopics] = useState({});
    const [chaptersCache, setChaptersCache] = useState({});
    const [loadingSubjects, setLoadingSubjects] = useState({});
    const [searchQuery, setSearchQuery] = useState('');
    const [pollStatusFilter, setPollStatusFilter] = useState('ALL'); // 'ALL' | 'NOT_ATTEMPTED' | 'ATTEMPTED'

    const lastMetaFetchedAtRef = useRef(0);
    const lastSubjectFetchedAtRef = useRef({});
    const expandedSubjectsRef = useRef({});
    const chaptersCacheRef = useRef({});
    const appliedUrlSubjectRef = useRef(null);
    expandedSubjectsRef.current = expandedSubjects;
    chaptersCacheRef.current = chaptersCache;

    const getMetaCacheKey = useCallback((email) => {
        const em = (email || session?.user?.email || '').trim().toLowerCase();
        return em ? `poll_meta_v2_cache_${em}` : 'poll_meta_v2_cache';
    }, [session?.user?.email]);

    const readPendingProgressPatch = () => {
        try {
            const raw = sessionStorage.getItem('poll_latest_progress_patch');
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (parsed?.updatedAt && Date.now() - parsed.updatedAt > 10 * 60 * 1000) {
                sessionStorage.removeItem('poll_latest_progress_patch');
                return null;
            }
            return parsed;
        } catch {
            return null;
        }
    };

    const fetchMeta = useCallback(async () => {
        try {
            const { ok, status: resStatus, data } = await dedupFetchJson('/api/poll/meta', { cache: 'no-store', retries: 1 });
            if (resStatus === 401) {
                router.push('/auth/signin?callbackUrl=/poll');
                return;
            }
            if (ok) {
                const serverTs = Number(data?.fetchedAt || Date.now());
                if (serverTs >= lastMetaFetchedAtRef.current) {
                    lastMetaFetchedAtRef.current = serverTs;
                    setMeta(data);
                    try {
                        sessionStorage.setItem(getMetaCacheKey(), JSON.stringify(data));
                    } catch {}
                    if (data?.hasPaidAccess) {
                        savePollMetaHierarchy(session?.user?.email, data).catch(() => {});
                    }
                }
            }
        } catch (err) {
            console.error('Failed to load poll meta:', err);
        } finally {
            setLoading(false);
        }
    }, [getMetaCacheKey, router, session?.user?.email]);

    const fetchSubjectChapters = useCallback(async (subjectName, { showSpinner = false } = {}) => {
        if (!subjectName) return;
        if (showSpinner) {
            setLoadingSubjects(prev => ({ ...prev, [subjectName]: true }));
        }
        try {
            const { ok, data } = await dedupFetchJson(`/api/poll/meta?subject=${encodeURIComponent(subjectName)}`, { cache: 'no-store', retries: 1 });
            if (ok && data?.chapters) {
                const serverTs = Number(data?.fetchedAt || Date.now());
                const prevTs = lastSubjectFetchedAtRef.current[subjectName] || 0;
                if (serverTs >= prevTs) {
                    lastSubjectFetchedAtRef.current[subjectName] = serverTs;
                    const patch = readPendingProgressPatch();
                    const finalData = patch && patch.updatedAt > serverTs
                        ? applyProgressPatchToSubjectData(data, patch)
                        : data;

                    setChaptersCache(prev => ({ ...prev, [subjectName]: finalData }));
                    saveSubjectHierarchy(session?.user?.email, finalData).catch(() => {});
                }
            }
        } catch (err) {
            console.error('Failed to load subject chapters:', err);
        } finally {
            if (showSpinner) {
                setLoadingSubjects(prev => ({ ...prev, [subjectName]: false }));
            }
        }
    }, [session?.user?.email]);

    useEffect(() => {
        if (status !== 'authenticated') return;

        let cancelled = false;
        try {
            sessionStorage.removeItem('poll_meta_cache');
            const cached = sessionStorage.getItem(getMetaCacheKey(session?.user?.email));
            if (cached) {
                const parsed = JSON.parse(cached);
                setMeta(parsed);
                setLoading(false);
            } else {
                // Hydrate subject hierarchy from IndexedDB immediately while verifying access with server
                readPollMetaHierarchy(session?.user?.email).then((idbMeta) => {
                    if (!cancelled && idbMeta) {
                        setMeta((prev) => prev || { ...idbMeta, hasPaidAccess: true });
                        setLoading(false);
                    }
                }).catch(() => {});
            }
        } catch {}

        fetchMeta();
        return () => { cancelled = true; };
    }, [status, session?.user?.email, fetchMeta, getMetaCacheKey]);

    useEffect(() => {
        if (status === 'authenticated' && initialSubjectParam) {
            const target = initialSubjectParam.trim();
            if (target && appliedUrlSubjectRef.current !== target) {
                appliedUrlSubjectRef.current = target;
                setExpandedSubjects(prev => ({ ...prev, [target]: true }));
                if (initialChapterParam) {
                    const chKey = `${target}::${initialChapterParam.trim()}`;
                    setExpandedChapters(prev => ({ ...prev, [chKey]: true }));
                    if (initialSubtopicParam) {
                        const stKey = `${chKey}::${initialSubtopicParam.trim()}`;
                        setExpandedSubtopics(prev => ({ ...prev, [stKey]: true }));
                    }
                }
                fetchSubjectChapters(target, { showSpinner: !chaptersCacheRef.current[target] });
            }
        } else if (status === 'authenticated' && !initialSubjectParam && !appliedUrlSubjectRef.current) {
            try {
                const rawLoc = localStorage.getItem('poll_last_location_v1');
                if (rawLoc) {
                    const loc = JSON.parse(rawLoc);
                    if (loc?.subject) {
                        appliedUrlSubjectRef.current = loc.subject;
                        setExpandedSubjects({ [loc.subject]: true });
                        if (loc.chapterKey) setExpandedChapters({ [loc.chapterKey]: true });
                        if (loc.subtopicKey) setExpandedSubtopics({ [loc.subtopicKey]: true });
                        fetchSubjectChapters(loc.subject, { showSpinner: !chaptersCacheRef.current[loc.subject] });
                    }
                }
            } catch {}
        }
    }, [status, initialSubjectParam, initialChapterParam, initialSubtopicParam, fetchSubjectChapters]);

    useEffect(() => {
        if (status !== 'authenticated') return;

        const refreshActiveView = () => {
            fetchMeta();
            const openSubjects = Object.entries(expandedSubjectsRef.current)
                .filter(([, isOpen]) => Boolean(isOpen))
                .map(([name]) => name);
            for (const subName of openSubjects) {
                fetchSubjectChapters(subName, { showSpinner: false });
            }
        };

        const handleVisibility = () => {
            if (document.visibilityState === 'visible') refreshActiveView();
        };

        window.addEventListener('focus', refreshActiveView);
        window.addEventListener('pageshow', refreshActiveView);
        document.addEventListener('visibilitychange', handleVisibility);

        return () => {
            window.removeEventListener('focus', refreshActiveView);
            window.removeEventListener('pageshow', refreshActiveView);
            document.removeEventListener('visibilitychange', handleVisibility);
        };
    }, [status, fetchMeta, fetchSubjectChapters]);

    useEffect(() => {
        if (status === 'unauthenticated') {
            router.push('/auth/signin?callbackUrl=/poll');
        }
    }, [status, router]);

    const handleToggleSubject = async (subjectName) => {
        const nextExpanded = !expandedSubjects[subjectName];
        setExpandedSubjects(prev => ({ ...prev, [subjectName]: nextExpanded }));

        if (!nextExpanded) return;

        const cached = chaptersCache[subjectName];
        if (cached) {
            const patch = readPendingProgressPatch();
            if (patch) {
                setChaptersCache(prev => ({
                    ...prev,
                    [subjectName]: applyProgressPatchToSubjectData(cached, patch)
                }));
            }
            fetchSubjectChapters(subjectName, { showSpinner: false });
            return;
        }

        const idbSubject = await readSubjectHierarchy(session?.user?.email, subjectName);
        if (idbSubject?.chapters?.length) {
            const patch = readPendingProgressPatch();
            const hydrated = patch ? applyProgressPatchToSubjectData(idbSubject, patch) : idbSubject;
            setChaptersCache(prev => ({ ...prev, [subjectName]: hydrated }));
            fetchSubjectChapters(subjectName, { showSpinner: false });
            return;
        }

        await fetchSubjectChapters(subjectName, { showSpinner: true });
    };

    const handlePreloadSubject = (subjectName) => {
        if (isSlowConnection()) return;
        if (chaptersCache[subjectName]) return;
        fetchSubjectChapters(subjectName, { showSpinner: false });
    };

    const handleToggleChapter = (chapterKey) => {
        const subjectPrefix = `${chapterKey.split('::')[0]}::`;
        setExpandedChapters(prev => {
            const nextVal = !prev[chapterKey];
            if (!nextVal) return { ...prev, [chapterKey]: false };
            const updated = { ...prev };
            if (!searchQuery.trim()) {
                Object.keys(updated).forEach((k) => {
                    if (k.startsWith(subjectPrefix)) updated[k] = false;
                });
            }
            updated[chapterKey] = true;
            return updated;
        });
        try {
            localStorage.setItem('poll_last_location_v1', JSON.stringify({
                subject: chapterKey.split('::')[0],
                chapterKey,
            }));
        } catch {}
    };

    const handleToggleSubtopic = (subtopicKey) => {
        setExpandedSubtopics(prev => ({ ...prev, [subtopicKey]: !prev[subtopicKey] }));
        try {
            const parts = subtopicKey.split('::');
            localStorage.setItem('poll_last_location_v1', JSON.stringify({
                subject: parts[0],
                chapterKey: `${parts[0]}::${parts[1]}`,
                subtopicKey,
            }));
        } catch {}
    };

    const handleExpandAll = () => {
        const nextCh = {};
        const nextSt = {};
        Object.entries(chaptersCache).forEach(([subName, subData]) => {
            (subData?.chapters || []).forEach((ch) => {
                const chKey = `${subName}::${ch.chapter}`;
                nextCh[chKey] = true;
                (ch.subtopics || []).forEach((st) => {
                    nextSt[`${chKey}::${st.subtopic}`] = true;
                });
            });
        });
        setExpandedChapters(nextCh);
        setExpandedSubtopics(nextSt);
    };

    const handleCollapseAll = () => {
        setExpandedChapters({});
        setExpandedSubtopics({});
    };

    if ((status === 'loading' || loading) && !meta) {
        return (
            <div className={styles.container}>
                <Navbar />
                <div className={styles.loadingContainer}>
                    <div className={styles.spinner} />
                    <p>Loading Poll Practice...</p>
                </div>
            </div>
        );
    }

    const examLabel = formatExamLabel(meta?.exam);

    if (meta && !meta.hasPaidAccess) {
        return (
            <div className={styles.container}>
                <Navbar />
                <div className={styles.header}>
                    <div className={styles.badge}>⚡ {examLabel} POLL PRACTICE</div>
                    <h1 className={styles.title}>{examLabel} Poll Practice</h1>
                    <p className={styles.subtitle}>
                        Practice chapterwise and subtopic-wise conceptual polls.
                    </p>
                </div>
                <div className={styles.content}>
                    <div className={styles.accessDeniedCard}>
                        <div className={styles.accessDeniedIcon}>🔒</div>
                        <h2 className={styles.accessDeniedTitle}>Access Restricted</h2>
                        <p className={styles.accessDeniedText}>
                            Poll Practice is available only for students enrolled in a paid test series.
                        </p>
                        <Link href="/test-series" className={styles.viewTestSeriesBtn}>
                            View Test Series
                        </Link>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className={styles.container}>
            <Navbar />

            <div className={styles.header}>
                <div className={styles.badge}>
                    ⚡ {examLabel} POLL PRACTICE
                </div>
                <h1 className={styles.title}>{examLabel} Poll Practice</h1>
                <p className={styles.subtitle}>
                    Practice chapterwise &amp; subtopic-wise conceptual polls.
                </p>
                <p className={styles.instructions}>
                    20 Questions • 30 Minutes • +4 / 0 Marking • Zero Negative Marking
                </p>
                <div className={styles.pollLegend}>
                    <span className={styles.legendItem}>
                        <span className={styles.legendDot} style={{ background: '#ffffff', boxShadow: '0 0 6px rgba(255,255,255,0.4)' }} />
                        <span>White: Standard</span>
                    </span>
                    <span className={styles.legendItem}>
                        <span className={styles.legendDot} style={{ background: '#facc15', boxShadow: '0 0 6px rgba(250,204,21,0.5)' }} />
                        <span style={{ color: '#facc15', fontWeight: '600' }}>Yellow: Assertion–Reasoning</span>
                    </span>
                    <span className={styles.legendItem}>
                        <span className={styles.legendDot} style={{ background: '#fb923c', boxShadow: '0 0 6px rgba(251,146,60,0.5)' }} />
                        <span style={{ color: '#fb923c', fontWeight: '600' }}>Orange: Difficult Level</span>
                    </span>
                </div>
            </div>

            <div className={styles.content}>
                {/* Search, Status Filter, and Expand/Collapse Toolbar */}
                <div style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '10px',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '1rem',
                    padding: '12px 14px',
                    borderRadius: '12px',
                    background: 'rgba(30, 41, 59, 0.55)',
                    border: '1px solid rgba(148, 163, 184, 0.16)',
                }}>
                    <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search chapters or subtopics..."
                        aria-label="Search chapters or subtopics"
                        style={{
                            flex: '1 1 220px',
                            minWidth: '180px',
                            padding: '8px 12px',
                            borderRadius: '8px',
                            border: '1px solid rgba(148, 163, 184, 0.25)',
                            background: 'rgba(15, 23, 42, 0.75)',
                            color: '#f1f5f9',
                            fontSize: '0.88rem',
                            outline: 'none',
                        }}
                    />
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                        {[
                            { id: 'ALL', label: 'All' },
                            { id: 'NOT_ATTEMPTED', label: 'Not Attempted' },
                            { id: 'ATTEMPTED', label: 'Attempted' },
                        ].map((f) => (
                            <button
                                key={f.id}
                                type="button"
                                onClick={() => setPollStatusFilter(f.id)}
                                style={{
                                    padding: '6px 10px',
                                    borderRadius: '8px',
                                    fontSize: '0.78rem',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    border: pollStatusFilter === f.id ? '1px solid #818cf8' : '1px solid rgba(148, 163, 184, 0.2)',
                                    background: pollStatusFilter === f.id ? 'rgba(99, 102, 241, 0.25)' : 'rgba(15, 23, 42, 0.5)',
                                    color: pollStatusFilter === f.id ? '#e0e7ff' : '#94a3b8',
                                }}
                            >
                                {f.label}
                            </button>
                        ))}
                        <button
                            type="button"
                            onClick={handleExpandAll}
                            style={{ padding: '6px 10px', borderRadius: '8px', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', border: '1px solid rgba(148, 163, 184, 0.2)', background: 'rgba(15, 23, 42, 0.5)', color: '#cbd5e1' }}
                        >
                            Expand All
                        </button>
                        <button
                            type="button"
                            onClick={handleCollapseAll}
                            style={{ padding: '6px 10px', borderRadius: '8px', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', border: '1px solid rgba(148, 163, 184, 0.2)', background: 'rgba(15, 23, 42, 0.5)', color: '#cbd5e1' }}
                        >
                            Collapse All
                        </button>
                    </div>
                </div>

                {/* Level 1: All Subjects */}
                <div className={styles.sectionLabel}>ALL SUBJECTS</div>
                <div className={styles.accordionRoot}>
                    {meta?.subjects?.map(sub => {
                        const isSubjectExpanded = Boolean(expandedSubjects[sub.name]);
                        const subjectData = chaptersCache[sub.name];
                        const chapters = subjectData?.chapters || [];
                        const isFetchingSubject = Boolean(loadingSubjects[sub.name]);

                        const totalChapters = subjectData ? chapters.length : sub.totalChapters;
                        const totalSubtopics = subjectData
                            ? chapters.reduce((acc, ch) => acc + (ch.totalSubtopics || 0), 0)
                            : sub.totalSubtopics;
                        const totalPolls = subjectData
                            ? chapters.reduce((acc, ch) => acc + (ch.totalPolls || 0), 0)
                            : sub.totalPolls;

                        return (
                            <div key={sub.name} className={styles.subjectSection}>
                                <button
                                    type="button"
                                    onClick={() => handleToggleSubject(sub.name)}
                                    onMouseEnter={() => handlePreloadSubject(sub.name)}
                                    onTouchStart={() => handlePreloadSubject(sub.name)}
                                    className={`glass-panel ${styles.subjectPanel}`}
                                    aria-expanded={isSubjectExpanded}
                                >
                                    <div className={styles.subjectLeft}>
                                        <div className={styles.subjectAccentBar} />
                                        <h2 className={styles.subjectHeading}>
                                            <span>{sub.name}</span>
                                            <span className={styles.subjectCount}>
                                                ({typeof totalChapters === 'number' ? `${totalChapters} chapters` : '...'}
                                                {typeof totalSubtopics === 'number' ? ` • ${totalSubtopics} subtopics` : ''}
                                                {typeof totalPolls === 'number' ? ` • ${totalPolls} ${totalPolls === 1 ? 'poll' : 'polls'}` : ''})
                                            </span>
                                        </h2>
                                    </div>

                                    <div className={styles.subjectRight}>
                                        {sub.completedPolls > 0 && (
                                            <span className={styles.subjectCompletedBadge}>
                                                {sub.completedPolls} Completed
                                            </span>
                                        )}
                                        <span className={styles.expandCircle} aria-hidden="true">
                                            {isSubjectExpanded ? '−' : '+'}
                                        </span>
                                    </div>
                                </button>

                                {/* Level 2: Subject -> Chapters */}
                                {isSubjectExpanded && (
                                    <div className={styles.chaptersWrapper}>
                                        <div className={`roadmap-line ${styles.timelineLine}`} />

                                        {isFetchingSubject && chapters.length === 0 ? (
                                            <div className={styles.inlineLoading}>
                                                <div className={styles.smallSpinner} />
                                                <span>Loading {sub.name} chapters...</span>
                                            </div>
                                        ) : chapters.length === 0 ? (
                                            <div className={styles.emptyNotice}>
                                                No chapters found for {sub.name}.
                                            </div>
                                        ) : (
                                            chapters
                                                .filter((ch) => {
                                                    const q = searchQuery.trim().toLowerCase();
                                                    if (!q) return true;
                                                    if (ch.chapter.toLowerCase().includes(q)) return true;
                                                    return (ch.subtopics || []).some((s) => s.subtopic.toLowerCase().includes(q));
                                                })
                                                .map(ch => {
                                                const chapterKey = `${sub.name}::${ch.chapter}`;
                                                const qLower = searchQuery.trim().toLowerCase();
                                                const isChapterExpanded = Boolean(expandedChapters[chapterKey]) || Boolean(qLower);
                                                const subtopics = (ch.subtopics || []).filter((st) => {
                                                    if (!qLower) return true;
                                                    return ch.chapter.toLowerCase().includes(qLower) || st.subtopic.toLowerCase().includes(qLower);
                                                });

                                                return (
                                                    <div
                                                        key={ch.chapter}
                                                        className={`${styles.chapterItem} ${isChapterExpanded ? styles.chapterItemExpanded : ''}`}
                                                    >
                                                        <div className={`chapter-dot ${styles.timelineDot}`} />

                                                        <button
                                                            type="button"
                                                            onClick={() => handleToggleChapter(chapterKey)}
                                                            className={`${styles.chapterPill} ${isChapterExpanded ? styles.chapterPillActive : ''}`}
                                                            aria-expanded={isChapterExpanded}
                                                        >
                                                            <span className={`${styles.chapterArrow} ${isChapterExpanded ? styles.chapterArrowActive : ''}`}>
                                                                {isChapterExpanded ? '▼' : '▶'}
                                                            </span>
                                                            <span className={styles.chapterTitle}>
                                                                {ch.chapter}
                                                                <span className={styles.chapterPollCount}>
                                                                    {ch.classLevel ? `• ${ch.classLevel} ` : ''}• {ch.totalSubtopics} {ch.totalSubtopics === 1 ? 'subtopic' : 'subtopics'} • {ch.totalPolls} {ch.totalPolls === 1 ? 'poll' : 'polls'}
                                                                </span>
                                                            </span>
                                                        </button>

                                                        {/* Level 3: Chapter -> Subtopics */}
                                                        {isChapterExpanded && (
                                                            <div className={styles.subtopicsWrapper}>
                                                                <div className={`roadmap-line ${styles.subtopicLine}`} />

                                                                {subtopics.length === 0 ? (
                                                                    <div className={styles.emptyNotice}>
                                                                        No subtopics found for this chapter.
                                                                    </div>
                                                                ) : (
                                                                    subtopics.map(st => {
                                                                        const subtopicKey = `${sub.name}::${ch.chapter}::${st.subtopic}`;
                                                                        const isSubtopicExpanded = Boolean(expandedSubtopics[subtopicKey]) || Boolean(qLower);
                                                                        const polls = (st.polls || []).filter((p) => {
                                                                            const isDone = Boolean(p.isCompleted || p.completed);
                                                                            if (pollStatusFilter === 'ATTEMPTED') return isDone;
                                                                            if (pollStatusFilter === 'NOT_ATTEMPTED') return !isDone;
                                                                            return true;
                                                                        });

                                                                        return (
                                                                            <div
                                                                                key={st.subtopic}
                                                                                className={`${styles.subtopicItem} ${isSubtopicExpanded ? styles.subtopicItemExpanded : ''}`}
                                                                            >
                                                                                <div className={styles.subtopicDot} />

                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => handleToggleSubtopic(subtopicKey)}
                                                                                    className={`${styles.subtopicPill} ${isSubtopicExpanded ? styles.subtopicPillActive : ''}`}
                                                                                    aria-expanded={isSubtopicExpanded}
                                                                                >
                                                                                    <span className={`${styles.chapterArrow} ${isSubtopicExpanded ? styles.chapterArrowActive : ''}`}>
                                                                                        {isSubtopicExpanded ? '▼' : '▶'}
                                                                                    </span>
                                                                                    <span className={styles.subtopicTitle}>
                                                                                        {st.subtopic}
                                                                                        <span className={styles.chapterPollCount}>
                                                                                            • {st.totalPolls} {st.totalPolls === 1 ? 'poll' : 'polls'}
                                                                                            {st.completedPolls > 0 ? ` • ${st.completedPolls} completed` : ''}
                                                                                        </span>
                                                                                    </span>
                                                                                </button>

                                                                                {/* Level 4: Subtopic -> All Polls */}
                                                                                {isSubtopicExpanded && (
                                                                                    <div className={styles.pollsContainer}>
                                                                                        {st.hasPolls ? (
                                                                                            <div className={styles.pollsGrid}>
                                                                                                {polls.map(p => {
                                                                                                    const isDone = Boolean(p.isCompleted || p.completed);
                                                                                                    const hasValidScore = isDone && !p.scoreUnavailable && typeof p.latestScore === 'number';
                                                                                                    const maxMarks = p.totalMarks || 80;

                                                                                                    let typeClass = '';
                                                                                                    let typeLabel = p.difficulty || 'Standard';
                                                                                                    if (p.colorType === 'yellow') {
                                                                                                        typeClass = styles.pollCardYellow;
                                                                                                        typeLabel = 'Assertion–Reasoning';
                                                                                                    } else if (p.colorType === 'orange') {
                                                                                                        typeClass = styles.pollCardOrange;
                                                                                                        typeLabel = 'Difficult';
                                                                                                    }

                                                                                                    return (
                                                                                                        <div
                                                                                                            key={p.pollNumber}
                                                                                                            className={`${styles.pollCard} ${typeClass} ${isDone ? styles.pollCardCompleted : ''}`}
                                                                                                        >
                                                                                                            <div className={styles.pollCardTop}>
                                                                                                                <div className={styles.pollCardTitleRow}>
                                                                                                                    <span className={styles.pollTitle}>Poll {p.pollNumber}</span>
                                                                                                                    <span className={styles.pollTypeTag}>{typeLabel}</span>
                                                                                                                </div>
                                                                                                                <div className={styles.pollMetaRow}>
                                                                                                                    <span>{p.totalQuestions || 20} Questions</span>
                                                                                                                    <span>•</span>
                                                                                                                    <span>{p.durationMinutes || 30} Mins</span>
<span>•</span>
<span>{maxMarks} Marks</span>
                                                                                                                </div>
                                                                                                            </div>

                                                                                                            <div className={styles.pollCardBottom}>
                                                                                                                {isDone ? (
                                                                                                                    <span className={styles.statusCompleted}>
                                                                                                                        ✓ {hasValidScore ? `${p.latestScore}/${maxMarks} (${Math.round((p.latestScore / maxMarks) * 100)}%)` : 'Completed'}
                                                                                                                    </span>
                                                                                                                ) : (
                                                                                                                    <span className={styles.statusPending}>Not Attempted</span>
                                                                                                                )}

                                                                                                                <Link
                                                                                                                    href={`/poll/take?subject=${encodeURIComponent(sub.name)}&chapter=${encodeURIComponent(ch.chapter)}&subtopic=${encodeURIComponent(st.subtopic)}&poll=${p.pollNumber}`}
                                                                                                                    className={styles.startPollBtn}
                                                                                                                >
                                                                                                                    {isDone ? 'Retake Poll' : 'Start Poll'}
                                                                                                                </Link>
                                                                                                            </div>
                                                                                                        </div>
                                                                                                    );
                                                                                                })}
                                                                                            </div>
                                                                                        ) : (
                                                                                            <div className={styles.incompleteNotice}>
                                                                                                {st.totalQuestions === 0
                                                                                                    ? 'No Poll is currently available for this subtopic.'
                                                                                                    : `Poll will be available once 20 questions are available for this subtopic (currently ${st.totalQuestions}).`}
                                                                                            </div>
                                                                                        )}
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                        );
                                                                    })
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}

export default function PollPage() {
    return (
        <Suspense fallback={
            <div className={styles.container}>
                <Navbar />
                <div className={styles.loadingContainer}>
                    <div className={styles.spinner} />
                    <p>Loading Poll Practice...</p>
                </div>
            </div>
        }>
            <PollPageContent />
        </Suspense>
    );
}
