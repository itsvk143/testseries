import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const rawDocs = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/halogens_raw_docs.json`, 'utf8'));

function normText(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/^(?:given below are two statements:.*?reason \(r\)\.|in the light of the above statements,.*?below:|directions:.*?follows:)\s*/is, '')
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\\mathrm\{([^}]*)\}/g, '$1')
    .replace(/\\ce\{([^}]*)\}/g, '$1')
    .replace(/[^a-z0-9<>=+-]/g, '');
}

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const tpColl = db.collection('testPapers');

  const allIds = rawDocs.flatMap((d) => [new ObjectId(d._id), d._id]);
  const papers = await tpColl.find({
    $or: [{ questions: { $in: allIds } }, { questionIds: { $in: allIds } }]
  }).project({ testId: 1, title: 1, questions: 1 }).toArray();

  const usageMap = new Map();
  for (const p of papers) {
    (p.questions || []).forEach((qid, idx) => {
      const s = String(qid);
      if (!usageMap.has(s)) usageMap.set(s, []);
      usageMap.get(s).push({ testId: p.testId, title: p.title, position: idx + 1 });
    });
  }

  const issueBreakdown = {
    badOptions: [],
    badAnswer: [],
    missingExplanation: [],
    answerContradictions: [],
    latexOrWarningFlags: []
  };

  const normGroups = new Map();
  let assignedCount = 0;
  let unassignedCount = 0;

  for (const d of rawDocs) {
    if ((usageMap.get(d._id) || []).length > 0) assignedCount++;
    else unassignedCount++;

    const qType = String(d.type || d.questionType || '').toUpperCase();
    const isNumerical = qType === 'NUMERICAL' || qType === 'INTEGER';
    const txt = String(d.questionText || d.question || '').trim();
    const opts = Array.isArray(d.options) ? d.options.map((o) => String(typeof o === 'string' ? o : o?.text ?? '').trim()) : [];
    const exp = String(d.explanation || '').trim();
    const ans = d.correctAnswer ?? d.correctOptionIndex;

    if (!isNumerical) {
      if (opts.length !== 4 || opts.some((o) => !o) || new Set(opts).size < 4) {
        issueBreakdown.badOptions.push({ _id: d._id, qType, opts });
      }
      if (!Number.isInteger(ans) || ans < 0 || ans > 3) {
        issueBreakdown.badAnswer.push({ _id: d._id, qType, correctAnswer: d.correctAnswer, correctOption: d.correctOption, correctOptionIndex: d.correctOptionIndex });
      }
    } else {
      if (ans === undefined || ans === null || String(ans).trim() === '' || Number.isNaN(Number(ans))) {
        issueBreakdown.badAnswer.push({ _id: d._id, qType, correctAnswer: d.correctAnswer, numericalAnswer: d.numericalAnswer });
      }
    }

    if (exp.length < 10) {
      issueBreakdown.missingExplanation.push({ _id: d._id, exp });
    }

    const isAR = /assertion/i.test(d.type || d.questionType || '') || /Assertion\s*\(A\)/i.test(txt);
    if (isAR && /Both A and R are true and R explains A|Both Assertion.*Reason.*true.*correct explanation/i.test(exp) && ans !== 0 && /Both.*true.*correct explanation/i.test(opts[0] || '')) {
      issueBreakdown.answerContradictions.push({ _id: d._id, ans });
    }

    const ws = validateQuestionWarnings(d, { testId: 'halogens-audit', position: 0 });
    if (ws.length > 0) {
      issueBreakdown.latexOrWarningFlags.push({ _id: d._id, warnings: ws });
    }

    const nt = normText(txt);
    if (nt.length > 15) {
      if (!normGroups.has(nt)) normGroups.set(nt, []);
      normGroups.get(nt).push(d);
    }
  }

  const dupGroups = [];
  let totalDupRecordsToDelete = 0;
  let totalTestSlotsOnDups = 0;

  for (const [, grp] of normGroups.entries()) {
    if (grp.length < 2) continue;
    const scored = grp.map((d) => {
      const qType = String(d.type || d.questionType || '').toUpperCase();
      const isNumerical = qType === 'NUMERICAL' || qType === 'INTEGER';
      const opts = Array.isArray(d.options) ? d.options : [];
      const ans = d.correctAnswer ?? d.correctOptionIndex;
      const exp = String(d.explanation || '');
      const ws = validateQuestionWarnings(d, { testId: 'dup-check', position: 0 });
      const usage = usageMap.get(d._id) || [];
      let score = 0;
      if (isNumerical ? !Number.isNaN(Number(ans)) : (Number.isInteger(ans) && ans >= 0 && ans <= 3)) score += 10;
      if (isNumerical || (opts.length === 4 && new Set(opts.map(String)).size === 4)) score += 10;
      if (exp.length >= 20) score += 5;
      if (ws.length === 0) score += 5;
      if (d.isActive === true) score += 2;
      score += Math.min(5, usage.length);
      return { doc: d, score, usage };
    });
    scored.sort((a, b) => b.score - a.score);
    const retained = scored[0];
    const toDelete = scored.slice(1);
    totalDupRecordsToDelete += toDelete.length;
    for (const x of toDelete) totalTestSlotsOnDups += x.usage.length;

    dupGroups.push({
      retainedId: retained.doc._id,
      deleteItems: toDelete.map((x) => ({
        deleteId: x.doc._id,
        subtopic: x.doc.subtopic,
        difficulty: x.doc.difficulty,
        type: x.doc.type || x.doc.questionType,
        testSlots: x.usage
      })),
      sampleQuestion: String(retained.doc.question || retained.doc.questionText || '').slice(0, 100)
    });
  }

  const summary = {
    totalDocs: rawDocs.length,
    assignedCount,
    unassignedCount,
    badOptionsCount: issueBreakdown.badOptions.length,
    badAnswerCount: issueBreakdown.badAnswer.length,
    missingExplanationCount: issueBreakdown.missingExplanation.length,
    answerContradictionsCount: issueBreakdown.answerContradictions.length,
    latexOrWarningFlagsCount: issueBreakdown.latexOrWarningFlags.length,
    duplicateGroupsCount: dupGroups.length,
    totalDupRecordsToDelete,
    totalTestSlotsOnDups
  };

  console.log('=== ORGANIC COMPOUNDS CONTAINING HALOGENS AUDIT SUMMARY ===');
  console.log(JSON.stringify(summary, null, 2));
  if (dupGroups.length > 0) console.log('Dup groups:', JSON.stringify(dupGroups, null, 2));

  fs.writeFileSync(`${SCRATCH_DIR}/halogens_audit_findings.json`, JSON.stringify({ summary, issueBreakdown, dupGroups }, null, 2));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
