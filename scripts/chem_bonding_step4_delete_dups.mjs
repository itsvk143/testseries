import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const findings = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/chem_bonding_audit_findings.json`, 'utf8'));

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const tpColl = db.collection('testPapers');
  const dupBak = db.collection('backup_pre_chem_bonding_dup_delete_20261202_questions');
  const tpBak = db.collection('backup_pre_chem_bonding_dup_delete_20261202_testPapers');

  const deletionLog = [];

  for (let i = 0; i < findings.dupGroups.length; i++) {
    const grp = findings.dupGroups[i];
    const retainedId = grp.retainedId;

    for (const delId of grp.deleteIds) {
      const delObjId = new ObjectId(delId);
      const retObjId = new ObjectId(retainedId);
      const variants = [delObjId, delId];

      // 1. Backup duplicate doc
      const doc = await qb.findOne({ _id: delObjId });
      if (doc && !(await dupBak.findOne({ origObjectId: delObjId }))) {
        const { _id, ...rest } = doc;
        await dupBak.insertOne({ ...rest, origObjectId: _id, retainedCounterpartId: retainedId, backedUpAt: new Date() });
      }

      // 2. Migrate any testPapers referencing delId -> retainedId
      const papers = await tpColl.find({
        $or: [{ questions: { $in: variants } }, { questionIds: { $in: variants } }]
      }).toArray();

      const migratedPapers = [];
      for (const p of papers) {
        if (!(await tpBak.findOne({ testId: p.testId }))) {
          const { _id, ...rest } = p;
          await tpBak.insertOne({ ...rest, origObjectId: _id, backedUpAt: new Date() });
        }
        const newQs = (p.questions || []).map((q) => (String(q) === delId ? (q instanceof ObjectId ? retObjId : retainedId) : q));
        const $set = { questions: newQs, updatedAt: new Date() };
        if (Array.isArray(p.questionIds)) {
          $set.questionIds = p.questionIds.map((q) => (String(q) === delId ? retainedId : q));
        }
        await tpColl.updateOne({ _id: p._id }, { $set });
        migratedPapers.push(p.testId);
      }

      // 3. Verify 0 remaining testPapers & 0 history refs
      const remTp = await tpColl.countDocuments({
        $or: [{ questions: { $in: variants } }, { questionIds: { $in: variants } }]
      });
      let histRefs = 0;
      for (const col of ['testResults', 'testSessions', 'pollCompletions', 'pollSubmissions', 'questionReports', 'testViolations']) {
        histRefs += await db.collection(col).countDocuments({
          $or: [{ questionId: { $in: variants } }, { questions: { $in: variants } }, { 'answers.questionId': { $in: variants } }]
        });
      }

      if (remTp > 0 || histRefs > 0) {
        deletionLog.push({
          group: i + 1,
          retainedId,
          deletedId: delId,
          migratedPapers,
          status: 'RETAINED_CONFLICT',
          reason: `remTp=${remTp}, histRefs=${histRefs}`
        });
      } else {
        const res = await qb.deleteOne({ _id: delObjId });
        deletionLog.push({
          group: i + 1,
          retainedId,
          deletedId: delId,
          migratedPapers,
          deletedCount: res.deletedCount,
          status: 'PERMANENTLY_DELETED'
        });
      }
    }
  }

  console.log('Duplicate deletion log:', JSON.stringify(deletionLog, null, 2));
  fs.writeFileSync(`${SCRATCH_DIR}/chem_bonding_dup_deletion_log.json`, JSON.stringify(deletionLog, null, 2));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
