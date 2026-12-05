import dotenv from 'dotenv';
import { MongoClient } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

function inferSubtopic(text) {
  const t = text.toLowerCase();
  if (/hess|thermochemical equation|sum of.*enthalp/.test(t)) return "Hess's law of constant heat summation";
  if (/gibbs|free energy|\\delta g|dg\b/.test(t)) return 'Gibbs free energy (ΔG)';
  if (/spontan|non-spontan/.test(t)) return 'Spontaneity';
  if (/entropy|\\delta s|ds\b|disorder|second law/.test(t)) return 'Entropy (ΔS)';
  if (/heat capacity|specific heat|molar heat|c_p|c_v|cp\s*-|calorimet/.test(t)) return 'Heat capacity (Cp, Cv) and relation Cp - Cv = R';
  if (/isothermal|adiabatic|reversible.*expansion|irreversible.*expansion|work done/.test(t)) return 'Work done in isothermal and adiabatic expansions';
  if (/enthalpy|\\delta h|dh\b|bond energy|bond dissociation|formation|combustion|neutrali|atomisation|vaporization/.test(t)) return 'Enthalpy (ΔH)';
  return 'First law of thermodynamics';
}

const SPECIFIC_FIXES = {
  '6a72f997b0179203eda83b03': {
    question: 'For the reaction $\\text{H}_2\\text{(g)} + \\frac{1}{2}\\text{O}_2\\text{(g)} \\rightarrow \\text{H}_2\\text{O(l)}$, the enthalpy change ($\\Delta H$) is $-285.8\\ \\text{kJ/mol}$. What is the approximate change in internal energy ($\\Delta U$) for this reaction at $298\\ \\text{K}$ and $1\\ \\text{atm}$?',
    options: ['$-285.8\\ \\text{kJ/mol}$', '$-282.1\\ \\text{kJ/mol}$', '$-287.0\\ \\text{kJ/mol}$', '$-283.3\\ \\text{kJ/mol}$'],
    correctAnswer: 1,
    correctOption: 'b'
  },
  '6a98fa97b89acd4c6047d27c': {
    question: 'Given the following reactions:\n(1) $\\text{C(s)} + \\frac{1}{2}\\text{O}_2\\text{(g)} \\rightarrow \\text{CO(g)} \\quad \\Delta H = -110.5\\ \\text{kJ/mol}$\n(2) $\\text{CO(g)} + \\frac{1}{2}\\text{O}_2\\text{(g)} \\rightarrow \\text{CO}_2\\text{(g)} \\quad \\Delta H = -283.0\\ \\text{kJ/mol}$\nWhat is the enthalpy change for the reaction: $\\text{C(s)} + \\text{O}_2\\text{(g)} \\rightarrow \\text{CO}_2\\text{(g)}$?',
    explanation: 'By adding reaction (1) and reaction (2) together, we get the desired reaction: $\\text{C(s)} + \\text{O}_2\\text{(g)} \\rightarrow \\text{CO}_2\\text{(g)}$. The enthalpy change is the sum of the individual enthalpy changes: $-110.5\\text{ kJ/mol} + (-283.0\\text{ kJ/mol}) = -393.5\\text{ kJ/mol}$.'
  },
  '6a98fa97b89acd4c6047d281': {
    explanation: 'Reversing reaction (1) gives $\\text{SO}_2\\text{(g)} \\rightarrow \\text{S(s)} + \\text{O}_2\\text{(g)}$ with $\\Delta H = +297\\text{ kJ}$. Dividing reaction (2) by $2$ gives $\\text{S(s)} + \\frac{3}{2}\\text{O}_2\\text{(g)} \\rightarrow \\text{SO}_3\\text{(g)}$ with $\\Delta H = -792 / 2 = -396\\text{ kJ}$. Adding these two gives $\\text{SO}_2\\text{(g)} + \\frac{1}{2}\\text{O}_2\\text{(g)} \\rightarrow \\text{SO}_3\\text{(g)}$ with $\\Delta H = 297 - 396 = -99\\text{ kJ}$.'
  },
  '6a98e5a7910bb37b0e55827a': {
    question: 'The enthalpy change for the vaporization of water at $100^\\circ\\text{C}$ is $\\Delta H_{\\text{vap}} = +40.7\\text{ kJ/mol}$. What does this value represent?'
  }
};

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');

  const docs = await qb.find({
    subject: 'Chemistry',
    chapter: { $regex: /thermodynamics|thermochemistry/i }
  }).toArray();

  let diffNorm = 0;
  let activeSet = 0;
  let tagsSet = 0;
  let subtopicSet = 0;
  let specificFixed = 0;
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
    if (!d.subtopic || !String(d.subtopic).trim()) {
      updates.subtopic = inferSubtopic(`${d.question || d.questionText || ''} ${d.explanation || ''}`);
      subtopicSet++;
    }
    const idStr = String(d._id);
    if (SPECIFIC_FIXES[idStr]) {
      Object.assign(updates, SPECIFIC_FIXES[idStr]);
      if (SPECIFIC_FIXES[idStr].question && d.questionText) {
        updates.questionText = SPECIFIC_FIXES[idStr].question;
      }
      specificFixed++;
    }

    if (Object.keys(updates).length > 0) {
      updates.updatedAt = new Date();
      await qb.updateOne({ _id: d._id }, { $set: updates });
      docsModified++;
    }
  }

  const afterDocs = await qb.find({ subject: 'Chemistry', chapter: 'Chemical Thermodynamics' }).toArray();
  let remainingWarnings = 0;
  for (const d of afterDocs) {
    const ws = validateQuestionWarnings(d, { testId: 'thermo-post-repair', position: 0 });
    if (ws.length > 0) remainingWarnings++;
  }

  console.log({
    totalChecked: docs.length,
    docsModified,
    diffNorm,
    activeSet,
    tagsSet,
    subtopicSet,
    specificFixed,
    remainingWarnings
  });

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
