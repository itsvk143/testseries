import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const rawDocs = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/basic_concepts_raw_docs.json`, 'utf8'));

function normalizeDifficulty(d) {
  const s = String(d || '').toLowerCase();
  if (s === 'easy') return 'Easy';
  if (s === 'hard' || s === 'difficult') return 'Difficult';
  return 'Moderate';
}

function classifySubtopic(txt, existingSubtopic) {
  const all = `${txt} ${existingSubtopic || ''}`.toLowerCase();
  if (/limiting reagent|excess reagent|percentage yield|purity|impure/.test(all)) return 'Limiting Reagent and Advanced Stoichiometry';
  if (/stoichiometr|balanced equation|combust|volume of.*produced|mass of.*produced/.test(all)) return 'Stoichiometry and Stoichiometric Calculations';
  if (/molarity|molality|mole fraction|ppm|dilution|mass percentage|volume percentage|normality/.test(all)) return 'Concentration Terms';
  if (/empirical formula|molecular formula/.test(all)) return 'Empirical Formula and Molecular Formula';
  if (/percentage composition|percent.*by mass|% by mass/.test(all)) return 'Percentage Composition';
  if (/average atomic mass|isotop|atomic mass|molecular mass|formula mass|amu|unified mass/.test(all)) return 'Atomic Mass and Molecular Mass';
  if (/conservation of mass|definite proportion|multiple proportion|gay-lussac|avogadro.?s law|chemical combination/.test(all)) return 'Laws of Chemical Combination';
  if (/dalton/.test(all)) return "Dalton's Atomic Theory";
  if (/significant figure|scientific notation|si unit|dimensional|precision|accuracy/.test(all)) return 'Properties of Matter and Their Measurement';
  if (/homogeneous|heterogeneous|element|compound|mixture|nature of matter/.test(all)) return 'Nature of Matter';
  return 'Mole Concept and Molar Mass';
}

function assignExamTags(difficulty, type, txt) {
  const tags = new Set(['JEE_MAIN', 'BITSAT']);
  if (/assertion/i.test(type || '') || difficulty !== 'Difficult') tags.add('NEET');
  if (difficulty === 'Difficult' || /limiting|purity|yield|isotop|molality|mole fraction/i.test(txt)) tags.add('JEE_ADVANCED');
  return [...tags];
}

function fixLatexText(str) {
  if (!str) return str;
  let s = String(str);
  s = s.replace(/(?<!\$)\$([^$\n]+?)\$\$(?!\$)/g, '$$$1$$');
  s = s.replace(/(?<!\$)\$\$([^$\n]+?)\$(?!\$)/g, '$$$1$$');
  s = s.replace(/\$\s*(\\rightarrow|\\leftarrow|\\rightleftharpoons)\s*\$/g, ' $1 ');

  const bareRe = /\\(?:frac|sqrt|ce|mathrm|text|int|lim|sum)(?:\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\})+|\\(?:times|div|alpha|beta|theta|pi|varepsilon|rightarrow|leftarrow|rightleftharpoons)\b/g;
  const parts = s.split(/(\$\$[\s\S]*?\$\$|\$[^$]*?\$)/g);
  s = parts.map((p) => {
    if ((p.startsWith('$$') && p.endsWith('$$')) || (p.startsWith('$') && p.endsWith('$'))) return p;
    return p.replace(bareRe, (m) => `$${m}$`);
  }).join('');

  const unescaped = s.match(/(?<!\\)\$/g) || [];
  if (unescaped.length % 2 !== 0) {
    const lastIdx = s.lastIndexOf('$');
    const after = s.slice(lastIdx + 1);
    if (after.trim().length > 0 && /\\[a-zA-Z]|[\^_=]/.test(after) && !/[.!?]$/.test(after.trim())) {
      s = s + '$';
    } else if (lastIdx >= 0) {
      s = s.slice(0, lastIdx) + s.slice(lastIdx + 1);
    }
  }
  return s;
}

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const qb = client.db().collection('questionBank');

  let difficultyNormalized = 0;
  let latexFixed = 0;
  const repairLog = [];

  for (const d of rawDocs) {
    const _id = new ObjectId(d._id);
    const txt = String(d.questionText || d.question || '').trim();
    const origExp = String(d.explanation || '').trim();
    const origOpts = Array.isArray(d.options) ? d.options : [];

    const $set = { isActive: true, updatedAt: new Date() };
    const issues = [];

    const newDiff = normalizeDifficulty(d.difficulty);
    if (d.difficulty !== newDiff) {
      $set.difficulty = newDiff;
      difficultyNormalized++;
      issues.push(`Difficulty ${d.difficulty} -> ${newDiff}`);
    }

    $set.subtopic = classifySubtopic(txt, d.subtopic);
    $set.examTags = assignExamTags(newDiff, d.type || d.questionType, txt);

    const ws = validateQuestionWarnings(d, { testId: 'basic-concepts-repair', position: 0 });
    if (ws.length > 0) {
      const newQ = fixLatexText(txt);
      const newExp = fixLatexText(origExp);
      const newOpts = origOpts.map((o) => (typeof o === 'string' ? fixLatexText(o) : o));
      if (newQ !== txt) {
        if (d.questionText !== undefined) $set.questionText = newQ;
        else $set.question = newQ;
      }
      if (newExp !== origExp) $set.explanation = newExp;
      if (JSON.stringify(newOpts) !== JSON.stringify(origOpts)) $set.options = newOpts;
      latexFixed++;
      issues.push(`Fixed ${ws.map((w) => w.ruleName).join(', ')}`);
    }

    await qb.updateOne({ _id }, { $set });
    if (issues.length > 0) repairLog.push({ _id: d._id, issues });
  }

  console.log({ totalProcessed: rawDocs.length, difficultyNormalized, latexFixed, totalLogged: repairLog.length });
  fs.writeFileSync(`${SCRATCH_DIR}/basic_concepts_repair_log.json`, JSON.stringify({ difficultyNormalized, latexFixed, repairLog }, null, 2));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
