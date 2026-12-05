import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient } from 'mongodb';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const bak = db.collection('backup_pre_chemical_thermodynamics_audit_20261202_questions');

  const allChemChapters = await qb.distinct('chapter', { subject: 'Chemistry' });
  const thermoChapters = allChemChapters.filter((c) => /thermo/i.test(String(c || '')));

  const docs = await qb.find({
    subject: 'Chemistry',
    chapter: { $regex: /thermodynamics|thermochemistry/i }
  }).toArray();

  const chapters = {};
  const activeCounts = { true: 0, false: 0, undefined: 0 };
  const diffCounts = {};
  const typeCounts = {};

  for (const d of docs) {
    chapters[d.chapter] = (chapters[d.chapter] || 0) + 1;
    activeCounts[String(d.isActive)] = (activeCounts[String(d.isActive)] || 0) + 1;
    diffCounts[d.difficulty || 'undefined'] = (diffCounts[d.difficulty || 'undefined'] || 0) + 1;
    typeCounts[d.type || d.questionType || 'undefined'] = (typeCounts[d.type || d.questionType || 'undefined'] || 0) + 1;
  }

  let backedUp = 0;
  for (const d of docs) {
    if (!(await bak.findOne({ origObjectId: d._id }))) {
      const { _id, ...rest } = d;
      await bak.insertOne({ ...rest, origObjectId: _id, backedUpAt: new Date() });
      backedUp++;
    }
  }

  const allVariants = docs.flatMap((d) => [d._id, String(d._id)]);
  const tpCount = await db.collection('testPapers').countDocuments({
    $or: [{ questions: { $in: allVariants } }, { questionIds: { $in: allVariants } }]
  });

  const histCounts = {};
  for (const col of ['testResults', 'testSessions', 'pollCompletions', 'pollSubmissions', 'questionReports', 'testViolations']) {
    histCounts[col] = await db.collection(col).countDocuments({
      $or: [{ questionId: { $in: allVariants } }, { questions: { $in: allVariants } }, { 'answers.questionId': { $in: allVariants } }]
    });
  }

  console.log({
    thermoChapters,
    totalFetched: docs.length,
    chapters,
    activeCounts,
    diffCounts,
    typeCounts,
    backedUp,
    totalInBackup: await bak.countDocuments(),
    tpCount,
    histCounts
  });
  fs.writeFileSync(`${SCRATCH_DIR}/thermodynamics_raw_docs.json`, JSON.stringify(docs.map((d) => ({ ...d, _id: String(d._id) })), null, 2));

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
