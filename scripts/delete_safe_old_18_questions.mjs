import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const mapping = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/jee_mains_21_replacement_mapping.json`, 'utf8'));

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const tpColl = db.collection('testPapers');
  const qBak = db.collection('backup_pre_jee_mains_21_question_replacement_20261202_questions');

  // 1. Verify preconditions: all 21 new docs exist and all 21 slots point to newId
  for (const m of mapping) {
    const newDoc = await qb.findOne({ _id: new ObjectId(m.newId), isActive: true });
    if (!newDoc) throw new Error(`Precondition failed: new doc ${m.newId} missing or inactive`);
    const tp = await tpColl.findOne({ testId: m.testId });
    if (String(tp?.questions?.[m.position - 1]) !== m.newId) {
      throw new Error(`Precondition failed: ${m.testId} pos=${m.position} does not point to ${m.newId}`);
    }
  }

  const uniqueOldIds = [...new Set(mapping.map((m) => m.oldId))];
  const bakCount = await qBak.countDocuments({ origObjectId: { $in: uniqueOldIds.map((id) => new ObjectId(id)) } });
  if (bakCount !== 18) throw new Error(`Precondition failed: expected 18 backed up docs, found ${bakCount}`);

  // 2. Check each of the 18 old IDs for remaining references across ALL testPapers & history collections
  const deletionLog = [];
  let deletedCount = 0;
  let retainedCount = 0;

  for (const oldId of uniqueOldIds) {
    const objId = new ObjectId(oldId);
    const variants = [objId, oldId];
    const tpRefs = await tpColl.find({
      $or: [{ questions: { $in: variants } }, { questionIds: { $in: variants } }]
    }).project({ testId: 1 }).toArray();

    let histRefs = 0;
    for (const col of ['testResults', 'testSessions', 'pollCompletions', 'pollSubmissions', 'questionReports', 'testViolations']) {
      histRefs += await db.collection(col).countDocuments({
        $or: [{ questionId: { $in: variants } }, { questions: { $in: variants } }, { 'answers.questionId': { $in: variants } }]
      });
    }

    if (tpRefs.length === 0 && histRefs === 0) {
      const res = await qb.deleteOne({ _id: objId });
      deletedCount += res.deletedCount;
      deletionLog.push({
        oldId,
        status: res.deletedCount === 1 ? 'DELETED' : 'ALREADY_DELETED',
        remainingTestPaperRefs: 0,
        historicalRefs: 0,
        deletedAt: new Date().toISOString()
      });
    } else {
      retainedCount++;
      deletionLog.push({
        oldId,
        status: 'RETAINED_SAFEGUARD',
        remainingTestPaperRefs: tpRefs.length,
        sampleExternalTestIds: tpRefs.slice(0, 5).map((p) => p.testId),
        historicalRefs: histRefs,
        reason: `Still referenced by ${tpRefs.length} external testPapers (and ${histRefs} historical records); retained per Phase 10.C safeguard.`
      });
    }
  }

  console.log({ totalUniqueOldIds: uniqueOldIds.length, deletedCount, retainedCount });
  fs.writeFileSync(`${SCRATCH_DIR}/jee_mains_18_deletion_log.json`, JSON.stringify({ totalUniqueOldIds: uniqueOldIds.length, deletedCount, retainedCount, deletionLog }, null, 2));

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
