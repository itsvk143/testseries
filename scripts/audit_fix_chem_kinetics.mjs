import 'dotenv/config';
import dotenv from 'dotenv';
import { MongoClient } from 'mongodb';

dotenv.config({ path: '.env.local' });

const AUDIT_VERSION = '2026.12.02-chem-kinetics-audit-v1';

const LLM_ARTIFACT_IDS = new Set([
  '6a72f998b0179203eda83b18',
  '6a72f99ab0179203eda83b36',
  '6a72f99ab0179203eda83b38',
  '6a98fabdb89acd4c6047d350',
  '6a98fabdb89acd4c6047d34b',
  '6a98fabdb89acd4c6047d352',
  '6a9e27bcd22f5162baf18d27'
]);

function classifySubtopic(q) {
  const all = [q.questionText || q.question || '', ...(q.options || []), q.explanation || ''].join(' ');
  if (/arrhenius|activation energy|frequency factor|pre-exponential|temperature coefficient|e_a/i.test(all)) {
    return 'Temperature Dependence';
  }
  if (/collision theory|collision frequency|steric factor|orientation|effective collision|threshold energy/i.test(all)) {
    return 'Collision Theory';
  }
  if (/mechanism|rate-determining|slow step|elementary step|consecutive|parallel reaction|steady.?state/i.test(all)) {
    return 'Advanced Applications';
  }
  if (/half-?life|t_\{?1\/2\}?|integrated rate|first.?order|zero.?order|second.?order|pseudo.?first|percentage completion|radioactive decay/i.test(all)) {
    return 'Integrated Rate Equations';
  }
  if (/rate law|rate constant|order of reaction|molecularity|overall order|units of k|rate expression/i.test(all)) {
    return 'Rate Law and Rate Constant';
  }
  if (/catalyst|surface area|factors affecting|temperature increases|concentration increases/i.test(all)) {
    return 'Factors Affecting Reaction Rate';
  }
  return 'Rate of Chemical Reaction';
}

function fixLatexText(str) {
  if (!str) return str;
  // Only normalize triple-dollar $$$ -> $$ (never inject $ inside existing $...$)
  let out = String(str).replace(/\$\$\$/g, '$$');
  const count = (out.match(/(?<!\\)\$/g) || []).length;
  if (count % 2 !== 0) {
    // If \frac appears without opening $, wrap it; otherwise remove stray unmatched $
    const stripped = out.replace(/\$\$[\s\S]*?\$\$/g, '').replace(/\$[^$]*?\$/g, '');
    if (/\\frac\{/.test(stripped)) {
      out = out.replace(/(\\frac\{[^}]+\}\{[^}]+\}[^$]*?\$)/, '$$$1');
    }
    const count2 = (out.match(/(?<!\\)\$/g) || []).length;
    if (count2 % 2 !== 0) {
      const lastIdx = out.lastIndexOf('$');
      if (lastIdx !== -1) out = out.slice(0, lastIdx) + out.slice(lastIdx + 1);
    }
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
  // Read original text/options/explanation from backup so formatting fixes are always idempotent from clean source
  const docs = await db
    .collection('backup_pre_audit_chem_kinetics_20261202_questions')
    .find({})
    .toArray();

  // Check which IDs are referenced by testPapers so we prefer keeping referenced copies when deduplicating
  const allIds = docs.map((d) => d._id);
  const referencedSet = new Set();
  const papers = await db
    .collection('testPapers')
    .find({ questions: { $in: allIds } }, { projection: { questions: 1 } })
    .toArray();
  for (const p of papers) {
    for (const qid of p.questions || []) referencedSet.add(String(qid));
  }

  // Sort docs so referenced & non-artifact come first before deduplicating
  const sorted = [...docs].sort((a, b) => {
    const aBad = LLM_ARTIFACT_IDS.has(String(a._id)) ? 1 : 0;
    const bBad = LLM_ARTIFACT_IDS.has(String(b._id)) ? 1 : 0;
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
    excludedDefective: 0,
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

    if (LLM_ARTIFACT_IDS.has(idStr)) {
      isActive = false;
      auditStatus = 'EXCLUDED_DEFECTIVE';
      stats.excludedDefective++;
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
      chapter: 'Chemical Kinetics',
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
    { testId: 'chapter-audit-chemical-kinetics' },
    { $set: { testId: 'chapter-audit-chemical-kinetics', ...stats, auditedAt: new Date(), auditVersion: AUDIT_VERSION } },
    { upsert: true }
  );

  console.log('=== CHEMICAL KINETICS REPAIR SUMMARY ===');
  console.log(JSON.stringify(stats, null, 2));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
