import dotenv from 'dotenv';
import { MongoClient } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');

  const docs = await qb.find({
    subject: 'Chemistry',
    chapter: { $regex: /halogen|haloalkane|haloarene/i }
  }).toArray();

  let diffNorm = 0;
  let activeSet = 0;
  let tagsSet = 0;
  let subtopicSynced = 0;
  let docsModified = 0;

  for (const d of docs) {
    const updates = {};
    if (d.difficulty === 'Medium') {
      updates.difficulty = 'Moderate';
      diffNorm++;
    }
    if (d.isActive !== true) {
      updates.isActive = true;
      activeSet++;
    }
    if (!Array.isArray(d.examTags) || d.examTags.length === 0) {
      updates.examTags = ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'];
      tagsSet++;
    }
    if ((!d.subtopic || !String(d.subtopic).trim()) && d.subTopic) {
      updates.subtopic = d.subTopic;
      subtopicSynced++;
    }

    if (Object.keys(updates).length > 0) {
      updates.updatedAt = new Date();
      await qb.updateOne({ _id: d._id }, { $set: updates });
      docsModified++;
    }
  }

  const afterDocs = await qb.find({ subject: 'Chemistry', chapter: 'Organic Compounds Containing Halogens' }).toArray();
  let remainingWarnings = 0;
  for (const d of afterDocs) {
    const ws = validateQuestionWarnings(d, { testId: 'halogens-post-repair', position: 0 });
    if (ws.length > 0) remainingWarnings++;
  }

  console.log({
    totalChecked: docs.length,
    docsModified,
    diffNorm,
    activeSet,
    tagsSet,
    subtopicSynced,
    remainingWarnings
  });

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
