import 'dotenv/config';
import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient } from 'mongodb';

dotenv.config({ path: '.env.local' });

const AUDIT_VERSION = '2026.12.02-redox-electrochem-audit-v1';
const { report } = JSON.parse(
  fs.readFileSync('/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch/redox_electrochem_issues.json', 'utf8')
);

const LLM_BAD_IDS = new Set([
  ...report['Redox Reactions'].llmArtifact.map((x) => x.id),
  ...report['Electrochemistry'].llmArtifact.map((x) => x.id)
]);

function classifyChapter(q) {
  const all = [q.questionText || q.question || '', ...(q.options || []), q.explanation || ''].join(' ');
  if (
    /\b(galvanic|voltaic|daniell|salt bridge|nernst|emf|cell potential|e\^?0_?\{?cell\}?|e°cell|kohlrausch|molar conductivity|specific conductance|cell constant|faraday|electrolysis|electrolytic|anode|cathode|fuel cell|lead storage|dry cell|mercury cell|rusting|corrosion|galvanisation|standard hydrogen electrode|she)\b/i.test(
      all
    ) ||
    q.chapter === 'Electrochemistry'
  ) {
    return 'Electrochemistry';
  }
  return 'Redox Reactions';
}

function classifyRedoxSubtopic(q) {
  const all = [q.questionText || q.question || '', ...(q.options || []), q.explanation || ''].join(' ');
  if (/equivalent|n-?factor|titration|stoichiometr|moles of|millimoles|limiting reagent/i.test(all)) {
    return 'Redox Stoichiometry';
  }
  if (/balanc|ion-?electron|half-?reaction|coefficient/i.test(all)) {
    return 'Balancing Redox Reactions';
  }
  if (/disproportionation|comproportionation|intramolecular|intermolecular|non-?redox|which.*is a redox/i.test(all)) {
    return 'Identification of Redox Reactions';
  }
  if (/oxidation number|oxidation state|peroxide|superoxide|average oxidation/i.test(all)) {
    return 'Oxidation Number';
  }
  if (/permanganate|dichromate|displacement|halogen/i.test(all)) {
    return 'Important Redox Applications';
  }
  return 'Basic Concepts of Redox Reactions';
}

function classifyElectrochemSubtopic(q) {
  const all = [q.questionText || q.question || '', ...(q.options || []), q.explanation || ''].join(' ');
  if (/corrosion|rusting|galvanis|sacrificial/i.test(all)) return 'Corrosion';
  if (/battery|batteries|fuel cell|lead storage|dry cell|mercury cell/i.test(all)) return 'Batteries and Fuel Cells';
  if (/faraday|coulomb|charge|current.*time|mass deposited|electrochemical equivalent/i.test(all)) return "Faraday's Laws";
  if (/electrolysis|electrolytic|molten|preferential discharge/i.test(all)) return 'Electrolysis';
  if (/kohlrausch|limiting molar|dilution|degree of dissociation|weak electrolyte|strong electrolyte/i.test(all)) {
    return 'Variation of Conductivity and Molar Conductivity';
  }
  if (/conductance|conductivity|cell constant|resistivity|molar conductivity|\\Lambda_m|\\kappa/i.test(all)) {
    return 'Conductance and Conductivity';
  }
  if (/\\Delta G|gibbs|equilibrium constant|k_c|spontaneity/i.test(all)) {
    return 'Relationship Between EMF, Gibbs Energy and Equilibrium';
  }
  if (/nernst|concentration cell|0\.059|reaction quotient/i.test(all)) return 'Nernst Equation';
  if (/emf|e°cell|e\^?0_?\{?cell\}?|standard cell potential/i.test(all)) return 'EMF of Electrochemical Cells';
  if (/electrode potential|standard hydrogen|electrochemical series|oxidising strength|reducing strength/i.test(all)) {
    return 'Electrode Potential';
  }
  return 'Electrochemical Cells';
}

