/**
 * questionStructureParser.js
 * Pure, non-destructive classification and structural parsing for PollTest questions.
 * Never mutates question content, answer keys, or IDs.
 */

export function classifyQuestionType(q) {
  if (!q) return 'MCQ';
  const rawType = String(q.type || q.questionType || '').toUpperCase();
  const text = String(q.text || q.question || '');
  const subject = String(q.subject || '').toLowerCase();
  const hasImage = Boolean(q.image && String(q.image).trim());

  if (rawType === 'NUMERICAL' || rawType.includes('NUMERICAL')) {
    return 'NUMERICAL';
  }
  if (/Assertion\s*\(A\)/i.test(text) && /Reason\s*\(R\)/i.test(text)) {
    return 'ASSERTION_REASON';
  }
  if (/\bColumn[\s-]*I\b.*\bColumn[\s-]*II\b.*\bMatrix\b/is.test(text) || /\bmatrix\s*match/i.test(text)) {
    return 'MATRIX_MATCHING';
  }
  if (
    (/\bList[\s-]*I\b/i.test(text) && /\bList[\s-]*II\b/i.test(text)) ||
    (/\bColumn[\s-]*I\b/i.test(text) && /\bColumn[\s-]*II\b/i.test(text)) ||
    /^\s*Match\s+the\s+/im.test(text)
  ) {
    return 'MATCH_FOLLOWING';
  }
  if (/Statement[\s-]*(?:I|1)\b/i.test(text) && /Statement[\s-]*(?:II|2)\b/i.test(text)) {
    return 'MULTIPLE_STATEMENT';
  }
  if (hasImage) {
    if (subject.includes('chem')) return 'CHEM_STRUCTURE';
    if (subject.includes('phys')) return 'PHYSICS_DIAGRAM';
    return 'IMAGE_BASED';
  }
  return 'MCQ';
}

export function getQuestionTypeLabel(kind) {
  switch (kind) {
    case 'NUMERICAL': return 'Numerical';
    case 'ASSERTION_REASON': return 'Assertion–Reason';
    case 'MATRIX_MATCHING': return 'Matrix Match';
    case 'MATCH_FOLLOWING': return 'Match the Following';
    case 'MULTIPLE_STATEMENT': return 'Statement Based';
    case 'CHEM_STRUCTURE': return 'Structure Based';
    case 'PHYSICS_DIAGRAM': return 'Diagram Based';
    case 'IMAGE_BASED': return 'Visual Question';
    default: return 'MCQ';
  }
}

/**
 * Parses structured text formats (Assertion-Reason, Statement I/II, and non-Markdown
 * Match the Following blocks) into structured renderable objects.
 * Markdown pipe tables are left intact for LatexRenderer's native table renderer.
 */
