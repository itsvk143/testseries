import 'dotenv/config';
import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';

dotenv.config({ path: '.env.local' });

const SCRATCH = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const plan = JSON.parse(fs.readFileSync(`${SCRATCH}/dup_deletion_plan.json`, 'utf8'));

function wrapBareLatex(str) {
  if (!str) return str;
  const s = String(str);
  // Check if bare LaTeX exists outside $...$
  const stripped = s.replace(/\$\$[\s\S]*?\$\$/g, '').replace(/\$[^$]*?\$/g, '').replace(/\\\([\s\S]*?\\\)/g, '');
  if (!/\\(frac|sqrt|times|div|alpha|beta|theta|ce|mathrm|begin\{aligned\})/.test(stripped)) return s;
  // If the entire string has no $ at all and contains LaTeX commands, wrap the LaTeX expression
  if (!/\$/.test(s)) {
    return s.replace(/(\\(?:frac|sqrt|ce|mathrm)\{[^}]*\}(?:\{[^}]*\})?)/g, '$$$1$$');
  }
  // Otherwise replace bare tokens outside $...$
  const parts = s.split(/(\$[^$]*\$)/g);
  return parts
    .map((p) => {
      if (p.startsWith('$') && p.endsWith('$')) return p;
      return p.replace(/(\\(?:frac|sqrt|ce|mathrm)\{[^}]*\}(?:\{[^}]*\})?)/g, '$$$1$$');
    })
    .join('');
}

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const tpColl = db.collection('testPapers');

  // 1. Fix any remaining bare LaTeX in Chemical Kinetics (e.g. 6a72f998b0179203eda83b1c) and Electrochemistry
  let latexFixedCount = 0;
  for (const ch of ['Chemical Kinetics', 'Electrochemistry']) {
    const actives = await qb.find({ subject: 'Chemistry', chapter: ch, isActive: true }).toArray();
    for (const q of actives) {
      const origQ = q.questionText ?? q.question ?? '';
      const origExp = q.explanation ?? '';
      const origOpts = Array.isArray(q.options) ? q.options : [];

      const newQ = wrapBareLatex(origQ);
      const newExp = wrapBareLatex(origExp);
      const newOpts = origOpts.map(wrapBareLatex);

      if (newQ !== origQ || newExp !== origExp || JSON.stringify(newOpts) !== JSON.stringify(origOpts)) {
        const $set = { explanation: newExp, options: newOpts, updatedAt: new Date() };
        if (q.questionText !== undefined) $set.questionText = newQ;
        else $set.question = newQ;
        await qb.updateOne({ _id: q._id }, { $set });
        latexFixedCount++;
        console.log(`Fixed bare LaTeX on ${ch} _id=${q._id}`);
      }
    }
  }

  // 2. Fresh MongoDB verification across all 4 chapter groups
  const groups = [
    { key: 'redox_electrochem', label: 'Redox Reactions & Electrochemistry', chapters: ['Redox Reactions', 'Electrochemistry'] },
    { key: 'coordination_compounds', label: 'Co-ordination Compounds', chapters: ['Co-ordination Compounds'] },
    { key: 'df_block_elements', label: 'd and f-Block Elements', chapters: ['d and f- Block Elements'] },
    { key: 'chem_kinetics', label: 'Chemical Kinetics', chapters: ['Chemical Kinetics'] }
  ];

  const verified = {};

  for (const grp of groups) {
    const p = plan[grp.key];
    const actives = await qb.find({ subject: 'Chemistry', chapter: { $in: grp.chapters }, isActive: true }).toArray();
    const defDocs = await qb.find({ subject: 'Chemistry', chapter: { $in: grp.chapters }, isActive: false, auditStatus: 'EXCLUDED_DEFECTIVE' }).toArray();
    const remDups = await qb.countDocuments({ subject: 'Chemistry', chapter: { $in: grp.chapters }, isActive: false, auditStatus: 'EXCLUDED_DUPLICATE' });

    const dupVariants = p.validatedDupIds.flatMap((id) => {
      try { return [new ObjectId(id), String(id)]; } catch { return [String(id)]; }
    });
    const deletedStillPresent = await qb.countDocuments({ _id: { $in: dupVariants } });
    const brokenTestPaperRefs = await tpColl.countDocuments({ questions: { $in: dupVariants } });

    let oddDollar = 0, rawLatex = 0, doubleEsc = 0, llmArt = 0, badAns = 0, missingExp = 0, dupOpts = 0, dups = 0;
    const seen = new Set();
    const difficulties = { Easy: 0, Moderate: 0, Difficult: 0 };
    const subtopics = {};
    const exams = { NEET: 0, JEEMain: 0, JEEAdvanced: 0, BITSAT: 0 };

    for (const q of actives) {
      difficulties[q.difficulty] = (difficulties[q.difficulty] || 0) + 1;
      subtopics[q.subtopic] = (subtopics[q.subtopic] || 0) + 1;
      const ex = q.exam || '';
      if (/NEET/i.test(ex)) exams.NEET++;
      if (/JEE Main/i.test(ex)) exams.JEEMain++;
      if (/JEE Advanced/i.test(ex) || q.difficulty === 'Difficult') exams.JEEAdvanced++;
      if (/BITSAT/i.test(ex)) exams.BITSAT++;

      const txt = String(q.questionText || q.question || '').trim();
      const opts = Array.isArray(q.options) ? q.options : [];
      const exp = String(q.explanation || '').trim();
      if (exp.length < 10) missingExp++;

      const isNum = /numerical/i.test(q.questionType || q.type || '');
      if (!isNum) {
        if (opts.length !== 4 || new Set(opts.map((o) => String(o).trim().toLowerCase())).size < 4) dupOpts++;
        const a = q.correctAnswer ?? q.correctOptionIndex;
        if (!Number.isInteger(a) || a < 0 || a > 3) badAns++;
      }

      const all = [txt, ...opts, exp].join(' ');
      if (((all.match(/(?<!\\)\$/g) || []).length) % 2 !== 0) oddDollar++;
      const stripped = all.replace(/\$\$[\s\S]*?\$\$/g, '').replace(/\$[^$]*?\$/g, '').replace(/\\\([\s\S]*?\\\)/g, '');
      if (/\\(frac|sqrt|times|div|alpha|beta|theta|ce|mathrm|begin\{aligned\})/.test(stripped)) rawLatex++;
      if (/\\\\(frac|sqrt|times|ce|mathrm)/.test(all)) doubleEsc++;
      if (/recompute|wait,|let me|\boops\b|actually,|sorry|as an ai|options provided are incorrect|options do not match|does not match/i.test(all)) llmArt++;

      const norm = txt.replace(/^(?:Given below are two statements:.*?Reason \(R\)\.|Directions:.*?follows:|In the following questions,.*?Reason \(R\)\.)\s*/is, '').toLowerCase().replace(/[^a-z0-9]/g, '');
      if (norm.length > 15) {
        if (seen.has(norm)) dups++;
        else seen.add(norm);
      }
    }

    verified[grp.key] = {
      label: grp.label,
      activeAfterDeletion: actives.length,
      deletedDuplicates: p.validatedCount,
      deletedStillPresent,
      remainingExcludedDuplicates: remDups,
      defectiveRetained: defDocs.length,
      defectiveIds: defDocs.map((d) => String(d._id)),
      brokenTestPaperRefs,
      difficulties,
      subtopics,
      exams,
      qualityChecks: { oddDollar, rawLatex, doubleEsc, llmArt, badAns, missingExp, dupOpts, dups }
    };
  }

  fs.writeFileSync(`${SCRATCH}/final_verification_state.json`, JSON.stringify({ latexFixedCount, verified }, null, 2));
  console.log('\n=== FINAL POST-DELETION VERIFICATION ===');
  for (const [k, v] of Object.entries(verified)) {
    console.log(v.label, '| active:', v.activeAfterDeletion, '| defectiveRetained:', v.defectiveRetained, '| deletedStillPresent:', v.deletedStillPresent, '| brokenRefs:', v.brokenTestPaperRefs, '| checks:', JSON.stringify(v.qualityChecks));
  }
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
