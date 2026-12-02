/**
 * Canonical NEET Full Test & Mock Test Syllabus Compliance Validator.
 *
 * Enforces:
 * - Class 11 / Class 12 syllabus boundaries for class-designated tests
 * - Subject distribution: 45 Physics, 45 Chemistry, 45 Botany, 45 Zoology (180Q / 720M / 180 min)
 * - Answer key integrity (integer 0..3), 4 distinct non-empty options, non-empty explanation
 * - Balanced LaTeX `$` delimiters, no orphaned figure/previous-question references, no duplicates
 */

const NEET_SUBJECTS = ['Physics', 'Chemistry', 'Botany', 'Zoology'];
const NEET_TARGET_PER_SUBJECT = 45;
const NEET_TOTAL_QUESTIONS = 180;
const NEET_TOTAL_MARKS = 720;
const NEET_DURATION_MINUTES = 180;

const CLASS_11_TOPICS = new Set([
  // Physics
  'units and measurements',
  'physics and measurement',
  'kinematics',
  'motion in a straight line',
  'motion in a plane',
  'laws of motion',
  'work, energy and power',
  'work, energy, and power',
  'work energy and power',
  'system of particles and rotational motion',
  'rotational motion',
  'gravitation',
  'mechanical properties of solids',
  'mechanical properties of fluids',
  'properties of solids and liquids',
  'thermal properties of matter',
  'thermodynamics',
  'kinetic theory',
  'kinetic theory of gases',
  'oscillations',
  'waves',
  'oscillations and waves',
  // Chemistry
  'some basic concepts of chemistry',
  'structure of atom',
  'atomic structure',
  'classification of elements and periodicity in properties',
  'chemical bonding and molecular structure',
  'states of matter',
  'chemical thermodynamics',
  'equilibrium',
  'redox reactions',
  'hydrogen',
  's-block elements',
  'p-block elements (group 13 & 14)',
  'organic chemistry - some basic principles and techniques',
  'some basic principles of organic chemistry',
  'hydrocarbons',
  'environmental chemistry',
  // Botany
  'the living world',
  'biological classification',
  'plant kingdom',
  'morphology of flowering plants',
  'anatomy of flowering plants',
  'cell: the unit of life',
  'cell cycle and cell division',
  'transport in plants',
  'mineral nutrition',
  'photosynthesis in higher plants',
  'respiration in plants',
  'plant growth and development',
  // Zoology
  'animal kingdom',
  'structural organisation in animals',
  'biomolecules',
  'digestion and absorption',
  'breathing and exchange of gases',
  'body fluids and circulation',
  'excretory products and their elimination',
  'locomotion and movement',
  'neural control and coordination',
  'chemical coordination and integration'
]);

const CLASS_12_TOPICS = new Set([
  // Physics
  'electric charges and fields',
  'electrostatic potential and capacitance',
  'electrostatics',
  'current electricity',
  'moving charges and magnetism',
  'magnetism and matter',
  'electromagnetic induction',
  'alternating current',
  'electromagnetic waves',
  'ray optics and optical instruments',
  'wave optics',
  'optics',
  'dual nature of radiation and matter',
  'atoms',
  'nuclei',
  'atoms and nuclei',
  'semiconductor electronics',
  'electronic devices',
  // Chemistry
  'solutions',
  'electrochemistry',
  'chemical kinetics',
  'surface chemistry',
  'general principles and processes of isolation of elements',
  'p-block elements',
  'd and f block elements',
  'coordination compounds',
  'haloalkanes and haloarenes',
  'alcohols, phenols and ethers',
  'alcohols, phenols, and ethers',
  'aldehydes, ketones and carboxylic acids',
  'amines',
  'organic compounds containing nitrogen',
  'polymers',
  'chemistry in everyday life',
  'principles related to practical chemistry',
  // Botany
  'reproduction in organisms',
  'sexual reproduction in flowering plants',
  'principles of inheritance and variation',
  'molecular basis of inheritance',
  'strategies for enhancement in food production',
  'microbes in human welfare',
  'organisms and populations',
  'ecosystem',
  'biodiversity and conservation',
  'environmental issues',
  // Zoology
  'human reproduction',
  'reproductive health',
  'evolution',
  'human health and disease',
  'biotechnology: principles and processes',
  'biotechnology and its applications'
]);

const AI_TEMPLATE_RX =
  /\b(placeholder|ai generated|lorem ipsum|sample question|test question \d+)\b/i;

const ORPHANED_REF_RX =
  /\b(in the previous (question|problem)|from the above (question|problem)|as mentioned earlier|refer to (question|fig|diagram|image)|see (fig|figure|diagram)|shown in (the )?(fig|figure|diagram)|in the given (fig|figure|diagram)|adjacent figure)\b/i;

