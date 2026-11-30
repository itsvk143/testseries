'use client';

import { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import styles from './page.module.css';

function applyProgressPatchToSubjectData(subjectData, patch) {
    if (!subjectData?.chapters || !patch?.pollId) return subjectData;
    const p = patch.progress;
    if (!p) return subjectData;

    let changed = false;
    const updatedChapters = subjectData.chapters.map(ch => {
        let chChanged = false;
        const updatedPolls = ch.polls.map(poll => {
            if (poll.pollId === patch.pollId || (
                p.subject?.toLowerCase() === subjectData.subject?.toLowerCase() &&
                p.chapter?.toLowerCase() === ch.chapter?.toLowerCase() &&
                Number(p.pollNumber) === Number(poll.pollNumber)
            )) {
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
        return chChanged ? { ...ch, polls: updatedPolls } : ch;
    });

    return changed ? { ...subjectData, chapters: updatedChapters, fetchedAt: patch.updatedAt || subjectData.fetchedAt } : subjectData;
}

function PollPageContent() {
    const { data: session, status } = useSession();
    const router = useRouter();
    const searchParams = useSearchParams();
    const initialSubjectParam = searchParams.get('subject');

    const [loading, setLoading] = useState(true);
    const [meta, setMeta] = useState(null);
    const [selectedSubject, setSelectedSubject] = useState(null);
    const [chaptersData, setChaptersData] = useState(null);
    const [loadingChapters, setLoadingChapters] = useState(false);
    const [chaptersCache, setChaptersCache] = useState({});

    const lastMetaFetchedAtRef = useRef(0);
    const lastSubjectFetchedAtRef = useRef({});
    const selectedSubjectRef = useRef(null);
    const chaptersCacheRef = useRef({});
    const appliedUrlSubjectRef = useRef(null);
    selectedSubjectRef.current = selectedSubject;
    chaptersCacheRef.current = chaptersCache;

    const getMetaCacheKey = useCallback((email) => {
        const em = (email || session?.user?.email || '').trim().toLowerCase();
        return em ? `poll_meta_cache_${em}` : 'poll_meta_cache';
    }, [session?.user?.email]);

    const readPendingProgressPatch = () => {
        try {
            const raw = sessionStorage.getItem('poll_latest_progress_patch');
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            // Ignore patches older than 10 minutes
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
            const res = await fetch('/api/poll/meta', { cache: 'no-store' });
            if (res.status === 401) {
                router.push('/auth/signin?callbackUrl=/poll');
                return;
            }
            const data = await res.json();
            if (res.ok) {
                const serverTs = Number(data?.fetchedAt || Date.now());
                if (serverTs >= lastMetaFetchedAtRef.current) {
                    lastMetaFetchedAtRef.current = serverTs;
                    setMeta(data);
                    try {
                        sessionStorage.setItem(getMetaCacheKey(), JSON.stringify(data));
                    } catch {}
                }
            }
        } catch (err) {
            console.error('Failed to load poll meta:', err);
        } finally {
            setLoading(false);
        }
    }, [getMetaCacheKey, router]);

    const fetchSubjectChapters = useCallback(async (subjectName, { showSpinner = false } = {}) => {
        if (!subjectName) return;
        if (showSpinner) setLoadingChapters(true);
        try {
            const res = await fetch(`/api/poll/meta?subject=${encodeURIComponent(subjectName)}`, { cache: 'no-store' });
            const data = await res.json();
            if (res.ok && data?.chapters) {
                const serverTs = Number(data?.fetchedAt || Date.now());
                const prevTs = lastSubjectFetchedAtRef.current[subjectName] || 0;
                if (serverTs >= prevTs) {
                    lastSubjectFetchedAtRef.current[subjectName] = serverTs;
                    const patch = readPendingProgressPatch();
                    const finalData = patch && patch.updatedAt > serverTs
                        ? applyProgressPatchToSubjectData(data, patch)
                        : data;

                    setChaptersCache(prev => ({ ...prev, [subjectName]: finalData }));
                    if (selectedSubjectRef.current === subjectName) {
                        setChaptersData(finalData);
                    }
                }
            }
        } catch (err) {
            console.error('Failed to load subject chapters:', err);
        } finally {
            if (showSpinner) setLoadingChapters(false);
        }
    }, []);

    // Load fresh poll meta on mount (read scoped sessionStorage first, then live no-store fetch)
    useEffect(() => {
        if (status !== 'authenticated') return;

        try {
            // Clear legacy unscoped key so different users never share cached progress
            sessionStorage.removeItem('poll_meta_cache');
            const cached = sessionStorage.getItem(getMetaCacheKey(session?.user?.email));
            if (cached) {
                const parsed = JSON.parse(cached);
                setMeta(parsed);
                setLoading(false);
            }
        } catch {}

        fetchMeta();
    }, [status, session?.user?.email, fetchMeta, getMetaCacheKey]);

    // Automatically open subject if ?subject= is present in URL (e.g., returning after poll submission)
    useEffect(() => {
        if (status === 'authenticated' && initialSubjectParam) {
            const target = initialSubjectParam.trim();
            if (target && appliedUrlSubjectRef.current !== target) {
                appliedUrlSubjectRef.current = target;
                setSelectedSubject(target);
                fetchSubjectChapters(target, { showSpinner: !chaptersCacheRef.current[target] });
            }
        }
    }, [status, initialSubjectParam, fetchSubjectChapters]);

    // Auto-refresh live scores when tab regains focus, visibility, or bfcache pageshow
    useEffect(() => {
        if (status !== 'authenticated') return;

        const refreshActiveView = () => {
            fetchMeta();
            if (selectedSubjectRef.current) {
                fetchSubjectChapters(selectedSubjectRef.current, { showSpinner: false });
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

    // Redirect unauthenticated users
    useEffect(() => {
        if (status === 'unauthenticated') {
            router.push('/auth/signin?callbackUrl=/poll');
        }
    }, [status, router]);

    const handleSelectSubject = async (subjectName) => {
        setSelectedSubject(subjectName);
        if (typeof window !== 'undefined') {
            const nextUrl = `/poll?subject=${encodeURIComponent(subjectName)}`;
            window.history.replaceState(null, '', nextUrl);
        }

        // Instant optimistic render if in memory cache, then always revalidate fresh scores in background
        const cached = chaptersCache[subjectName];
        if (cached) {
            const patch = readPendingProgressPatch();
            const patched = patch ? applyProgressPatchToSubjectData(cached, patch) : cached;
            setChaptersData(patched);
            fetchSubjectChapters(subjectName, { showSpinner: false });
            return;
        }

        await fetchSubjectChapters(subjectName, { showSpinner: true });
    };

    const handlePreloadSubject = (subjectName) => {
        if (chaptersCache[subjectName]) return;
        fetchSubjectChapters(subjectName, { showSpinner: false });
    };

    const handleBackToSubjects = () => {
        setSelectedSubject(null);
        setChaptersData(null);
        if (typeof window !== 'undefined') {
            window.history.replaceState(null, '', '/poll');
        }
        fetchMeta();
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

    // Access requirement gate: Paid test series required
    if (meta && !meta.hasPaidAccess) {
        return (
            <div className={styles.container}>
                <Navbar />
                <div className={styles.header}>
                    <div className={styles.badge}>🗳️ CHAPTER POLLS</div>
                    <h1 className={styles.title}>Poll Practice</h1>
                    <p className={styles.subtitle}>
                        Short, high-yield chapter-wise practice tests with instant analysis.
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
                    ⚡ {meta?.exam || 'TEST'} POLL PRACTICE
                </div>
                <h1 className={styles.title}>Chapter Polls</h1>
                <p className={styles.subtitle}>
                    20 Questions • 30 Minutes • +4 / 0 Marking • Zero Negative Marking
                </p>
                <div className={styles.pollLegend}>
                    <span className={styles.legendItem}>
                        <span className={styles.legendDot} style={{ background: '#ffffff', boxShadow: '0 0 6px rgba(255,255,255,0.4)' }} />
                        <span>White: Standard</span>
                    </span>
                    <span className={styles.legendItem}>
                        <span className={styles.legendDot} style={{ background: '#facc15', boxShadow: '0 0 6px rgba(250,204,21,0.5)' }} />
                        <span style={{ color: '#facc15', fontWeight: '600' }}>Yellow: 20 Assertion–Reasoning</span>
                    </span>
                    <span className={styles.legendItem}>
                        <span className={styles.legendDot} style={{ background: '#fb923c', boxShadow: '0 0 6px rgba(251,146,60,0.5)' }} />
                        <span style={{ color: '#fb923c', fontWeight: '600' }}>Orange: 20 Difficult Level</span>
                    </span>
                </div>
            </div>

            <div className={styles.content}>
                {!selectedSubject ? (
                    /* Step 1: Subject Selection */
                    <div>
                        <h2 style={{ fontSize: '1.4rem', fontWeight: '700', marginBottom: '1rem', color: '#e2e8f0' }}>
                            Select Subject
                        </h2>
                        <div className={styles.subjectGrid}>
                            {meta?.subjects?.map(sub => (
                                <div
                                    key={sub.name}
                                    className={styles.subjectCard}
                                    onClick={() => handleSelectSubject(sub.name)}
                                    onMouseEnter={() => handlePreloadSubject(sub.name)}
                                    onTouchStart={() => handlePreloadSubject(sub.name)}
                                >
                                    <span className={styles.subjectIcon}>{sub.icon}</span>
                                    <span className={styles.subjectName}>{sub.name}</span>
                                    <span className={styles.subjectCompleted}>
                                        {sub.completedPolls} Completed
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                ) : (
                    /* Step 2: Chapters & Polls Listing */
                    <div>
                        <div className={styles.subHeader}>
                            <button onClick={handleBackToSubjects} className={styles.backBtn}>
                                &larr; Choose Another Subject
                            </button>
                            <div className={styles.currentSubjectTitle}>
                                <span>{selectedSubject}</span>
                                <span style={{ fontSize: '0.9rem', color: '#94a3b8', fontWeight: 'normal' }}>
                                    ({chaptersData?.chapters?.length || 0} Chapters)
                                </span>
                            </div>
                        </div>

                        {loadingChapters ? (
                            <div className={styles.loadingContainer}>
                                <div className={styles.spinner} />
                                <p>Loading chapters for {selectedSubject}...</p>
                            </div>
                        ) : (
                            <div className={styles.chapterList}>
                                {chaptersData?.chapters?.length === 0 ? (
                                    <div style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8' }}>
                                        No chapters found for {selectedSubject}.
                                    </div>
                                ) : (
                                    chaptersData?.chapters?.map(ch => (
                                        <div key={ch.chapter} className={styles.chapterCard}>
                                            <div className={styles.chapterHeader}>
                                                <div className={styles.chapterTitle}>{ch.chapter}</div>
                                                <div className={styles.chapterMeta}>
                                                    {ch.hasPolls ? (
                                                        <span>{ch.totalPolls} {ch.totalPolls === 1 ? 'Poll' : 'Polls'} Available ({ch.totalQuestions} Questions)</span>
                                                    ) : (
                                                        <span>{ch.totalQuestions} Questions</span>
                                                    )}
                                                </div>
                                            </div>

                                            {ch.hasPolls ? (
                                                <div className={styles.pollsGrid}>
                                                    {ch.polls.map(p => {
                                                        let colorClass = '';
                                                        let typeDescriptor = '';
                                                        if (p.colorType === 'yellow') {
                                                            colorClass = styles.pollBtnYellow;
                                                            typeDescriptor = '20 Assertion–Reasoning Questions';
                                                        } else if (p.colorType === 'orange') {
                                                            colorClass = styles.pollBtnOrange;
                                                            typeDescriptor = '20 Difficult-Level Questions';
                                                        }

                                                        const isDone = Boolean(p.isCompleted || p.completed);
                                                        const hasValidScore = isDone && !p.scoreUnavailable && typeof p.latestScore === 'number';
                                                        const maxMarks = p.totalMarks || 80;

                                                        const titleParts = [`Poll ${p.pollNumber}`];
                                                        if (typeDescriptor) titleParts.push(typeDescriptor);
                                                        if (hasValidScore) {
                                                            titleParts.push(`Latest Score: ${p.latestScore}/${maxMarks}`);
                                                            if (p.attemptCount > 0) titleParts.push(`${p.attemptCount} ${p.attemptCount === 1 ? 'attempt' : 'attempts'}`);
                                                        } else if (isDone) {
                                                            titleParts.push('Completed (Score Unavailable)');
                                                        }

                                                        return (
                                                            <Link
                                                                key={p.pollNumber}
                                                                href={`/poll/take?subject=${encodeURIComponent(selectedSubject)}&chapter=${encodeURIComponent(ch.chapter)}&poll=${p.pollNumber}`}
                                                                className={`${styles.pollBtn} ${isDone ? styles.pollBtnCompleted : ''} ${colorClass}`}
                                                                title={titleParts.join(' • ')}
                                                            >
                                                                <span className={styles.pollLabel}>Poll {p.pollNumber}</span>
                                                                {isDone && (
                                                                    <>
                                                                        <span className={styles.completedCheck} aria-label="Completed">✓</span>
                                                                        {hasValidScore ? (
                                                                            <span className={styles.scoreBadge}>
                                                                                {p.latestScore}/{maxMarks}
                                                                            </span>
                                                                        ) : (
                                                                            <span className={styles.scoreUnavailableBadge}>
                                                                                Score Unavailable
                                                                            </span>
                                                                        )}
                                                                    </>
                                                                )}
                                                            </Link>
                                                        );
                                                    })}
                                                </div>
                                            ) : (
                                                <div className={styles.incompleteNotice}>
                                                    {ch.totalQuestions === 0
                                                        ? 'No Poll is currently available for this chapter.'
                                                        : 'Poll will be available once 20 questions are available for this chapter.'}
                                                </div>
                                            )}
                                        </div>
                                    ))
                                )}
                            </div>
                        )}
                    </div>
                )}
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
