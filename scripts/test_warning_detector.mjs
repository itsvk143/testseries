import assert from 'assert';
import fs from 'fs';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';

const cases = [
  {
    name: '1. Valid derivation containing Wait,',
    doc: { _id: 't1', subject: 'Mathematics', question: 'Solve $x$.', options: ['1', '2', '3', '4'], explanation: 'We get $x = 2$. Wait, let us check $2^2 = 4$, which satisfies the equation.' },
    check: (w) => w.every((x) => x.severity !== 'error' && x.classification === 'FALSE_POSITIVE_VALID_DERIVATION')
  },
  {
    name: '2. Valid derivation containing wait,',
    doc: { _id: 't2', subject: 'Mathematics', question: 'Simplify.', options: ['1', '2', '3', '4'], explanation: 'Multiply by $\\omega$: $\\omega^3 = 1$, wait, $\\omega^4 = \\omega$ gives the result.' },
    check: (w) => w.every((x) => x.severity !== 'error' && x.classification === 'FALSE_POSITIVE_VALID_DERIVATION')
  },
  {
    name: '3. Actual conversational filler',
    doc: { _id: 't3', subject: 'Physics', question: 'Find E.', options: ['0', '1', '2', '3'], explanation: 'My apologies, I misread the radii. The electric field is zero.' },
    check: (w) => w.some((x) => x.classification === 'GENUINE_CONVERSATIONAL_FILLER' && x.severity === 'warning')
  },
  {
    name: '4. Bare \\frac outside supported math delimiters',
    doc: { _id: 't4', subject: 'Mathematics', question: 'Evaluate \\frac{1}{2}.', options: ['0.5', '1', '2', '3'], explanation: 'Clearly the value is 0.5000000000.' },
    check: (w) => w.some((x) => x.ruleName === 'BARE_LATEX_COMMAND' && x.classification === 'GENUINE_FORMATTING_DEFECT')
  },
  {
    name: '5. Valid inline \\frac',
    doc: { _id: 't5', subject: 'Mathematics', question: 'Evaluate $\\frac{1}{2}$.', options: ['0.5', '1', '2', '3'], explanation: 'The fraction $\\frac{1}{2}$ equals $0.5$.' },
    check: (w) => w.length === 0
  },
  {
    name: '6. Valid display aligned environment',
    doc: { _id: 't6', subject: 'Mathematics', question: 'Solve.', options: ['1', '2', '3', '4'], explanation: '$$\\begin{aligned} x &= 1 + 1 \\\\ &= 2 \\end{aligned}$$' },
    check: (w) => w.length === 0
  },
  {
    name: '7. Unmatched math delimiter',
    doc: { _id: 't7', subject: 'Physics', question: 'Find $v = u + at.', options: ['1', '2', '3', '4'], explanation: 'Use $v = u + at$ to compute velocity.' },
    check: (w) => w.some((x) => x.ruleName === 'UNMATCHED_MATH_DELIMITER' && x.severity === 'error')
  },
  {
    name: '8. Valid chemical formula',
    doc: { _id: 't8', subject: 'Chemistry', question: 'Formula of sulfuric acid is $\\ce{H2SO4}$.', options: ['A', 'B', 'C', 'D'], explanation: '$\\ce{H2SO4}$ is a strong diprotic acid.' },
    check: (w) => w.length === 0
  },
  {
    name: '9. Escaped dollar symbol',
    doc: { _id: 't9', subject: 'Mathematics', question: 'Cost is \\$50 for $x$ items.', options: ['1', '2', '3', '4'], explanation: 'Total cost is $50x$ dollars.' },
    check: (w) => w.length === 0
  },
  {
    name: '10. Malformed LaTeX environment',
    doc: { _id: 't10', subject: 'Mathematics', question: 'Solve.', options: ['1', '2', '3', '4'], explanation: '$$\\begin{aligned} x = 2$$' },
    check: (w) => w.some((x) => x.ruleName === 'MALFORMED_LATEX_ENVIRONMENT' && x.severity === 'error')
  },
  {
    name: '11. Empty question explanation',
    doc: { _id: 't11', subject: 'Physics', question: 'Find $F$.', options: ['1', '2', '3', '4'], explanation: '' },
    check: (w) => w.some((x) => x.ruleName === 'MISSING_EXPLANATION' && x.severity === 'error')
  },
  {
    name: '12. Empty warning detail field prevented',
    doc: { _id: 't12', subject: 'Chemistry', question: 'Find $pH$.', options: ['1', '2', '3', '4'], explanation: 'Valid explanation with length > 10 chars.' },
    check: (w) => w.every((x) => typeof x.reason === 'string' && x.reason.trim().length > 0)
  }
];

const results = [];
for (const c of cases) {
  const warnings = validateQuestionWarnings(c.doc, { testId: 'regression-suite', position: 1 });
  const passed = c.check(warnings);
  assert(passed, `Failed regression case: ${c.name} -> got ${JSON.stringify(warnings)}`);
  results.push({ name: c.name, warningCount: warnings.length, pass: passed });
}

console.log(`Warning detector regression tests: ${results.filter((r) => r.pass).length}/${results.length} PASSED`);
fs.writeFileSync(`${SCRATCH_DIR}/warning_detector_regression_results.json`, JSON.stringify(results, null, 2));
