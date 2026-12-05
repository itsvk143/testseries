import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';
import { REPLACEMENTS_BY_SUBTOPIC } from './mechanism_replacements_bank.mjs';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const slots = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/mechanism_slots.json`, 'utf8'));
const findings = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/mechanism_audit_findings.json`, 'utf8'));

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const tp = db.collection('testPapers');
  const tpBak = db.collection('backup_pre_organic_reaction_mechanism_audit_repair_20261202_test_mappings');
  const qBak = db.collection('backup_pre_organic_reaction_mechanism_dup_delete_20261202_questions');

  const cursors = {};
  const insertedMappings = [];

  for (const slot of slots) {
    const pool = REPLACEMENTS_BY_SUBTOPIC[slot.subtopic];
    if (!pool) throw new Error(`No replacement pool for subtopic: ${slot.subtopic}`);
    const idxInPool = cursors[slot.subtopic] || 0;
    if (idxInPool >= pool.length) throw new Error(`Exhausted replacement pool for ${slot.subtopic} at ${idxInPool}`);
    cursors[slot.subtopic] = idxInPool + 1;

    const doc = { ...pool[idxInPool], difficulty: slot.difficulty };
    const ws = validateQuestionWarnings(doc, { testId: slot.testId, position: slot.position });
    if (ws.length > 0) {
      throw new Error(`New question for ${slot.testId} pos ${slot.position} has warnings: ${JSON.stringify(ws)}`);
    }

    const now = new Date();
    const res = await qb.insertOne({ ...doc, createdAt: now, updatedAt: now });
    const newId = res.insertedId;

    const paper = await tp.findOne({ testId: slot.testId });
    if (!paper) throw new Error(`testPaper ${slot.testId} not found`);

    if (!(await tpBak.findOne({ origObjectId: paper._id }))) {
      const { _id, ...rest } = paper;
      await tpBak.insertOne({ ...rest, origObjectId: _id, backedUpAt: now });
    }

    const idx = slot.position - 1;
    const questionsArr = [...(paper.questions || [])];
    if (String(questionsArr[idx]) !== slot.oldId) {
      throw new Error(`Mismatch at ${slot.testId} pos ${slot.position}: expected ${slot.oldId}, found ${questionsArr[idx]}`);
    }
    questionsArr[idx] = newId;

    const updateSet = { questions: questionsArr, updatedAt: now };
    if (Array.isArray(paper.questionIds) && String(paper.questionIds[idx]) === slot.oldId) {
      const qIdsArr = [...paper.questionIds];
      qIdsArr[idx] = newId;
      updateSet.questionIds = qIdsArr;
    }

    await tp.updateOne({ _id: paper._id }, { $set: updateSet });
    insertedMappings.push({ ...slot, newId: String(newId) });
  }

  const dupIdsToDelete = [];
  for (const g of findings.dupGroups) {
    for (const item of g.deleteItems) dupIdsToDelete.push(item.deleteId);
  }

  const dupVariants = dupIdsToDelete.flatMap((id) => [new ObjectId(id), id]);
  const remTp = await tp.countDocuments({
    $or: [{ questions: { $in: dupVariants } }, { questionIds: { $in: dupVariants } }]
  });
  if (remTp > 0) {
    throw new Error(`Still found ${remTp} testPapers referencing duplicate IDs!`);
  }

  let deletedCount = 0;
  for (const id of dupIdsToDelete) {
    const oid = new ObjectId(id);
    const doc = await qb.findOne({ _id: oid });
    if (doc) {
      if (!(await qBak.findOne({ origObjectId: oid }))) {
        const { _id, ...rest } = doc;
        await qBak.insertOne({ ...rest, origObjectId: _id, backedUpAt: new Date() });
      }
      const del = await qb.deleteOne({ _id: oid });
      deletedCount += del.deletedCount;
    }
  }

  fs.writeFileSync(`${SCRATCH_DIR}/mechanism_inserted_mappings.json`, JSON.stringify(insertedMappings, null, 2));

  console.log({
    newQuestionsInsertedAndMapped: insertedMappings.length,
    remainingTpRefsToDeletedIds: remTp,
    duplicatesDeleted: deletedCount
  });

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
