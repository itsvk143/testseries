import 'dotenv/config';
import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient } from 'mongodb';

dotenv.config({ path: '.env.local' });

const AUDIT_VERSION = '2026.12.02-df-block-audit-v1';
const { issues } = JSON.parse(
  fs.readFileSync('/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch/df_block_issues.json', 'utf8')
);
const DUP_OPT_IDS = new Set(issues.dupOptions.map((x) => x.id));

function classifySubtopic(q) {
  const all = [q.questionText || q.question || '', ...(q.options || []), q.explanation || ''].join(' ');
  if (/k_?2cr_?2o_?7|kmno_?4|dichromate|chromate|permanganate|manganate/i.test(all)) {
    return 'Important Compounds of Transition Elements';
  }
  if (/lanthanoid.*actinoid|actinoid.*lanthanoid|lanthanide.*actinide|actinide.*lanthanide/i.test(all)) {
    return 'Comparison of Lanthanoids and Actinoids';
  }
  if (/actinoid|actinide|thorium|uranium|neptunium|plutonium|transuranic|5f/i.test(all)) {
    return 'Actinoids';
  }
  if (/lanthanoid|lanthanide|lanthanoid contraction|cerium|europium|gadolinium|lutetium|4f|mischmetal/i.test(all)) {
    return 'Lanthanoids';
  }
  if (/interstitial|alloy|brass|bronze|steel|non-stoichiometric|tic|mnc/i.test(all)) {
    return 'Interstitial Compounds and Alloys';
  }
  if (/cataly|complex|ligand|coordination|ziegler|haber|contact process/i.test(all)) {
    return 'Catalytic Properties and Complex Formation';
  }
  if (/magnetic|unpaired electron|diamagnetic|paramagnetic|spin-only|bohr magneton|\bBM\b|colour|color|d-d transition/i.test(all)) {
    return 'Colour and Magnetic Properties';
  }
  if (/oxidation state|oxidation number|highest oxidation|variable oxidation|disproportionation|e\^0|electrode potential/i.test(all)) {
    return 'Oxidation States';
  }
  if (/electronic configuration|aufbau|3d|4s|4d|5d|half-filled|completely filled|chromium|copper/i.test(all)) {
    return 'Electronic Configuration of D-Block Elements';
  }
  return 'General Characteristics of Transition Elements';
}

function fixLatexText(str) {
  if (!str) return str;
  let out = String(str).replace(/\$\$\$/g, '$$');
  const count = (out.match(/(?<!\\)\$/g) || []).length;
  if (count % 2 !== 0) {
    const lastIdx = out.lastIndexOf('$');
    if (lastIdx !== -1) out = out.slice(0, lastIdx) + out.slice(lastIdx + 1);
  }
  return out;
}

function normDifficulty(d) {
  if (d === 'Easy') return 'Easy';
  if (d === 'Medium' || d === 'Moderate') return 'Moderate';
  return 'Difficult';
}

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();

  const qb = db.collection('questionBank');
  const docs = await db
    .collection('backup_pre_audit_df_block_20261202_questions')
    .find({})
    .toArray();

  const allIds = docs.map((d) => d._id);
  const referencedSet = new Set();
  const papers = await db
    .collection('testPapers')
    .find({ questions: { $in: allIds } }, { projection: { questions: 1 } })
    .toArray();
  for (const p of papers) {
    for (const qid of p.questions || []) referencedSet.add(String(qid));
  }

  const sorted = [...docs].sort((a, b) => {
    const aBad = DUP_OPT_IDS.has(String(a._id)) ? 1 : 0;
    const bBad = DUP_OPT_IDS.has(String(b._id)) ? 1 : 0;
    if (aBad !== bBad) return aBad - bBad;
    const aRef = referencedSet.has(String(a._id)) ? 0 : 1;
    const bRef = referencedSet.has(String(b._id)) ? 0 : 1;
    return aRef - bRef;
  });

  const seenStems = new Set();
  const stats = {
    totalFetched: docs.length,
    verifiedActive: 0,
    repairedFormatting: 0,
    excludedDupOptions: 0,
    excludedDuplicates: 0,
    subtopics: {},
    difficulties: { Easy: 0, Moderate: 0, Difficult: 0 },
    exams: { NEET: 0, JEEMain: 0, JEEAdvanced: 0, BITSAT: 0 }
  };

  const bulkOps = [];

  for (const q of sorted) {
    const idStr = String(q._id);
    const txt = String(q.questionText || q.question || '').trim();
    const normStem = txt
      .replace(/^(?:Given below are two statements:.*?Reason \(R\)\.|Directions:.*?follows:|In the following questions,.*?Reason \(R\)\.)\s*/is, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

    const subtopic = classifySubtopic(q);
    const difficulty = normDifficulty(q.difficulty);
    const exam =
      q.exam ||
      (difficulty === 'Difficult' ? 'JEE Main / JEE Advanced / BITSAT' : 'JEE Main / NEET / BITSAT');

    let isActive = true;
    let auditStatus = 'VERIFIED';

    if (DUP_OPT_IDS.has(idStr)) {
      isActive = false;
      auditStatus = 'EXCLUDED_DEFECTIVE';
      stats.excludedDupOptions++;
    } else if (normStem.length > 15 && seenStems.has(normStem)) {
      isActive = false;
      auditStatus = 'EXCLUDED_DUPLICATE';
      stats.excludedDuplicates++;
    } else {
      if (normStem.length > 15) seenStems.add(normStem);
      stats.verifiedActive++;
    }

    const fixedQ = fixLatexText(q.questionText || q.question || '');
    const fixedExp = fixLatexText(q.explanation || '');
    const fixedOpts = Array.isArray(q.options) ? q.options.map(fixLatexText) : q.options;
    const formattingChanged =
      fixedQ !== (q.questionText || q.question || '') ||
      fixedExp !== (q.explanation || '') ||
      JSON.stringify(fixedOpts) !== JSON.stringify(q.options);
    if (formattingChanged) stats.repairedFormatting++;

    const setFields = {
      subject: 'Chemistry',
      chapter: 'd and f- Block Elements',
      subtopic,
      difficulty,
      exam,
      isActive,
      auditStatus,
      auditVersion: AUDIT_VERSION,
      lastAuditedAt: new Date()
    };
    if (q.questionText !== undefined) setFields.questionText = fixedQ;
    else setFields.question = fixedQ;
    setFields.explanation = fixedExp;
    if (Array.isArray(fixedOpts)) setFields.options = fixedOpts;

    bulkOps.push({
      updateOne: {
        filter: { _id: q._id },
        update: { $set: setFields }
      }
    });

    if (isActive) {
      stats.subtopics[subtopic] = (stats.subtopics[subtopic] || 0) + 1;
      stats.difficulties[difficulty]++;
      if (/NEET/i.test(exam)) stats.exams.NEET++;
      if (/JEE Main/i.test(exam)) stats.exams.JEEMain++;
      if (/JEE Advanced/i.test(exam) || difficulty === 'Difficult') stats.exams.JEEAdvanced++;
      if (/BITSAT/i.test(exam)) stats.exams.BITSAT++;
    }
  }

  if (bulkOps.length > 0) {
    await qb.bulkWrite(bulkOps);
  }

  await db.collection('testAuditReports').updateOne(
    { testId: 'chapter-audit-df-block-elements' },
    { $set: { testId: 'chapter-audit-df-block-elements', ...stats, auditedAt: new Date(), auditVersion: AUDIT_VERSION } },
    { upsert: true }
  );

  console.log('=== D & F BLOCK REPAIR SUMMARY ===');
  console.log(JSON.stringify(stats, null, 2));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
