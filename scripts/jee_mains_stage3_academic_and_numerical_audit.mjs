import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const audit = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/jee_mains_52_stage1_audit.json`, 'utf8'));

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const tpColl = db.collection('testPapers');

  const testIds = audit.testReports.map((t) => t.testId);
  const papers = await tpColl.find({ testId: { $in: testIds } }).toArray();
  const allIds = [...new Set(papers.flatMap((p) => (p.questions || []).map(String)))];
  const docs = await qb.find({ _id: { $in: allIds.map((id) => new ObjectId(id)) } }).toArray();
  const qMap = new Map(docs.map((d) => [String(d._id), d]));

  // Regression check: 20 previously repaired Physics answer keys
  const repairedBak = await db.collection('backup_pre_jee_mains_52_repair_20261202_questions').find({}).toArray();
  let regressionIntact = 0;
  for (const b of repairedBak) {
    const cur = qMap.get(String(b.origObjectId));
    if (cur && Number.isInteger(cur.correctAnswer) && cur.correctAnswer >= 0 && cur.correctAnswer <= 3) {
      regressionIntact++;
    }
  }

  let slotsChecked = 0, mcqChecked = 0, numChecked = 0, arChecked = 0;
  const answerContradictions = [];
  const numericalIssues = [];

  for (const p of papers) {
    for (let i = 0; i < (p.questions || []).length; i++) {
      const qId = String(p.questions[i]);
      const q = qMap.get(qId);
      slotsChecked++;
      if (!q) continue;

      const opts = Array.isArray(q.options) ? q.options : [];
      const isNum = /numerical|integer/i.test(q.questionType || q.type || '') || opts.length === 0;
      const isAR = /assertion/i.test(q.questionType || q.type || '') || /Assertion \(A\)|Assertion A/i.test(q.question || q.questionText || '');

      if (isNum) {
        numChecked++;
        const val = q.correctAnswer ?? q.numericalAnswer ?? q.answer;
        const num = Number(String(val).trim());
        if (val === undefined || val === null || String(val).trim() === '' || Number.isNaN(num)) {
          numericalIssues.push({ testId: p.testId, pos: i + 1, qId, val });
        }
      } else {
        mcqChecked++;
        if (isAR) arChecked++;
        const ans = q.correctAnswer ?? q.correctOptionIndex;
        const exp = String(q.explanation || '');
        // Check explicit contradiction in explanation for A-R questions
        if (isAR && /Both A and R are true and R explains A/i.test(exp) && ans !== 0 && /Both.*true.*correct explanation/i.test(String(opts[0] || ''))) {
          answerContradictions.push({ testId: p.testId, pos: i + 1, qId, ans, reason: 'AR explanation says Both A&R true & R explains A, but ans != 0' });
        }
        // Check explicit "Correct Answer: (a/b/c/d)" or "Option (x) is correct" contradiction
        const explicitMatch = exp.match(/(?:correct\s+(?:answer|option)\s+is|answer\s*:\s*)\s*\(?([a-dA-D])\)?/i);
        if (explicitMatch) {
          const expIdx = { a: 0, b: 1, c: 2, d: 3 }[explicitMatch[1].toLowerCase()];
          if (expIdx !== undefined && expIdx !== ans) {
            answerContradictions.push({ testId: p.testId, pos: i + 1, qId, ans, expIdx, snippet: explicitMatch[0] });
          }
        }
      }
    }
  }

  const out = {
    slotsChecked,
    uniqueQuestions: qMap.size,
    mcqChecked,
    arChecked,
    numChecked,
    repairedPhysicsKeysTotal: repairedBak.length,
    repairedPhysicsKeysIntact: regressionIntact,
    numericalIssuesCount: numericalIssues.length,
    numericalIssues,
    answerContradictionsCount: answerContradictions.length,
    answerContradictions: answerContradictions.slice(0, 20)
  };
  console.log('=== PHASE 1-2 ACADEMIC & NUMERICAL AUDIT ===');
  console.log(JSON.stringify(out, null, 2));
  fs.writeFileSync(`${SCRATCH_DIR}/jee_mains_stage3_academic_audit.json`, JSON.stringify(out, null, 2));

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
