import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';

dotenv.config({ path: '.env.local' });

const ARTIFACT_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6';
const SCRATCH_DIR = `${ARTIFACT_DIR}/scratch`;
const audit = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/jee_mains_52_stage1_audit.json`, 'utf8'));

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const tpColl = db.collection('testPapers');
  const qbColl = db.collection('questionBank');
  const bakTp = db.collection('backup_pre_jee_mains_52_stage2_repair_20261202_testPapers');

  const testIds = audit.testReports.map((t) => t.testId);

  // 1. Re-verify 0 student history
  const hist = {};
  for (const col of ['testResults', 'testSessions', 'pollCompletions', 'pollSubmissions', 'questionReports', 'testViolations']) {
    hist[col] = await db.collection(col).countDocuments({ testId: { $in: testIds } });
  }
  console.log('Student history re-check:', hist);

  // 2. Back up all 52 JEE Main Live testPapers
  let backedUp = 0;
  for (const tid of testIds) {
    const p = await tpColl.findOne({ testId: tid });
    if (p && !(await bakTp.findOne({ testId: tid }))) {
      const { _id, ...rest } = p;
      await bakTp.insertOne({ ...rest, origObjectId: _id, backedUpAt: new Date() });
      backedUp++;
    }
  }
  const totalBak = await bakTp.countDocuments();
  console.log(`Backed up ${backedUp} new docs; total in backup_pre_jee_mains_52_stage2_repair_20261202_testPapers: ${totalBak}`);

  // 3. Inspect all 70 mismatched slots
  const misIds = [...new Set(audit.globalMismatches.map((m) => m.questionId))];
  const qDocs = await qbColl.find({ _id: { $in: misIds.map((id) => new ObjectId(id)) } }).toArray();
  const qMap = new Map(qDocs.map((d) => [String(d._id), d]));

  const inspection = audit.globalMismatches.map((m) => {
    const q = qMap.get(m.questionId);
    const txt = String(q?.questionText || q?.question || '').trim();
    const dispStr = (m.displayedChapters || []).join(', ');
    let classification = 'Out-of-syllabus question';
    let officialIncluded = true;
    let action = '';

    if (m.subject === 'Chemistry' && dispStr.includes('Equilibrium')) {
      classification = 'Incorrect question assignment (Organic Purification question assigned to Equilibrium test)';
      action = 'Replace with verified Equilibrium question from questionBank';
    } else if (m.subject === 'Mathematics' && dispStr.includes('Binomial Theorem')) {
      classification = 'Incorrect question assignment (Coordinate Geometry question assigned to Binomial Theorem test)';
      action = 'Replace with verified Binomial Theorem question from questionBank';
    } else if (m.subject === 'Mathematics' && dispStr.includes('Linear Inequalities')) {
      officialIncluded = false;
      classification = 'Incorrect test card syllabus (Linear Inequalities excluded from current NTA JEE Main 2026-27 syllabus; 0 DB questions)';
      action = 'Update card syllabus to valid Class 11 Math chapter (or align with assigned Sets/Relations/Quadratic Equations) per NTA syllabus';
    } else if (m.subject === 'Mathematics' && dispStr.includes('Linear Programming')) {
      officialIncluded = false;
      classification = 'Incorrect test card syllabus (Linear Programming excluded from current NTA JEE Main 2026-27 syllabus; 0 DB questions)';
      action = 'Update card syllabus to valid Class 12 Math chapter (aligning with assigned Straight Lines / 3D Geometry / Vectors) per NTA syllabus';
    }

    return {
      testId: m.testId,
      position: m.position,
      subject: m.subject,
      questionId: m.questionId,
      questionSnippet: txt.slice(0, 140).replace(/\s+/g, ' '),
      dbChapter: q?.chapter,
      dbSubtopic: q?.subtopic,
      displayedChapter: dispStr,
      officialNtaIncluded: officialIncluded,
      classification,
      recommendedAction: action
    };
  });

  // 4. Check questionBank pool counts for replacement chapters
  const eqCount = await qbColl.countDocuments({ subject: 'Chemistry', chapter: 'Equilibrium', isActive: { $ne: false } });
  const btCount = await qbColl.countDocuments({ subject: 'Mathematics', chapter: { $regex: /binomial/i }, isActive: { $ne: false } });
  const liCount = await qbColl.countDocuments({ subject: 'Mathematics', chapter: { $regex: /linear inequalit/i }, isActive: { $ne: false } });
  const lpCount = await qbColl.countDocuments({ subject: 'Mathematics', chapter: { $regex: /linear program/i }, isActive: { $ne: false } });

  console.log('Replacement pool counts:', { Equilibrium: eqCount, BinomialTheorem: btCount, LinearInequalities: liCount, LinearProgramming: lpCount });
  fs.writeFileSync(`${SCRATCH_DIR}/jee_mains_70_mismatch_inspection.json`, JSON.stringify({ hist, totalBak, pools: { eqCount, btCount, liCount, lpCount }, inspection }, null, 2));

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
