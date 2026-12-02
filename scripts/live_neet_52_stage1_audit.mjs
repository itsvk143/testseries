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

const neetMod = await import(pathToFileURL(path.resolve('src/data/exams/neet.js')).href);
const liveCards = neetMod.neetTests.filter((t) => t.type === 'LIVE');

const CHAPTER_ALIASES = {
  'units & measurements': ['units and measurements', 'units & measurements', 'physics and measurement'],
  'motion in a straight line': ['motion in a straight line', 'kinematics'],
  'motion in a plane': ['motion in a plane', 'kinematics'],
  'laws of motion': ['laws of motion'],
  'work, energy & power': ['work, energy and power', 'work, energy, and power', 'work energy and power'],
  'system of particles & rotational motion': ['system of particles and rotational motion', 'rotational motion'],
  'gravitation': ['gravitation'],
  'mechanical properties of solids': ['mechanical properties of solids', 'properties of solids and liquids'],
  'mechanical properties of fluids': ['mechanical properties of fluids', 'properties of solids and liquids'],
  'thermal properties of matter': ['thermal properties of matter', 'properties of solids and liquids'],
  'thermodynamics': ['thermodynamics', 'chemical thermodynamics'],
  'kinetic theory': ['kinetic theory', 'kinetic theory of gases'],
  'oscillations': ['oscillations', 'oscillations and waves'],
  'waves': ['waves', 'oscillations and waves'],
  'electric charges & fields': ['electric charges and fields', 'electrostatics'],
  'electrostatic potential & capacitance': ['electrostatic potential and capacitance', 'electrostatics'],
  'current electricity': ['current electricity'],
  'moving charges & magnetism': ['moving charges and magnetism', 'magnetic effects of current and magnetism'],
  'magnetism & matter': ['magnetism and matter', 'magnetic effects of current and magnetism'],
  'electromagnetic induction': ['electromagnetic induction', 'electromagnetic induction and alternating currents'],
  'alternating current': ['alternating current', 'electromagnetic induction and alternating currents'],
  'electromagnetic waves': ['electromagnetic waves'],
  'ray optics & optical instruments': ['ray optics and optical instruments', 'optics'],
  'wave optics': ['wave optics', 'optics'],
  'dual nature of radiation & matter': ['dual nature of radiation and matter', 'dual nature of matter and radiation'],
  'atoms': ['atoms', 'atoms and nuclei'],
  'nuclei': ['nuclei', 'atoms and nuclei'],
  'semiconductor electronics': ['semiconductor electronics', 'electronic devices'],
  'some basic concepts of chemistry': ['some basic concepts of chemistry', 'some basic concepts in chemistry'],
  'structure of atom': ['structure of atom', 'atomic structure'],
  'classification of elements and periodicity': ['classification of elements and periodicity in properties', 'classification of elements and periodicity'],
  'chemical bonding and molecular structure': ['chemical bonding and molecular structure'],
  'equilibrium': ['equilibrium'],
  'redox reactions': ['redox reactions', 'redox reactions and electrochemistry'],
  'the p-block elements': ['the p-block elements', 'p-block elements', 'p-block elements (group 13 & 14)'],
  'organic chemistry – some basic principles and techniques': ['organic chemistry - some basic principles and techniques', 'organic chemistry – some basic principles and techniques', 'some basic principles of organic chemistry', 'organic reaction mechanism', 'organic name reactions'],
  'hydrocarbons': ['hydrocarbons'],
  'solutions': ['solutions'],
  'electrochemistry': ['electrochemistry', 'redox reactions and electrochemistry'],
  'chemical kinetics': ['chemical kinetics'],
  'd- and f-block elements': ['d- and f-block elements', 'd and f- block elements', 'd and f block elements', 'd and f-block elements'],
  'coordination compounds': ['coordination compounds', 'co-ordination compounds'],
  'haloalkanes and haloarenes': ['haloalkanes and haloarenes', 'organic compounds containing halogens'],
  'alcohols, phenols and ethers': ['alcohols, phenols and ethers', 'organic compounds containing oxygen'],
  'aldehydes, ketones and carboxylic acids': ['aldehydes, ketones and carboxylic acids', 'organic compounds containing oxygen'],
  'amines': ['amines', 'organic compounds containing nitrogen'],
  'biomolecules': ['biomolecules']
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
  // Check if any alias group contains nq and overlaps allowedSet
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

  console.log(`Live NEET Test Cards in app config: ${liveCards.length}`);

  const testIds = liveCards.map((c) => c.id);
  const papers = await tpColl.find({ testId: { $in: testIds } }).toArray();
  const paperMap = new Map(papers.map((p) => [p.testId, p]));

  // Collect all referenced question IDs across all 52 tests
  const allIdVariants = [];
  const questionTestUsage = new Map(); // qId -> [testId]

  for (const card of liveCards) {
    const p = paperMap.get(card.id);
    const qs = p?.questions || [];
    for (const id of qs) {
      const s = String(id);
      if (!questionTestUsage.has(s)) questionTestUsage.set(s, []);
      questionTestUsage.get(s).push(card.id);
      try {
        allIdVariants.push(new ObjectId(s), s);
      } catch {
        allIdVariants.push(s);
      }
    }
  }

  const qDocs = await qbColl.find({ _id: { $in: allIdVariants } }).toArray();
  const qMap = new Map(qDocs.map((d) => [String(d._id), d]));
  console.log(`Fetched ${qMap.size} unique question documents for ${allIdVariants.length / 2} total slots.`);

  const testReports = [];
  const globalMismatches = [];
  const subjectStats = {
    Physics: { total: 0, verified: 0, outOfSyllabus: 0, missingChapterCoverage: 0, qualityIssues: 0, answerErrors: 0, explanationErrors: 0 },
    Chemistry: { total: 0, verified: 0, outOfSyllabus: 0, missingChapterCoverage: 0, qualityIssues: 0, answerErrors: 0, explanationErrors: 0 },
    Botany: { total: 0, verified: 0, outOfSyllabus: 0, missingChapterCoverage: 0, qualityIssues: 0, answerErrors: 0, explanationErrors: 0 },
    Zoology: { total: 0, verified: 0, outOfSyllabus: 0, missingChapterCoverage: 0, qualityIssues: 0, answerErrors: 0, explanationErrors: 0 },
    Other: { total: 0, verified: 0, outOfSyllabus: 0, missingChapterCoverage: 0, qualityIssues: 0, answerErrors: 0, explanationErrors: 0 }
  };

  let totalAssignedSlots = 0;
  let totalMatchingSlots = 0;
  let totalOutOfSyllabus = 0;
  let totalDupInTest = 0;
  let totalAnswerErrors = 0;
  let totalExplanationErrors = 0;
  let totalLatexOrArtifactIssues = 0;
  let totalMissingDocs = 0;
  let totalBrokenImages = 0;

  for (let idx = 0; idx < liveCards.length; idx++) {
    const card = liveCards[idx];
    const p = paperMap.get(card.id);
    const qIds = (p?.questions || []).map(String);

    const syllabusBySubj = card.syllabus || {};
    const allowedBySubj = {
      Physics: buildAllowedSet(syllabusBySubj.Physics || []),
      Chemistry: buildAllowedSet(syllabusBySubj.Chemistry || []),
      Botany: buildAllowedSet(syllabusBySubj.Botany || []),
      Zoology: buildAllowedSet(syllabusBySubj.Zoology || [])
    };

    const subjCounts = { Physics: 0, Chemistry: 0, Botany: 0, Zoology: 0, Other: 0 };
    const diffCounts = { Easy: 0, Moderate: 0, Medium: 0, Difficult: 0, Other: 0 };
    const seenIds = new Set();
    const seenNormTexts = new Set();

    const actualChaptersBySubj = {
      Physics: new Set(),
      Chemistry: new Set(),
      Botany: new Set(),
      Zoology: new Set()
    };

    const mismatches = [];
    const qualityIssues = [];
    const answerIssues = [];
    const explanationIssues = [];
    const latexIssues = [];
    const imageIssues = [];
    const duplicateIdsInTest = [];
    const duplicateTextInTest = [];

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

      const subj = ['Physics', 'Chemistry', 'Botany', 'Zoology'].includes(q.subject) ? q.subject : 'Other';
      subjCounts[subj]++;
      if (subjectStats[subj]) subjectStats[subj].total++;

      const diff = q.difficulty || 'Other';
      if (diff === 'Easy') diffCounts.Easy++;
      else if (diff === 'Moderate' || diff === 'Medium') diffCounts.Medium++;
      else if (diff === 'Difficult' || diff === 'Hard') diffCounts.Difficult++;
      else diffCounts.Other++;

      if (subj !== 'Other' && q.chapter) {
        actualChaptersBySubj[subj].add(q.chapter);
      }

      // Syllabus check
      let inSyllabus = true;
      if (subj === 'Other') {
        inSyllabus = false;
      } else {
        const allowed = allowedBySubj[subj];
        if (allowed && allowed.size > 0 && !chapterMatches(q.chapter, allowed)) {
          inSyllabus = false;
        }
      }

      if (inSyllabus) {
        totalMatchingSlots++;
      } else {
        totalOutOfSyllabus++;
        if (subjectStats[subj]) subjectStats[subj].outOfSyllabus++;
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

      // Text duplicate check within test
      const nt = normQText(q);
      if (nt.length > 20) {
        if (seenNormTexts.has(nt)) {
          duplicateTextInTest.push({ position: pos + 1, questionId: qId });
        }
        seenNormTexts.add(nt);
      }

      // Options & Answer check
      const opts = Array.isArray(q.options) ? q.options : [];
      const optTexts = opts.map((o) => String(typeof o === 'string' ? o : o?.text ?? '').trim());
      const ans = q.correctAnswer ?? q.correctOptionIndex;
      const isNum = /numerical|integer/i.test(q.questionType || q.type || '');

      let hasAnsErr = false;
      if (!isNum) {
        if (opts.length !== 4 || optTexts.some((t) => !t) || new Set(optTexts.map((t) => t.toLowerCase())).size < 4) {
          qualityIssues.push({ position: pos + 1, questionId: qId, issue: 'INVALID_OPTIONS' });
          if (subjectStats[subj]) subjectStats[subj].qualityIssues++;
        }
        if (!Number.isInteger(ans) || ans < 0 || ans > 3) {
          hasAnsErr = true;
          answerIssues.push({ position: pos + 1, questionId: qId, issue: `INVALID_ANSWER_${ans}` });
        }
      }
      if (hasAnsErr) {
        totalAnswerErrors++;
        if (subjectStats[subj]) subjectStats[subj].answerErrors++;
      }

      // Explanation check
      const exp = String(q.explanation || '').trim();
      if (exp.length < 10) {
        totalExplanationErrors++;
        explanationIssues.push({ position: pos + 1, questionId: qId, issue: 'MISSING_OR_SHORT_EXPLANATION' });
        if (subjectStats[subj]) subjectStats[subj].explanationErrors++;
      }

      // LaTeX & LLM artifact check
      const txt = String(q.questionText || q.question || '').trim();
      const all = [txt, ...optTexts, exp].join(' ');
      const oddDollar = ((all.match(/(?<!\\)\$/g) || []).length) % 2 !== 0;
      const stripped = all.replace(/\$\$[\s\S]*?\$\$/g, '').replace(/\$[^$]*?\$/g, '').replace(/\\\([\s\S]*?\\\)/g, '');
      const bareLatex = /\\(frac|sqrt|times|div|alpha|beta|theta|ce|mathrm|begin\{aligned\})/.test(stripped);
      const dblEsc = /\\\\(frac|sqrt|times|ce|mathrm)/.test(all);
      const llmArt = /recompute|wait,|let me|\boops\b|actually,|sorry|as an ai|options provided are incorrect|options do not match|does not match/i.test(all);

      if (oddDollar || bareLatex || dblEsc || llmArt) {
        totalLatexOrArtifactIssues++;
        latexIssues.push({
          position: pos + 1,
          questionId: qId,
          oddDollar,
          bareLatex,
          dblEsc,
          llmArt
        });
      }

      // Image check (local public path)
      const imgUrl = q.imageUrl || q.image || '';
      if (imgUrl && typeof imgUrl === 'string' && imgUrl.startsWith('/')) {
        const fullPath = path.join(process.cwd(), 'public', imgUrl);
        if (!fs.existsSync(fullPath)) {
          totalBrokenImages++;
          imageIssues.push({ position: pos + 1, questionId: qId, imageUrl: imgUrl });
        }
      }

      if (inSyllabus && !hasAnsErr && exp.length >= 10 && !oddDollar && !bareLatex && !dblEsc && !llmArt) {
        if (subjectStats[subj]) subjectStats[subj].verified++;
      }
    }

    // Missing chapter coverage check
    const missingCoverage = [];
    for (const subj of ['Physics', 'Chemistry', 'Botany', 'Zoology']) {
      const disp = syllabusBySubj[subj] || [];
      const actual = [...actualChaptersBySubj[subj]];
      for (const ch of disp) {
        const chSet = buildAllowedSet([ch]);
        const covered = actual.some((a) => chapterMatches(a, chSet));
        if (!covered) {
          missingCoverage.push({ subject: subj, chapter: ch });
          if (subjectStats[subj]) subjectStats[subj].missingChapterCoverage++;
        }
      }
    }

    // Config audit
    const configIssues = [];
    if (!p) configIssues.push('MISSING_IN_MONGODB_testPapers');
    if (qIds.length !== 180) configIssues.push(`TOTAL_QUESTIONS_${qIds.length}_EXPECTED_180`);
    if (p && p.duration !== 180) configIssues.push(`DURATION_${p.duration}_EXPECTED_180`);
    if (p && p.totalMarks !== 720) configIssues.push(`TOTAL_MARKS_${p.totalMarks}_EXPECTED_720`);
    for (const s of ['Physics', 'Chemistry', 'Botany', 'Zoology']) {
      if (subjCounts[s] !== 45) configIssues.push(`${s}_COUNT_${subjCounts[s]}_EXPECTED_45`);
    }

    // Determine status
    let auditStatus = 'VERIFIED';
    if (!p || qIds.length !== 180 || totalMissingDocs > 0) {
      auditStatus = 'NOT READY';
    } else if (mismatches.length > 0 || missingCoverage.length > 0) {
      auditStatus = 'SYLLABUS MISMATCH';
    } else if (answerIssues.length > 0 || explanationIssues.length > 0 || qualityIssues.length > 0) {
      auditStatus = 'ACADEMIC ERROR';
    } else if (latexIssues.length > 0 || duplicateIdsInTest.length > 0 || duplicateTextInTest.length > 0 || configIssues.length > 0 || imageIssues.length > 0) {
      auditStatus = 'VERIFIED WITH WARNINGS';
    }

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
        Botany: [...actualChaptersBySubj.Botany],
        Zoology: [...actualChaptersBySubj.Zoology]
      },
      totalQuestions: qIds.length,
      subjectCounts: subjCounts,
      difficultyCounts: diffCounts,
      duration: p?.duration ?? card.duration,
      totalMarks: p?.totalMarks ?? card.totalMarks,
      mismatches,
      missingCoverage,
      qualityIssues,
      answerIssues,
      explanationIssues,
      latexIssues,
      imageIssues,
      duplicateIdsInTest,
      duplicateTextInTest,
      configIssues,
      auditStatus
    });
  }

  // Cross-test shared questions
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
    totalMatchingSlots,
    totalOutOfSyllabus,
    totalMissingDocs,
    totalDupInTest,
    totalAnswerErrors,
    totalExplanationErrors,
    totalLatexOrArtifactIssues,
    totalBrokenImages,
    sharedQuestionsAcrossTestsCount: sharedAcrossTests.length,
    statusBreakdown,
    subjectStats
  };

  fs.writeFileSync(`${SCRATCH_DIR}/live_neet_52_stage1_audit.json`, JSON.stringify({ summary, testReports, globalMismatches, sharedAcrossTests }, null, 2));
  console.log('=== STAGE 1 AUDIT SUMMARY (52 LIVE NEET TESTS) ===');
  console.log(JSON.stringify(summary, null, 2));

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
