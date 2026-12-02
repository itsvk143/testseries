import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const warns = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/jee_mains_stage3_23_warnings.json`, 'utf8'));

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const bak = db.collection('backup_pre_jee_mains_warning_targeted_repair_20261202_questions');

  const uniqueIds = [...new Set(warns.classified.map((c) => c.questionId))];
  const docs = await qb.find({ _id: { $in: uniqueIds.map((id) => new ObjectId(id)) } }).toArray();
  const docMap = new Map(docs.map((d) => [String(d._id), d]));

  // Backup all unique docs
  let backedUp = 0;
  for (const d of docs) {
    if (!(await bak.findOne({ origObjectId: d._id }))) {
      const { _id, ...rest } = d;
      await bak.insertOne({ ...rest, origObjectId: _id, backedUpAt: new Date() });
      backedUp++;
    }
  }
  console.log(`Unique warning docs: ${docs.length}, newly backed up: ${backedUp}`);

  // Print the 3 LaTeX defect docs in full
  const latexIds = ['6a98e961910bb37b0e5587db', '6a98e961910bb37b0e5587e0', '6a98e961910bb37b0e5587df'];
  console.log('\n=== 3 GENUINE LATEX DEFECT DOCS ===');
  for (const id of latexIds) {
    const d = docMap.get(id);
    console.log(JSON.stringify({ _id: id, question: d.question || d.questionText, options: d.options, correctAnswer: d.correctAnswer, explanation: d.explanation }, null, 2));
  }

  // Print May 23 doc in full
  console.log('\n=== MAY 23 DOC (6a98ffb83f04f6b32d498502) ===');
  const m23 = docMap.get('6a98ffb83f04f6b32d498502');
  console.log(JSON.stringify({ _id: '6a98ffb83f04f6b32d498502', subject: m23.subject, chapter: m23.chapter, question: m23.question || m23.questionText, options: m23.options, correctAnswer: m23.correctAnswer, explanation: m23.explanation }, null, 2));

  // Save full JSON snapshot
  fs.writeFileSync(`${SCRATCH_DIR}/jee_mains_warning_targeted_snapshot.json`, JSON.stringify({
    timestamp: new Date().toISOString(),
    uniqueDocCount: docs.length,
    docs: docs.map((d) => ({ ...d, _id: String(d._id) })),
    warnings: warns.classified
  }, null, 2));

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
