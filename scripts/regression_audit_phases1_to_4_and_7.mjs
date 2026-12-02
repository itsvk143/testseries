import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';

const DUP_BACKUP_COLLS = [
  'backup_before_delete_coordination_compounds_20261202',
  'backup_before_delete_df_block_20261202',
  'backup_before_delete_redox_electrochem_20261202',
  'backup_before_delete_chem_kinetics_20261202'
];

function normText(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\$\$?/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function validateQuestionDoc(q) {
  const issues = [];
  if (!q) return ['MISSING_QUESTION_DOC'];

  const txt = String(q.questionText || q.question || '').trim();
  if (txt.length < 5) issues.push('EMPTY_OR_SHORT_QUESTION_TEXT');

  const isNum = /numerical|integer/i.test(q.questionType || q.type || '');
  const opts = Array.isArray(q.options) ? q.options : [];
  if (!isNum) {
    if (opts.length !== 4) {
      issues.push(`INVALID_OPTIONS_COUNT_${opts.length}`);
    } else {
      const optTexts = opts.map((o) => String(typeof o === 'string' ? o : o?.text ?? '').trim());
      if (optTexts.some((t) => t.length === 0)) issues.push('BLANK_OPTION');
      if (new Set(optTexts.map((t) => t.toLowerCase())).size < 4) issues.push('DUPLICATE_OPTIONS');
    }
    const ans = q.correctAnswer ?? q.correctOptionIndex;
    if (!Number.isInteger(ans) || ans < 0 || ans > 3) {
      issues.push(`INVALID_ANSWER_KEY_${ans}`);
    }
  } else {
    const ans = q.correctAnswer ?? q.numericalAnswer ?? q.answer;
    if (ans === undefined || ans === null || String(ans).trim() === '') {
      issues.push('MISSING_NUMERICAL_ANSWER');
    }
  }

  const exp = String(q.explanation || '').trim();
  if (exp.length < 10) issues.push('MISSING_OR_SHORT_EXPLANATION');

  const all = [txt, ...opts.map((o) => (typeof o === 'string' ? o : o?.text ?? '')), exp].join(' ');
  if (((all.match(/(?<!\\)\$/g) || []).length) % 2 !== 0) issues.push('ODD_DOLLAR_LATEX');
  const stripped = all.replace(/\$\$[\s\S]*?\$\$/g, '').replace(/\$[^$]*?\$/g, '').replace(/\\\([\s\S]*?\\\)/g, '');
  if (/\\(frac|sqrt|times|div|alpha|beta|theta|ce|mathrm|begin\{aligned\})/.test(stripped)) issues.push('BARE_LATEX');
  if (/\\\\(frac|sqrt|times|ce|mathrm)/.test(all)) issues.push('DOUBLE_ESCAPED_LATEX');
  if (/recompute|wait,|let me|\boops\b|actually,|sorry|as an ai|options provided are incorrect|options do not match|does not match/i.test(all)) {
    issues.push('LLM_ARTIFACT');
  }
  return issues;
}

function classifyEquivalence(orig, cur) {
  if (!orig) return { classification: 'MANUAL_REVIEW', reason: 'Original question not found in duplicate backup' };
  if (!cur) return { classification: 'FAIL_REFERENCE', reason: 'Current replacement question not found in questionBank' };

  const origQ = orig.questionText || orig.question || '';
  const curQ = cur.questionText || cur.question || '';
  const origOpts = (orig.options || []).map((o) => normText(typeof o === 'string' ? o : o?.text));
  const curOpts = (cur.options || []).map((o) => normText(typeof o === 'string' ? o : o?.text));
  const origAns = orig.correctAnswer ?? orig.correctOptionIndex;
  const curAns = cur.correctAnswer ?? cur.correctOptionIndex;

  const qSame = normText(origQ) === normText(curQ);
  const optsSame = origOpts.length === curOpts.length && origOpts.every((v, i) => v === curOpts[i]);
  const ansSame = origAns === curAns;

  if (qSame && optsSame && ansSame) {
    return { classification: 'PASS_EXACT', reason: 'Normalized question, options, and answer key match identically' };
  }

  // Check if options are same set (reordered) and answer points to same option text
  if (qSame && origOpts.length === 4 && curOpts.length === 4 && origAns >= 0 && curAns >= 0) {
    const origAnsText = origOpts[origAns];
    const curAnsText = curOpts[curAns];
    if (origAnsText && origAnsText === curAnsText) {
      return { classification: 'PASS_EQUIVALENT', reason: 'Question identical; answer points to identical option text' };
    }
  }

  if (!qSame && orig.retainedCounterpartId && String(orig.retainedCounterpartId) === String(cur._id)) {
    // Check similarity (e.g., stripped prefixes or minor LaTeX cleanup)
    const a = normText(origQ);
    const b = normText(curQ);
    if (a.includes(b) || b.includes(a) || a.slice(0, 60) === b.slice(0, 60)) {
      if (origAns === curAns || (origOpts[origAns] && origOpts[origAns] === curOpts[curAns])) {
        return { classification: 'PASS_EQUIVALENT', reason: 'Counterpart matches with minor formatting/prefix normalization' };
      }
      return { classification: 'FAIL_ANSWER_MISMATCH', reason: `Answer mismatch: orig=${origAns}, cur=${curAns}` };
    }
  }

  if (!ansSame) {
    return { classification: 'FAIL_ANSWER_MISMATCH', reason: `origAns=${origAns} vs curAns=${curAns}` };
  }
  return { classification: 'MANUAL_REVIEW', reason: 'Question or options differ beyond simple normalization' };
}

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();

  const tpColl = db.collection('testPapers');
  const tpBakColl = db.collection('backup_before_delete_testPapers_20261202');
  const qbColl = db.collection('questionBank');

  // Load all 650 deleted duplicate docs from backups
  const deletedDupMap = new Map();
  for (const collName of DUP_BACKUP_COLLS) {
    const docs = await db.collection(collName).find({}).toArray();
    for (const d of docs) {
      deletedDupMap.set(String(d._id), { ...d, _backupCollection: collName });
    }
  }

  const backups = await tpBakColl.find({}).toArray();
  console.log(`Loaded ${backups.length} backed-up test papers and ${deletedDupMap.size} deleted duplicate docs.`);

  const testPaperResults = [];
  const allRemappedSlots = [];
  let totalQuestionsChecked = 0;
  let totalQuestionIssues = 0;

  for (const bak of backups) {
    const cur = await tpColl.findOne({ testId: bak.testId });
    const bakQs = (bak.questions || []).map(String);
    const curQs = (cur?.questions || []).map(String);

    // Fetch all current question docs in bulk
    const objIds = curQs.flatMap((id) => {
      try { return [new ObjectId(id), id]; } catch { return [id]; }
    });
    const qDocs = await qbColl.find({ _id: { $in: objIds } }).toArray();
    const qMap = new Map(qDocs.map((d) => [String(d._id), d]));

    const structuralIssues = [];
    if (!cur) structuralIssues.push('MISSING_TEST_PAPER');
    if (cur && cur.title !== bak.title) structuralIssues.push('TITLE_CHANGED');
    if (cur && cur.chapter !== bak.chapter) structuralIssues.push('CHAPTER_CHANGED');
    if (cur && cur.exam !== bak.exam) structuralIssues.push('EXAM_CHANGED');
    if (bakQs.length !== curQs.length) structuralIssues.push(`COUNT_CHANGED_${bakQs.length}_TO_${curQs.length}`);

    // Check questionIds field if present
    const hasQuestionIdsField = Array.isArray(cur?.questionIds);
    let questionIdsStaleCount = 0;
    if (hasQuestionIdsField) {
      const qIdsSet = new Set(cur.questionIds.map(String));
      for (const qid of qIdsSet) {
        if (deletedDupMap.has(qid)) questionIdsStaleCount++;
      }
      if (questionIdsStaleCount > 0) {
        structuralIssues.push(`STALE_DELETED_IDS_IN_questionIds_FIELD_${questionIdsStaleCount}`);
      }
    }

    // Check duplicates within curQs
    const dupInCur = curQs.length - new Set(curQs).size;
    if (dupInCur > 0) structuralIssues.push(`DUPLICATE_REFS_IN_PAPER_${dupInCur}`);

    const paperRemappedSlots = [];
    const paperQuestionIssues = [];

    for (let i = 0; i < Math.max(bakQs.length, curQs.length); i++) {
      const origId = bakQs[i];
      const curId = curQs[i];
      const qDoc = qMap.get(curId);
      totalQuestionsChecked++;

      const qIssues = validateQuestionDoc(qDoc);
      if (qIssues.length > 0) {
        totalQuestionIssues++;
        paperQuestionIssues.push({ position: i + 1, questionId: curId, issues: qIssues });
      }
      if (deletedDupMap.has(curId)) {
        structuralIssues.push(`DELETED_ID_STILL_IN_POS_${i + 1}`);
      }

      if (origId !== curId) {
        const origDoc = deletedDupMap.get(origId);
        const eq = classifyEquivalence(origDoc, qDoc);
        const slotRec = {
          testId: bak.testId,
          testPaperObjectId: cur ? String(cur._id) : null,
          testName: bak.title,
          exam: bak.exam,
          chapter: bak.chapter || qDoc?.chapter || null,
          position: i + 1,
          originalQuestionId: origId,
          currentQuestionId: curId,
          intendedCounterpartId: origDoc?.retainedCounterpartId ? String(origDoc.retainedCounterpartId) : null,
          matchesIntendedCounterpart: origDoc?.retainedCounterpartId ? String(origDoc.retainedCounterpartId) === curId : false,
          equivalenceStatus: eq.classification,
          equivalenceReason: eq.reason,
          currentQuestionIssues: qIssues,
          orderStatus: origDoc?.retainedCounterpartId && String(origDoc.retainedCounterpartId) === curId ? 'PASS' : 'FAIL'
        };
        paperRemappedSlots.push(slotRec);
        allRemappedSlots.push(slotRec);
      }
    }

    testPaperResults.push({
      testPaperId: cur ? String(cur._id) : null,
      testId: bak.testId,
      testName: bak.title,
      exam: bak.exam,
      chapter: bak.chapter || 'Mixed/Full Syllabus',
      originalQuestionCount: bakQs.length,
      currentQuestionCount: curQs.length,
      remappedSlotCount: paperRemappedSlots.length,
      remappedSlots: paperRemappedSlots,
      structuralIssues,
      questionIdsStaleCount,
      paperQuestionIssues,
      questionOrderStatus: structuralIssues.length === 0 ? 'PASS' : 'FAIL',
      optionsStatus: paperQuestionIssues.some((x) => x.issues.some((i) => i.includes('OPTION'))) ? 'FAIL' : 'PASS',
      answerKeyStatus: paperQuestionIssues.some((x) => x.issues.some((i) => i.includes('ANSWER'))) ? 'FAIL' : 'PASS',
      explanationStatus: paperQuestionIssues.some((x) => x.issues.some((i) => i.includes('EXPLANATION'))) ? 'FAIL' : 'PASS'
    });
  }

  // Phase 7: Historical data and reference safety
  const allDeletedIdStrings = [...deletedDupMap.keys()];
  const allDeletedVariants = allDeletedIdStrings.flatMap((id) => {
    try { return [new ObjectId(id), id]; } catch { return [id]; }
  });

  const histChecks = {};
  for (const collName of ['testResults', 'testSessions', 'pollCompletions', 'pollSubmissions', 'questionReports', 'testViolations']) {
    const c = db.collection(collName);
    const total = await c.countDocuments();
    // Check common reference fields
    const qIdHits = await c.countDocuments({
      $or: [
        { questionId: { $in: allDeletedVariants } },
        { questions: { $in: allDeletedVariants } },
        { 'answers.questionId': { $in: allDeletedVariants } }
      ]
    });
    histChecks[collName] = { totalDocs: total, deletedQuestionIdRefs: qIdHits };
  }

  // Also check if any OTHER testPaper in testPapers references any deleted ID
  const otherBrokenPapers = await tpColl.countDocuments({ questions: { $in: allDeletedVariants } });
  const otherBrokenQuestionIdsField = await tpColl.countDocuments({ questionIds: { $in: allDeletedVariants } });

  const summary = {
    affectedTestPapers: testPaperResults.length,
    totalRemappedSlots: allRemappedSlots.length,
    equivalenceCounts: allRemappedSlots.reduce((acc, s) => {
      acc[s.equivalenceStatus] = (acc[s.equivalenceStatus] || 0) + 1;
      return acc;
    }, {}),
    structuralIssuePapers: testPaperResults.filter((t) => t.structuralIssues.length > 0).map((t) => ({ testId: t.testId, issues: t.structuralIssues })),
    totalQuestionsCheckedAcross30Papers: totalQuestionsChecked,
    totalQuestionIssuesAcross30Papers: totalQuestionIssues,
    otherBrokenPapersQuestionsField: otherBrokenPapers,
    otherBrokenPapersQuestionIdsField: otherBrokenQuestionIdsField,
    historicalCollections: histChecks
  };

  fs.writeFileSync(`${SCRATCH_DIR}/regression_db_audit.json`, JSON.stringify({ summary, testPaperResults, allRemappedSlots }, null, 2));
  console.log('=== PHASE 1-4 & 7 DB REGRESSION SUMMARY ===');
  console.log(JSON.stringify(summary, null, 2));

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