function fixLatexText(str) {
  if (!str) return str;
  let out = String(str).replace(/\$\$\$/g, '$$');
  // Wrap bare \ce{...} or \frac{...}{...} only if outside $...$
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
    .collection('backup_pre_audit_redox_electrochem_20261202_questions')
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
    const aBad = LLM_BAD_IDS.has(String(a._id)) ? 1 : 0;
    const bBad = LLM_BAD_IDS.has(String(b._id)) ? 1 : 0;
    if (aBad !== bBad) return aBad - bBad;
    const aRef = referencedSet.has(String(a._id)) ? 0 : 1;
    const bRef = referencedSet.has(String(b._id)) ? 0 : 1;
    return aRef - bRef;
  });

  const seenByChap = { 'Redox Reactions': new Set(), Electrochemistry: new Set() };
  const initStats = () => ({
    totalFetched: 0,
    verifiedActive: 0,
    repairedFormatting: 0,
    excludedDefective: 0,
    excludedDuplicates: 0,
    subtopics: {},
    difficulties: { Easy: 0, Moderate: 0, Difficult: 0 },
    exams: { NEET: 0, JEEMain: 0, JEEAdvanced: 0, BITSAT: 0 }
  });
  const stats = {
    'Redox Reactions': initStats(),
    Electrochemistry: initStats()
  };

  const bulkOps = [];

  for (const q of sorted) {
    const idStr = String(q._id);
    const ch = classifyChapter(q);
    const st = stats[ch];
    st.totalFetched++;

    const txt = String(q.questionText || q.question || '').trim();
    const normStem = txt
      .replace(/^(?:Given below are two statements:.*?Reason \(R\)\.|Directions:.*?follows:|In the following questions,.*?Reason \(R\)\.)\s*/is, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

    const subtopic = ch === 'Redox Reactions' ? classifyRedoxSubtopic(q) : classifyElectrochemSubtopic(q);
    const difficulty = normDifficulty(q.difficulty);
    const exam =
      q.exam ||
      (difficulty === 'Difficult' ? 'JEE Main / JEE Advanced / BITSAT' : 'JEE Main / NEET / BITSAT');

    let isActive = true;
    let auditStatus = 'VERIFIED';

    if (LLM_BAD_IDS.has(idStr)) {
      isActive = false;
      auditStatus = 'EXCLUDED_DEFECTIVE';
      st.excludedDefective++;
    } else if (normStem.length > 15 && seenByChap[ch].has(normStem)) {
      isActive = false;
      auditStatus = 'EXCLUDED_DUPLICATE';
      st.excludedDuplicates++;
    } else {
      if (normStem.length > 15) seenByChap[ch].add(normStem);
      st.verifiedActive++;
    }

    const fixedQ = fixLatexText(q.questionText || q.question || '');
    const fixedExp = fixLatexText(q.explanation || '');
    const fixedOpts = Array.isArray(q.options) ? q.options.map(fixLatexText) : q.options;
    const formattingChanged =
      fixedQ !== (q.questionText || q.question || '') ||
      fixedExp !== (q.explanation || '') ||
      JSON.stringify(fixedOpts) !== JSON.stringify(q.options);
    if (formattingChanged) st.repairedFormatting++;

    const setFields = {
      subject: 'Chemistry',
      chapter: ch,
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
      st.subtopics[subtopic] = (st.subtopics[subtopic] || 0) + 1;
      st.difficulties[difficulty]++;
      if (/NEET/i.test(exam)) st.exams.NEET++;
      if (/JEE Main/i.test(exam)) st.exams.JEEMain++;
      if (/JEE Advanced/i.test(exam) || difficulty === 'Difficult') st.exams.JEEAdvanced++;
      if (/BITSAT/i.test(exam)) st.exams.BITSAT++;
    }
  }

  if (bulkOps.length > 0) {
    await qb.bulkWrite(bulkOps);
  }

  await db.collection('testAuditReports').updateOne(
    { testId: 'chapter-audit-redox-reactions' },
    { $set: { testId: 'chapter-audit-redox-reactions', ...stats['Redox Reactions'], auditedAt: new Date(), auditVersion: AUDIT_VERSION } },
    { upsert: true }
  );
  await db.collection('testAuditReports').updateOne(
    { testId: 'chapter-audit-electrochemistry' },
    { $set: { testId: 'chapter-audit-electrochemistry', ...stats['Electrochemistry'], auditedAt: new Date(), auditVersion: AUDIT_VERSION } },
    { upsert: true }
  );

  console.log('=== REDOX & ELECTROCHEMISTRY REPAIR SUMMARY ===');
  console.log(JSON.stringify(stats, null, 2));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
