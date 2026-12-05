import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const rawDocs = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/chem_bonding_raw_docs.json`, 'utf8'));

function normalizeDifficulty(d) {
  const s = String(d || '').toLowerCase();
  if (s === 'easy') return 'Easy';
  if (s === 'hard' || s === 'difficult') return 'Difficult';
  return 'Moderate';
}

function classifySubtopic(txt, existingSubtopic) {
  const all = `${txt} ${existingSubtopic || ''}`.toLowerCase();
  if (/molecular orbital|mot\b|bonding mo|antibonding|diamagnetic|paramagnetic|bond order/.test(all)) return 'Molecular Orbital Theory';
  if (/hybridi[sz]ation|sp\^?3d|sp\^?2|steric number/.test(all)) return 'Hybridisation';
  if (/vsepr|lone pair|geometry|shape of|trigonal|tetrahedral|octahedral|bent|t-shaped|see-saw|square planar/.test(all)) return 'VSEPR Theory';
  if (/hydrogen bond|h-bond|intramolecular|intermolecular/.test(all)) return 'Hydrogen Bonding';
  if (/dipole moment|polar|non-polar|vector sum/.test(all)) return 'Dipole Moment and Molecular Polarity';
  if (/fajan|lattice enthalpy|born-haber|ionic bond|polarising power|polarisability|covalent character/.test(all)) return 'Ionic Bonding';
  if (/formal charge|resonance|canonical|lewis|octet|duplet|odd-electron|expanded octet/.test(all)) return 'Kossel-Lewis Approach and Octet Rule';
  if (/sigma|pi bond|valence bond|orbital overlap|head-on|sidewise/.test(all)) return 'Valence Bond Theory';
  if (/bond length|bond angle|bond enthalpy|bond strength|bond energy/.test(all)) return 'Bond Parameters';
  return 'Covalent Bonding';
}

function assignExamTags(difficulty, type, txt) {
  const tags = new Set(['JEE_MAIN', 'BITSAT']);
  if (/assertion/i.test(type || '') || difficulty !== 'Difficult') tags.add('NEET');
  if (difficulty === 'Difficult' || /molecular orbital|dipole|resonance|formal charge|vsepr/i.test(txt)) tags.add('JEE_ADVANCED');
  return [...tags];
}

function fixLatexText(str) {
  if (!str) return str;
  let s = String(str);

  // Fix common doubled $$ on inline expressions like $\text{SnCl}_4$$ -> $\text{SnCl}_4$
  s = s.replace(/(?<!\$)\$([^$\n]+?)\$\$(?!\$)/g, '$$$1$$');
  s = s.replace(/(?<!\$)\$\$([^$\n]+?)\$(?!\$)/g, '$$$1$$');

  // Fix broken arrow outside $ like $\text{H}_3\text{N}$ \rightarrow $\text{BF}_3) -> $\text{H}_3\text{N} \rightarrow \text{BF}_3$)
  s = s.replace(/\$\s*(\\rightarrow|\\leftarrow|\\rightleftharpoons)\s*\$/g, ' $1 ');

  // Wrap bare LaTeX commands outside $...$
  const bareRe = /\\(?:frac|sqrt|ce|mathrm|text|int|lim|sum)(?:\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\})+|\\(?:times|div|alpha|beta|theta|pi|varepsilon|rightarrow|leftarrow|rightleftharpoons)\b/g;
  const parts = s.split(/(\$\$[\s\S]*?\$\$|\$[^$]*?\$)/g);
  s = parts.map((p) => {
    if ((p.startsWith('$$') && p.endsWith('$$')) || (p.startsWith('$') && p.endsWith('$'))) return p;
    return p.replace(bareRe, (m) => `$${m}$`);
  }).join('');

  // Balance odd unescaped $
  const unescaped = s.match(/(?<!\\)\$/g) || [];
  if (unescaped.length % 2 !== 0) {
    // Check if an opening $ is missing at the end or a stray $ exists
    const lastIdx = s.lastIndexOf('$');
    const after = s.slice(lastIdx + 1);
    if (after.trim().length > 0 && /\\[a-zA-Z]|[\^_=]/.test(after) && !/[.!?]$/.test(after.trim())) {
      s = s + '$';
    } else if (lastIdx >= 0) {
      // Check if closing ) was placed before $ or stray $
      s = s.slice(0, lastIdx) + s.slice(lastIdx + 1);
    }
  }
  return s;
}

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');

  let movedToPeriodicity = 0;
  let normalizedToChemBonding = 0;
  let latexFixed = 0;
  let difficultyNormalized = 0;
  const repairLog = [];

  for (const d of rawDocs) {
    const _id = new ObjectId(d._id);
    const txt = String(d.questionText || d.question || '').trim();
    const origExp = String(d.explanation || '').trim();
    const origOpts = Array.isArray(d.options) ? d.options : [];

    // Check if it's Periodicity misfiled under 'Chemical Bonding and the Periodic Table'
    if (d.chapter === 'Chemical Bonding and the Periodic Table' && /periodicity/i.test(d.subtopic || '')) {
      await qb.updateOne({ _id }, {
        $set: {
          chapter: 'Classification of Elements and Periodicity in Properties',
          updatedAt: new Date()
        }
      });
      movedToPeriodicity++;
      repairLog.push({ _id: d._id, issue: 'Periodicity question under Chemical Bonding and the Periodic Table', action: 'Re-mapped chapter to Classification of Elements and Periodicity in Properties' });
      continue;
    }

    const $set = { isActive: true, updatedAt: new Date() };
    const issues = [];

    if (d.chapter !== 'Chemical Bonding and Molecular Structure') {
      $set.chapter = 'Chemical Bonding and Molecular Structure';
      normalizedToChemBonding++;
      issues.push('Normalized chapter name');
    }

    const newDiff = normalizeDifficulty(d.difficulty);
    if (d.difficulty !== newDiff) {
      $set.difficulty = newDiff;
      difficultyNormalized++;
      issues.push(`Difficulty ${d.difficulty} -> ${newDiff}`);
    }

    $set.subtopic = classifySubtopic(txt, d.subtopic);
    $set.examTags = assignExamTags(newDiff, d.type || d.questionType, txt);

    // Fix LaTeX if needed
    const ws = validateQuestionWarnings(d, { testId: 'repair-check', position: 0 });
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
    if (issues.length > 0) {
      repairLog.push({ _id: d._id, issues });
    }
  }

  console.log({ movedToPeriodicity, normalizedToChemBonding, difficultyNormalized, latexFixed, totalLogged: repairLog.length });
  fs.writeFileSync(`${SCRATCH_DIR}/chem_bonding_repair_log.json`, JSON.stringify({ movedToPeriodicity, normalizedToChemBonding, difficultyNormalized, latexFixed, repairLog }, null, 2));

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
