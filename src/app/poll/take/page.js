'use client';

import { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import Navbar from '@/components/Navbar';
import TestIntegrityWarning from '@/components/TestIntegrityWarning';
import QuestionReportModal from '@/components/QuestionReportModal';
import LeaveTestModal from '@/components/LeaveTestModal';
import QuestionRenderer from '@/components/QuestionRenderer';
import { dedupFetchJson, isSlowConnection } from '@/lib/perfFetch';
import styles from './page.module.css';

const LatexRenderer = dynamic(() => import('@/components/LatexRenderer'), {
    ssr: false,
    loading: () => <span style={{ opacity: 0.6 }}>Loading content...</span>
});

function PollTestContent() {
    const { data: session, status } = useSession();
    const router = useRouter();
    const searchParams = useSearchParams();

    const subject = searchParams.get('subject');
    const chapter = searchParams.get('chapter');
    const subtopic = searchParams.get('subtopic');
    const pollNumber = parseInt(searchParams.get('poll') || '1', 10);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [pollData, setPollData] = useState(null);

    // Test Taking State
    const [currentIndex, setCurrentIndex] = useState(0);
    const [answers, setAnswers] = useState({}); // { [qId]: 'a'|'b'|'c'|'d' }
    const [markedForReview, setMarkedForReview] = useState({}); // { [qId]: true }
    const [syncStatus, setSyncStatus] = useState('synced'); // 'synced' | 'syncing' | 'offline' | 'pending'
    const [timeLeft, setTimeLeft] = useState(1800); // 30 minutes in seconds
    const lastStateUpdatedAtRef = useRef(0);
    const syncTimerRef = useRef(null);
    const [showSubmitModal, setShowSubmitModal] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [paletteOpen, setPaletteOpen] = useState(false);
    const [isPinned, setIsPinned] = useState(false);
    const [twoColMode, setTwoColMode] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);

    // Test Integrity & Anti Tab-Switch Warning State
    const [testAttemptId, setTestAttemptId] = useState('');
    const [violationCount, setViolationCount] = useState(0);
    const [violations, setViolations] = useState([]);

    // Leave Test Warning Protection
    const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
    const [isLeaveSubmitting, setIsLeaveSubmitting] = useState(false);
    const [isLeaveSuccess, setIsLeaveSuccess] = useState(false);
    const [leaveErrorMessage, setLeaveErrorMessage] = useState('');
    const isLeaveSubmittingRef = useRef(false);

    // Question Reporting System State
    const [userReports, setUserReports] = useState({});
    const [isReportModalOpen, setIsReportModalOpen] = useState(false);
    const [selectedReportQuestion, setSelectedReportQuestion] = useState(null);
    const [isReviewReport, setIsReviewReport] = useState(false);

    const pollTestId = subject && chapter ? `POLL::${subject}::${chapter}::${subtopic || ''}::${pollNumber}` : `POLL::${pollNumber}`;
    const smartPollReturnUrl = subject
        ? `/poll?subject=${encodeURIComponent(subject)}${chapter ? `&chapter=${encodeURIComponent(chapter)}` : ''}${subtopic ? `&subtopic=${encodeURIComponent(subtopic)}` : ''}`
        : '/poll';
    const pollTestTitle = subject && chapter ? `${subject} • ${chapter} (Poll ${pollNumber})` : `Poll ${pollNumber}`;

    useEffect(() => {
        if (!session?.user?.email || !subject || !chapter) return;
        let isMounted = true;
        const fetchReports = async () => {
            try {
                const res = await fetch(`/api/reports?testId=${encodeURIComponent(pollTestId)}`);
                if (res.ok && isMounted) {
                    const data = await res.json();
                    if (data.reports) {
                        const map = {};
                        data.reports.forEach(r => {
                            if (r.questionId) map[String(r.questionId)] = r;
                        });
                        setUserReports(map);
                    }
                }
            } catch (err) {
                console.error('Failed to load poll reports:', err);
            }
        };
        fetchReports();
        return () => { isMounted = false; };
    }, [session?.user?.email, pollTestId, subject, chapter]);

    const handleReportSubmitted = (newReport) => {
        if (!newReport || !newReport.questionId) return;
        setUserReports(prev => ({
            ...prev,
            [String(newReport.questionId)]: newReport
        }));
    };

    useEffect(() => {
        if (subject && chapter && pollNumber) {
            const pollAttemptKey = `poll_attempt_${subject}_${chapter}_${pollNumber}`;
            try {
                let stored = sessionStorage.getItem(pollAttemptKey);
                if (!stored) {
                    stored = `poll_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
                    sessionStorage.setItem(pollAttemptKey, stored);
                }
                setTestAttemptId(stored);
            } catch (e) {
                setTestAttemptId(`poll_${Date.now()}`);
            }
        }
    }, [subject, chapter, pollNumber]);

    useEffect(() => {
        try {
            const savedPin = localStorage.getItem('poll_palette_pinned');
            if (savedPin === 'true') {
                setIsPinned(true);
            }
        } catch (e) {}
    }, []);

    const togglePin = () => {
        setIsPinned(prev => {
            const next = !prev;
            try {
                localStorage.setItem('poll_palette_pinned', String(next));
            } catch (e) {}
            if (next) {
                setPaletteOpen(true);
            }
            return next;
        });
    };

    const toggleFullscreen = () => {
        if (typeof document === 'undefined') return;
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
        } else {
            document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
        }
    };

    useEffect(() => {
        const handleFsChange = () => {
            setIsFullscreen(!!document.fullscreenElement);
        };
        document.addEventListener('fullscreenchange', handleFsChange);
        return () => document.removeEventListener('fullscreenchange', handleFsChange);
    }, []);

    // Result State
    const [resultData, setResultData] = useState(null);

    const timerRef = useRef(null);
    const submittingRef = useRef(false);

    useEffect(() => {
        if (status === 'unauthenticated') {
            router.push('/auth/signin');
            return;
        }

        if (status === 'authenticated') {
            if (!subject || !chapter) {
                setError('Missing subject or chapter parameter.');
                setLoading(false);
                return;
            }
            loadQuestions();
        }
    }, [status, subject, chapter, pollNumber]);

    // Timer countdown
    useEffect(() => {
        if (!pollData || resultData || timeLeft <= 0) return;

        timerRef.current = setInterval(() => {
            setTimeLeft(prev => {
                if (prev <= 1) {
                    clearInterval(timerRef.current);
                    handleAutoSubmit();
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);

        return () => clearInterval(timerRef.current);
    }, [pollData, resultData]);

    // Prefetch diagram images for the next 3 questions in the background (network-aware)
    useEffect(() => {
        if (!pollData?.questions || isSlowConnection() || typeof window === 'undefined') return;
        const upcoming = pollData.questions.slice(currentIndex + 1, currentIndex + 4);
        upcoming.forEach((q) => {
            if (q?.image) {
                const img = new window.Image();
                img.src = q.image;
            }
        });
    }, [pollData?.questions, currentIndex]);

    // Persist answers + markedForReview + currentIndex locally & sync to backend in background
    const draftKey = session?.user?.email && subject && chapter
        ? `poll_draft_v2_${session.user.email.toLowerCase()}_${subject}_${chapter}_${subtopic || ''}_${pollNumber}`
        : null;

    const syncSessionToServer = useCallback(async (payload) => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
            setSyncStatus('offline');
            return false;
        }
        setSyncStatus('syncing');
        try {
            const res = await fetch('/api/test-session', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            if (res.ok) {
                setSyncStatus('synced');
                return true;
            }
            setSyncStatus('pending');
            return false;
        } catch {
            setSyncStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'pending');
            return false;
        }
    }, []);

    useEffect(() => {
        if (!pollData || !draftKey || resultData) return;
        const nowTs = Date.now();
        lastStateUpdatedAtRef.current = nowTs;
        const snapshot = {
            answers,
            markedForReview,
            currentIndex,
            testAttemptId,
            updatedAt: nowTs,
        };
        try {
            localStorage.setItem(draftKey, JSON.stringify(snapshot));
        } catch {}

        if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
        syncTimerRef.current = setTimeout(() => {
            syncSessionToServer({
                testId: pollTestId,
                testAttemptId,
                answers,
                markedForReview,
                currentQuestionIndex: currentIndex,
                timeLeft,
                durationSeconds: 1800,
                clientUpdatedAt: nowTs,
                status: 'IN_PROGRESS',
            });
        }, 700);

        return () => {
            if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
        };
    }, [answers, markedForReview, currentIndex, pollData, draftKey, resultData, pollTestId, testAttemptId, syncSessionToServer]);

    // Flush pending sync automatically when browser comes back online
    useEffect(() => {
        const onOnline = () => {
            if (!pollData || resultData) return;
            syncSessionToServer({
                testId: pollTestId,
                testAttemptId,
                answers,
                markedForReview,
                currentQuestionIndex: currentIndex,
                timeLeft,
                durationSeconds: 1800,
                clientUpdatedAt: lastStateUpdatedAtRef.current || Date.now(),
                status: 'IN_PROGRESS',
            });
        };
        const onOffline = () => setSyncStatus('offline');
        window.addEventListener('online', onOnline);
        window.addEventListener('offline', onOffline);
        return () => {
            window.removeEventListener('online', onOnline);
            window.removeEventListener('offline', onOffline);
        };
    }, [pollData, resultData, pollTestId, testAttemptId, answers, markedForReview, currentIndex, timeLeft, syncSessionToServer]);

    // Keyboard navigation on desktop (ArrowLeft/ArrowRight, 1-4 / A-D)
    useEffect(() => {
        if (!pollData || resultData || showSubmitModal || isLeaveModalOpen || isReportModalOpen) return;
        const onKey = (e) => {
            const tag = e.target?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA') return;
            if (e.key === 'ArrowLeft') {
                setCurrentIndex((prev) => Math.max(0, prev - 1));
            } else if (e.key === 'ArrowRight') {
                setCurrentIndex((prev) => Math.min(pollData.questions.length - 1, prev + 1));
            } else if (['1', '2', '3', '4'].includes(e.key)) {
                const optId = String.fromCharCode(96 + Number(e.key));
                handleSelectOption(optId);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [pollData, resultData, showSubmitModal, isLeaveModalOpen, isReportModalOpen, currentIndex]);

    const handleRetakePoll = () => {
        setResultData(null);
        setAnswers({});
        setMarkedForReview({});
        setCurrentIndex(0);
        setTimeLeft(1800);
        setTestAttemptId(`poll_${Date.now()}`);
        loadQuestions();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const loadQuestions = async () => {
        setLoading(true);
        setError(null);
        try {
            const stQuery = subtopic ? `&subtopic=${encodeURIComponent(subtopic)}` : '';
            const url = `/api/poll/questions?subject=${encodeURIComponent(subject)}&chapter=${encodeURIComponent(chapter)}${stQuery}&poll=${pollNumber}`;
            const sessionUrl = `/api/test-session?testId=${encodeURIComponent(pollTestId)}`;

            const [qRes, sRes] = await Promise.all([
                dedupFetchJson(url, { retries: 1, timeoutMs: 12000 }),
                fetch(sessionUrl, { cache: 'no-store' }).then(r => r.ok ? r.json() : { session: null }).catch(() => ({ session: null })),
            ]);

            if (!qRes.ok) {
                setError(qRes.data.error || 'Failed to load questions.');
            } else {
                setPollData(qRes.data);
                const serverSess = sRes?.session || null;
                let localDraft = null;
                if (draftKey) {
                    try {
                        const raw = localStorage.getItem(draftKey);
                        if (raw) localDraft = JSON.parse(raw);
                    } catch {}
                }

                const serverTs = Number(serverSess?.clientUpdatedAt || (serverSess?.updatedAt ? new Date(serverSess.updatedAt).getTime() : 0));
                const localTs = Number(localDraft?.updatedAt || 0);
                const chosen = localTs > serverTs ? localDraft : serverSess;

                if (chosen) {
                    if (chosen.answers && typeof chosen.answers === 'object') setAnswers(chosen.answers);
                    if (chosen.markedForReview && typeof chosen.markedForReview === 'object') setMarkedForReview(chosen.markedForReview);
                    if (typeof chosen.currentIndex === 'number') setCurrentIndex(chosen.currentIndex);
                    else if (typeof chosen.currentQuestionIndex === 'number') setCurrentIndex(chosen.currentQuestionIndex);
                }

                // Always prefer server-authoritative remaining time when active session exists
                if (typeof serverSess?.serverTimeLeft === 'number') {
                    setTimeLeft(serverSess.serverTimeLeft);
                }
            }
        } catch (err) {
            setError('An error occurred while loading the poll questions.');
        } finally {
            setLoading(false);
        }
    };

    const toggleMarkForReview = () => {
        if (resultData || !pollData?.questions?.[currentIndex]) return;
        const qId = pollData.questions[currentIndex].id;
        setMarkedForReview(prev => {
            const next = { ...prev };
            if (next[qId]) delete next[qId];
            else next[qId] = true;
            return next;
        });
    };

    const handleSelectOption = (optionId) => {
        if (resultData) return; // Readonly if already submitted
        const qId = pollData.questions[currentIndex].id;
        setAnswers(prev => ({
            ...prev,
            [qId]: optionId
        }));
    };

    const handleClearOption = () => {
        if (resultData) return;
        const qId = pollData.questions[currentIndex].id;
        setAnswers(prev => {
            const updated = { ...prev };
            delete updated[qId];
            return updated;
        });
    };

    const handleAutoSubmit = async () => {
        if (submitting || submittingRef.current || resultData) return;
        submitPoll(true);
    };

    const submitPoll = async (isAuto = false, { throwOnError = false } = {}) => {
        if (submittingRef.current || resultData) return false;
        submittingRef.current = true;
        setSubmitting(true);
        clearInterval(timerRef.current);

        const timeTakenSeconds = 1800 - timeLeft;

        try {
            const headers = { 'Content-Type': 'application/json' };
            if (testAttemptId) {
                headers['Idempotency-Key'] = testAttemptId;
            }

            const res = await fetch('/api/poll/submit', {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    subject,
                    chapter,
                    ...(subtopic ? { subtopic } : {}),
                    pollNumber,
                    answers,
                    timeTakenSeconds,
                    testAttemptId,
                    violationCount,
                    violations
                })
            });

            const data = await res.json();
            if (res.ok) {
                setResultData(data);
                setShowSubmitModal(false);
                if (draftKey) {
                    try { localStorage.removeItem(draftKey); } catch {}
                }
                fetch(`/api/test-session?testId=${encodeURIComponent(pollTestId)}`, { method: 'DELETE' }).catch(() => {});
                try {
                    sessionStorage.removeItem(`poll_attempt_${subject}_${chapter}_${pollNumber}`);
                    // Invalidate cached poll metadata and persist latest progress patch for instant sync
                    const keysToRemove = [];
                    for (let i = 0; i < sessionStorage.length; i++) {
                        const k = sessionStorage.key(i);
                        if (k && k.startsWith('poll_meta_cache')) keysToRemove.push(k);
                    }
                    keysToRemove.forEach(k => sessionStorage.removeItem(k));
                    if (data.progress) {
                        sessionStorage.setItem('poll_latest_progress_patch', JSON.stringify({
                            pollId: data.progress.pollId,
                            progress: data.progress,
                            updatedAt: Date.now()
                        }));
                    }
                } catch (e) {}
                window.scrollTo({ top: 0, behavior: 'smooth' });
                return true;
            } else {
                const errMsg = data.error || 'Submission failed. Please try again.';
                if (throwOnError) throw new Error(errMsg);
                alert(errMsg);
                return false;
            }
        } catch (err) {
            console.error('Error submitting poll:', err);
            if (throwOnError) throw err;
            alert('An unexpected error occurred while submitting.');
            return false;
        } finally {
            submittingRef.current = false;
            setSubmitting(false);
        }
    };

    // Navigation and Leave Protection for active poll
    useEffect(() => {
        if (!pollData || resultData) return;

        if (typeof window !== 'undefined' && !window.history.state?.pollActive) {
            window.history.pushState({ pollActive: true }, '', window.location.href);
        }

        const handlePopState = () => {
            window.history.pushState({ pollActive: true }, '', window.location.href);
            setIsLeaveModalOpen(true);
        };

        const handleBeforeUnload = (e) => {
            e.preventDefault();
            e.returnValue = 'You are currently taking a test. If you leave this page, your test will be submitted with your answers recorded so far.';
            return e.returnValue;
        };

        const handleAnchorClick = (e) => {
            const anchor = e.target.closest('a');
            if (!anchor) return;
            const href = anchor.getAttribute('href');
            if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
            e.preventDefault();
            e.stopPropagation();
            setIsLeaveModalOpen(true);
        };

        window.addEventListener('popstate', handlePopState);
        window.addEventListener('beforeunload', handleBeforeUnload);
        document.addEventListener('click', handleAnchorClick, true);

        return () => {
            window.removeEventListener('popstate', handlePopState);
            window.removeEventListener('beforeunload', handleBeforeUnload);
            document.removeEventListener('click', handleAnchorClick, true);
        };
    }, [pollData, resultData]);

    const handleStayOnPoll = () => {
        if (isLeaveSubmittingRef.current || isLeaveSuccess) return;
        setIsLeaveModalOpen(false);
        setLeaveErrorMessage('');
    };

    const handleSubmitAndLeavePoll = async () => {
        if (isLeaveSubmittingRef.current || isLeaveSuccess) return;
        isLeaveSubmittingRef.current = true;
        setIsLeaveSubmitting(true);
        setLeaveErrorMessage('');
        try {
            await submitPoll(false, { throwOnError: true });
            if (draftKey) {
                try { localStorage.removeItem(draftKey); } catch {}
            }
            setIsLeaveSuccess(true);
            setTimeout(() => {
                setIsLeaveModalOpen(false);
                router.replace(smartPollReturnUrl);
            }, 650);
        } catch (err) {
            setLeaveErrorMessage(err.message || 'Submission failed. Please stay and try again.');
        } finally {
            isLeaveSubmittingRef.current = false;
            setIsLeaveSubmitting(false);
        }
    };

    const formatTimer = (secs) => {
        const m = Math.floor(secs / 60);
        const s = secs % 60;
        return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    };

    if (loading) {
        return (
            <div className={styles.container}>
                <Navbar />
                <div style={{ textAlign: 'center', padding: '5rem 1rem', color: '#94a3b8' }}>
                    <div className={styles.spinner} />
                    <p>Loading Poll {pollNumber} for {chapter}...</p>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className={styles.container}>
                <Navbar />
                <div style={{ maxWidth: '600px', margin: '4rem auto', padding: '2rem', textAlign: 'center' }}>
                    <div style={{ fontSize: '2.5rem', marginBottom: '1rem' }}>⚠️</div>
                    <h2 style={{ color: '#f87171', marginBottom: '1rem' }}>Unable to Open Poll</h2>
                    <p style={{ color: '#94a3b8', marginBottom: '2rem' }}>{error}</p>
                    <Link href="/poll" className={styles.primaryActionBtn}>
                        &larr; Back to Poll Practice
                    </Link>
                </div>
            </div>
        );
    }

    const currentQ = pollData?.questions?.[currentIndex];
    const answeredCount = Object.keys(answers).length;
    const unattemptedCount = (pollData?.questions?.length || 20) - answeredCount;

    // ==========================================================
    // 1. RESULT VIEW (Rendered immediately after submission)
    // ==========================================================
    if (resultData) {
        const { summary, questionsWithAnalysis } = resultData;

        return (
            <div className={styles.container}>
                <Navbar />

                <div style={{ maxWidth: '1100px', margin: '2rem auto', padding: '0 1.5rem' }}>
                    {/* Header Summary Banner */}
                    <div className={styles.resultHeader}>
                        <div className={styles.pollBadge}>
                            {subject} • {chapter}
                        </div>
                        <h1 className={styles.resultTitle}>Poll {pollNumber} Result</h1>
                        <p className={styles.resultSubtitle}>
                            Completed in {summary.timeTakenFormatted} • Standard +4 / 0 Marking Scheme
                            {summary.attemptNumber ? ` • Attempt #${summary.attemptNumber} (Latest Score Updated)` : ''}
                        </p>

                        <div className={styles.statsGrid}>
                            <div className={styles.statCard}>
                                <div className={styles.statCardVal}>{summary.totalQuestions}</div>
                                <div className={styles.statCardLabel}>Total Questions</div>
                            </div>
                            <div className={styles.statCard}>
                                <div className={styles.statCardVal} style={{ color: '#818cf8' }}>
                                    {summary.attempted}
                                </div>
                                <div className={styles.statCardLabel}>Attempted</div>
                            </div>
                            <div className={styles.statCard}>
                                <div className={styles.statCardVal} style={{ color: '#34d399' }}>
                                    {summary.correct}
                                </div>
                                <div className={styles.statCardLabel}>Correct</div>
                            </div>
                            <div className={styles.statCard}>
                                <div className={styles.statCardVal} style={{ color: '#f87171' }}>
                                    {summary.wrong}
                                </div>
                                <div className={styles.statCardLabel}>Wrong</div>
                            </div>
                            <div className={styles.statCard}>
                                <div className={styles.statCardVal} style={{ color: '#94a3b8' }}>
                                    {summary.unattempted}
                                </div>
                                <div className={styles.statCardLabel}>Unattempted</div>
                            </div>
                            <div className={styles.statCard} style={{ borderColor: 'rgba(168, 85, 247, 0.4)' }}>
                                <div className={styles.statCardVal} style={{ color: '#c084fc' }}>
                                    {summary.marksObtained} / {summary.maxMarks}
                                </div>
                                <div className={styles.statCardLabel}>Marks Obtained</div>
                            </div>
                            <div className={styles.statCard}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px' }}>
                                    <div
                                        style={{
                                            width: '44px',
                                            height: '44px',
                                            borderRadius: '50%',
                                            background: `conic-gradient(#38bdf8 ${Math.min(100, Math.max(0, Number(summary.accuracy) || 0)) * 3.6}deg, rgba(148, 163, 184, 0.2) 0deg)`,
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                        }}
                                    >
                                        <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: '#0f172a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem', fontWeight: 700, color: '#38bdf8' }}>
                                            {summary.accuracy}%
                                        </div>
                                    </div>
                                    <div style={{ textAlign: 'left' }}>
                                        <div className={styles.statCardLabel}>Accuracy</div>
                                        <div style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Time: {formatTimer(Math.max(0, 1800 - timeLeft))}</div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className={styles.resultButtons} style={{ flexWrap: 'wrap', gap: '10px' }}>
                            <Link href={smartPollReturnUrl} className={styles.primaryActionBtn}>
                                ⚡ More Polls from This Subtopic
                            </Link>
                            <button type="button" onClick={handleRetakePoll} className={styles.secondaryActionBtn} style={{ cursor: 'pointer' }}>
                                ↻ Retake This Poll
                            </button>
                            <Link href={subject ? `/poll?subject=${encodeURIComponent(subject)}` : '/poll'} className={styles.secondaryActionBtn}>
                                📚 Explore Other Chapters
                            </Link>
                        </div>
                    </div>

                    {/* Question-Wise Analysis Table */}
                    <h2 className={styles.sectionTitle}>Question Analysis</h2>
                    <div className={styles.analysisTableCard}>
                        <table className={styles.table}>
                            <thead>
                                <tr>
                                    <th>Q.No.</th>
                                    <th>Your Answer</th>
                                    <th>Correct Answer</th>
                                    <th>Result</th>
                                    <th style={{ textAlign: 'right' }}>Marks</th>
                                </tr>
                            </thead>
                            <tbody>
                                {questionsWithAnalysis.map((item) => (
                                    <tr key={item.id}>
                                        <td style={{ fontWeight: '700' }}>#{item.index}</td>
                                        <td style={{ fontWeight: '700' }}>{item.studentAnswer}</td>
                                        <td style={{ fontWeight: '700', color: '#34d399' }}>{item.correctAnswer}</td>
                                        <td>
                                            {item.result === 'Correct' && <span className={styles.correctTag}>✓ Correct</span>}
                                            {item.result === 'Wrong' && <span className={styles.wrongTag}>✗ Wrong</span>}
                                            {item.result === 'Unattempted' && <span className={styles.unattemptedTag}>— Unattempted</span>}
                                        </td>
                                        <td style={{ textAlign: 'right', fontWeight: '700' }}>
                                            {item.marks > 0 ? `+${item.marks}` : '0'}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {/* Detailed Question & Explanation Review */}
                    <h2 className={styles.sectionTitle}>Answer & Explanation Review</h2>
                    <div className={styles.reviewList}>
                        {questionsWithAnalysis.map((item) => (
                            <div key={item.id} className={styles.reviewCard}>
                                <div className={styles.reviewCardHeader}>
                                    <span className={styles.reviewQNumber}>Question {item.index} of 20</span>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                        <button
                                            type="button"
                                            id={`report-poll-review-${item.id}`}
                                            onClick={() => {
                                                setSelectedReportQuestion({
                                                    id: item.id,
                                                    _id: item.id,
                                                    text: item.text,
                                                    image: item.image,
                                                    options: item.options,
                                                    correctOption: item.correctAnswer,
                                                    correctAnswer: item.correctAnswer,
                                                    explanation: item.explanation,
                                                    subject: subject || 'General',
                                                    chapter: chapter || '',
                                                    topic: chapter || '',
                                                    exam: pollData?.exam || 'NEET'
                                                });
                                                setIsReviewReport(true);
                                                setIsReportModalOpen(true);
                                            }}
                                            title={userReports[item.id] ? `Reported (${userReports[item.id].status}) — Click to view/update` : "Report an issue with this question"}
                                            style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '6px',
                                                padding: '4px 10px',
                                                borderRadius: '6px',
                                                fontSize: '0.75rem',
                                                fontWeight: 600,
                                                cursor: 'pointer',
                                                transition: 'all 0.2s ease',
                                                border: userReports[item.id]
                                                    ? '1px solid rgba(245, 158, 11, 0.5)'
                                                    : '1px solid rgba(139, 92, 246, 0.35)',
                                                background: userReports[item.id]
                                                    ? 'rgba(245, 158, 11, 0.12)'
                                                    : 'rgba(99, 102, 241, 0.12)',
                                                color: userReports[item.id] ? '#fbbf24' : '#c7d2fe',
                                            }}
                                            onMouseEnter={(e) => {
                                                e.currentTarget.style.background = userReports[item.id]
                                                    ? 'rgba(245, 158, 11, 0.2)'
                                                    : 'rgba(99, 102, 241, 0.25)';
                                            }}
                                            onMouseLeave={(e) => {
                                                e.currentTarget.style.background = userReports[item.id]
                                                    ? 'rgba(245, 158, 11, 0.12)'
                                                    : 'rgba(99, 102, 241, 0.12)';
                                            }}
                                        >
                                            <span>🚩</span>
                                            <span>{userReports[item.id] ? 'Reported' : 'Report'}</span>
                                            {userReports[item.id] && (
                                                <span style={{
                                                    fontSize: '0.68rem',
                                                    padding: '1px 5px',
                                                    borderRadius: '4px',
                                                    background: 'rgba(245, 158, 11, 0.25)',
                                                    color: '#fef3c7',
                                                    textTransform: 'uppercase'
                                                }}>
                                                    {userReports[item.id].status?.replace('_', ' ')}
                                                </span>
                                            )}
                                        </button>
                                        {item.result === 'Correct' && <span className={styles.correctTag}>✓ Correct (+4 Marks)</span>}
                                        {item.result === 'Wrong' && <span className={styles.wrongTag}>✗ Wrong (0 Marks)</span>}
                                        {item.result === 'Unattempted' && <span className={styles.unattemptedTag}>— Unattempted (0 Marks)</span>}
                                    </div>
                                </div>

                                <div style={{ fontSize: '1.05rem', color: '#f1f5f9', lineHeight: '1.7', marginBottom: '1.25rem' }}>
                                    <LatexRenderer text={item.text} />
                                </div>

                                {item.image && (
                                    <div style={{ marginBottom: '1rem' }}>
                                        <img src={item.image} alt="Question Diagram" style={{ maxWidth: '100%', borderRadius: '8px' }} />
                                    </div>
                                )}

                                <div className={styles.reviewOptions}>
                                    {item.options.map(opt => {
                                        const isCorrect = opt.id.toUpperCase() === item.correctAnswer;
                                        const isStudentChoice = opt.id.toUpperCase() === item.studentAnswer;

                                        let optClass = styles.reviewOption;
                                        if (isCorrect) optClass += ` ${styles.reviewOptionCorrect}`;
                                        else if (isStudentChoice && !isCorrect) optClass += ` ${styles.reviewOptionWrongStudent}`;

                                        return (
                                            <div key={opt.id} className={optClass}>
                                                <span style={{ fontWeight: '700', width: '24px' }}>{opt.label}.</span>
                                                <div style={{ flex: 1 }}>
                                                    <LatexRenderer text={opt.text} />
                                                </div>
                                                {isCorrect && <span style={{ fontSize: '0.8rem', color: '#34d399', fontWeight: '700' }}>✓ Correct Option</span>}
                                                {isStudentChoice && !isCorrect && <span style={{ fontSize: '0.8rem', color: '#f87171', fontWeight: '700' }}>Your Choice</span>}
                                            </div>
                                        );
                                    })}
                                </div>

                                <div className={styles.explanationBox}>
                                    <div className={styles.explanationTitle}>💡 Explanation</div>
                                    <div className={styles.explanationText}>
                                        <LatexRenderer text={item.explanation} />
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>

                    <div style={{ textAlign: 'center', marginTop: '3rem' }}>
                        <Link href={subject ? `/poll?subject=${encodeURIComponent(subject)}` : '/poll'} className={styles.primaryActionBtn}>
                            ⚡ Return to Poll Practice
                        </Link>
                    </div>
                </div>

                {/* Question Report Modal (Review Mode) */}
                {selectedReportQuestion && (
                    <QuestionReportModal
                        isOpen={isReportModalOpen}
                        onClose={() => {
                            setIsReportModalOpen(false);
                            setSelectedReportQuestion(null);
                        }}
                        question={selectedReportQuestion}
                        testId={pollTestId}
                        testTitle={pollTestTitle}
                        attemptId={testAttemptId}
                        exam={pollData?.exam || 'NEET'}
                        isReview={isReviewReport}
                        existingReport={userReports[String(selectedReportQuestion.id || selectedReportQuestion._id)]}
                        onReportSubmitted={handleReportSubmitted}
                    />
                )}
            </div>
        );
    }

    // ==========================================================
    // 2. TEST TAKING VIEW
    // ==========================================================
    return (
        <div className={styles.container}>
            {/* Top Control Bar */}
            <div className={styles.topBar}>
                <div className={styles.topBarInner}>
                    <div className={styles.topBarLeft}>
                        {/* Hamburger Palette Button */}
                        <button
                            onClick={() => {
                                if (isPinned) {
                                    setIsPinned(false);
                                    setPaletteOpen(false);
                                    try { localStorage.setItem('poll_palette_pinned', 'false'); } catch (e) {}
                                } else {
                                    setPaletteOpen(prev => !prev);
                                }
                            }}
                            className={`${styles.hamburgerBtn} ${isPinned ? styles.hamburgerBtnPinned : ''}`}
                            title={isPinned ? "Click to unlock and collapse palette" : "Open Question Palette"}
                            aria-label="Toggle Question Palette"
                        >
                            <span className={styles.hamburgerIcon}>☰</span>
                            <span className={styles.hamburgerText}>Palette</span>
                            <span className={styles.paletteCounter}>
                                {answeredCount}/{pollData.questions.length}
                            </span>
                        </button>

                        {/* Lock Auto-Hide / Pin Palette Button */}
                        <button
                            onClick={togglePin}
                            className={`${styles.lockBtn} ${isPinned ? styles.lockBtnActive : ''}`}
                            title={isPinned ? "Unlock auto-hide (Collapsible drawer mode)" : "Lock palette to stay visible side-by-side with question"}
                        >
                            <span>{isPinned ? '🔒 Locked Visible' : '📌 Lock Palette'}</span>
                        </button>

                        {/* Fullscreen Button */}
                        <button
                            onClick={toggleFullscreen}
                            className={styles.fullscreenBtn}
                            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                        >
                            <span>{isFullscreen ? '⛶ Exit Fullscreen' : '⛶ Fullscreen'}</span>
                        </button>

                        <div className={styles.testInfo}>
                            <span className={styles.pollBadge}>{subject} • POLL {pollNumber}</span>
                            <span className={styles.chapterTitle}>{chapter}</span>
                        </div>
                    </div>

                    <div className={`${styles.timerBox} ${timeLeft < 300 ? styles.timerWarning : ''}`}>
                        <span>⏱️</span>
                        <span>{formatTimer(timeLeft)}</span>
                    </div>

                    <div
                        style={{
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            padding: '4px 10px',
                            borderRadius: '999px',
                            border: '1px solid',
                            borderColor: syncStatus === 'synced' ? 'rgba(52, 211, 153, 0.35)' : syncStatus === 'offline' ? 'rgba(245, 158, 11, 0.45)' : 'rgba(129, 140, 248, 0.4)',
                            background: syncStatus === 'synced' ? 'rgba(16, 185, 129, 0.12)' : syncStatus === 'offline' ? 'rgba(245, 158, 11, 0.14)' : 'rgba(99, 102, 241, 0.14)',
                            color: syncStatus === 'synced' ? '#6ee7b7' : syncStatus === 'offline' ? '#fcd34d' : '#c7d2fe',
                        }}
                    >
                        {syncStatus === 'synced' ? '● Synced' : syncStatus === 'syncing' ? '↻ Syncing...' : syncStatus === 'offline' ? '○ Saved Offline' : '⏳ Pending Sync'}
                    </div>

                    {violationCount > 0 && (
                        <div
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                                fontSize: '0.82rem',
                                fontWeight: 700,
                                color: '#f59e0b',
                                background: 'rgba(245, 158, 11, 0.12)',
                                border: '1px solid rgba(245, 158, 11, 0.35)',
                                padding: '4px 10px',
                                borderRadius: '8px'
                            }}
                            title="Number of tab switches or window departures recorded during this test"
                        >
                            <span>⚠️ Warnings:</span>
                            <span>{violationCount}</span>
                        </div>
                    )}

                    <div className={styles.topBarRight}>
                        <button
                            onClick={() => setShowSubmitModal(true)}
                            className={styles.submitBtn}
                        >
                            Submit Poll
                        </button>
                    </div>
                </div>
            </div>

            {/* Floating Left Edge Button to Open Palette Anytime (Hidden when pinned) */}
            {!isPinned && (
                <button
                    onClick={() => setPaletteOpen(prev => !prev)}
                    className={styles.floatingPaletteBtn}
                    title="Toggle Question Palette"
                    aria-label="Toggle Question Palette"
                >
                    <span style={{ fontSize: '1.2rem', lineHeight: 1 }}>☰</span>
                    <span className={styles.floatingText}>PALETTE</span>
                    <span className={styles.floatingCount}>{answeredCount}/{pollData.questions.length}</span>
                </button>
            )}

            {/* Backdrop for Drawer (Only when open and NOT pinned) */}
            {paletteOpen && !isPinned && (
                <div className={styles.drawerBackdrop} onClick={() => setPaletteOpen(false)} />
            )}

            {/* Main Layout (Full-width or Side-by-side when locked/pinned) */}
            <div className={`${styles.mainLayout} ${isPinned ? styles.layoutPinned : ''}`}>
                {/* Left-Side Question Palette: Drawer (when unpinned) or Docked Sidebar (when pinned) */}
                <aside className={`${styles.drawer} ${paletteOpen || isPinned ? styles.drawerOpen : ''} ${isPinned ? styles.drawerPinned : ''} ${twoColMode ? styles.drawer2Col : ''}`}>
                    <div className={styles.drawerHeader}>
                        <div className={styles.drawerHeaderInfo}>
                            <h3 className={styles.drawerTitle}>
                                <span>📑</span> {twoColMode ? 'Palette' : 'Question Palette'}
                            </h3>
                            <span className={styles.drawerSubtitle}>
                                {twoColMode ? `${answeredCount}/${pollData.questions.length} Ans` : `${answeredCount} of ${pollData.questions.length} Answered`}
                            </span>
                        </div>
                        <div className={styles.drawerHeaderActions}>
                            {isPinned && (
                                <button
                                    onClick={() => setTwoColMode(prev => !prev)}
                                    className={styles.colToggleBtn}
                                    title={twoColMode ? "Expand to 5 Columns" : "Shrink to 2 Columns (Small Size)"}
                                >
                                    {twoColMode ? '5 Col' : '2 Col'}
                                </button>
                            )}
                            <button
                                onClick={togglePin}
                                className={`${styles.drawerPinBtn} ${isPinned ? styles.drawerPinBtnActive : ''}`}
                                title={isPinned ? "Unlock auto-hide (collapsible drawer mode)" : "Lock palette to stay visible side-by-side with question"}
                            >
                                {isPinned ? '🔒' : '📌 Lock'}
                            </button>
                            {!isPinned && (
                                <button
                                    onClick={() => setPaletteOpen(false)}
                                    className={styles.drawerCloseBtn}
                                    title="Close Palette"
                                    aria-label="Close Palette"
                                >
                                    ✕
                                </button>
                            )}
                        </div>
                    </div>

                    <div className={styles.paletteGrid}>
                        {pollData.questions.map((q, idx) => {
                            const isAnswered = !!answers[q.id];
                            const isMarked = !!markedForReview[q.id];
                            const isCurrent = currentIndex === idx;

                            let itemClass = styles.paletteItem;
                            if (isAnswered) itemClass += ` ${styles.paletteItemAnswered}`;
                            if (isCurrent) itemClass += ` ${styles.paletteItemCurrent}`;

                            return (
                                <button
                                    key={q.id}
                                    className={itemClass}
                                    style={isMarked ? { boxShadow: isAnswered ? 'inset 0 0 0 2px #f59e0b' : 'inset 0 0 0 2px #a855f7', background: isAnswered ? undefined : 'rgba(168, 85, 247, 0.22)' } : undefined}
                                    onClick={() => {
                                        setCurrentIndex(idx);
                                    }}
                                >
                                    {idx + 1}
                                </button>
                            );
                        })}
                    </div>

                    <div className={styles.paletteLegend}>
                        <div className={styles.legendItem}>
                            <div className={styles.legendDot} style={{ background: '#34d399' }} />
                            <span className={styles.legendText}>{twoColMode ? `${answeredCount} Done` : `Answered (${answeredCount})`}</span>
                        </div>
                        <div className={styles.legendItem}>
                            <div className={styles.legendDot} style={{ background: '#64748b' }} />
                            <span className={styles.legendText}>{twoColMode ? `${unattemptedCount} Left` : `Unanswered (${unattemptedCount})`}</span>
                        </div>
                        <div className={styles.legendItem}>
                            <div className={styles.legendDot} style={{ border: '2px solid #a855f7' }} />
                            <span className={styles.legendText}>Current</span>
                        </div>
                    </div>

                    <div className={styles.drawerFooter}>
                        <button
                            onClick={() => {
                                if (!isPinned) setPaletteOpen(false);
                                setShowSubmitModal(true);
                            }}
                            className={styles.drawerSubmitBtn}
                        >
                            Submit Poll
                        </button>
                    </div>
                </aside>

                {/* Question Panel */}
                <div className={styles.questionPanel}>
                    <div className={styles.questionMeta}>
                        <span className={styles.qIndexBadge}>
                            Question {currentIndex + 1} of {pollData.questions.length}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <button
                                type="button"
                                id={`report-poll-q-${currentQ?.id}`}
                                onClick={() => {
                                    if (!currentQ) return;
                                    setSelectedReportQuestion({
                                        id: currentQ.id,
                                        _id: currentQ.id,
                                        text: currentQ.text,
                                        image: currentQ.image,
                                        options: currentQ.options,
                                        subject: subject || 'General',
                                        chapter: chapter || '',
                                        topic: chapter || '',
                                        exam: pollData?.exam || 'NEET'
                                    });
                                    setIsReviewReport(false);
                                    setIsReportModalOpen(true);
                                }}
                                title={currentQ && userReports[currentQ.id] ? `Reported (${userReports[currentQ.id].status}) — Click to view/update` : "Report an issue with this question"}
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                    padding: '4px 10px',
                                    borderRadius: '6px',
                                    fontSize: '0.78rem',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    transition: 'all 0.2s ease',
                                    border: currentQ && userReports[currentQ.id]
                                        ? '1px solid rgba(245, 158, 11, 0.5)'
                                        : '1px solid rgba(139, 92, 246, 0.35)',
                                    background: currentQ && userReports[currentQ.id]
                                        ? 'rgba(245, 158, 11, 0.12)'
                                        : 'rgba(99, 102, 241, 0.12)',
                                    color: currentQ && userReports[currentQ.id] ? '#fbbf24' : '#c7d2fe',
                                }}
                                onMouseEnter={(e) => {
                                    e.currentTarget.style.background = currentQ && userReports[currentQ.id]
                                        ? 'rgba(245, 158, 11, 0.2)'
                                        : 'rgba(99, 102, 241, 0.25)';
                                }}
                                onMouseLeave={(e) => {
                                    e.currentTarget.style.background = currentQ && userReports[currentQ.id]
                                        ? 'rgba(245, 158, 11, 0.12)'
                                        : 'rgba(99, 102, 241, 0.12)';
                                }}
                            >
                                <span>🚩</span>
                                <span>{currentQ && userReports[currentQ.id] ? 'Reported' : 'Report'}</span>
                                {currentQ && userReports[currentQ.id] && (
                                    <span style={{
                                        fontSize: '0.68rem',
                                        padding: '1px 5px',
                                        borderRadius: '4px',
                                        background: 'rgba(245, 158, 11, 0.25)',
                                        color: '#fef3c7',
                                        textTransform: 'uppercase'
                                    }}>
                                        {userReports[currentQ.id].status?.replace('_', ' ')}
                                    </span>
                                )}
                            </button>
                            <span className={styles.markingBadge}>+4 Marks / No Negative</span>
                        </div>
                    </div>

                    <div style={{ marginBottom: '1.25rem' }}>
                        <QuestionRenderer
                            question={currentQ}
                            selectedAnswer={answers[currentQ.id]}
                            onSelectAnswer={handleSelectOption}
                            submitted={false}
                            allowNumerical={false}
                        />
                    </div>

                    <div className={styles.navActions}>
                        <button
                            onClick={() => setCurrentIndex(prev => Math.max(0, prev - 1))}
                            disabled={currentIndex === 0}
                            className={styles.prevBtn}
                        >
                            &larr; Previous
                        </button>

                        <button
                            type="button"
                            onClick={toggleMarkForReview}
                            style={{
                                padding: '0.6rem 1rem',
                                borderRadius: '10px',
                                fontSize: '0.85rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                                border: markedForReview[currentQ?.id] ? '1px solid #a855f7' : '1px solid rgba(148, 163, 184, 0.28)',
                                background: markedForReview[currentQ?.id] ? 'rgba(168, 85, 247, 0.22)' : 'rgba(30, 41, 59, 0.65)',
                                color: markedForReview[currentQ?.id] ? '#e9d5ff' : '#cbd5e1',
                            }}
                        >
                            {markedForReview[currentQ?.id] ? '★ Marked for Review' : '☆ Mark for Review'}
                        </button>

                        {answers[currentQ.id] && (
                            <button onClick={handleClearOption} className={styles.clearBtn}>
                                Clear Selection
                            </button>
                        )}

                        <button
                            onClick={() => setCurrentIndex(prev => Math.min(pollData.questions.length - 1, prev + 1))}
                            disabled={currentIndex === pollData.questions.length - 1}
                            className={styles.nextBtn}
                        >
                            Next &rarr;
                        </button>
                    </div>
                </div>
            </div>

            {/* Submit Confirmation Modal */}
            {showSubmitModal && (
                <div className={styles.modalOverlay}>
                    <div className={styles.modalContent}>
                        <h3 className={styles.modalTitle}>Submit Poll?</h3>
                        <div className={styles.modalStats}>
                            <div className={styles.modalStatItem}>
                                <span className={styles.modalStatVal} style={{ color: '#34d399' }}>{answeredCount}</span>
                                <span className={styles.modalStatLabel}>Attempted</span>
                            </div>
                            <div className={styles.modalStatItem}>
                                <span className={styles.modalStatVal} style={{ color: '#94a3b8' }}>{unattemptedCount}</span>
                                <span className={styles.modalStatLabel}>Unattempted</span>
                            </div>
                            <div className={styles.modalStatItem}>
                                <span className={styles.modalStatVal} style={{ color: '#c084fc' }}>{formatTimer(timeLeft)}</span>
                                <span className={styles.modalStatLabel}>Time Left</span>
                            </div>
                        </div>

                        {unattemptedCount > 0 && (
                            <div style={{
                                background: 'rgba(245, 158, 11, 0.14)',
                                border: '1px solid rgba(245, 158, 11, 0.4)',
                                color: '#fcd34d',
                                borderRadius: '10px',
                                padding: '10px 12px',
                                fontSize: '0.85rem',
                                marginBottom: '1rem',
                            }}>
                                ⚠️ Warning: <strong>{unattemptedCount}</strong> question{unattemptedCount === 1 ? ' is' : 's are'} still unanswered.
                            </div>
                        )}

                        <p style={{ color: '#94a3b8', fontSize: '0.9rem', marginBottom: '1.5rem' }}>
                            Are you sure you want to submit this Poll? You will immediately see your result and answers with explanations.
                        </p>

                        <div className={styles.modalActions}>
                            <button
                                onClick={() => setShowSubmitModal(false)}
                                disabled={submitting}
                                className={styles.modalCancelBtn}
                            >
                                Continue Test
                            </button>
                            <button
                                onClick={() => submitPoll(false)}
                                disabled={submitting}
                                className={styles.modalConfirmBtn}
                            >
                                {submitting ? 'Submitting...' : 'Confirm Submit'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Test Integrity Warning System (Section 1-7) */}
            <TestIntegrityWarning
                isActive={status === 'authenticated' && !!pollData && !resultData && timeLeft > 0}
                testId={`POLL_${subject}_${chapter}_${pollNumber}`}
                testAttemptId={testAttemptId}
                onViolationCountChange={setViolationCount}
                onViolationsChange={setViolations}
            />

            {/* Question Report Modal (Active Test Mode) */}
            {selectedReportQuestion && (
                <QuestionReportModal
                    isOpen={isReportModalOpen}
                    onClose={() => {
                        setIsReportModalOpen(false);
                        setSelectedReportQuestion(null);
                    }}
                    question={selectedReportQuestion}
                    testId={pollTestId}
                    testTitle={pollTestTitle}
                    attemptId={testAttemptId}
                    exam={pollData?.exam || 'NEET'}
                    isReview={isReviewReport}
                    existingReport={userReports[String(selectedReportQuestion.id || selectedReportQuestion._id)]}
                    onReportSubmitted={handleReportSubmitted}
                />
            )}

            {/* Leave Test Protection Modal */}
            <LeaveTestModal
                isOpen={isLeaveModalOpen}
                onStay={handleStayOnPoll}
                onSubmitAndLeave={handleSubmitAndLeavePoll}
                isSubmitting={isLeaveSubmitting}
                isSubmittedSuccess={isLeaveSuccess}
                errorMessage={leaveErrorMessage}
            />
        </div>
    );
}

export default function PollTestPage() {
    return (
        <Suspense fallback={<div style={{ padding: '4rem', textAlign: 'center', color: '#94a3b8' }}>Loading poll...</div>}>
            <PollTestContent />
        </Suspense>
    );
}
