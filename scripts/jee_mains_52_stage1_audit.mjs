import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

const require = createRequire(process.cwd() + '/package.json');
const dotenv = require('dotenv');
const { MongoClient, ObjectId } = require('mongodb');

dotenv.config({ path: '.env.local' });

const ARTIFACT_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6';
const SCRATCH_DIR = `${ARTIFACT_DIR}/scratch`;
fs.mkdirSync(SCRATCH_DIR, { recursive: true });

const jmMod = await import(pathToFileURL(path.resolve('src/data/exams/jeeMains.js')).href);
const liveCards = jmMod.jeeMainsTests.filter((t) => t.type === 'LIVE');

const CHAPTER_ALIASES = {
  'physics and measurement': ['units and measurements', 'units & measurements', 'physics and measurement'],
  'kinematics': ['motion in a straight line', 'motion in a plane', 'kinematics'],
  'laws of motion': ['laws of motion'],
  'work, energy and power': ['work, energy and power', 'work, energy & power', 'work energy and power'],
  'rotational motion': ['system of particles and rotational motion', 'system of particles & rotational motion', 'rotational motion'],
  'gravitation': ['gravitation'],
  'properties of solids and liquids': ['mechanical properties of solids', 'mechanical properties of fluids', 'thermal properties of matter', 'properties of solids and liquids'],
  'thermodynamics': ['thermodynamics', 'chemical thermodynamics'],
  'kinetic theory of gases': ['kinetic theory', 'kinetic theory of gases'],
  'oscillations and waves': ['oscillations', 'waves', 'oscillations and waves'],
  'electrostatics': ['electric charges and fields', 'electric charges & fields', 'electrostatic potential and capacitance', 'electrostatic potential & capacitance', 'electrostatics'],
  'current electricity': ['current electricity'],
  'magnetic effects of current and magnetism': ['moving charges and magnetism', 'moving charges & magnetism', 'magnetism and matter', 'magnetism & matter', 'magnetic effects of current and magnetism'],
  'electromagnetic induction and alternating currents': ['electromagnetic induction', 'alternating current', 'electromagnetic induction and alternating currents'],
  'electromagnetic waves': ['electromagnetic waves'],
  'optics': ['ray optics and optical instruments', 'ray optics & optical instruments', 'wave optics', 'optics'],
  'dual nature of matter and radiation': ['dual nature of radiation and matter', 'dual nature of radiation & matter', 'dual nature of matter and radiation'],
  'atoms and nuclei': ['atoms', 'nuclei', 'atoms and nuclei'],
  'electronic devices': ['semiconductor electronics', 'electronic devices'],
  'experimental skills': ['experimental skills'],
  'some basic concepts in chemistry': ['some basic concepts in chemistry', 'some basic concepts of chemistry'],
  'atomic structure': ['atomic structure', 'structure of atom'],
  'chemical bonding and molecular structure': ['chemical bonding and molecular structure'],
  'chemical thermodynamics': ['chemical thermodynamics', 'thermodynamics'],
  'solutions': ['solutions'],
  'equilibrium': ['equilibrium'],
  'redox reactions and electrochemistry': ['redox reactions and electrochemistry', 'redox reactions', 'electrochemistry'],
  'chemical kinetics': ['chemical kinetics'],
  'classification of elements and periodicity in properties': ['classification of elements and periodicity in properties', 'classification of elements and periodicity'],
  'p-block elements': ['p-block elements', 'the p-block elements', 'p-block elements (group 13 & 14)'],
  'd- and f-block elements': ['d- and f-block elements', 'd and f- block elements', 'd and f block elements', 'd and f-block elements'],
  'coordination compounds': ['coordination compounds', 'co-ordination compounds'],
  'purification and characterisation of organic compounds': ['purification and characterisation of organic compounds', 'organic chemistry - some basic principles and techniques'],
  'some basic principles of organic chemistry': ['some basic principles of organic chemistry', 'organic chemistry - some basic principles and techniques', 'organic reaction mechanism', 'organic name reactions'],
  'hydrocarbons': ['hydrocarbons'],
  'organic compounds containing halogens': ['organic compounds containing halogens', 'haloalkanes and haloarenes'],
  'organic compounds containing oxygen': ['organic compounds containing oxygen', 'alcohols, phenols and ethers', 'aldehydes, ketones and carboxylic acids'],
  'organic compounds containing nitrogen': ['organic compounds containing nitrogen', 'amines'],
  'biomolecules': ['biomolecules'],
  'principles related to practical chemistry': ['principles related to practical chemistry'],
  'sets, relations and functions': ['sets, relations and functions', 'sets', 'relations and functions', 'relations and functions (12)', 'sets, relations, and functions'],
  'complex numbers and quadratic equations': ['complex numbers and quadratic equations', 'complex numbers', 'quadratic equations'],
  'matrices and determinants': ['matrices and determinants', 'matrices & determinants', 'matrices', 'determinants'],
  'permutations and combinations': ['permutations and combinations', 'permutations & combinations'],
  'binomial theorem and its simple applications': ['binomial theorem and its simple applications', 'binomial theorem'],
  'sequence and series': ['sequence and series', 'sequences and series', 'sequences & series'],
  'limit, continuity and differentiability': ['limit, continuity and differentiability', 'limits, continuity & differentiability', 'limits and derivatives', 'continuity and differentiability', 'application of derivatives', 'applications of derivatives'],
  'integral calculus': ['integral calculus', 'integrals', 'indefinite integration', 'definite integration', 'application of integrals', 'applications of integrals', 'area under curves', 'areas'],
  'differential equations': ['differential equations'],
  'coordinate geometry': ['coordinate geometry', 'straight lines', 'circles', 'conic sections', 'conic sections (parabola, ellipse, hyperbola)', 'parabola', 'ellipse', 'hyperbola'],
  'three dimensional geometry': ['three dimensional geometry', 'three-dimensional geometry', 'introduction to three dimensional geometry', '3d geometry'],
  'vector algebra': ['vector algebra', 'vectors'],
  'statistics and probability': ['statistics and probability', 'statistics', 'probability', 'probability (12)'],
  'trigonometry': ['trigonometry', 'trigonometric functions', 'inverse trigonometric functions', 'trigonometric identities']
};