export function parseQuestionStructure(rawText) {
  const text = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!text) return { kind: 'PLAIN', text: '' };

  // 1. Assertion (A) + Reason (R)
  const arMatch = text.match(/([\s\S]*?)(?:\*\*)?Assertion\s*\(A\)\s*:?(?:\*\*)?\s*([\s\S]*?)\n+\s*(?:\*\*)?Reason\s*\(R\)\s*:?(?:\*\*)?\s*([\s\S]*)$/i);
  if (arMatch) {
    return {
      kind: 'ASSERTION_REASON',
      intro: arMatch[1].trim(),
      assertion: arMatch[2].trim(),
      reason: arMatch[3].trim(),
    };
  }

  // 2. Statement I / Statement II (or Statement 1 / Statement 2)
  const stMatch = text.match(/([\s\S]*?)(?:\*\*)?Statement[\s-]*(I|1)\s*:?(?:\*\*)?\s*([\s\S]*?)\n+\s*(?:\*\*)?Statement[\s-]*(II|2)\s*:?(?:\*\*)?\s*([\s\S]*)$/i);
  if (stMatch) {
    return {
      kind: 'STATEMENTS',
      intro: stMatch[1].trim(),
      statements: [
        { label: `Statement ${stMatch[2]}`, text: stMatch[3].trim() },
        { label: `Statement ${stMatch[4]}`, text: stMatch[5].trim() },
      ],
    };
  }

  // 3. If text already contains a Markdown pipe table with separator row, let LatexRenderer render it
  const lines = text.split('\n');
  const hasMarkdownTable = lines.some((l, idx) =>
    idx + 1 < lines.length &&
    l.includes('|') &&
    lines[idx + 1].includes('|') &&
    /^\|?(?:\s*:?[-–—]{2,}:?\s*\|)+\s*:?[-–—]{2,}:?\s*\|?$/.test(lines[idx + 1].trim())
  );
  if (hasMarkdownTable) {
    return { kind: 'PLAIN', text };
  }

  // 4. Match the Following: Column I / List-I ... Column II / List-II blocks
  const colSplit = text.match(/([\s\S]*?)\n\s*(?:\*\*)?(Column\s*I|List[\s-]*I)(?:\*\*)?\s*:?\s*\n([\s\S]*?)\n\s*(?:\*\*)?(Column\s*II|List[\s-]*II)(?:\*\*)?\s*:?\s*\n([\s\S]*)$/i);
  if (colSplit) {
    const leftItems = colSplit[3].split('\n').map(s => s.trim()).filter(Boolean);
    const rightItems = colSplit[5].split('\n').map(s => s.trim()).filter(Boolean);
    if (leftItems.length >= 2 && rightItems.length >= 2) {
      const len = Math.max(leftItems.length, rightItems.length);
      const rows = Array.from({ length: len }, (_, i) => ({
        left: leftItems[i] || '',
        right: rightItems[i] || '',
      }));
      return {
        kind: 'MATCH_TABLE',
        intro: colSplit[1].trim(),
        leftHeader: colSplit[2].trim(),
        rightHeader: colSplit[4].trim(),
        rows,
      };
    }
  }

  // 5. Match the Following: two inline lines "(A) ..., (B) ..." and "(1) ..., (2) ..."
  const matchIntro = text.match(/^([\s\S]*?)\n\s*(\([A-Za-z]\)\s*[^\n]+)\n\s*(\((?:1|i)\)\s*[^\n]+)$/i);
  if (matchIntro) {
    const leftParts = matchIntro[2].split(/,\s*(?=\([A-Za-z]\))/).map(s => s.trim()).filter(Boolean);
    const rightParts = matchIntro[3].split(/,\s*(?=\((?:\d+|[ivx]+)\))/i).map(s => s.trim()).filter(Boolean);
    if (leftParts.length >= 2 && rightParts.length >= 2) {
      const len = Math.max(leftParts.length, rightParts.length);
      const rows = Array.from({ length: len }, (_, i) => ({
        left: leftParts[i] || '',
        right: rightParts[i] || '',
      }));
      return {
        kind: 'MATCH_TABLE',
        intro: matchIntro[1].trim(),
        leftHeader: 'List-I',
        rightHeader: 'List-II',
        rows,
      };
    }
  }

  // 6. Match the Following: paired lines "(A) Foo - (i) Bar"
  if (/^\s*Match\b/i.test(text)) {
    const pairLines = lines.slice(1).map(l => l.trim()).filter(Boolean);
    const parsedPairs = pairLines.map(l => l.match(/^(\([A-Za-z]\)\s*.+?)\s+[-–—]\s+(\((?:\d+|[ivx]+)\)\s*.+)$/i));
    if (pairLines.length >= 2 && parsedPairs.every(Boolean)) {
      return {
        kind: 'MATCH_TABLE',
        intro: lines[0].trim(),
        leftHeader: 'List-I',
        rightHeader: 'List-II',
        rows: parsedPairs.map(m => ({ left: m[1].trim(), right: m[2].trim() })),
      };
    }
  }

  return { kind: 'PLAIN', text };
}
