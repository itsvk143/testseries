import dotenv from 'dotenv';
import { MongoClient, ObjectId } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

const NEW_QUESTIONS = [
  {
    slot: { testId: 'neet-MOCK-2-11', position: 74, oldId: '6b0f797fb5b64f95a2283349' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Chemical Thermodynamics',
      subtopic: 'Entropy (ΔS)',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'For the vaporization of $1\\text{ mol}$ of benzene at its normal boiling point ($353\\text{ K}$), the enthalpy of vaporization is $30.8\\text{ kJ mol}^{-1}$. What is the entropy change ($\\Delta S_{\\text{vap}}$) for this process?',
      options: [
        '$87.25\\text{ J mol}^{-1}\\text{ K}^{-1}$',
        '$0.087\\text{ J mol}^{-1}\\text{ K}^{-1}$',
        '$-87.25\\text{ J mol}^{-1}\\text{ K}^{-1}$',
        '$114.6\\text{ J mol}^{-1}\\text{ K}^{-1}$'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'At the normal boiling point ($T_b = 353\\text{ K}$), liquid and vapor are in equilibrium, so $\\Delta S_{\\text{vap}} = \\frac{\\Delta H_{\\text{vap}}}{T_b} = \\frac{30.8 \\times 1000\\text{ J mol}^{-1}}{353\\text{ K}} \\approx 87.25\\text{ J mol}^{-1}\\text{ K}^{-1}$.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  }
];

const DUP_IDS_TO_DELETE = ['6b0f797fb5b64f95a2283349'];

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const tp = db.collection('testPapers');
  const tpBak = db.collection('backup_pre_chemical_thermodynamics_dup_replace_20261202_testPapers');
  const qBak = db.collection('backup_pre_chemical_thermodynamics_dup_delete_20261202_questions');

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

  const dupVariants = DUP_IDS_TO_DELETE.flatMap((id) => [new ObjectId(id), id]);
  const remTp = await tp.countDocuments({
    $or: [{ questions: { $in: dupVariants } }, { questionIds: { $in: dupVariants } }]
  });
  if (remTp > 0) {
    throw new Error(`Still found ${remTp} testPapers referencing duplicate IDs!`);
  }

  let deletedCount = 0;
  for (const id of DUP_IDS_TO_DELETE) {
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
