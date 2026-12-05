import dotenv from 'dotenv';
import { MongoClient, ObjectId } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

const NEW_QUESTIONS = [
  {
    slot: { testId: 'neet-MOCK-2', position: 72, oldId: '6b0f66d1668ca4acdddde2c8' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Hydrocarbons',
      subtopic: 'Ozonolysis and oxidation of alkenes',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'An alkene $X$ ($\\text{C}_7\\text{H}_{14}$) on reductive ozonolysis ($\\text{O}_3$, followed by $\\text{Zn}/\\text{H}_2\\text{O}$) yields propanone and butanal in equimolar amounts. What is the IUPAC name of alkene $X$?',
      options: ['2-methylhex-2-ene', '2-methylhex-3-ene', '3-methylhex-2-ene', 'hept-3-ene'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'Reductive ozonolysis cleaves the $\\text{C}=\\text{C}$ double bond and replaces it with $\\text{C}=\\text{O}$ on each fragment. Joining the carbonyl carbons of propanone ($(\\text{CH}_3)_2\\text{C}=\\text{O}$) and butanal ($\\text{O}=\\text{CHCH}_2\\text{CH}_2\\text{CH}_3$) gives $(\\text{CH}_3)_2\\text{C}=\\text{CHCH}_2\\text{CH}_2\\text{CH}_3$, whose IUPAC name is 2-methylhex-2-ene.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'jee-mains-SUNDAY-2027-Apr-25', position: 32, oldId: '6b0f66d1668ca4acdddde2c8' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Hydrocarbons',
      subtopic: 'Electrophilic aromatic substitution (nitration, halogenation, Friedel-Crafts)',
      difficulty: 'Difficult',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'When $1$-chloropropane ($\\text{CH}_3\\text{CH}_2\\text{CH}_2\\text{Cl}$) reacts with excess benzene in the presence of anhydrous $\\text{AlCl}_3$, what is the major organic product formed?',
      options: ['Isopropylbenzene (cumene)', '$n$-Propylbenzene', '1,2-Dipropylbenzene', 'Allylbenzene'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'In Friedel–Crafts alkylation, $1$-chloropropane with $\\text{AlCl}_3$ initially forms the primary $n$-propyl carbocation ($\\text{CH}_3\\text{CH}_2\\text{CH}_2^+$), which rapidly undergoes a $1,2$-hydride shift to the more stable secondary isopropyl carbocation ($(\\text{CH}_3)_2\\text{CH}^+$). Electrophilic attack on benzene therefore yields isopropylbenzene (cumene) as the major product.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  }
];

const DUP_IDS_TO_DELETE = ['6b0f66d1668ca4acdddde2c8'];

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const tp = db.collection('testPapers');
  const tpBak = db.collection('backup_pre_hydrocarbons_dup_replace_20261202_testPapers');
  const qBak = db.collection('backup_pre_hydrocarbons_dup_delete_20261202_questions');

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
