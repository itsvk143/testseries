'use client';
/* eslint-disable react-hooks/set-state-in-effect, @next/next/no-img-element */
import { useState, useEffect, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { useSession } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import Navbar from '@/components/Navbar';
import PrintableTestPaper from '@/components/PrintableTestPaper';
import { getTestById, getQuestionsForTest } from '@/data/testService';
import { buildReturnUrl } from '@/lib/testSeriesNav';
import { Printer } from 'lucide-react';

const LatexRenderer = dynamic(() => import('@/components/LatexRenderer'), { ssr: false });

function AdminTestPreviewContent() {
    const { data: session, status } = useSession();
    const router = useRouter();
    const searchParams = useSearchParams();
    const testId = searchParams.get('testId');
    const exam = searchParams.get('exam');
    const fromTab = searchParams.get('tab');

    const [test, setTest] = useState(null);
    const [questions, setQuestions] = useState([]);
    const [activeSubject, setActiveSubject] = useState('All');
    const [expandedQuestion, setExpandedQuestion] = useState(null);
    const [printMode, setPrintMode] = useState('paper'); // 'paper' | 'with-key'
    const [includeExplanations, setIncludeExplanations] = useState(false);
    const [isPreparingPrint, setIsPreparingPrint] = useState(false);

    useEffect(() => {
        if (status === 'unauthenticated') {
            router.push('/auth/signin');
        }
        if (status === 'authenticated' && !session?.user?.isAdmin) {
            router.push('/dashboard');
        }
    }, [status, session, router]);

    useEffect(() => {
        if (testId) {
            const foundTest = getTestById(testId);
            setTest(foundTest);
            const q = getQuestionsForTest(testId);
            if (q && q.length > 0) {
                setQuestions(q);
                setActiveSubject('All');
            }

            // Always fetch live questions from MongoDB via API
            fetch(`/api/questions?testId=${encodeURIComponent(testId)}&exam=${encodeURIComponent(exam || 'neet')}`, { cache: 'no-store' })
                .then(res => res.json())
                .then(data => {
                    if (Array.isArray(data) && data.length > 0) {
                        setQuestions(data);
                        setActiveSubject('All');
                    }
                })
                .catch(err => console.error('Failed to fetch test questions:', err));
        }
    }, [testId, exam]);

    if (status === 'loading') return null;
    if (!session?.user?.isAdmin) return null;

    const subjects = ['All', ...new Set(questions.map(q => q.subject))];
    const filteredQ = activeSubject === 'All' ? questions : questions.filter(q => q.subject === activeSubject);

    const testIdUpper = (testId || '').toUpperCase();
    let testType = '';
    if (testIdUpper.includes('-LIVE-')) testType = '🔴 Cumulative Test';
    else if (testIdUpper.includes('-PYQ-')) testType = '📚 PYQ Test';
    else if (testIdUpper.includes('-CHAPTER-')) testType = '📖 Chapter Test';
    else if (testIdUpper.includes('-SUBJECT-')) testType = '🔬 Subject Test';
    else if (testIdUpper.includes('-MOCK-')) testType = '📝 Full Test';
    else testType = '📋 Test';

    const handlePrintTest = async () => {
        if (!questions.length || isPreparingPrint) return;
        setIsPreparingPrint(true);
        try {
            // Allow KaTeX & mhchem dynamic imports in PrintableTestPaper to settle
            await new Promise((resolve) => setTimeout(resolve, 350));

            const printRoot = document.getElementById('polltest-print-root');
            if (printRoot) {
                const imgs = Array.from(printRoot.querySelectorAll('img'));
                await Promise.race([
                    Promise.all(
                        imgs.map((img) => {
                            if (img.complete) return Promise.resolve();
                            return new Promise((res) => {
                                img.addEventListener('load', res, { once: true });
                                img.addEventListener('error', res, { once: true });
                            });
                        })
                    ),
                    new Promise((resolve) => setTimeout(resolve, 3000)),
                ]);
            }
            window.print();
        } finally {
            setIsPreparingPrint(false);
        }
    };

    return (
        <>
        <div className="no-print" style={{ minHeight: '100vh', background: '#0f172a', color: 'white' }}>
            <Navbar />
            <div style={{ maxWidth: '960px', margin: '0 auto', padding: '32px 16px' }}>

                {/* Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '24px' }}>
                    <button
                        onClick={() => router.push(buildReturnUrl(exam || 'neet', fromTab, testId))}
                        style={{ background: 'none', border: '1px solid rgba(255,255,255,0.2)', color: '#94a3b8', padding: '8px 16px', borderRadius: '8px', cursor: 'pointer' }}
                    >
                        ← Back to {(exam || 'neet').toUpperCase()} Tests
                    </button>

                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                        <select
                            aria-label="Print mode"
                            value={printMode}
                            onChange={(e) => setPrintMode(e.target.value)}
                            style={{
                                background: 'rgba(255,255,255,0.06)',
                                border: '1px solid rgba(255,255,255,0.18)',
                                color: '#e2e8f0',
                                padding: '8px 12px',
                                borderRadius: '8px',
                                fontSize: '0.85rem',
                                cursor: 'pointer',
                            }}
                        >
                            <option value="paper" style={{ background: '#0f172a' }}>Question Paper Only</option>
                            <option value="with-key" style={{ background: '#0f172a' }}>Question Paper + Answer Key</option>
                        </select>

                        {printMode === 'with-key' && (
                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', color: '#cbd5e1', cursor: 'pointer' }}>
                                <input
                                    type="checkbox"
                                    checked={includeExplanations}
                                    onChange={(e) => setIncludeExplanations(e.target.checked)}
                                />
                                Explanations
                            </label>
                        )}

                        <button
                            type="button"
                            onClick={handlePrintTest}
                            disabled={questions.length === 0 || isPreparingPrint}
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '8px',
                                background: 'linear-gradient(135deg, #7c3aed, #4f46e5)',
                                border: '1px solid rgba(167, 139, 250, 0.4)',
                                color: '#ffffff',
                                padding: '8px 16px',
                                borderRadius: '8px',
                                fontWeight: '700',
                                fontSize: '0.88rem',
                                cursor: questions.length === 0 || isPreparingPrint ? 'not-allowed' : 'pointer',
                                opacity: questions.length === 0 || isPreparingPrint ? 0.6 : 1,
                            }}
                        >
                            <Printer size={16} />
                            {isPreparingPrint ? 'Preparing PDF…' : 'Print Test'}
                        </button>
                    </div>
                </div>

                <div style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '16px', padding: '28px', marginBottom: '24px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
                        <div>
                            <span style={{ background: 'rgba(139,92,246,0.2)', color: '#c4b5fd', padding: '4px 12px', borderRadius: '20px', fontSize: '0.8rem', fontWeight: '700', display: 'inline-block', marginBottom: '8px' }}>
                                {testType}
                            </span>
                            <h1 style={{ margin: 0, fontSize: '1.8rem', fontWeight: '800' }}>{testId}</h1>
                            <p style={{ margin: '8px 0 0', color: '#94a3b8' }}>
                                {questions.length} questions • {subjects.filter(s => s !== 'All').length} subjects
                            </p>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'flex-end' }}>
                            <span style={{ background: 'rgba(16,185,129,0.15)', color: '#10b981', padding: '6px 16px', borderRadius: '20px', fontSize: '0.85rem', fontWeight: '700' }}>
                                👁 Admin Preview Mode
                            </span>
                            <span style={{ color: '#64748b', fontSize: '0.8rem' }}>You are not taking this test</span>
                        </div>
                    </div>

                    {/* Subject tabs */}
                    {subjects.length > 1 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '20px' }}>
                            {subjects.map(s => (
                                <button
                                    key={s}
                                    onClick={() => setActiveSubject(s)}
                                    style={{
                                        padding: '6px 16px', borderRadius: '20px', border: 'none', cursor: 'pointer', fontSize: '0.85rem', fontWeight: '600',
                                        background: activeSubject === s ? 'rgba(139,92,246,0.3)' : 'rgba(255,255,255,0.05)',
                                        color: activeSubject === s ? '#c4b5fd' : '#94a3b8',
                                        transition: 'all 0.2s',
                                    }}
                                >
                                    {s} {s !== 'All' && `(${questions.filter(q => q.subject === s).length})`}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {/* Question List */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {filteredQ.map((q, idx) => (
                        <div
                            key={q.id}
                            style={{
                                background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
                                borderRadius: '12px', overflow: 'hidden', transition: 'border-color 0.2s',
                            }}
                        >
                            {/* Question Header */}
                            <div
                                onClick={() => setExpandedQuestion(expandedQuestion === q.id ? null : q.id)}
                                style={{ padding: '16px 20px', cursor: 'pointer', display: 'flex', gap: '16px', alignItems: 'flex-start', justifyContent: 'space-between' }}
                            >
                                <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start', flex: 1 }}>
                                    <span style={{ background: 'rgba(139,92,246,0.2)', color: '#c4b5fd', width: '32px', height: '32px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.8rem', fontWeight: '800', flexShrink: 0 }}>
                                        {idx + 1}
                                    </span>
                                    <div style={{ flex: 1 }}>
                                        <span style={{ background: 'rgba(255,255,255,0.06)', color: '#94a3b8', padding: '2px 8px', borderRadius: '6px', fontSize: '0.75rem', marginBottom: '6px', display: 'inline-block' }}>
                                            {q.subject}
                                        </span>
                                        <div style={{ margin: 0, fontSize: '0.95rem', lineHeight: '1.5', color: '#e2e8f0', whiteSpace: 'pre-line' }}>
                                            <LatexRenderer text={q.text} />
                                        </div>
                                        {(q.image || q.img) && (
                                            <div style={{ marginTop: '12px' }}>
                                                <img 
                                                    src={q.image || q.img} 
                                                    alt="Question Diagram" 
                                                    style={{ maxWidth: '100%', maxHeight: '280px', objectFit: 'contain', borderRadius: '8px', background: '#ffffff', padding: '6px', border: '1px solid rgba(255,255,255,0.15)' }} 
                                                />
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <span style={{ color: '#64748b', fontSize: '1.2rem', flexShrink: 0 }}>
                                    {expandedQuestion === q.id ? '▲' : '▼'}
                                </span>
                            </div>

                            {/* Expanded details */}
                            {expandedQuestion === q.id && (
                                <div style={{ borderTop: '1px solid rgba(255,255,255,0.07)', padding: '16px 20px', paddingLeft: '78px' }}>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '16px' }}>
                                        {q.options?.map(opt => (
                                            <div
                                                key={opt.id}
                                                style={{
                                                    padding: '10px 14px', borderRadius: '10px',
                                                    background: opt.id === q.correctOption ? 'rgba(16,185,129,0.15)' : 'rgba(255,255,255,0.04)',
                                                    border: `1px solid ${opt.id === q.correctOption ? 'rgba(16,185,129,0.4)' : 'rgba(255,255,255,0.08)'}`,
                                                    color: opt.id === q.correctOption ? '#10b981' : '#cbd5e1',
                                                    fontSize: '0.9rem',
                                                    display: 'flex', alignItems: 'center', gap: '8px',
                                                }}
                                            >
                                                <span style={{ fontWeight: '800', opacity: 0.6, textTransform: 'uppercase' }}>{opt.id}.</span>
                                                <LatexRenderer text={opt.text} />
                                                {opt.id === q.correctOption && <span style={{ marginLeft: 'auto', fontSize: '0.75rem', background: 'rgba(16,185,129,0.3)', padding: '2px 8px', borderRadius: '10px' }}>✓ Correct</span>}
                                            </div>
                                        ))}
                                    </div>
                                    {q.explanation && (
                                        <div style={{ background: 'rgba(139,92,246,0.1)', border: '1px solid rgba(139,92,246,0.2)', borderRadius: '10px', padding: '12px 16px' }}>
                                            <span style={{ color: '#a78bfa', fontWeight: '700', fontSize: '0.85rem' }}>💡 Explanation: </span>
                                            <span style={{ color: '#cbd5e1', fontSize: '0.9rem' }}><LatexRenderer text={q.explanation} /></span>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    ))}
                </div>

                {filteredQ.length === 0 && (
                    <div style={{ textAlign: 'center', padding: '60px', color: '#64748b' }}>
                        <div style={{ fontSize: '3rem', marginBottom: '16px' }}>📭</div>
                        <p>No questions found for this test.</p>
                    </div>
                )}
            </div>
        </div>
        <PrintableTestPaper
            test={test}
            testId={testId}
            exam={exam || 'neet'}
            questions={questions}
            includeAnswerKey={printMode === 'with-key'}
            includeExplanations={printMode === 'with-key' && includeExplanations}
        />
        </>
    );
}

export default function AdminTestPreviewPage() {
    return (
        <Suspense fallback={<div style={{ padding: '32px', color: 'white', textAlign: 'center', background: '#0f172a', minHeight: '100vh' }}>Loading preview...</div>}>
            <AdminTestPreviewContent />
        </Suspense>
    );
}
