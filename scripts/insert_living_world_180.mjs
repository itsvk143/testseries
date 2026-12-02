import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient } from 'mongodb';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const manifest = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/living_world_180_verified_manifest.json`, 'utf8'));

async function main() {
  if (manifest.totalVerified !== 180 || manifest.totalRejected !== 0) {
    throw new Error(`Manifest not clean: verified=${manifest.totalVerified}, rejected=${manifest.totalRejected}`);
  }

  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');

  // 1. Snapshot existing Botany chapter counts to backup collection
  const preCounts = await qb.aggregate([
    { $match: { subject: 'Botany' } },
    { $group: { _id: '$chapter', count: { $sum: 1 } } },
    { $sort: { _id: 1 } }
  ]).toArray();

  await db.collection('backup_pre_tlw_insert_20261202_metadata').updateOne(
    { key: 'pre_insert_botany_counts' },
    { $set: { key: 'pre_insert_botany_counts', timestamp: new Date(), preCounts } },
    { upsert: true }
  );

  // 2. Idempotent insertion by commercialId
  let insertedCount = 0;
  let skippedExisting = 0;
  const insertedIds = [];

  for (const q of manifest.questions) {
    const existing = await qb.findOne({ commercialId: q.commercialId });
    if (existing) {
      skippedExisting++;
      insertedIds.push({ commercialId: q.commercialId, _id: String(existing._id), difficulty: existing.difficulty, type: existing.type, subtopic: existing.subtopic });
    } else {
      const now = new Date();
      const res = await qb.insertOne({ ...q, createdAt: now, updatedAt: now });
      insertedCount++;
      insertedIds.push({ commercialId: q.commercialId, _id: String(res.insertedId), difficulty: q.difficulty, type: q.type, subtopic: q.subtopic });
    }
  }

  // 3. Independent post-insertion verification
  const dbDocs = await qb.find({ subject: 'Botany', chapter: 'The Living World', isActive: true }).toArray();
  const diffVerify = {};
  const typeVerify = {};
  for (const d of dbDocs) {
    diffVerify[d.difficulty] = (diffVerify[d.difficulty] || 0) + 1;
    typeVerify[d.type] = (typeVerify[d.type] || 0) + 1;
  }

  console.log({ insertedCount, skippedExisting, totalInDbNow: dbDocs.length, diffVerify, typeVerify });
  fs.writeFileSync(`${SCRATCH_DIR}/living_world_inserted_ids.json`, JSON.stringify({ insertedCount, skippedExisting, totalInDbNow: dbDocs.length, diffVerify, typeVerify, items: insertedIds }, null, 2));

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
