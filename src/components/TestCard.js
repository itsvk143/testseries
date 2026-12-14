'use client';
import { memo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import styles from './TestCard.module.css';
import { Lock, Play, PlayCircle, BarChart2 } from 'lucide-react';

// Fix #6 — session passed as prop instead of calling useSession() per card
const TestCard = memo(({ test, exam, session, layout = 'card', isCompleted = false, activeTab = '', onBeforeNavigate = null }) => {
    const router = useRouter();

    const isTestCompleted = Boolean(isCompleted || test?.isCompleted);
    const testHref = activeTab
        ? `/test-series/${exam}/${test.id}?tab=${encodeURIComponent(activeTab)}`
        : `/test-series/${exam}/${test.id}`;

    const handleClick = (e) => {
        if (onBeforeNavigate) onBeforeNavigate();
        if (!session) {
            e.preventDefault();
            router.push('/auth/signin?callbackUrl=' + encodeURIComponent(testHref));
        }
    };

    const isLive = test.type === 'LIVE';
    const now = new Date();
    const liveStart = isLive ? new Date(test.liveStart) : null;
    const liveEnd = isLive ? new Date(test.liveEnd) : null;
    
    let liveStatus = null; // 'UPCOMING', 'ACTIVE', 'ENDED'
    if (isLive) {
        if (now < liveStart) liveStatus = 'UPCOMING';
        else if (now >= liveStart && now <= liveEnd) liveStatus = 'ACTIVE';
        else liveStatus = 'ENDED';
    }

    const formatDate = (date) => {
        if (!date) return '';
        return date.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    };

    const isSunday = test.id.includes('-SUNDAY-');
    const isPartTest = test.type === 'PART' && !isSunday;
    const isPT = isSunday;
    const isCT = test.type === 'LIVE' && !isPT;
    const REGULAR_CHAPTER_TEST_3_IDS = new Set([
        'neet-CHAPTER-Zoology-Animal-Kingdom-11-TEST-3',
        'neet-CHAPTER-Botany-Anatomy-of-Flowering-Plants-11-TEST-3',
        'neet-CHAPTER-Botany-Photosynthesis-in-Higher-Plants-11-TEST-3',
        'neet-CHAPTER-Zoology-Neural-Control-and-Coordination-11-TEST-3',
        'neet-CHAPTER-Chemistry-Coordination-Compounds-12-TEST-3',
        'neet-CHAPTER-Chemistry-Coordination-Compounds-12-TEST-4'
    ]);
    const isRegularChapterCard = Boolean(test.isRegularChapterCard || REGULAR_CHAPTER_TEST_3_IDS.has(test.id));
    const isBFC3 = test.id === 'neet-CHAPTER-Zoology-Body-Fluids-and-Circulation-11-TEST-3' || (test.id?.includes('Body-Fluids-and-Circulation') && test.id?.includes('TEST-3'));
    const isBFC4 = test.id === 'neet-CHAPTER-Zoology-Body-Fluids-and-Circulation-11-TEST-4' || (test.id?.includes('Body-Fluids-and-Circulation') && test.id?.includes('TEST-4'));
    const isBC4 = test.id?.includes('Biological-Classification') && test.id?.includes('TEST-4');
    const isAR = !isRegularChapterCard && (isBFC4 || test.difficultyTier === 'AR Special' || (test.id?.includes('TEST-3') && !isBFC3)) && !isBFC3 && !isBC4;
    const isT2 = !isRegularChapterCard && (test.id?.includes('TEST-2') || isBFC3 || isBC4 || test.difficultyTier?.includes('Practice Test'));
    const isSpecial = isSunday || isCT;

    // Determine badge style
    let badgeClass = styles.badgeMock;
    if (test.type === 'PYQ') badgeClass = styles.badgePyq;
    if (isSpecial || isAR || isT2 || isPartTest) badgeClass = ''; // Use inline style below

    let badgeLabel = test.type === 'MOCK' ? 'FULL' : test.type;
    let badgeStyle = {};

    if (isPartTest) {
        badgeLabel = 'PART TEST';
        badgeStyle = { background: 'rgba(6, 182, 212, 0.12)', color: '#06b6d4', border: '1px solid rgba(6, 182, 212, 0.25)' };
    } else if (isSpecial) {
        badgeLabel = `${isPT ? 'PT' : 'CT'}${liveStatus ? ' • ' + liveStatus : ''}`;
        badgeStyle = { background: 'rgba(220, 38, 38, 0.1)', color: '#ef4444' };
    } else if (isAR) {
        badgeLabel = 'A&R SPECIAL';
        badgeStyle = { background: 'rgba(245, 158, 11, 0.12)', color: '#f59e0b', border: '1px solid rgba(245, 158, 11, 0.25)' };
    } else if (isT2) {
        badgeLabel = 'PRACTICE';
        badgeStyle = { background: 'rgba(56, 189, 248, 0.12)', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.25)' };
    }

    const displayTitle = isAR
        ? (test.targetQuestionsCount && test.questionsCount < test.targetQuestionsCount
            ? `Assertion–Reasoning Test — ${test.questionsCount} of ${test.targetQuestionsCount} Questions`
            : (test.title || 'Assertion–Reasoning Special Test'))
        : test.title;

    return (
        <div className={`${styles.card} ${layout === 'list' ? styles.listView : ''}`}>
            <div className={layout === 'list' ? styles.mainInfo : ''}>
                <div className={styles.header}>
                    <span className={`${styles.badge} ${badgeClass}`} style={badgeStyle}>
                        {badgeLabel}
                    </span>
                    <span className={styles.year}>
                        {test.year}{test.classGrade && test.classGrade !== 'All Test' && test.type !== 'PART' ? ` • Class ${test.classGrade}` : ''}
                    </span>
                </div>
                <h3 className={styles.title}>{displayTitle?.replace(/\s*\((Class|class)\s*(11|12)\)/gi, '')}</h3>
                {test.description && !test.syllabus && (
                    <p className={styles.description} style={{ whiteSpace: 'pre-line', marginBottom: test.syllabus ? '0.75rem' : '0' }}>
                        {test.description}
                    </p>
                )}
                {test.syllabus && (
                    <div className={styles.description}>
                        <p style={{ marginBottom: '0.35rem', fontWeight: '600', fontSize: '0.8rem', color: 'var(--primary)' }}>
                            {test.type === 'SUBJECT' ? 'Chapters Covered:' : 'Part Syllabus Test covering:'}
                        </p>
                        {Object.entries(test.syllabus).map(([subject, chapters]) => (
                            <div key={subject} style={{ marginBottom: '0.25rem', fontSize: '0.82rem' }}>
                                {test.type !== 'SUBJECT' && <strong>{subject}: </strong>}
                                {chapters.join(', ')}.
                            </div>
                        ))}
                    </div>
                )}
                <div className={styles.meta}>
                    <span>{test.questionsCount === 'Subjective' ? 'Subjective' : `${test.questionsCount} Qs`}</span>
                    <span>•</span>
                    <span>{test.duration} Mins</span>
                    <span>•</span>
                    <span>{test.totalMarks} Marks</span>
                </div>
                {(exam === 'bitsat' || test.id?.startsWith('bitsat-')) && test.type === 'MOCK' && (
                    <div style={{ fontSize: '0.76rem', color: (test.subjectMode === 'biology' || test.id?.includes('BIO')) ? '#10b981' : 'var(--primary)', marginTop: '0.45rem', fontWeight: '600' }}>
                        {(test.subjectMode === 'biology' || test.id?.includes('BIO'))
                            ? 'Physics 30 • Chemistry 30 • Biology 40 • English 10 • Logical Reasoning 20'
                            : 'Physics 30 • Chemistry 30 • Mathematics 40 • English 10 • Logical Reasoning 20'}
                    </div>
                )}
                {test.difficulty && (
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.4rem', fontWeight: '500', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>Difficulty: {test.difficulty === 'Mixed' ? 'Mixed (Easy + Medium + Hard)' : test.difficulty}</span>
                        {test.difficultyTier && (
                            <span style={{ fontSize: '0.72rem', background: 'rgba(56, 189, 248, 0.1)', color: '#38bdf8', padding: '1px 6px', borderRadius: '4px', border: '1px solid rgba(56, 189, 248, 0.25)' }}>
                                {test.difficultyTier}
                            </span>
                        )}
                    </div>
                )}
            </div>

            <div className={layout === 'list' ? styles.actionBlock : ''}>
            {isTestCompleted && session ? (
                <Link
                    href={testHref}
                    onClick={() => onBeforeNavigate?.()}
                    className={`${styles.button} ${styles.buttonAnalyse}`}
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.5rem',
                        background: '#10b981',
                        color: '#ffffff',
                        fontWeight: 700,
                        textDecoration: 'none',
                        boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)'
                    }}
                >
                    <BarChart2 size={16} /> Analyse
                </Link>
            ) : isLive && liveStatus === 'UPCOMING' ? (
                <button disabled className={styles.button} style={{ width: '100%', opacity: 0.6, cursor: 'not-allowed', background: 'var(--surface)' }}>
                    Starts: {formatDate(liveStart)}
                </button>
            ) : isLive && liveStatus === 'ENDED' ? (
                session ? (
                    <Link href={testHref} onClick={() => onBeforeNavigate?.()} className={styles.button} style={{ width: '100%', background: '#334155', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        Attempt
                    </Link>
                ) : (
                    <button onClick={handleClick} className={styles.button} style={{ width: '100%', background: '#334155', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                        <Lock size={16} /> Sign In
                    </button>
                )
            ) : session ? (
                <Link href={testHref} onClick={() => onBeforeNavigate?.()} className={styles.button} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                    {isLive ? <><span style={{color: '#ef4444'}}><PlayCircle size={16} /></span> Start {isPT ? 'PT' : 'CT'} Test</> : <><Play size={16} /> Start Test</>}
                </Link>
            ) : (
                <button onClick={handleClick} className={styles.button} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                    <Lock size={16} /> Sign In
                </button>
            )}
            </div>
        </div>
    );
});

TestCard.displayName = 'TestCard';

export default TestCard;
