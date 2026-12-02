import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';

export const TARGET_SLOTS = [
  { no: 1, testId: 'jee-mains-SUNDAY-2026-Jul-19', pos: 64, oldId: '6a98ffc93f04f6b32d499236', subject: 'Mathematics' },
  { no: 2, testId: 'jee-mains-SUNDAY-2026-Aug-2', pos: 70, oldId: '6aa234e7b013bbea9b1e66d9', subject: 'Mathematics' },
  { no: 3, testId: 'jee-mains-SUNDAY-2026-Aug-16', pos: 61, oldId: '6a98ffca3f04f6b32d49931e', subject: 'Mathematics' },
  { no: 4, testId: 'jee-mains-SUNDAY-2026-Sep-20', pos: 61, oldId: '6a98e97f910bb37b0e5587fb', subject: 'Mathematics' },
  { no: 5, testId: 'jee-mains-SUNDAY-2026-Sep-20', pos: 62, oldId: '6a98e961910bb37b0e5587db', subject: 'Mathematics' },
  { no: 6, testId: 'jee-mains-SUNDAY-2026-Sep-20', pos: 63, oldId: '6a98e961910bb37b0e5587e0', subject: 'Mathematics' },
  { no: 7, testId: 'jee-mains-SUNDAY-2026-Sep-20', pos: 66, oldId: '6a98e961910bb37b0e5587df', subject: 'Mathematics' },
  { no: 8, testId: 'jee-mains-SUNDAY-2026-Sep-27', pos: 69, oldId: '6a98ffcd3f04f6b32d4994f3', subject: 'Mathematics' },
  { no: 9, testId: 'jee-mains-SUNDAY-2026-Nov-15', pos: 59, oldId: '6a98ffd73f04f6b32d499c5a', subject: 'Mathematics' },
  { no: 10, testId: 'jee-mains-SUNDAY-2026-Dec-6', pos: 73, oldId: '6a98ffce3f04f6b32d499636', subject: 'Mathematics' },
  { no: 11, testId: 'jee-mains-SUNDAY-2026-Dec-6', pos: 75, oldId: '6a98ffce3f04f6b32d499607', subject: 'Mathematics' },
  { no: 12, testId: 'jee-mains-SUNDAY-2026-Dec-13', pos: 12, oldId: '6a98e46c910bb37b0e558007', subject: 'Physics' },
  { no: 13, testId: 'jee-mains-SUNDAY-2027-Jan-17', pos: 68, oldId: '6aa234f4b013bbea9b1e67cf', subject: 'Mathematics' },
  { no: 14, testId: 'jee-mains-SUNDAY-2027-Jan-24', pos: 19, oldId: '6a98e46c910bb37b0e558007', subject: 'Physics' },
  { no: 15, testId: 'jee-mains-SUNDAY-2027-Jan-31', pos: 58, oldId: '6a98ffd73f04f6b32d499c39', subject: 'Mathematics' },
  { no: 16, testId: 'jee-mains-SUNDAY-2027-Jan-31', pos: 71, oldId: '6a9e27b8d22f5162baf187e3', subject: 'Mathematics' },
  { no: 17, testId: 'jee-mains-SUNDAY-2027-Feb-7', pos: 15, oldId: '6a98e46c910bb37b0e558007', subject: 'Physics' },
  { no: 18, testId: 'jee-mains-SUNDAY-2027-Feb-21', pos: 15, oldId: '6a98e46c910bb37b0e558007', subject: 'Physics' },
  { no: 19, testId: 'jee-mains-SUNDAY-2027-Apr-11', pos: 71, oldId: '6a98ffd03f04f6b32d499788', subject: 'Mathematics' },
  { no: 20, testId: 'jee-mains-SUNDAY-2027-May-16', pos: 43, oldId: '6a98faa9b89acd4c6047d2d2', subject: 'Chemistry' },
  { no: 21, testId: 'jee-mains-SUNDAY-2027-May-23', pos: 42, oldId: '6a98ffb83f04f6b32d498502', subject: 'Chemistry' }
];

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const tpColl = db.collection('testPapers');
  const qBak = db.collection('backup_pre_jee_mains_21_question_replacement_20261202_questions');
  const tpBak = db.collection('backup_pre_jee_mains_21_question_replacement_20261202_testPapers');

  const uniqueOldIds = [...new Set(TARGET_SLOTS.map((s) => s.oldId))];
  const oldVariants = uniqueOldIds.flatMap((id) => [new ObjectId(id), id]);

  // 1. Fetch and back up all 18 unique questionBank docs
  const oldDocs = await qb.find({ _id: { $in: uniqueOldIds.map((id) => new ObjectId(id)) } }).toArray();
  const qMap = new Map(oldDocs.map((d) => [String(d._id), d]));
  let qBackedUp = 0;
  for (const d of oldDocs) {
    if (!(await qBak.findOne({ origObjectId: d._id }))) {
      const { _id, ...rest } = d;
      await qBak.insertOne({ ...rest, origObjectId: _id, backedUpAt: new Date() });
      qBackedUp++;
    }
  }

  // 2. Verify all 21 slots in testPapers and back up affected testPapers
  const uniqueTestIds = [...new Set(TARGET_SLOTS.map((s) => s.testId))];
  const papers = await tpColl.find({ testId: { $in: uniqueTestIds } }).toArray();
  const pMap = new Map(papers.map((p) => [p.testId, p]));
  let tpBackedUp = 0;
  for (const p of papers) {
    if (!(await tpBak.findOne({ testId: p.testId }))) {
      const { _id, ...rest } = p;
      await tpBak.insertOne({ ...rest, origObjectId: _id, backedUpAt: new Date() });
      tpBackedUp++;
    }
  }

  const slotDetails = [];
  let mismatchCount = 0;
  for (const s of TARGET_SLOTS) {
    const p = pMap.get(s.testId);
    const actualId = p ? String(p.questions?.[s.pos - 1]) : null;
    const matched = actualId === s.oldId;
    if (!matched) mismatchCount++;
    const q = qMap.get(s.oldId);
    slotDetails.push({
      ...s,
      actualIdInSlot: actualId,
      slotMatchesList: matched,
      chapter: q?.chapter,
      subtopic: q?.subtopic,
      difficulty: q?.difficulty,
      type: q?.type,
      questionType: q?.questionType,
      marks: q?.marks,
      negativeMarks: q?.negativeMarks,
      examType: q?.examType,
      exam: q?.exam
    });
  }

  // 3. Search ALL testPapers and ALL student history collections for references to the 18 old IDs
  const allPapersReferencingOld = await tpColl.find({
    $or: [{ questions: { $in: oldVariants } }, { questionIds: { $in: oldVariants } }]
  }).project({ testId: 1, title: 1, exam: 1 }).toArray();

  const externalPapers = allPapersReferencingOld.filter((p) => !uniqueTestIds.includes(p.testId));

  const histRefs = {};
  for (const col of ['testResults', 'testSessions', 'pollCompletions', 'pollSubmissions', 'questionReports', 'testViolations']) {
    const c = db.collection(col);
    histRefs[col] = await c.countDocuments({
      $or: [
        { questionId: { $in: oldVariants } },
        { questions: { $in: oldVariants } },
        { 'answers.questionId': { $in: oldVariants } },
        { testId: { $in: uniqueTestIds } }
      ]
    });
  }

  console.log({
    uniqueOldDocsFound: oldDocs.length,
    qBackedUp,
    tpBackedUp,
    slotMismatches: mismatchCount,
    externalPapersCount: externalPapers.length,
    externalPapers: externalPapers.slice(0, 10),
    histRefs
  });
  console.log('Slot metadata summary:');
  slotDetails.forEach((s) => console.log(`#${s.no} ${s.testId} pos=${s.pos} | match=${s.slotMatchesList} | ${s.subject} | ${s.chapter} | ${s.subtopic} | diff=${s.difficulty} | type=${s.type || s.questionType}`));

  fs.writeFileSync(`${SCRATCH_DIR}/jee_mains_21_inspection.json`, JSON.stringify({
    uniqueOldDocsFound: oldDocs.length,
    qBackedUp,
    tpBackedUp,
    slotMismatches: mismatchCount,
    externalPapers,
    histRefs,
    slotDetails
  }, null, 2));

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
