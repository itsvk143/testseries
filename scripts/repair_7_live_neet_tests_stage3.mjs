import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const inserted = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/living_world_inserted_ids.json`, 'utf8'));

const PART_TESTS = [
  'neet-SUNDAY-2027-Jun-6',
  'neet-SUNDAY-2027-Jun-20',
  'neet-SUNDAY-2027-Jul-4'
];

const FULL_TESTS = [
  'neet-SUNDAY-2028-Apr-9',
  'neet-SUNDAY-2028-Apr-23',
  'neet-SUNDAY-2028-May-7',
  'neet-SUNDAY-2028-May-21'
];

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const tpColl = db.collection('testPapers');
  const qbColl = db.collection('questionBank');
  const bakColl = db.collection('backup_pre_live_neet_52_stage3_repair_20261202_testPapers');

  const all7 = [...PART_TESTS, ...FULL_TESTS];

  // Phase 7 safeguard: ensure 0 student attempts/sessions exist on all 7 tests
  const attempts = await db.collection('testResults').countDocuments({ testId: { $in: all7 } });
  const sessions = await db.collection('testSessions').countDocuments({ testId: { $in: all7 } });
  if (attempts > 0 || sessions > 0) {
    throw new Error(`Aborting: found student attempts=${attempts}, sessions=${sessions} on affected tests!`);
  }

  // Partition the 180 unique TLW questions into balanced pools (45 Easy, 90 Moderate, 45 Difficult)
  const easy = inserted.items.filter((i) => i.difficulty === 'Easy');
  const mod = inserted.items.filter((i) => i.difficulty === 'Moderate');
  const diff = inserted.items.filter((i) => i.difficulty === 'Difficult');

  // Helper to deal balanced unique questions
  let eIdx = 0, mIdx = 0, dIdx = 0;
  function takeBalanced(eCount, mCount, dCount) {
    const out = [
      ...easy.slice(eIdx, eIdx + eCount),
      ...mod.slice(mIdx, mIdx + mCount),
      ...diff.slice(dIdx, dIdx + dCount)
    ];
    eIdx += eCount;
    mIdx += mCount;
    dIdx += dCount;
    return out;
  }

  // 3 Part tests x 45 = 135 (11 Easy + 23 Mod + 11 Diff = 45 each -> uses 33 Easy, 69 Mod, 33 Diff)
  // 4 Full tests x 5 = 20 (1 Easy + 3 Mod + 1 Diff = 5 each -> uses 4 Easy, 12 Mod, 4 Diff; total 37/81/37 <= 45/90/45)
  const repairLogs = [];

  for (const tid of PART_TESTS) {
    const tp = await tpColl.findOne({ testId: tid });
    if (!tp) throw new Error(`Missing testPaper ${tid}`);
    if (!(await bakColl.findOne({ testId: tid }))) {
      const { _id, ...rest } = tp;
      await bakColl.insertOne({ ...rest, origObjectId: _id, backedUpAt: new Date() });
    }

    const qIds = tp.questions.map((id) => new ObjectId(String(id)));
    const qDocs = await qbColl.find({ _id: { $in: qIds } }).project({ subject: 1, chapter: 1 }).toArray();
    const qMap = new Map(qDocs.map((d) => [String(d._id), d]));

    const pool = takeBalanced(11, 23, 11);
    let pIdx = 0;
    const newQuestions = [...tp.questions];
    const slotsModified = [];

    for (let i = 0; i < newQuestions.length; i++) {
      const q = qMap.get(String(newQuestions[i]));
      if (q?.subject === 'Botany' && q?.chapter !== 'The Living World') {
        const rep = pool[pIdx++];
        const origId = String(newQuestions[i]);
        newQuestions[i] = newQuestions[i] instanceof ObjectId ? new ObjectId(rep._id) : rep._id;
        slotsModified.push({
          position: i + 1,
          originalQuestionId: origId,
          originalChapter: q.chapter,
          replacementQuestionId: rep._id,
          replacementChapter: 'The Living World',
          difficulty: rep.difficulty
        });
      }
    }

    if (slotsModified.length !== 45) {
      throw new Error(`Expected 45 Botany replacements for ${tid}, got ${slotsModified.length}`);
    }

    const updateObj = { questions: newQuestions, updatedAt: new Date() };
    if (Array.isArray(tp.questionIds)) updateObj.questionIds = newQuestions.map(String);
    await tpColl.updateOne({ _id: tp._id }, { $set: updateObj });

    repairLogs.push({ testId: tid, testType: 'Part Test', slotsModifiedCount: slotsModified.length, slotsModified });
    console.log(`Repaired Part Test ${tid}: ${slotsModified.length} Botany slots -> The Living World`);
  }

  for (const tid of FULL_TESTS) {
    const tp = await tpColl.findOne({ testId: tid });
    if (!tp) throw new Error(`Missing testPaper ${tid}`);
    if (!(await bakColl.findOne({ testId: tid }))) {
      const { _id, ...rest } = tp;
      await bakColl.insertOne({ ...rest, origObjectId: _id, backedUpAt: new Date() });
    }

    const qIds = tp.questions.map((id) => new ObjectId(String(id)));
    const qDocs = await qbColl.find({ _id: { $in: qIds } }).project({ subject: 1, chapter: 1 }).toArray();
    const qMap = new Map(qDocs.map((d) => [String(d._id), d]));

    const pool = takeBalanced(1, 3, 1);
    let pIdx = 0;
    const newQuestions = [...tp.questions];
    const slotsModified = [];

    for (let i = 0; i < newQuestions.length && pIdx < 5; i++) {
      const q = qMap.get(String(newQuestions[i]));
      if (q?.subject === 'Botany' && q?.chapter === 'Biological Classification') {
        const rep = pool[pIdx++];
        const origId = String(newQuestions[i]);
        newQuestions[i] = newQuestions[i] instanceof ObjectId ? new ObjectId(rep._id) : rep._id;
        slotsModified.push({
          position: i + 1,
          originalQuestionId: origId,
          originalChapter: q.chapter,
          replacementQuestionId: rep._id,
          replacementChapter: 'The Living World',
          difficulty: rep.difficulty
        });
      }
    }

    if (slotsModified.length !== 5) {
      throw new Error(`Expected 5 Biological Classification replacements for ${tid}, got ${slotsModified.length}`);
    }

    const updateObj = { questions: newQuestions, updatedAt: new Date() };
    if (Array.isArray(tp.questionIds)) updateObj.questionIds = newQuestions.map(String);
    await tpColl.updateOne({ _id: tp._id }, { $set: updateObj });

    repairLogs.push({ testId: tid, testType: 'Full Syllabus Test', slotsModifiedCount: slotsModified.length, slotsModified });
    console.log(`Repaired Full Syllabus Test ${tid}: ${slotsModified.length} Biological Classification slots -> The Living World`);
  }

  fs.writeFileSync(`${SCRATCH_DIR}/stage3_7tests_repair_log.json`, JSON.stringify({
    totalTestsRepaired: repairLogs.length,
    totalSlotsModified: repairLogs.reduce((s, r) => s + r.slotsModifiedCount, 0),
    repairLogs
  }, null, 2));

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
