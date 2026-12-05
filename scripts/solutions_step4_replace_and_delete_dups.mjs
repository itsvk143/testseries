import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const findings = JSON.parse(fs.readFileSync(`${SCRATCH_DIR}/solutions_audit_findings.json`, 'utf8'));

const EXCLUDE_FROM_DELETION = new Set(['6a9e21376947c9168a0a6eb6']);

const NEW_QUESTIONS = [
  {
    slot: { testId: 'neet-MOCK-10', position: 61, oldId: '6b0f6f440b043740bd5d14b1' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Solutions',
      subtopic: 'Colligative properties',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'What mass of ethylene glycol ($\\text{C}_2\\text{H}_6\\text{O}_2$, molar mass $= 62\\text{ g mol}^{-1}$) must be added to $500\\text{ g}$ of water to lower its freezing point to $-3.72^\\circ\\text{C}$? ($K_f$ for water $= 1.86\\text{ K kg mol}^{-1}$)',
      options: ['$62\\text{ g}$', '$31\\text{ g}$', '$124\\text{ g}$', '$93\\text{ g}$'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Depression in freezing point $\\Delta T_f = 0 - (-3.72) = 3.72\\text{ K}$. Using $\\Delta T_f = K_f \\cdot m = K_f \\cdot \\frac{w_2}{M_2 \\times w_1(\\text{kg})}$, we have $3.72 = 1.86 \\times \\frac{w_2}{62 \\times 0.5}$, which gives $w_2 = \\frac{3.72 \\times 62 \\times 0.5}{1.86} = 62\\text{ g}$.',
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
  const tpBak = db.collection('backup_pre_solutions_dup_replace_20261202_testPapers');
  const qBak = db.collection('backup_pre_solutions_dup_delete_20261202_questions');

  // 1. Fix remaining explanation LaTeX on 6a98e5b5910bb37b0e5582b7
  await qb.updateOne(
    { _id: new ObjectId('6a98e5b5910bb37b0e5582b7') },
    {
      $set: {
        explanation: 'For a $1.0\\text{ m}$ non-electrolyte solution, $\\Delta T_f = 1.86^\\circ\\text{C}$. For $1.0\\text{ m}$ $\\text{NaCl}$ (which dissociates into $2$ ions, $i = 2$), $\\Delta T_f = 2 \\times 1.86 = 3.72^\\circ\\text{C}$, giving a freezing point of $-3.72^\\circ\\text{C}$.',
        updatedAt: new Date()
      }
    }
  );

  // 2. Collect confirmed duplicate IDs to delete
  const dupIdsToDelete = [];
  for (const g of findings.dupGroups) {
    for (const item of g.deleteItems) {
      if (!EXCLUDE_FROM_DELETION.has(item.deleteId)) {
        dupIdsToDelete.push(item.deleteId);
      }
    }
  }

  // 3. Validate & insert replacement question, and update testPapers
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

  // 4. Verify 0 remaining testPapers references on all dupIdsToDelete
  const dupVariants = dupIdsToDelete.flatMap((id) => [new ObjectId(id), id]);
  const remTp = await tp.countDocuments({
    $or: [{ questions: { $in: dupVariants } }, { questionIds: { $in: dupVariants } }]
  });
  if (remTp > 0) {
    throw new Error(`Still found ${remTp} testPapers referencing duplicate IDs!`);
  }

  // 5. Backup & permanently delete confirmed duplicates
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
    fixedRemainingExplanationLatex: '6a98e5b5910bb37b0e5582b7',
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