function normChapter(ch) {
  return String(ch || '')
    .toLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/,\s+and\s+/g, ' and ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildAllowedSet(chapters) {
  const set = new Set();
  for (const ch of chapters || []) {
    const n = normChapter(ch);
    set.add(n);
    const aliases = CHAPTER_ALIASES[n] || [];
    for (const a of aliases) set.add(normChapter(a));
  }
  return set;
}

function chapterMatches(qChapter, allowedSet) {
  const nq = normChapter(qChapter);
  if (!nq) return false;
  if (allowedSet.has(nq)) return true;
  for (const [k, aliases] of Object.entries(CHAPTER_ALIASES)) {
    const group = new Set([normChapter(k), ...aliases.map(normChapter)]);
    if (group.has(nq)) {
      for (const g of group) {
        if (allowedSet.has(g)) return true;
      }
    }
  }
  return false;
}

function normQText(q) {
  return String(q.questionText || q.question || '')
    .toLowerCase()
    .replace(/^(?:given below are two statements:.*?reason \(r\)\.|directions:.*?follows:|in the following questions,.*?reason \(r\)\.)\s*/is, '')
    .replace(/[^a-z0-9]/g, '');
}

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const tpColl = db.collection('testPapers');
  const qbColl = db.collection('questionBank');

  const testIds = liveCards.map((c) => c.id);
  const papers = await tpColl.find({ testId: { $in: testIds } }).toArray();
  const paperMap = new Map(papers.map((p) => [p.testId, p]));

  const allIdVariants = [];
  const questionTestUsage = new Map();

  for (const card of liveCards) {
    const p = paperMap.get(card.id);
    for (const id of (p?.questions || [])) {
      const s = String(id);
      if (!questionTestUsage.has(s)) questionTestUsage.set(s, []);
      questionTestUsage.get(s).push(card.id);
      try { allIdVariants.push(new ObjectId(s), s); } catch { allIdVariants.push(s); }
    }
  }

  const qDocs = await qbColl.find({ _id: { $in: allIdVariants } }).toArray();
  const qMap = new Map(qDocs.map((d) => [String(d._id), d]));

  // Student history check
  const historyCounts = {};
  for (const col of ['testResults', 'testSessions', 'pollCompletions', 'pollSubmissions', 'questionReports', 'testViolations']) {
    historyCounts[col] = await db.collection(col).countDocuments({ testId: { $in: testIds } });
  }

  const testReports = [];
  const globalMismatches = [];
  const subjectStats = {
    Physics: { total: 0, verified: 0, outOfSyllabus: 0, missingChapterCoverage: 0, qualityIssues: 0, answerErrors: 0, numericalErrors: 0, explanationErrors: 0 },
    Chemistry: { total: 0, verified: 0, outOfSyllabus: 0, missingChapterCoverage: 0, qualityIssues: 0, answerErrors: 0, numericalErrors: 0, explanationErrors: 0 },
    Mathematics: { total: 0, verified: 0, outOfSyllabus: 0, missingChapterCoverage: 0, qualityIssues: 0, answerErrors: 0, numericalErrors: 0, explanationErrors: 0 },
    Other: { total: 0, verified: 0, outOfSyllabus: 0, missingChapterCoverage: 0, qualityIssues: 0, answerErrors: 0, numericalErrors: 0, explanationErrors: 0 }
  };

  let totalAssignedSlots = 0, totalMatchingSlots = 0, totalOutOfSyllabus = 0;
  let totalMissingDocs = 0, totalDupInTest = 0, totalAnswerErrors = 0, totalNumericalErrors = 0;
  let totalExplanationErrors = 0, totalLatexOrArtifactIssues = 0, totalBrokenImages = 0;
  let totalMCQs = 0, totalNumericals = 0;

  for (let idx = 0; idx < liveCards.length; idx++) {
    const card = liveCards[idx];
    const p = paperMap.get(card.id);
    const qIds = (p?.questions || []).map(String);

    const syllabusBySubj = card.syllabus || {};
    const allowedBySubj = {
      Physics: buildAllowedSet(syllabusBySubj.Physics || []),
      Chemistry: buildAllowedSet(syllabusBySubj.Chemistry || []),
      Mathematics: buildAllowedSet(syllabusBySubj.Mathematics || [])
    };

    const subjCounts = { Physics: 0, Chemistry: 0, Mathematics: 0, Other: 0 };
    const diffCounts = { Easy: 0, Medium: 0, Difficult: 0, Other: 0 };
    const typeCounts = { MCQ: 0, Numerical: 0 };
    const seenIds = new Set();
    const seenNormTexts = new Set();

    const actualChaptersBySubj = { Physics: new Set(), Chemistry: new Set(), Mathematics: new Set() };

    const mismatches = [], qualityIssues = [], answerIssues = [], numericalIssues = [];
    const explanationIssues = [], latexIssues = [], imageIssues = [];
    const duplicateIdsInTest = [], duplicateTextInTest = [];

    for (let pos = 0; pos < qIds.length; pos++) {
      const qId = qIds[pos];
      totalAssignedSlots++;
      const q = qMap.get(qId);

      if (seenIds.has(qId)) {
        duplicateIdsInTest.push({ position: pos + 1, questionId: qId });
        totalDupInTest++;
      }
      seenIds.add(qId);

      if (!q) {
        totalMissingDocs++;
        mismatches.push({ position: pos + 1, questionId: qId, issue: 'MISSING_QUESTION_DOC' });
        continue;
      }

      const subj = ['Physics', 'Chemistry', 'Mathematics'].includes(q.subject) ? q.subject : 'Other';
      subjCounts[subj]++;
      subjectStats[subj].total++;

      const diff = q.difficulty || 'Other';
      if (diff === 'Easy' || diff === 'easy') diffCounts.Easy++;
      else if (diff === 'Moderate' || diff === 'Medium' || diff === 'medium') diffCounts.Medium++;
      else if (diff === 'Difficult' || diff === 'Hard' || diff === 'hard') diffCounts.Difficult++;
      else diffCounts.Other++;

      if (subj !== 'Other' && q.chapter) actualChaptersBySubj[subj].add(q.chapter);

      let inSyllabus = true;
      if (subj === 'Other') inSyllabus = false;
      else {
        const allowed = allowedBySubj[subj];
        if (allowed && allowed.size > 0 && !chapterMatches(q.chapter, allowed)) inSyllabus = false;
      }

      if (inSyllabus) totalMatchingSlots++;
      else {
        totalOutOfSyllabus++;
        subjectStats[subj].outOfSyllabus++;
        const rec = {
          testId: card.id,
          position: pos + 1,
          questionId: qId,
          subject: q.subject,
          displayedChapters: syllabusBySubj[subj] || [],
          dbChapter: q.chapter,
          issue: 'OUT_OF_SYLLABUS_OR_CHAPTER_MISMATCH'
        };
        mismatches.push(rec);
        globalMismatches.push(rec);
      }

      const nt = normQText(q);
      if (nt.length > 20) {
        if (seenNormTexts.has(nt)) duplicateTextInTest.push({ position: pos + 1, questionId: qId });
        seenNormTexts.add(nt);
      }

      const opts = Array.isArray(q.options) ? q.options : [];
      const optTexts = opts.map((o) => String(typeof o === 'string' ? o : o?.text ?? '').trim());
      const ans = q.correctAnswer ?? q.correctOptionIndex;
      const isNum = /numerical|integer/i.test(q.questionType || q.type || '') || opts.length === 0;

      if (isNum) {
        typeCounts.Numerical++;
        totalNumericals++;
      } else {
        typeCounts.MCQ++;
        totalMCQs++;
      }

      let hasAnsErr = false;
      if (!isNum) {
        if (opts.length !== 4 || optTexts.some((t) => !t) || new Set(optTexts).size < 4) {
          qualityIssues.push({ position: pos + 1, questionId: qId, issue: 'INVALID_OPTIONS' });
          subjectStats[subj].qualityIssues++;
        }
        if (!Number.isInteger(ans) || ans < 0 || ans > 3) {
          hasAnsErr = true;
          answerIssues.push({ position: pos + 1, questionId: qId, issue: `INVALID_MCQ_ANSWER_${ans}` });
        }
      } else {
        const numVal = q.correctAnswer ?? q.numericalAnswer ?? q.answer;
        if (numVal === undefined || numVal === null || String(numVal).trim() === '' || Number.isNaN(Number(String(numVal).trim()))) {
          hasAnsErr = true;
          totalNumericalErrors++;
          subjectStats[subj].numericalErrors++;
          numericalIssues.push({ position: pos + 1, questionId: qId, issue: `INVALID_NUMERICAL_ANSWER_${numVal}` });
        }
      }
      if (hasAnsErr) {
        totalAnswerErrors++;
        subjectStats[subj].answerErrors++;
      }

      const exp = String(q.explanation || '').trim();
      if (exp.length < 10) {
        totalExplanationErrors++;
        explanationIssues.push({ position: pos + 1, questionId: qId, issue: 'MISSING_OR_SHORT_EXPLANATION' });
        subjectStats[subj].explanationErrors++;
      }

      const txt = String(q.questionText || q.question || '').trim();
      const all = [txt, ...optTexts, exp].join(' ');
      const oddDollar = ((all.match(/(?<!\\)\$/g) || []).length) % 2 !== 0;
      const stripped = all.replace(/\$\$[\s\S]*?\$\$/g, '').replace(/\$[^$]*?\$/g, '').replace(/\\\([\s\S]*?\\\)/g, '');
      const bareLatex = /\\(frac|sqrt|times|div|alpha|beta|theta|ce|mathrm|int|lim|begin\{aligned\})/.test(stripped);
      const dblEsc = /\\\\(frac|sqrt|times|ce|mathrm|int|lim)/.test(all);
      const llmArt = /recompute|wait,|let me|\boops\b|actually,|sorry|as an ai|options provided are incorrect|options do not match|does not match/i.test(all);

      if (oddDollar || bareLatex || dblEsc || llmArt) {
        totalLatexOrArtifactIssues++;
        latexIssues.push({ position: pos + 1, questionId: qId, oddDollar, bareLatex, dblEsc, llmArt });
      }

      const imgUrl = q.imageUrl || q.image || '';
      if (imgUrl && typeof imgUrl === 'string' && imgUrl.startsWith('/')) {
        if (!fs.existsSync(path.join(process.cwd(), 'public', imgUrl))) {
          totalBrokenImages++;
          imageIssues.push({ position: pos + 1, questionId: qId, imageUrl: imgUrl });
        }
      }

      if (inSyllabus && !hasAnsErr && exp.length >= 10 && !oddDollar && !bareLatex && !dblEsc && !llmArt) {
        subjectStats[subj].verified++;
      }
    }

    const missingCoverage = [];
    for (const subj of ['Physics', 'Chemistry', 'Mathematics']) {
      const disp = syllabusBySubj[subj] || [];
      if (disp.length > subjCounts[subj]) continue; // Full-syllabus test: 25 Qs cannot cover >25 chapters
      const actual = [...actualChaptersBySubj[subj]];
      for (const ch of disp) {
        const chSet = buildAllowedSet([ch]);
        if (!actual.some((a) => chapterMatches(a, chSet))) {
          missingCoverage.push({ subject: subj, chapter: ch });
          subjectStats[subj].missingChapterCoverage++;
        }
      }
    }

    const configIssues = [];
    if (!p) configIssues.push('MISSING_IN_MONGODB_testPapers');
    if (qIds.length !== 75) configIssues.push(`TOTAL_QUESTIONS_${qIds.length}_EXPECTED_75`);
    if (p && p.duration !== 180) configIssues.push(`DURATION_${p.duration}_EXPECTED_180`);
    if (p && p.totalMarks !== 300) configIssues.push(`TOTAL_MARKS_${p.totalMarks}_EXPECTED_300`);
    for (const s of ['Physics', 'Chemistry', 'Mathematics']) {
      if (subjCounts[s] !== 25) configIssues.push(`${s}_COUNT_${subjCounts[s]}_EXPECTED_25`);
    }

    let auditStatus = 'VERIFIED';
    if (!p || qIds.length !== 75) auditStatus = 'NOT READY';
    else if (mismatches.length > 0 || missingCoverage.length > 0) auditStatus = 'SYLLABUS MISMATCH';
    else if (answerIssues.length > 0 || numericalIssues.length > 0 || explanationIssues.length > 0 || qualityIssues.length > 0) auditStatus = 'ACADEMIC ERROR';
    else if (latexIssues.length > 0 || duplicateIdsInTest.length > 0 || duplicateTextInTest.length > 0 || configIssues.length > 0 || imageIssues.length > 0) auditStatus = 'VERIFIED WITH WARNINGS';

    testReports.push({
      no: idx + 1,
      testId: card.id,
      testPaperObjectId: p ? String(p._id) : null,
      title: card.title,
      type: card.type,
      classGrade: card.classGrade,
      year: card.year,
      liveStart: card.liveStart,
      displayedDifficulty: card.difficulty,
      displayedSyllabus: syllabusBySubj,
      actualChaptersBySubject: {
        Physics: [...actualChaptersBySubj.Physics],
        Chemistry: [...actualChaptersBySubj.Chemistry],
        Mathematics: [...actualChaptersBySubj.Mathematics]
      },
      totalQuestions: qIds.length,
      subjectCounts: subjCounts,
      typeCounts,
      difficultyCounts: diffCounts,
      duration: p?.duration ?? card.duration,
      totalMarks: p?.totalMarks ?? card.totalMarks,
      mismatches,
      missingCoverage,
      qualityIssues,
      answerIssues,
      numericalIssues,
      explanationIssues,
      latexIssues,
      imageIssues,
      duplicateIdsInTest,
      duplicateTextInTest,
      configIssues,
      auditStatus
    });
  }

  const sharedAcrossTests = [...questionTestUsage.entries()]
    .filter(([, tests]) => new Set(tests).size > 1)
    .map(([qId, tests]) => ({ questionId: qId, testCount: new Set(tests).size, tests: [...new Set(tests)] }));

  const statusBreakdown = testReports.reduce((acc, t) => {
    acc[t.auditStatus] = (acc[t.auditStatus] || 0) + 1;
    return acc;
  }, {});

  const summary = {
    totalLiveCards: liveCards.length,
    totalAssignedSlots,
    totalMCQs,
    totalNumericals,
    totalMatchingSlots,
    totalOutOfSyllabus,
    totalMissingDocs,
    totalDupInTest,
    totalAnswerErrors,
    totalNumericalErrors,
    totalExplanationErrors,
    totalLatexOrArtifactIssues,
    totalBrokenImages,
    sharedQuestionsAcrossTestsCount: sharedAcrossTests.length,
    statusBreakdown,
    subjectStats,
    historyCounts
  };

  fs.writeFileSync(`${SCRATCH_DIR}/jee_mains_52_stage1_audit.json`, JSON.stringify({ summary, testReports, globalMismatches, sharedAcrossTests }, null, 2));
  console.log('=== STAGE 1 AUDIT SUMMARY (52 JEE MAIN LIVE TESTS) ===');
  console.log(JSON.stringify(summary, null, 2));

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
