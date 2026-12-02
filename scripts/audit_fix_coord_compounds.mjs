import 'dotenv/config';
import dotenv from 'dotenv';
import { MongoClient } from 'mongodb';

dotenv.config({ path: '.env.local' });

const AUDIT_VERSION = '2026.12.02-coord-compounds-audit-v1';

function classifySubtopic(q) {
  const all = [q.questionText || q.question || '', ...(q.options || []), q.explanation || ''].join(' ');
  if (/werner|primary valenc|secondary valenc|ionisable|non-ionisable|moles of agcl/i.test(all)) {
    return "Werner's Theory of Coordination Compounds";
  }
  if (/iupac|nomenclature|correct name|chemical formula of/i.test(all)) {
    return 'Nomenclature of Coordination Compounds';
  }
  if (/isomer|cis-?trans|fac-?mer|optical|enantiomer|chiral|linkage|ionisation isomer|hydrate isomer|solvate isomer|coordination isomer/i.test(all)) {
    return 'Isomerism in Coordination Compounds';
  }
  if (/spectrochemical series|ligand field strength|strong-?field|weak-?field/i.test(all) && !/cfse|crystal field|hybridi/i.test(all)) {
    return 'Spectrochemical Series';
  }
  if (/crystal field|cfse|\\Delta_o|\\Delta_t|t_\{?2g\}?|e_g|splitting energy/i.test(all)) {
    return 'Crystal Field Theory (CFT)';
  }
  if (/valence bond|vbt|hybridi[sz]ation|inner orbital|outer orbital|d\^?2sp\^?3|sp\^?3d\^?2|dsp\^?2/i.test(all)) {
    return 'Valence Bond Theory (VBT)';
  }
  if (/magnetic|unpaired electron|diamagnetic|paramagnetic|spin-only|bohr magneton|\bBM\b/i.test(all)) {
    return 'Magnetic Properties';
  }
  if (/colour|color|d-d transition|complementary|colourless|colorless|absorb/i.test(all)) {
    return 'Colour of Coordination Compounds';
  }
  if (/stability constant|formation constant|instability constant|chelate effect/i.test(all)) {
    return 'Stability of Coordination Compounds';
  }
  if (/haemoglobin|hemoglobin|chlorophyll|vitamin b_?12|cisplatin|edta.*hardness|metallurg|qualitative analysis|biological/i.test(all)) {
    return 'Applications of Coordination Compounds';
  }
  if (/denticity|unidentate|bidentate|polydentate|ambidentate|hexadentate|donor atom|edta|ethane-1,2-diamine|oxalate/i.test(all)) {
    return 'Types of Ligands';
  }
  return 'Important Terminology';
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
    .collection('backup_pre_audit_coord_compounds_20261202_questions')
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
    const aRef = referencedSet.has(String(a._id)) ? 0 : 1;
    const bRef = referencedSet.has(String(b._id)) ? 0 : 1;
    return aRef - bRef;
  });

  const seenStems = new Set();
  const stats = {
    totalFetched: docs.length,
    verifiedActive: 0,
    repairedFormatting: 0,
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

    if (normStem.length > 15 && seenStems.has(normStem)) {
      isActive = false;
      auditStatus = 'EXCLUDED_DUPLICATE';
      stats.excludedDuplicates++;
    } else {
      if (normStem.length > 15) seenStems.add(normStem);
      stats.verifiedActive++;
    }

    let fixedQ = txt;
    if (idStr === '6a98e608910bb37b0e5583fc') {
      fixedQ = txt.replace('\\ce{[Co(NH3)6]^3+ }', '$\\ce{[Co(NH3)6]^{3+}}$');
      stats.repairedFormatting++;
    }

    const setFields = {
      subject: 'Chemistry',
      chapter: 'Co-ordination Compounds',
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
    { testId: 'chapter-audit-coordination-compounds' },
    { $set: { testId: 'chapter-audit-coordination-compounds', ...stats, auditedAt: new Date(), auditVersion: AUDIT_VERSION } },
    { upsert: true }
  );

  console.log('=== COORDINATION COMPOUNDS REPAIR SUMMARY ===');
  console.log(JSON.stringify(stats, null, 2));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
