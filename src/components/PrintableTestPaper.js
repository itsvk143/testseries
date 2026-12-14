'use client';

import dynamic from 'next/dynamic';
import './PrintableTestPaper.css';
import { formatExamDisplayName, resolvePrintHeading } from '@/lib/printTestHelper';

const LatexRenderer = dynamic(() => import('@/components/LatexRenderer'), { ssr: false });

function formatCorrectOptionDisplay(q) {
    if (q.correctOption) {
        return String(q.correctOption).toUpperCase();
    }
    if (typeof q.correctAnswer === 'number' && q.correctAnswer >= 0 && q.correctAnswer <= 3) {
        return ['A', 'B', 'C', 'D'][q.correctAnswer];
    }
    if (q.correctAnswer !== undefined && q.correctAnswer !== null) {
        return String(q.correctAnswer);
    }
    return '—';
}

export default function PrintableTestPaper({
    test,
    testId,
    exam,
    questions = [],
    includeAnswerKey = false,
    includeExplanations = false,
}) {
    const heading = resolvePrintHeading({ test, testId, exam, questions });
    const examDisplay = formatExamDisplayName(exam, testId);
    const totalMarks = test?.totalMarks || (questions.length * 4);
    const duration = test?.duration || 60;
    const uniqueSubjects = [...new Set(questions.map(q => q.subject).filter(Boolean))];
    const showSubjectHeadings = uniqueSubjects.length > 1;

    return (
        <div id="polltest-print-root" className="print-root" aria-hidden="true">
            <header className="print-header">
                <div className="print-brand">PollTestSeries</div>
                <h1 className="print-title">{heading}</h1>
                <div className="print-meta">
                    <span>Exam: {examDisplay}</span>
                    <span>Questions: {questions.length}</span>
                    <span>Max Marks: {totalMarks}</span>
                    <span>Duration: {duration} Mins</span>
                </div>
            </header>

            <div className="print-question-container">
                {questions.map((q, idx) => {
                    const prevSubject = idx > 0 ? questions[idx - 1].subject : null;
                    const isNewSubject = showSubjectHeadings && q.subject && q.subject !== prevSubject;
                    const hasLongOption = Array.isArray(q.options) && q.options.some(o => (o?.text || '').length > 34);
                    const imgSrc = q.image || q.img || '';

                    return (
                        <div key={q.id || idx}>
                            {isNewSubject && (
                                <div className="print-section-heading">{q.subject}</div>
                            )}
                            <article className="print-question">
                                <div className="print-q-stem">
                                    <span className="print-q-num">Q{idx + 1}.</span>
                                    <LatexRenderer text={q.text || q.question || ''} />
                                </div>

                                {imgSrc && (
                                    <img
                                        src={imgSrc}
                                        alt={`Question ${idx + 1} diagram`}
                                        className="print-q-image"
                                    />
                                )}

                                {Array.isArray(q.options) && q.options.length > 0 ? (
                                    <div className={hasLongOption ? 'print-options-vertical' : 'print-options'}>
                                        {q.options.map((opt, oIdx) => {
                                            const label = (opt.id || ['A', 'B', 'C', 'D'][oIdx] || '').toUpperCase();
                                            return (
                                                <div key={opt.id || oIdx} className="print-option-item">
                                                    <span className="print-option-label">({label})</span>
                                                    <span><LatexRenderer text={opt.text || ''} /></span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <div className="print-numerical-note">[Numerical Value Question]</div>
                                )}
                            </article>
                        </div>
                    );
                })}
            </div>

            {includeAnswerKey && questions.length > 0 && (
                <section className="print-answer-section">
                    <h2 className="print-answer-heading">Answer Key — {heading}</h2>
                    <div className="print-answer-grid">
                        {questions.map((q, idx) => (
                            <div key={q.id || idx} className="print-answer-cell">
                                <strong>Q{idx + 1}</strong>
                                <span>({formatCorrectOptionDisplay(q)})</span>
                            </div>
                        ))}
                    </div>

                    {includeExplanations && (
                        <div className="print-explanations-container">
                            {questions.map((q, idx) => (
                                q.explanation ? (
                                    <div key={q.id || idx} className="print-explanation-item">
                                        <strong>Q{idx + 1}. ({formatCorrectOptionDisplay(q)}) </strong>
                                        <LatexRenderer text={q.explanation} />
                                    </div>
                                ) : null
                            ))}
                        </div>
                    )}
                </section>
            )}
        </div>
    );
}
