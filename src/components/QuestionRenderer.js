'use client';

import { useState, useMemo, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { parseQuestionStructure, classifyQuestionType } from '@/lib/questionStructureParser';
import styles from './QuestionRenderer.module.css';

const LatexRenderer = dynamic(() => import('./LatexRenderer'), {
  ssr: false,
  loading: () => <span style={{ opacity: 0.6 }}>Loading...</span>,
});

/**
 * Reusable QuestionRenderer for PollTest (Test Series + Polls).
 * Supports Standard MCQs, Match the Following, Assertion-Reason,
 * Multiple Statement, Matrix Match, Numerical, Image/Structure/Diagram questions.
 */
export default function QuestionRenderer({
  question,
  selectedAnswer = '',
  onSelectAnswer,
  submitted = false,
  allowNumerical = false,
}) {
  const [imgError, setImgError] = useState(false);

  const rawText = question?.text || question?.question || '';
  const questionId = question?.id ?? question?._id;
  useEffect(() => {
    setImgError(false);
  }, [questionId, question?.image]);
  const parsed = useMemo(() => parseQuestionStructure(rawText), [rawText]);
  const kind = useMemo(() => classifyQuestionType(question), [question]);
  const isNumerical = allowNumerical && kind === 'NUMERICAL';

  const normalizedOptions = useMemo(() => {
    if (!Array.isArray(question?.options)) return [];
    return question.options.map((rawOpt, idx) => {
      if (typeof rawOpt === 'object' && rawOpt !== null) {
        const id = String(rawOpt.id ?? rawOpt.key ?? String.fromCharCode(97 + idx)).toLowerCase();
        const label = String(rawOpt.label || id.toUpperCase());
        return {
          id,
          label,
          text: String(rawOpt.text ?? ''),
          image: rawOpt.image || '',
        };
      }
      const id = String.fromCharCode(97 + idx);
      return {
        id,
        label: id.toUpperCase(),
        text: String(rawOpt ?? ''),
        image: '',
      };
    });
  }, [question?.options]);

  const currentSelection = String(selectedAnswer ?? '').toLowerCase();
  const correctOpt = String(question?.correctOption ?? '').toLowerCase();

  return (
    <div className={styles.questionShell} data-question-kind={kind}>
      <div className={styles.stemArea}>
        {parsed.kind === 'ASSERTION_REASON' && (
          <>
            {parsed.intro && (
              <div className={styles.introText}>
                <LatexRenderer text={parsed.intro} />
              </div>
            )}
            <div className={styles.statementStack}>
              <div className={styles.statementBox}>
                <span className={styles.statementLabel}>Assertion (A)</span>
                <div><LatexRenderer text={parsed.assertion} /></div>
              </div>
              <div className={`${styles.statementBox} ${styles.statementBoxReason}`}>
                <span className={styles.statementLabel}>Reason (R)</span>
                <div><LatexRenderer text={parsed.reason} /></div>
              </div>
            </div>
          </>
        )}

        {parsed.kind === 'STATEMENTS' && (
          <>
            {parsed.intro && (
              <div className={styles.introText}>
                <LatexRenderer text={parsed.intro} />
              </div>
            )}
            <div className={styles.statementStack}>
              {parsed.statements.map((st, idx) => (
                <div
                  key={st.label}
                  className={`${styles.statementBox} ${idx % 2 === 1 ? styles.statementBoxReason : ''}`}
                >
                  <span className={styles.statementLabel}>{st.label}</span>
                  <div><LatexRenderer text={st.text} /></div>
                </div>
              ))}
            </div>
          </>
        )}

        {parsed.kind === 'MATCH_TABLE' && (
          <>
            {parsed.intro && (
              <div className={styles.introText}>
                <LatexRenderer text={parsed.intro} />
              </div>
            )}
            <div className={styles.matchTableWrap}>
              <table className={styles.matchTable}>
                <thead>
                  <tr>
                    <th>{parsed.leftHeader}</th>
                    <th>{parsed.rightHeader}</th>
                  </tr>
                </thead>
                <tbody>
                  {parsed.rows.map((row, idx) => (
                    <tr key={idx}>
                      <td><LatexRenderer text={row.left} /></td>
                      <td><LatexRenderer text={row.right} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {parsed.kind === 'PLAIN' && <LatexRenderer text={parsed.text} />}

        {question?.image && (
          <div className={styles.diagramBox}>
            {!imgError ? (
              <img
                key={`${questionId}-${question.image}`}
                src={question.image}
                alt="Question Diagram"
                className={styles.diagramImg}
                onError={() => setImgError(true)}
              />
            ) : (
              <div className={styles.diagramFallback}>
                Diagram image unavailable ({question.image})
              </div>
            )}
          </div>
        )}
      </div>

      {isNumerical ? (
        <div className={styles.numericalBox}>
          <h4 className={styles.numericalLabel}>Numerical Answer Input:</h4>
          <input
            type="text"
            disabled={submitted}
            className={styles.numericalInput}
            placeholder="Type your numerical value here..."
            value={selectedAnswer ?? ''}
            onChange={(e) => onSelectAnswer?.(e.target.value)}
          />
          {submitted && (
            <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.95rem' }}>
              <div style={{ color: '#94a3b8' }}>
                Your Input:{' '}
                <strong style={{ color: selectedAnswer ? '#e2e8f0' : '#f87171' }}>
                  {selectedAnswer || 'Unattempted'}
                </strong>
              </div>
              <div style={{ color: '#10b981', fontWeight: 'bold' }}>
                Correct Answer: {question.correctOption}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className={styles.optionsList}>
          {normalizedOptions.length > 0 ? (
            normalizedOptions.map((opt) => {
              const isSelected = currentSelection === opt.id;
              const isCorrect = opt.id === correctOpt;
              const isWrong = submitted && isSelected && !isCorrect;

              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={submitted}
                  className={[
                    styles.optionCard,
                    isSelected ? styles.optionSelected : '',
                    submitted && isCorrect ? styles.optionCorrect : '',
                    isWrong ? styles.optionWrong : '',
                    submitted ? styles.optionLocked : '',
                  ].filter(Boolean).join(' ')}
                  onClick={() => !submitted && onSelectAnswer?.(opt.id)}
                >
                  <span className={styles.optionBadge}>{opt.label}</span>
                  <div className={styles.optionBody}>
                    <LatexRenderer text={opt.text} />
                    {opt.image && (
                      <img src={opt.image} alt={`Option ${opt.label}`} className={styles.optionImage} />
                    )}
                  </div>
                  {submitted && (isCorrect || isWrong) && (
                    <span className={`${styles.optionStatusTag} ${isCorrect ? styles.tagCorrect : styles.tagWrong}`}>
                      {isCorrect ? '✓ Correct Answer' : '✕ Your Choice'}
                    </span>
                  )}
                </button>
              );
            })
          ) : (
            <p style={{ color: '#94a3b8', fontStyle: 'italic', padding: '10px 0' }}>
              No options available for this question.
            </p>
          )}
        </div>
      )}

      {submitted && (
        <div className={styles.explanationBox}>
          <h4 className={styles.explanationTitle}>
            <span>💡</span> Explanation &amp; Solution
          </h4>
          <div className={styles.explanationBody}>
            {question?.explanation && question.explanation.trim() ? (
              <LatexRenderer text={question.explanation} />
            ) : (
              <span style={{ fontStyle: 'italic', color: '#94a3b8' }}>
                Solution not available for this question.
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
