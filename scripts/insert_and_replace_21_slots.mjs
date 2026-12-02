import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const newQs = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/jee_mains_21_verified_new.json`, 'utf8'));

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const tpColl = db.collection('testPapers');

  const mapping = [];

  for (const item of newQs) {
    const { slotNo, testId, pos, oldId, ...docFields } = item;

    // 1. Idempotent insert by commercialId
    let existing = await qb.findOne({ commercialId: docFields.commercialId });
    let newObjId;
    if (existing) {
      newObjId = existing._id;
    } else {
      const now = new Date();
      const res = await qb.insertOne({ ...docFields, createdAt: now, updatedAt: now });
      newObjId = res.insertedId;
    }

    // 2. Replace exact slot in testPaper
    const tp = await tpColl.findOne({ testId });
    if (!tp) throw new Error(`Missing testPaper ${testId}`);
    const idx = pos - 1;
    const currentIdInSlot = String(tp.questions[idx]);
    if (currentIdInSlot !== oldId && currentIdInSlot !== String(newObjId)) {
      throw new Error(`Slot mismatch on ${testId} pos=${pos}: expected ${oldId}, found ${currentIdInSlot}`);
    }

    if (currentIdInSlot === oldId) {
      const newQuestions = [...tp.questions];
      newQuestions[idx] = tp.questions[idx] instanceof ObjectId ? newObjId : String(newObjId);
      const $set = { questions: newQuestions, updatedAt: new Date() };
      if (Array.isArray(tp.questionIds)) $set.questionIds = newQuestions.map(String);
      await tpColl.updateOne({ _id: tp._id }, { $set });
    }

    mapping.push({
      slotNo,
      testId,
      position: pos,
      oldId,
      newId: String(newObjId),
      commercialId: docFields.commercialId,
      subject: docFields.subject,
      chapter: docFields.chapter,
      subtopic: docFields.subtopic,
      difficulty: docFields.difficulty,
      type: docFields.type,
      correctAnswer: docFields.correctAnswer
    });
    console.log(`#${slotNo} ${testId} pos=${pos}: ${oldId} -> ${newObjId}`);
  }

  fs.writeFileSync(`${SCRATCH_DIR}/jee_mains_21_replacement_mapping.json`, JSON.stringify(mapping, null, 2));
  console.log(`Successfully inserted/mapped ${mapping.length} new questions and replaced 21 test slots.`);
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