function isEligibleNeetFullTest(testId = '', title = '', exam = '') {
  const tid = String(testId || '');
  const t = String(title || '');
  if (/^neet-(MOCK|CUSTOM|PART|CT|SUNDAY)-/i.test(tid)) return true;
  if (
    String(exam || '').toUpperCase() === 'NEET' &&
    /(full\s*test|mock\s*test|grand\s*test|cumulative\s*test|sunday\s*part\s*test)/i.test(t)
  ) {
    return true;
  }
  return false;
}

function getTestClassScope(testId = '', title = '') {
  const tid = String(testId || '');
  const t = String(title || '');
  if (/\(Class 11\)|\(11\)/i.test(t) || /^neet-MOCK-\d+-11$/i.test(tid)) return '11';
  if (/\(Class 12\)|\(12\)/i.test(t) || /^neet-MOCK-\d+-12$/i.test(tid)) return '12';
  return 'FULL';
}

function classifyQuestionClass(q) {
  if (!q) return null;
  const topic = String(q.topic || '').toLowerCase().trim();
  const chapter = String(q.chapter || '').toLowerCase().trim();
  const key = chapter || topic;

  // Disambiguate topics/chapters that appear in both Class 11 and Class 12 across subjects
  if (key === 'biomolecules' || topic === 'biomolecules') {
    return q.subject === 'Chemistry' ? '12' : '11';
  }
  if (key === 'thermodynamics' || topic === 'thermodynamics') {
    return '11';
  }
  if (chapter === 'p-block elements' || chapter === 'the p-block elements') {
    const rawC = q.class ?? q.classLevel;
    if (rawC === 'Class 12' || rawC === 12 || rawC === '12') return '12';
    if (rawC === 'Class 11' || rawC === 11 || rawC === '11') return '11';
    // Un-tagged p-block: Group 15-18 -> 12, otherwise 11 (Group 13-14)
    return /group 1[5-8]|nitrogen|phosphorus|oxygen|sulphur|sulfur|halogen|noble gas/i.test(topic) ? '12' : '11';
  }

  const rawClass = q.class ?? q.classLevel;
  const explicitClass =
    rawClass === 'Class 11' || rawClass === 11 || rawClass === '11'
      ? '11'
      : rawClass === 'Class 12' || rawClass === 12 || rawClass === '12'
        ? '12'
        : null;

  if (chapter && CLASS_11_TOPICS.has(chapter) && !CLASS_12_TOPICS.has(chapter)) {
    return '11';
  }
  if (chapter && CLASS_12_TOPICS.has(chapter) && !CLASS_11_TOPICS.has(chapter)) {
    return '12';
  }
  if (topic && CLASS_11_TOPICS.has(topic) && !CLASS_12_TOPICS.has(topic)) {
    return '11';
  }
  if (topic && CLASS_12_TOPICS.has(topic) && !CLASS_11_TOPICS.has(topic)) {
    return '12';
  }
  return explicitClass;
}

function normalizeAnswerIndex(q) {
  if (!q) return null;
  const raw = q.correctAnswer !== undefined && q.correctAnswer !== null ? q.correctAnswer : q.correctOptionIndex;
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw >= 0 && raw <= 3 ? raw : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim().toLowerCase();
    if (/^[0-3]$/.test(trimmed)) return Number(trimmed);
    const letterIdx = { a: 0, b: 1, c: 2, d: 3 }[trimmed];
    if (letterIdx !== undefined) return letterIdx;
  }
  return null;
}

function hasEvenLatexDelimiters(q) {
  const txt = q.questionText || q.question || '';
  const opts = Array.isArray(q.options) ? q.options : [];
  const exp = q.explanation || '';
  const combined = [txt, ...opts, exp].join(' ');
  const unescaped = (combined.match(/(?<!\\)\$/g) || []).length;
  return unescaped % 2 === 0;
}

function getQuestionText(q) {
  return String(q?.questionText || q?.question || '').trim();
}

