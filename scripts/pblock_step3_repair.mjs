import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const findings = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/pblock_audit_findings.json`, 'utf8'));

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');

  const docs = await qb.find({
    subject: 'Chemistry',
    chapter: 'P-Block Elements'
  }).toArray();

  const flaggedIds = new Set(findings.issueBreakdown.latexOrWarningFlags.map((f) => f._id));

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
    if (flaggedIds.has(idStr)) {
      if (idStr === '6a98e5fc910bb37b0e5583b0') {
        updates.explanation = String(d.explanation || '').replace('400-$450^\\circ$\\text{C}$', '$400\\text{--}450^\\circ\\text{C}$');
        latexFixed++;
      } else if (Array.isArray(d.options)) {
        const newOpts = d.options.map((o) => {
          const s = String(o);
          return s.endsWith(')$') && (s.match(/\$/g) || []).length % 2 === 1 ? s.slice(0, -1) : s;
        });
        updates.options = newOpts;
        latexFixed++;
      }
    }

    if (Object.keys(updates).length > 0) {
      updates.updatedAt = new Date();
      await qb.updateOne({ _id: d._id }, { $set: updates });
      docsModified++;
    }
  }

  const afterDocs = await qb.find({ subject: 'Chemistry', chapter: 'P-Block Elements' }).toArray();
  let remainingWarnings = 0;
  for (const d of afterDocs) {
    const ws = validateQuestionWarnings(d, { testId: 'pblock-post-repair', position: 0 });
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
