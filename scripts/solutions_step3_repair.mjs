import dotenv from 'dotenv';
import { MongoClient } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

function inferSubtopic(text) {
  const t = text.toLowerCase();
  if (/van\s*'?\s*t hoff|abnormal molar mass|degree of dissociation|degree of association|dimeriz|electrolyte/.test(t)) return "Van 't Hoff factor and abnormal molar mass";
  if (/osmotic|isotonic|hypertonic|hypotonic|reverse osmosis/.test(t)) return 'Osmotic pressure and reverse osmosis';
  if (/henry|solubility of gas/.test(t)) return "Henry's law and solubility of gases";
  if (/ideal|non-ideal|azeotrope|positive deviation|negative deviation/.test(t)) return 'Ideal/non-ideal solutions';
  if (/raoult|vapour pressure|vapor pressure/.test(t)) return "Raoult's law";
  if (/boiling point|freezing point|ebullioscopic|cryoscopic|colligative/.test(t)) return 'Colligative properties';
  return 'Concentration terms';
}

const SPECIFIC_FIXES = {
  '6a9e27bdd22f5162baf18f32': {
    options: ['6 ppm', '3 ppm', '1.5 ppm', '12 ppm'],
    correctAnswer: 0,
    correctOption: 'a'
  },
  '6a990183204545fcda1d8cda': {
    options: ['0.10 M', '0.05 M', '0.20 M', '0.50 M'],
    correctAnswer: 0,
    correctOption: 'a'
  },
  '6a72f97ab0179203eda8395a': {
    question: 'A $0.1\\text{ M}$ solution of $\\text{KCl}$ is $90\\%$ ionized. What is the osmotic pressure of this solution at $27^\\circ\\text{C}$?',
    explanation: "Osmotic pressure $\\pi = iCRT$, where $i = 1 + \\alpha(n-1) = 1 + 0.9(2-1) = 1.9$. Thus $\\pi = 1.9 \\times 0.1 \\times 0.0821 \\times 300 \\approx 4.68\\text{ atm}$."
  },
  '6a72f971b0179203eda838cb': {
    options: ['$-0.186^\\circ\\text{C}$', '$-0.242^\\circ\\text{C}$', '$-0.558^\\circ\\text{C}$', '$-0.130^\\circ\\text{C}$']
  },
  '6a98e5b5910bb37b0e5582b7': {
    question: 'A $1.0\\text{ m}$ solution of a non-electrolyte has a freezing point of $-1.86^\\circ\\text{C}$. What is the expected freezing point of a $1.0\\text{ m}$ solution of $\\text{NaCl}$ (assuming complete dissociation)?',
    options: ['$-0.93^\\circ\\text{C}$', '$-1.86^\\circ\\text{C}$', '$-3.72^\\circ\\text{C}$', '$-0.465^\\circ\\text{C}$']
  },
  '6a98e5b5910bb37b0e5582b5': {
    question: 'The boiling point of pure water is $100^\\circ\\text{C}$ at $1\\text{ atm}$. If a non-volatile solute is added, the new boiling point will be:',
    options: ['Exactly $100^\\circ\\text{C}$', 'Greater than $100^\\circ\\text{C}$', 'Less than $100^\\circ\\text{C}$', "Dependent on the solute's color"]
  },
  '6a98e5b0910bb37b0e55829a': {
    options: ['0.1 M', '0.25 M', '4.0 M', '2.5 M'],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: 'Molarity is moles of solute per liter of solution. Moles of $\\text{NaCl} = \\frac{58.44\\text{ g}}{58.44\\text{ g/mol}} = 1\\text{ mol}$. Volume $= 250\\text{ mL} = 0.250\\text{ L}$. Therefore, $\\text{Molarity} = \\frac{1\\text{ mol}}{0.250\\text{ L}} = 4.0\\text{ M}$.'
  },
  '6a72f971b0179203eda838cc': {
    question: 'Which of the following $0.1\\text{ M}$ aqueous solutions will exert the highest osmotic pressure at $25^\\circ\\text{C}$?'
  }
};

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');

  const docs = await qb.find({
    subject: 'Chemistry',
    chapter: { $regex: /^solutions?$/i }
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

  const afterDocs = await qb.find({ subject: 'Chemistry', chapter: 'Solutions' }).toArray();
  let remainingWarnings = 0;
  for (const d of afterDocs) {
    const ws = validateQuestionWarnings(d, { testId: 'solutions-post-repair', position: 0 });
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
