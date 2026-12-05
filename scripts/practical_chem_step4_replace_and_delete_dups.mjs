import dotenv from 'dotenv';
import { MongoClient, ObjectId } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

const NEW_QUESTIONS = [
  {
    slot: { testId: 'neet-SUBTOPIC-Chemistry-Purification', position: 31, oldId: '6a98e640910bb37b0e558578' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Principles Related to Practical Chemistry',
      subtopic: 'Purification methods',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Which purification technique is used to separate a mixture of two miscible liquids whose boiling points differ by less than $20\\text{ K}$ (for example, acetone and methanol)?',
      options: ['Fractional distillation', 'Simple distillation', 'Steam distillation', 'Sublimation'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'When the difference in boiling points of two miscible liquids is small (less than $20\\text{--}25\\text{ K}$), a fractionating column is used in fractional distillation to achieve repeated condensation and vaporization for effective separation.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'jee-mains-SUBTOPIC-Chemistry-Bohr’s-model', position: 14, oldId: '6a98e640910bb37b0e558578' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Principles Related to Practical Chemistry',
      subtopic: 'Purification methods',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Aniline is purified from a mixture containing non-volatile impurities by steam distillation. Why is steam distillation suitable for aniline?',
      options: [
        'Aniline is steam-volatile and immiscible with water, so it distills below its normal boiling point',
        'Aniline is completely miscible with water and has a boiling point below $373\\text{ K}$',
        'Aniline undergoes sublimation when heated with steam',
        'Aniline reacts reversibly with steam to form a volatile salt'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Steam distillation separates substances that are steam-volatile and immiscible with water. The mixture boils when the sum of the vapour pressures of water ($p_1$) and aniline ($p_2$) equals atmospheric pressure, allowing aniline to distill below $373\\text{ K}$ without decomposition.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'jee-mains-SUBTOPIC-Chemistry-Purification', position: 16, oldId: '6a98e640910bb37b0e558578' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Principles Related to Practical Chemistry',
      subtopic: 'Purification methods',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'Glycerol is separated from spent lye in the soap industry using which distillation method to prevent its decomposition at its normal boiling point ($563\\text{ K}$)?',
      options: [
        'Distillation under reduced pressure (vacuum distillation)',
        'Simple distillation at $1\\text{ atm}$',
        'Steam distillation',
        'Fractional crystallization'
      ],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Glycerol has a very high normal boiling point ($563\\text{ K}$) at which it decomposes. Lowering the external pressure reduces its boiling point, allowing it to be distilled cleanly under reduced pressure without thermal decomposition.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'neet-SUBTOPIC-Purification-methods', position: 1, oldId: '6a98e640910bb37b0e558578' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Principles Related to Practical Chemistry',
      subtopic: 'Purification methods',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'In column chromatography, a mixture of components $A$, $B$, and $C$ is separated over an alumina column. If component $A$ elutes first and component $C$ elutes last, what is the order of their adsorption strength on alumina?',
      options: ['$C > B > A$', '$A > B > C$', '$B > A > C$', '$A = B = C$'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'In adsorption chromatography, the most weakly adsorbed component moves fastest with the mobile phase and elutes first ($A$), whereas the most strongly adsorbed component moves slowest and elutes last ($C$). Hence the adsorption order is $C > B > A$.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  }
];

const DUP_IDS_TO_DELETE = ['6a98e640910bb37b0e558578'];

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const tp = db.collection('testPapers');
  const tpBak = db.collection('backup_pre_practical_chemistry_audit_repair_20261202_test_mappings');
  const qBak = db.collection('backup_pre_practical_chemistry_dup_delete_20261202_questions');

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
