/**
 * Context-aware warning and LaTeX formatting detector for questionBank entries.
 * Distinguishes genuine formatting/conversational defects from valid derivations.
 */

export function validateQuestionWarnings(q, meta = {}) {
  const warnings = [];
  const questionId = String(q?._id || meta.questionId || 'unknown');
  const testId = String(meta.testId || 'N/A');
  const position = meta.position ?? 0;
  const subject = String(q?.subject || meta.subject || 'Unknown');

  const txt = String(q?.questionText ?? q?.question ?? '').trim();
  const opts = Array.isArray(q?.options)
    ? q.options.map((o) => String(typeof o === 'string' ? o : o?.text ?? ''))
    : [];
  const exp = String(q?.explanation ?? '').trim();

  function addWarning({ ruleName, matchedText, context, severity, classification, reason, recommendedAction }) {
    if (!reason || !reason.trim()) {
      throw new Error(`Audit metadata error: blank warning reason for rule ${ruleName}`);
    }
    warnings.push({
      ruleName,
      questionId,
      testId,
      position,
      subject,
      matchedText: String(matchedText || ''),
      context: String(context || '').slice(0, 160),
      severity,
      classification,
      reason: reason.trim(),
      recommendedAction: String(recommendedAction || 'Review manually').trim()
    });
  }

  // 1. Missing explanation check
  if (exp.length < 10) {
    addWarning({
      ruleName: 'MISSING_EXPLANATION',
      matchedText: exp,
      context: txt.slice(0, 80),
      severity: 'error',
      classification: 'MISSING_EXPLANATION',
      reason: 'Question explanation is missing or shorter than 10 characters.',
      recommendedAction: 'Write a complete, NCERT/JEE-aligned explanation.'
    });
  }

  const fields = [
    { name: 'question', val: txt },
    ...opts.map((o, i) => ({ name: `option_${i}`, val: o })),
    { name: 'explanation', val: exp }
  ];

  for (const f of fields) {
    const val = f.val;
    if (!val) continue;

    // 2. Unmatched unescaped $ delimiter check
    const unescapedDollars = val.match(/(?<!\\)\$/g) || [];
    if (unescapedDollars.length % 2 !== 0) {
      addWarning({
        ruleName: 'UNMATCHED_MATH_DELIMITER',
        matchedText: '$',
        context: val.slice(0, 120),
        severity: 'error',
        classification: 'GENUINE_FORMATTING_DEFECT',
        reason: `Unbalanced unescaped '$' delimiter count (${unescapedDollars.length}) in ${f.name}.`,
        recommendedAction: 'Balance inline $...$ or display $$...$$ delimiters.'
      });
    }

    // 3. Malformed LaTeX environment check (\begin{X} without matching \end{X})
    const begins = [...val.matchAll(/\\begin\{([a-zA-Z*]+)\}/g)].map((m) => m[1]);
    const ends = [...val.matchAll(/\\end\{([a-zA-Z*]+)\}/g)].map((m) => m[1]);
    if (begins.length !== ends.length || begins.some((b, idx) => b !== ends[idx])) {
      addWarning({
        ruleName: 'MALFORMED_LATEX_ENVIRONMENT',
        matchedText: begins[0] || ends[0] || '\\begin',
        context: val.slice(0, 120),
        severity: 'error',
        classification: 'GENUINE_FORMATTING_DEFECT',
        reason: `Mismatched LaTeX \\begin{...} / \\end{...} environment in ${f.name}.`,
        recommendedAction: 'Ensure every \\begin{env} has a matching \\end{env}.'
      });
    }

    // 4. Bare LaTeX outside supported math delimiters
    const stripped = val
      .replace(/\$\$[\s\S]*?\$\$/g, ' ')
      .replace(/(?<!\\)\$[^$]*?(?<!\\)\$/g, ' ')
      .replace(/\\\([\s\S]*?\\\)/g, ' ')
      .replace(/\\\[[\s\S]*?\\\]/g, ' ');
    const bareMatch = stripped.match(/\\(?:frac|sqrt|times|div|alpha|beta|theta|ce|mathrm|int|lim|sum|begin\{aligned\})\b/);
    if (bareMatch) {
      const idx = stripped.indexOf(bareMatch[0]);
      addWarning({
        ruleName: 'BARE_LATEX_COMMAND',
        matchedText: bareMatch[0],
        context: stripped.slice(Math.max(0, idx - 30), idx + 60).trim(),
        severity: 'warning',
        classification: 'GENUINE_FORMATTING_DEFECT',
        reason: `Bare LaTeX command "${bareMatch[0]}" found outside math delimiters in ${f.name}.`,
        recommendedAction: 'Wrap mathematical expression in $...$ or $$...$$ delimiters.'
      });
    }
  }

  // 5. Context-aware conversational filler / LLM artifact check
  const fillerPatterns = [
    { re: /\b(my apologies|i misread|as an ai|let's set correct index|options provided are incorrect|options do not match|let's make \w+ an integer|let us adjust the constant)\b/i, isGenuine: true },
    { re: /\b(wait,|oops|recompute|let me)\b/i, isGenuine: false }
  ];

  for (const fp of fillerPatterns) {
    const m = exp.match(fp.re);
    if (m) {
      const idx = m.index ?? 0;
      const ctx = exp.slice(Math.max(0, idx - 40), idx + 100).trim();
      if (fp.isGenuine) {
        addWarning({
          ruleName: 'GENUINE_CONVERSATIONAL_FILLER',
          matchedText: m[0],
          context: ctx,
          severity: 'warning',
          classification: 'GENUINE_CONVERSATIONAL_FILLER',
          reason: `Explicit conversational AI scratchpad phrase "${m[0]}" found in explanation.`,
          recommendedAction: 'Remove conversational filler while preserving mathematical content.'
        });
      } else {
        // Context-aware check: only flag as review signal; if surrounded by valid math/derivation, classify as info/false positive
        const hasValidMathNearby = /\$|\\frac|\\int|=|\\implies|\\approx/.test(ctx);
        addWarning({
          ruleName: 'CONVERSATIONAL_SIGNAL_REVIEW',
          matchedText: m[0],
          context: ctx,
          severity: hasValidMathNearby ? 'info' : 'warning',
          classification: hasValidMathNearby ? 'FALSE_POSITIVE_VALID_DERIVATION' : 'GENUINE_CONVERSATIONAL_FILLER',
          reason: hasValidMathNearby
            ? `Keyword "${m[0]}" appears inside a coherent mathematical derivation.`
            : `Keyword "${m[0]}" appears without clear mathematical context; review for conversational filler.`,
          recommendedAction: hasValidMathNearby ? 'No automatic modification; preserve valid derivation.' : 'Inspect and remove if conversational filler.'
        });
      }
    }
  }

  return warnings;
}
