import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const tpColl = db.collection('testPapers');
  const qBak = db.collection('backup_pre_jee_mains_21_question_replacement_20261202_questions');
  const tpBak = db.collection('backup_pre_jee_mains_21_question_replacement_20261202_testPapers');

  // Restore original 18 questionBank documents if deleted
  const qDocs = await qBak.find({}).toArray();
  let qRestored = 0;
  for (const d of qDocs) {
    const { _id, origObjectId, backedUpAt, ...rest } = d;
    await qb.updateOne({ _id: origObjectId }, { $setOnInsert: { _id: origObjectId, ...rest } }, { upsert: true });
    qRestored++;
  }

  // Restore original 16 testPapers
  const tpDocs = await tpBak.find({}).toArray();
  let tpRestored = 0;
  for (const p of tpDocs) {
    const { _id, origObjectId, backedUpAt, ...rest } = p;
    await tpColl.replaceOne({ _id: origObjectId }, { _id: origObjectId, ...rest }, { upsert: true });
    tpRestored++;
  }

  // Optionally remove newly inserted replacement docs if manifest exists
  const mapPath = `${SCRATCH_DIR}/jee_mains_21_replacement_mapping.json`;
  let newRemoved = 0;
  if (fs.existsSync(mapPath)) {
    const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
    const newIds = map.map((m) => new ObjectId(m.newId));
    const del = await qb.deleteMany({ _id: { $in: newIds } });
    newRemoved = del.deletedCount;
  }

  console.log({ qRestored, tpRestored, newRemoved });
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
