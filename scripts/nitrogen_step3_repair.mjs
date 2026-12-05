import dotenv from 'dotenv';
import { MongoClient } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

const LATEX_FIXES = {
  '6a98e630910bb37b0e558512': {
    explanation: 'Diazotization is the reaction of a primary aromatic amine with nitrous acid (usually generated in situ from sodium nitrite and a strong acid like $\\text{HCl}$) at low temperatures ($0\\text{--}5^\\circ\\text{C}$) to form a diazonium salt.'
  },
  '6a98e630910bb37b0e558514': {
    options: [
      'Room temperature ($25^\\circ\\text{C}$)',
      'Boiling point of water ($100^\\circ\\text{C}$)',
      'Below $5^\\circ\\text{C}$ (ice-cold)',
      'Absolute zero ($-273.15^\\circ\\text{C}$)'
    ],
    explanation: 'Diazonium salts are unstable and tend to decompose at higher temperatures. They are usually prepared and stored at temperatures below $5^\\circ\\text{C}$ to maintain their stability.'
  }
};

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');

  const docs = await qb.find({
    subject: 'Chemistry',
    chapter: 'Organic Compounds Containing Nitrogen'
  }).toArray();

  let diffNorm = 0;
  let activeSet = 0;
  let tagsSet = 0;
  let subtopicSynced = 0;
  let latexFixed = 0;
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
    const idStr = String(d._id);
    if (LATEX_FIXES[idStr]) {
      Object.assign(updates, LATEX_FIXES[idStr]);
      latexFixed++;
    }

    if (Object.keys(updates).length > 0) {
      updates.updatedAt = new Date();
      await qb.updateOne({ _id: d._id }, { $set: updates });
      docsModified++;
    }
  }

  const afterDocs = await qb.find({ subject: 'Chemistry', chapter: 'Organic Compounds Containing Nitrogen' }).toArray();
  let remainingWarnings = 0;
  for (const d of afterDocs) {
    const ws = validateQuestionWarnings(d, { testId: 'nitrogen-post-repair', position: 0 });
    if (ws.length > 0) remainingWarnings++;
  }

  console.log({
    totalChecked: docs.length,
    docsModified,
    diffNorm,
    activeSet,
    tagsSet,
    subtopicSynced,
    latexFixed,
    remainingWarnings
  });

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