function validateNeetQuestion(q, classScope = 'FULL') {
  const errors = [];
  if (!q) return { valid: false, errors: ['missing_question_doc'], effectiveClass: null };

  if (!NEET_SUBJECTS.includes(q.subject)) {
    errors.push(`invalid_subject:${q.subject || 'none'}`);
  }

  const txt = getQuestionText(q);
  if (txt.length < 10) {
    errors.push('empty_or_too_short_question');
  }
  if (AI_TEMPLATE_RX.test(txt)) {
    errors.push('ai_template_text');
  }
  const hasImage = Boolean(q.imageUrl || q.image || q.diagramUrl);
  if (ORPHANED_REF_RX.test(txt) && !hasImage) {
    errors.push('orphaned_reference');
  }

  if (!Array.isArray(q.options) || q.options.length !== 4) {
    errors.push('invalid_options_count');
  } else {
    const trimmedOpts = q.options.map((o) => String(o ?? '').trim());
    if (trimmedOpts.some((o) => o.length === 0)) {
      errors.push('empty_option');
    }
    if (new Set(trimmedOpts.map((o) => o.toLowerCase())).size < 4) {
      errors.push('duplicate_options');
    }
  }

  // Require strict integer 0..3 stored in DB (or normalize via clone)
  const rawAns = q.correctAnswer ?? q.correctOptionIndex;
  if (!Number.isInteger(rawAns) || rawAns < 0 || rawAns > 3) {
    errors.push('invalid_answer_key');
  }

  if (!q.explanation || String(q.explanation).trim().length < 5) {
    errors.push('missing_explanation');
  }

  if (!hasEvenLatexDelimiters(q)) {
    errors.push('unbalanced_latex_delimiters');
  }

  const effectiveClass = classifyQuestionClass(q);
  if (classScope === '11' && effectiveClass !== '11') {
    errors.push(`class_mismatch:expected_11_got_${effectiveClass || 'unknown'}`);
  } else if (classScope === '12' && effectiveClass !== '12') {
    errors.push(`class_mismatch:expected_12_got_${effectiveClass || 'unknown'}`);
  }

  return {
    valid: errors.length === 0,
    errors,
    effectiveClass
  };
}

function validateNeetTest({ testId = '', title = '', exam = 'NEET', questions = [], duration, totalMarks }) {
  const classScope = getTestClassScope(testId, title);
  const errors = [];
  const subjectCounts = { Physics: 0, Chemistry: 0, Botany: 0, Zoology: 0 };
  const flaggedQuestions = [];
  const seenIds = new Set();
  const seenTexts = new Set();
  const duplicateIndices = [];

  if (questions.length !== NEET_TOTAL_QUESTIONS) {
    errors.push(`question_count_mismatch:expected_${NEET_TOTAL_QUESTIONS}_got_${questions.length}`);
  }
  if (duration !== undefined && duration !== NEET_DURATION_MINUTES) {
    errors.push(`duration_mismatch:expected_${NEET_DURATION_MINUTES}_got_${duration}`);
  }
  if (totalMarks !== undefined && totalMarks !== NEET_TOTAL_MARKS) {
    errors.push(`total_marks_mismatch:expected_${NEET_TOTAL_MARKS}_got_${totalMarks}`);
  }

  questions.forEach((q, idx) => {
    if (!q) {
      flaggedQuestions.push({ index: idx, errors: ['null_question'] });
      return;
    }
    if (NEET_SUBJECTS.includes(q.subject)) {
      subjectCounts[q.subject]++;
    }
    const idStr = q._id ? q._id.toString() : `idx_${idx}`;
    const normTxt = getQuestionText(q).toLowerCase().replace(/\s+/g, ' ');
    if (seenIds.has(idStr) || (normTxt && seenTexts.has(normTxt))) {
      duplicateIndices.push(idx);
      flaggedQuestions.push({ index: idx, _id: idStr, errors: ['duplicate_question'] });
    } else {
      seenIds.add(idStr);
      if (normTxt) seenTexts.add(normTxt);
    }

    const qRes = validateNeetQuestion(q, classScope);
    if (!qRes.valid) {
      flaggedQuestions.push({ index: idx, _id: idStr, subject: q.subject, errors: qRes.errors });
    }
  });

  for (const subj of NEET_SUBJECTS) {
    if (subjectCounts[subj] !== NEET_TARGET_PER_SUBJECT) {
      errors.push(`subject_imbalance:${subj}=${subjectCounts[subj]}`);
    }
  }
  if (flaggedQuestions.length > 0) {
    errors.push(`flagged_questions:${flaggedQuestions.length}`);
  }

  return {
    valid: errors.length === 0,
    testId,
    classScope,
    subjectCounts,
    flaggedQuestions,
    duplicateIndices,
    errors
  };
}

module.exports = {
  NEET_SUBJECTS,
  NEET_TARGET_PER_SUBJECT,
  NEET_TOTAL_QUESTIONS,
  NEET_TOTAL_MARKS,
  NEET_DURATION_MINUTES,
  CLASS_11_TOPICS,
  CLASS_12_TOPICS,
  AI_TEMPLATE_RX,
  ORPHANED_REF_RX,
  isEligibleNeetFullTest,
  getTestClassScope,
  classifyQuestionClass,
  normalizeAnswerIndex,
  hasEvenLatexDelimiters,
  getQuestionText,
  validateNeetQuestion,
  validateNeetTest
};

