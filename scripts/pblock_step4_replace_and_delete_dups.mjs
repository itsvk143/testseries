import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const findings = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/pblock_audit_findings.json`, 'utf8'));

const NEW_QUESTIONS = [
  {
    slot: { testId: 'neet-MOCK-3', position: 46, oldId: '6b0f67c594aa8fe8456e652e' },
    doc: {
      subject: 'Chemistry',
      chapter: 'P-Block Elements',
      subtopic: 'Oxoacids of phosphorus, sulfur, and halogens',
      difficulty: 'Easy',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which oxoacid of phosphorus contains a direct $\\text{P}-\\text{P}$ covalent bond?',
      options: ['Hypophosphoric acid ($\\text{H}_4\\text{P}_2\\text{O}_6$)', 'Pyrophosphoric acid ($\\text{H}_4\\text{P}_2\\text{O}_7$)', 'Orthophosphoric acid ($\\text{H}_3\\text{PO}_4$)', 'Metaphosphoric acid ($\\text{HPO}_3$)'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'In hypophosphoric acid ($\\text{H}_4\\text{P}_2\\text{O}_6$), the two phosphorus atoms are directly linked via a $\\text{P}-\\text{P}$ bond, with each phosphorus bonded to one $=\\text{O}$ and two $-\\text{OH}$ groups.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'jee-mains-SUNDAY-2027-Dec-19', position: 36, oldId: '6a9905bbb0967d640433313b' },
    doc: {
      subject: 'Chemistry',
      chapter: 'P-Block Elements',
      subtopic: 'Group 13 to Group 18 electronic configuration',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Why is the $+1$ oxidation state more stable than the $+3$ oxidation state for thallium ($\\text{Tl}$, $Z = 81$)?',
      options: [
        'Poor shielding of the $6s^2$ electrons by intervening $4f$ and $5d$ electrons (inert pair effect)',
        'Complete absence of $p$-electrons in the valence shell of thallium',
        'Thallium has a smaller atomic radius than boron',
        'Formation of strong $p\\pi\\text{--}p\\pi$ multiple bonds in $\\text{Tl}^+$'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Due to poor shielding by the $4f^{14}$ and $5d^{10}$ subshells in thallium, the $6s^2$ valence electrons experience a higher effective nuclear charge and remain reluctant to participate in bonding (inert pair effect), stabilizing $\\text{Tl}^+$ over $\\text{Tl}^{3+}$.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'neet-SUNDAY-2026-Mar-22', position: 73, oldId: '6a9905bbb0967d6404333117' },
    doc: {
      subject: 'Chemistry',
      chapter: 'P-Block Elements',
      subtopic: 'Group 13 to Group 18 electronic configuration',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Why does chlorine have a more negative electron gain enthalpy than fluorine?',
      options: [
        'Fluorine’s small $2p$ subshell experiences stronger interelectronic repulsion when an extra electron is added',
        'Chlorine has a higher electronegativity than fluorine on the Pauling scale',
        'Fluorine has vacant $2d$ orbitals that destabilize the fluoride ion',
        'Chlorine has a smaller atomic radius than fluorine'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Because fluorine is very small, its $2p$ orbitals are compact and suffer strong interelectronic repulsion with the incoming electron. Chlorine’s larger $3p$ orbitals accommodate the added electron with less repulsion, giving a more negative $\\Delta_{eg}H$.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'neet-CT-2026-Aug-26', position: 46, oldId: '6a9905bbb0967d6404333141' },
    doc: {
      subject: 'Chemistry',
      chapter: 'P-Block Elements',
      subtopic: 'Group 13 to Group 18 electronic configuration',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Why does $\\text{SiCl}_4$ undergo rapid hydrolysis with water whereas $\\text{CCl}_4$ is completely inert toward hydrolysis at room temperature?',
      options: [
        'Silicon has energetically accessible vacant $3d$ orbitals to accept a lone pair from water, whereas carbon lacks $d$-orbitals',
        '$\\text{C}-\\text{Cl}$ bonds are purely ionic whereas $\\text{Si}-\\text{Cl}$ bonds are nonpolar',
        'Carbon has a larger atomic radius than silicon, blocking water approach',
        '$\\text{CCl}_4$ forms a protective polymeric layer in water'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Silicon can expand its octet using vacant $3d$ orbitals to coordinate with $\\text{H}_2\\text{O}$ and form $\\text{Si(OH)}_4 + 4\\text{HCl}$. Carbon has no $2d$ orbitals and is sterically shielded in $\\text{CCl}_4$.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'neet-SUNDAY-2026-Jan-11', position: 89, oldId: '6a9905bbb0967d6404333131' },
    doc: {
      subject: 'Chemistry',
      chapter: 'P-Block Elements',
      subtopic: 'Group 13 to Group 18 electronic configuration',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which noble gas has the highest first ionization enthalpy in Group 18?',
      options: ['Helium ($\\text{He}$)', 'Neon ($\\text{Ne}$)', 'Argon ($\\text{Ar}$)', 'Xenon ($\\text{Xe}$)'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Helium has the smallest atomic radius and a filled $1s^2$ shell closest to the nucleus, giving it the highest first ionization enthalpy ($2372\\text{ kJ mol}^{-1}$) of all elements.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'neet-SUNDAY-2026-Dec-13', position: 76, oldId: '6a9905bbb0967d6404333119' },
    doc: {
      subject: 'Chemistry',
      chapter: 'P-Block Elements',
      subtopic: 'Group 13 to Group 18 electronic configuration',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which element of Group 15 shows the greatest tendency for catenation?',
      options: ['Phosphorus ($\\text{P}$)', 'Nitrogen ($\\text{N}$)', 'Arsenic ($\\text{As}$)', 'Bismuth ($\\text{Bi}$)'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'In Group 15, the $\\text{N}-\\text{N}$ single bond is weak due to high interelectronic repulsion between non-bonding lone pairs on small nitrogen atoms. Hence phosphorus shows greater catenation (e.g., $\\text{P}_4$) than nitrogen.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'neet-SUNDAY-2026-Dec-13', position: 78, oldId: '6a9905bbb0967d640433312e' },
    doc: {
      subject: 'Chemistry',
      chapter: 'P-Block Elements',
      subtopic: 'Group 13 to Group 18 electronic configuration',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Why does fluorine exhibit only a $-1$ oxidation state in its compounds, whereas other halogens also exhibit $+1, +3, +5,$ and $+7$ oxidation states?',
      options: [
        'Fluorine is the most electronegative element and lacks vacant $d$-orbitals in its valence shell',
        'Fluorine has the lowest bond dissociation enthalpy among halogens',
        'Fluorine forms only ionic compounds with metals',
        'Fluorine has a $2s^2 2p^6$ ground-state configuration'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Being the most electronegative element, fluorine cannot lose electrons to any other element, and having no $2d$ orbitals ($n = 2$), it cannot expand its octet to positive oxidation states.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  }
];

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const tp = db.collection('testPapers');
  const tpBak = db.collection('backup_pre_pblock_audit_repair_20261203_test_mappings');
  const qBak = db.collection('backup_pre_pblock_dup_delete_20261203_questions');

  const insertedMappings = [];
  for (const item of NEW_QUESTIONS) {
    const ws = validateQuestionWarnings(item.doc, { testId: item.slot.testId, position: item.slot.position });
    if (ws.length > 0) {
      throw new Error(`New question for ${item.slot.testId} pos ${item.slot.position} has warnings: ${JSON.stringify(ws)}`);
    }

    const now = new Date();
    const res = await qb.insertOne({ ...item.doc, createdAt: now, updatedAt: now });
    const newId = res.insertedId;

    const paper = await tp.findOne({ testId: item.slot.testId });
    if (!paper) throw new Error(`testPaper ${item.slot.testId} not found`);

    if (!(await tpBak.findOne({ origObjectId: paper._id }))) {
      const { _id, ...rest } = paper;
      await tpBak.insertOne({ ...rest, origObjectId: _id, backedUpAt: now });
    }

    const idx = item.slot.position - 1;
    const questionsArr = [...(paper.questions || [])];
    if (String(questionsArr[idx]) !== item.slot.oldId) {
      throw new Error(`Mismatch at ${item.slot.testId} pos ${item.slot.position}: expected ${item.slot.oldId}, found ${questionsArr[idx]}`);
    }
    questionsArr[idx] = newId;

    const updateSet = { questions: questionsArr, updatedAt: now };
    if (Array.isArray(paper.questionIds) && String(paper.questionIds[idx]) === item.slot.oldId) {
      const qIdsArr = [...paper.questionIds];
      qIdsArr[idx] = newId;
      updateSet.questionIds = qIdsArr;
    }

    await tp.updateOne({ _id: paper._id }, { $set: updateSet });
    insertedMappings.push({ ...item.slot, newId: String(newId) });
  }

  // Delete only true MCQ duplicate records (exclude the 6 valid NUMERICAL questions)
  const dupIdsToDelete = [];
  for (const g of findings.dupGroups) {
    for (const item of g.deleteItems) {
      if (String(item.type).toUpperCase() !== 'NUMERICAL') {
        dupIdsToDelete.push(item.deleteId);
      }
    }
  }

  const dupVariants = dupIdsToDelete.flatMap((id) => [new ObjectId(id), id]);
  const remTp = await tp.countDocuments({
    $or: [{ questions: { $in: dupVariants } }, { questionIds: { $in: dupVariants } }]
  });
  if (remTp > 0) {
    throw new Error(`Still found ${remTp} testPapers referencing duplicate IDs!`);
  }

  let deletedCount = 0;
  for (const id of dupIdsToDelete) {
    const oid = new ObjectId(id);
    const doc = await qb.findOne({ _id: oid });
    if (doc) {
      if (!(await qBak.findOne({ origObjectId: oid }))) {
        const { _id, ...rest } = doc;
        await qBak.insertOne({ ...rest, origObjectId: _id, backedUpAt: new Date() });
      }
      const del = await qb.deleteOne({ _id: oid });
      deletedCount += del.deletedCount;
    }
  }

  console.log({
    newQuestionsInsertedAndMapped: insertedMappings.length,
    remainingTpRefsToDeletedIds: remTp,
    duplicatesDeleted: deletedCount,
    insertedMappings
  });

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
