import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const findings = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/mechanism_audit_findings.json`, 'utf8'));

function inferMechanismSubtopic(text, currentSub) {
  const t = text.toLowerCase();
  if (/pinacol|hydride shift|methyl shift|1,2-.*shift|rearrangement/.test(t)) return 'Carbocation rearrangements and shifts';
  if (/sn1|sn2|sni|socl2|thionyl chloride|2-bromooctane|walden|inversion of configuration/.test(t)) return 'Nucleophilic substitution (SN1, SN2, SNi)';
  if (/e1cb|hofmann|zaitsev|saytzeff|quaternary ammonium|2-phenylethyl fluoride|elimination/.test(t)) return 'Elimination mechanisms (E1, E2, E1cb)';
  if (/cannizzaro|aldol|carbonyl|nucleophilic addition/.test(t)) return 'Nucleophilic addition to carbonyls and condensations';
  if (/nitration|chlorobenzene|electrophilic aromatic|friedel|sigma complex/.test(t)) return 'Electrophilic aromatic substitution (EAS)';
  if (/peroxide|free radical|kharasch/.test(t)) return 'Free radical mechanisms and peroxide effect';
  if (/carbocation.*stability|tropylium|aromaticity|huckel/.test(t)) return 'Aromaticity and intermediate stability';
  if (/hydrogen halide|alkene|alkyne|markovnikov/.test(t)) return 'Electrophilic addition to alkenes and alkynes';
  return currentSub || 'Nucleophilic substitution (SN1, SN2, SNi)';
}

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');

  const docs = await qb.find({
    subject: 'Chemistry',
    chapter: 'Organic Reaction Mechanism'
  }).toArray();

  const retainedSet = new Set(findings.dupGroups.map((g) => g.retainedId));

  let diffNorm = 0;
  let activeSet = 0;
  let tagsSet = 0;
  let subtopicFixed = 0;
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
    const curSub = d.subtopic || d.subTopic || '';
    if (retainedSet.has(String(d._id))) {
      const inferred = inferMechanismSubtopic(`${d.question || d.questionText || ''} ${d.explanation || ''}`, curSub);
      if (inferred !== d.subtopic || inferred !== d.subTopic) {
        updates.subtopic = inferred;
        updates.subTopic = inferred;
        subtopicFixed++;
      }
    } else if ((!d.subtopic || !String(d.subtopic).trim()) && d.subTopic) {
      updates.subtopic = d.subTopic;
      subtopicFixed++;
    }

    if (Object.keys(updates).length > 0) {
      updates.updatedAt = new Date();
      await qb.updateOne({ _id: d._id }, { $set: updates });
      docsModified++;
    }
  }

  const afterDocs = await qb.find({ subject: 'Chemistry', chapter: 'Organic Reaction Mechanism' }).toArray();
  let remainingWarnings = 0;
  for (const d of afterDocs) {
    const ws = validateQuestionWarnings(d, { testId: 'mechanism-post-repair', position: 0 });
    if (ws.length > 0) remainingWarnings++;
  }

  // Export exact 88 slots
  const slots = [];
  for (const g of findings.dupGroups) {
    for (const item of g.deleteItems) {
      for (const s of item.testSlots) {
        slots.push({
          testId: s.testId,
          position: s.position,
          oldId: item.deleteId,
          difficulty: item.difficulty === 'Medium' ? 'Moderate' : (item.difficulty || 'Moderate'),
          type: item.type || 'MCQ',
          subtopic: inferMechanismSubtopic(g.sampleQuestion, item.subtopic)
        });
      }
    }
  }
  fs.writeFileSync(`${SCRATCH_DIR}/mechanism_slots.json`, JSON.stringify(slots, null, 2));

  console.log({
    totalChecked: docs.length,
    docsModified,
    diffNorm,
    activeSet,
    tagsSet,
    subtopicFixed,
    remainingWarnings,
    exportedSlots: slots.length
  });

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
