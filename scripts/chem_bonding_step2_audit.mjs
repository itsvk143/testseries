import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const rawDocs = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/chem_bonding_raw_docs.json`, 'utf8'));

function normText(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/^(?:given below are two statements:.*?reason \(r\)\.|in the light of the above statements,.*?below:|directions:.*?follows:)\s*/is, '')
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\\mathrm\{([^}]*)\}/g, '$1')
    .replace(/\\ce\{([^}]*)\}/g, '$1')
    .replace(/[^a-z0-9]/g, '');
}

function classifySubtopic(txt, existingSubtopic) {
  const all = `${txt} ${existingSubtopic || ''}`.toLowerCase();
  if (/molecular orbital|mot\b|bonding mo|antibonding|diamagnetic|paramagnetic|o_2|n_2|b_2|c_2|f_2|bond order/.test(all)) return 'Molecular Orbital Theory';
  if (/hybridi[sz]ation|sp\^?3d|sp\^?2|sp\b|steric number/.test(all)) return 'Hybridisation';
  if (/vsepr|lone pair|geometry|shape of|trigonal|tetrahedral|octahedral|bent|t-shaped|see-saw|square planar/.test(all)) return 'VSEPR Theory';
  if (/hydrogen bond|h-bond|intramolecular|intermolecular|boiling point.*hf|h_2o.*h_2s/.test(all)) return 'Hydrogen Bonding';
  if (/dipole moment|polar|non-polar|vector sum|ionic character.*dipole/.test(all)) return 'Dipole Moment and Molecular Polarity';
  if (/fajan|lattice enthalpy|born-haber|ionic bond|polarising power|polarisability|covalent character/.test(all)) return 'Ionic Bonding';
  if (/formal charge|resonance|canonical|lewis|octet|duplet|odd-electron|expanded octet/.test(all)) return 'Kossel-Lewis Approach and Octet Rule';
  if (/sigma|pi bond|valence bond|orbital overlap|head-on|sidewise/.test(all)) return 'Valence Bond Theory';
  if (/bond length|bond angle|bond enthalpy|bond strength|bond energy/.test(all)) return 'Bond Parameters';
  return existingSubtopic || 'Covalent Bonding';
}

function normalizeDifficulty(d) {
  const s = String(d || '').toLowerCase();
  if (s === 'easy') return 'Easy';
  if (s === 'hard' || s === 'difficult') return 'Difficult';
  return 'Moderate';
}

function assignExamTags(difficulty, type, txt) {
  const tags = new Set(['JEE_MAIN', 'BITSAT']);
  if (type === 'ASSERTION_REASON' || type === 'assertion-reason' || difficulty !== 'Difficult') {
    tags.add('NEET');
  }
  if (difficulty === 'Difficult' || /molecular orbital|dipole|resonance|formal charge|vsepr/i.test(txt)) {
    tags.add('JEE_ADVANCED');
  }
  return [...tags];
}

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const tpColl = db.collection('testPapers');

  // Map each question ID -> count of testPapers referencing it
  const allIds = rawDocs.flatMap((d) => [new ObjectId(d._id), d._id]);
  const papers = await tpColl.find({
    $or: [{ questions: { $in: allIds } }, { questionIds: { $in: allIds } }]
  }).project({ testId: 1, questions: 1 }).toArray();

  const usageMap = new Map();
  for (const p of papers) {
    for (const qid of (p.questions || [])) {
      const s = String(qid);
      if (!usageMap.has(s)) usageMap.set(s, []);
      usageMap.get(s).push(p.testId);
    }
  }

  const issueBreakdown = {
    badOptions: [],
    badAnswer: [],
    missingExplanation: [],
    answerContradictions: [],
    latexOrWarningFlags: [],
    periodicTableChapter: []
  };

  const normGroups = new Map();

  for (const d of rawDocs) {
    const txt = String(d.questionText || d.question || '').trim();
    const opts = Array.isArray(d.options) ? d.options.map((o) => String(typeof o === 'string' ? o : o?.text ?? '').trim()) : [];
    const exp = String(d.explanation || '').trim();
    const ans = d.correctAnswer ?? d.correctOptionIndex;

    if (d.chapter === 'Chemical Bonding and the Periodic Table') {
      issueBreakdown.periodicTableChapter.push({ _id: d._id, q: txt.slice(0, 100), subtopic: d.subtopic });
    }

    if (opts.length !== 4 || opts.some((o) => !o) || new Set(opts).size < 4) {
      issueBreakdown.badOptions.push({ _id: d._id, opts });
    }
    if (!Number.isInteger(ans) || ans < 0 || ans > 3) {
      issueBreakdown.badAnswer.push({ _id: d._id, correctAnswer: d.correctAnswer, correctOption: d.correctOption, correctOptionIndex: d.correctOptionIndex });
    }
    if (exp.length < 10) {
      issueBreakdown.missingExplanation.push({ _id: d._id, exp });
    }

    const isAR = /assertion/i.test(d.type || d.questionType || '') || /Assertion\s*\(A\)/i.test(txt);
    if (isAR && /Both A and R are true and R explains A|Both Assertion.*Reason.*true.*correct explanation/i.test(exp) && ans !== 0 && /Both.*true.*correct explanation/i.test(opts[0] || '')) {
      issueBreakdown.answerContradictions.push({ _id: d._id, ans, reason: 'AR contradiction' });
    }

    const ws = validateQuestionWarnings(d, { testId: 'chem-bonding-audit', position: 0 });
    if (ws.length > 0) {
      issueBreakdown.latexOrWarningFlags.push({ _id: d._id, warnings: ws });
    }

    const nt = normText(txt);
    if (nt.length > 15) {
      if (!normGroups.has(nt)) normGroups.set(nt, []);
      normGroups.get(nt).push(d);
    }
  }

  // Analyze duplicate groups
  const dupGroups = [];
  let totalDupRecordsToDelete = 0;

  for (const [nt, grp] of normGroups.entries()) {
    if (grp.length < 2) continue;
    // Score each candidate: valid ans (+10), valid opts (+10), exp len (+min(5, len/50)), 0 warnings (+5), testPaper usage (+usage.length), isActive===true (+2)
    const scored = grp.map((d) => {
      const opts = Array.isArray(d.options) ? d.options : [];
      const ans = d.correctAnswer ?? d.correctOptionIndex;
      const exp = String(d.explanation || '');
      const ws = validateQuestionWarnings(d, { testId: 'dup-check', position: 0 });
      const usage = usageMap.get(d._id) || [];
      let score = 0;
      if (Number.isInteger(ans) && ans >= 0 && ans <= 3) score += 10;
      if (opts.length === 4 && new Set(opts.map(String)).size === 4) score += 10;
      if (exp.length >= 20) score += 5;
      if (ws.length === 0) score += 5;
      if (d.isActive === true) score += 2;
      score += Math.min(5, usage.length);
      return { doc: d, score, usage };
    });
    scored.sort((a, b) => b.score - a.score);
    const retained = scored[0];
    const toDelete = scored.slice(1);
    totalDupRecordsToDelete += toDelete.length;
    dupGroups.push({
      retainedId: retained.doc._id,
      retainedScore: retained.score,
      deleteIds: toDelete.map((x) => x.doc._id),
      affectedTestPapers: [...new Set(toDelete.flatMap((x) => x.usage))],
      sampleQuestion: String(retained.doc.question || retained.doc.questionText || '').slice(0, 100)
    });
  }

  const summary = {
    totalDocs: rawDocs.length,
    periodicTableChapterCount: issueBreakdown.periodicTableChapter.length,
    badOptionsCount: issueBreakdown.badOptions.length,
    badAnswerCount: issueBreakdown.badAnswer.length,
    missingExplanationCount: issueBreakdown.missingExplanation.length,
    answerContradictionsCount: issueBreakdown.answerContradictions.length,
    latexOrWarningFlagsCount: issueBreakdown.latexOrWarningFlags.length,
    duplicateGroupsCount: dupGroups.length,
    totalDupRecordsToDelete
  };

  console.log('=== CHEMICAL BONDING AUDIT SUMMARY ===');
  console.log(JSON.stringify(summary, null, 2));

  fs.writeFileSync(`${SCRATCH_DIR}/chem_bonding_audit_findings.json`, JSON.stringify({ summary, issueBreakdown, dupGroups }, null, 2));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
