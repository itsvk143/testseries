import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();

  const tpColl = db.collection('testPapers');
  const qbColl = db.collection('questionBank');
  const tpBak = db.collection('backup_before_regression_repair_20261202_testPapers');
  const qBak = db.collection('backup_before_regression_repair_20261202_questions');

  const repairs = [];

  // 1. Repair jee-mains-SUBTOPIC-Chemistry-isomerism (stale questionIds)
  const iso = await tpColl.findOne({ testId: 'jee-mains-SUBTOPIC-Chemistry-isomerism' });
  if (iso) {
    if (!(await tpBak.findOne({ testId: iso.testId }))) {
      const { _id, ...rest } = iso;
      await tpBak.insertOne({ ...rest, origObjectId: _id, backedUpAt: new Date() });
    }
    const syncedIds = (iso.questions || []).map(String);
    await tpColl.updateOne(
      { _id: iso._id },
      { $set: { questionIds: syncedIds, updatedAt: new Date() } }
    );
    repairs.push({
      testId: iso.testId,
      position: 10,
      originalQuestionId: '6a990573810b910a10a391c9',
      currentQuestionId: '6a72f981b0179203eda839b3',
      issue: 'Stale deleted duplicate ID remained in questionIds array',
      fix: 'Synced questionIds array with updated questions array'
    });
  }

  // 2. Repair jee-mains-SUBTOPIC-Chemistry-lanthanides (duplicate Q18/Q20 + stale questionIds)
  const lan = await tpColl.findOne({ testId: 'jee-mains-SUBTOPIC-Chemistry-lanthanides' });
  if (lan) {
    if (!(await tpBak.findOne({ testId: lan.testId }))) {
      const { _id, ...rest } = lan;
      await tpBak.insertOne({ ...rest, origObjectId: _id, backedUpAt: new Date() });
    }
    const newQuestions = [...(lan.questions || [])];
    const replacementId = new ObjectId('6a72f974b0179203eda838f9');
    const oldPos20 = String(newQuestions[19]);
    newQuestions[19] = newQuestions[19] instanceof ObjectId ? replacementId : String(replacementId);
    const syncedIds = newQuestions.map(String);
    await tpColl.updateOne(
      { _id: lan._id },
      { $set: { questions: newQuestions, questionIds: syncedIds, updatedAt: new Date() } }
    );
    repairs.push({
      testId: lan.testId,
      position: 20,
      originalQuestionId: '6a99060f21cf6e6ed8386f78',
      currentQuestionId: String(replacementId),
      previousDuplicateAtPos20: oldPos20,
      issue: 'Migrated counterpart 6a99060f21cf6e6ed8386f48 was already present at Q18 (duplicate in paper) and questionIds had stale deleted ID',
      fix: 'Replaced Q20 with unique active Lanthanides question 6a72f974b0179203eda838f9 and synced questionIds'
    });
  }

  // 3. Repair 6a72f981b0179203eda839b3 options (remove [Co(en)3]3+ chiral distractor, specify cis-/trans-)
  const qId = new ObjectId('6a72f981b0179203eda839b3');
  const qDoc = await qbColl.findOne({ _id: qId });
  if (qDoc) {
    if (!(await qBak.findOne({ origObjectId: qId }))) {
      const { _id, ...rest } = qDoc;
      await qBak.insertOne({ ...rest, origObjectId: _id, backedUpAt: new Date() });
    }
    const newOpts = [
      '$cis\\text{-}[\\text{Co(en)}_2\\text{Cl}_2]^+$',
      '$[\\text{Co(NH}_3)_4\\text{Cl}_2]^+$',
      '$trans\\text{-}[\\text{Co(en)}_2\\text{Cl}_2]^+$',
      '$[\\text{Co(en)(NH}_3)_4]^{3+}$'
    ];
    await qbColl.updateOne(
      { _id: qId },
      { $set: { options: newOpts, correctAnswer: 0, updatedAt: new Date() } }
    );
    repairs.push({
      questionId: String(qId),
      affectedTests: ['jee-mains-SUBTOPIC-Chemistry-isomerism (Q10)', 'neet-MOCK-8 (Q52)'],
      issue: 'Option A lacked cis- prefix and Option C ([Co(en)3]3+) was also optically active',
      fix: 'Updated options to cis-[Co(en)2Cl2]+, [Co(NH3)4Cl2]+, trans-[Co(en)2Cl2]+, [Co(en)(NH3)4]3+ so Option A (index 0) is unambiguously the sole optically active complex'
    });
  }

  fs.writeFileSync(`${SCRATCH_DIR}/regression_repairs.json`, JSON.stringify(repairs, null, 2));
  console.log('Applied repairs:', repairs.length);
  console.log(JSON.stringify(repairs, null, 2));

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
