import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';

const REPLACEMENTS = [
  {
    commercialId: 'CHEM-BASIC-REP-20261202-01',
    oldDupId: '6a72f96fb0179203eda838b3',
    testId: 'jee-mains-MOCK-3',
    position: 29,
    subject: 'Chemistry',
    chapter: 'Some Basic Concepts in Chemistry',
    subtopic: 'Mole Concept and Molar Mass',
    difficulty: 'Easy',
    type: 'MCQ',
    examType: 'jee-mains',
    exam: 'JEE Main',
    examTags: ['NEET', 'JEE_MAIN', 'BITSAT'],
    question: 'How many moles of oxygen atoms are present in $24.5\\text{ g}$ of $\\text{H}_2\\text{SO}_4$? (Molar mass of $\\text{H}_2\\text{SO}_4 = 98\\text{ g mol}^{-1}$)',
    options: ['$0.25\\text{ mol}$', '$0.50\\text{ mol}$', '$1.00\\text{ mol}$', '$4.00\\text{ mol}$'],
    correctAnswer: 2,
    correctOption: 'c',
    explanation: 'Number of moles of $\\text{H}_2\\text{SO}_4 = \\frac{\\text{Mass}}{\\text{Molar mass}} = \\frac{24.5}{98} = 0.25\\text{ mol}$. Since each molecule of $\\text{H}_2\\text{SO}_4$ contains $4$ oxygen atoms, moles of $\\text{O}$ atoms $= 4 \\times 0.25 = 1.00\\text{ mol}$.'
  },
  {
    commercialId: 'CHEM-BASIC-REP-20261202-02',
    oldDupId: '6a72f96fb0179203eda838b3',
    testId: 'jee-mains-CHAPTER-Chemistry-Some-Basic-Concepts-of-Chemistry-11-TEST-2',
    position: 9,
    subject: 'Chemistry',
    chapter: 'Some Basic Concepts in Chemistry',
    subtopic: 'Mole Concept and Molar Mass',
    difficulty: 'Easy',
    type: 'MCQ',
    examType: 'jee-mains',
    exam: 'JEE Main',
    examTags: ['NEET', 'JEE_MAIN', 'BITSAT'],
    question: 'What is the mass of $3.011 \\times 10^{22}$ molecules of $\\text{CO}_2$? (Molar mass of $\\text{CO}_2 = 44\\text{ g mol}^{-1}$, $N_A = 6.022 \\times 10^{23}\\text{ mol}^{-1}$)',
    options: ['$1.1\\text{ g}$', '$2.2\\text{ g}$', '$4.4\\text{ g}$', '$22\\text{ g}$'],
    correctAnswer: 1,
    correctOption: 'b',
    explanation: 'Number of moles $n = \\frac{N}{N_A} = \\frac{3.011 \\times 10^{22}}{6.022 \\times 10^{23}} = 0.05\\text{ mol}$. Mass $= n \\times \\text{Molar mass} = 0.05 \\times 44 = 2.2\\text{ g}$.'
  },
  {
    commercialId: 'CHEM-BASIC-REP-20261202-03',
    oldDupId: '6b0f68d602225fe9a84a275e',
    testId: 'neet-MOCK-6',
    position: 54,
    subject: 'Chemistry',
    chapter: 'Some Basic Concepts in Chemistry',
    subtopic: 'Mole Concept and Molar Mass',
    difficulty: 'Easy',
    type: 'MCQ',
    examType: 'neet',
    exam: 'NEET',
    examTags: ['NEET', 'JEE_MAIN', 'BITSAT'],
    question: 'Which of the following samples contains the largest number of molecules? (Molar masses: $\\text{H}_2 = 2$, $\\text{CH}_4 = 16$, $\\text{N}_2 = 28$, $\\text{CO}_2 = 44\\text{ g mol}^{-1}$)',
    options: ['$4\\text{ g}$ of $\\text{H}_2$', '$16\\text{ g}$ of $\\text{CH}_4$', '$28\\text{ g}$ of $\\text{N}_2$', '$44\\text{ g}$ of $\\text{CO}_2$'],
    correctAnswer: 0,
    correctOption: 'a',
    explanation: 'Number of molecules is proportional to the number of moles $n = \\frac{m}{M}$. For $4\\text{ g}$ $\\text{H}_2$: $n = \\frac{4}{2} = 2\\text{ mol}$. Each of $16\\text{ g}$ $\\text{CH}_4$, $28\\text{ g}$ $\\text{N}_2$, and $44\\text{ g}$ $\\text{CO}_2$ equals $1\\text{ mol}$. Thus $4\\text{ g}$ of $\\text{H}_2$ contains the largest number of molecules ($2N_A$).'
  }
];

function normText(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const tpColl = db.collection('testPapers');
  const dupBak = db.collection('backup_pre_basic_concepts_dup_delete_20261202_questions');
  const tpBak = db.collection('backup_pre_basic_concepts_dup_delete_20261202_testPapers');

  // Check duplicates against existing DB
  const existing = await qb.find({ subject: 'Chemistry', chapter: { $regex: /some basic concepts/i } }).project({ question: 1, questionText: 1 }).toArray();
  const existingNorms = new Set(existing.map((d) => normText(d.questionText || d.question)));

  const replacementMapping = [];

  for (const r of REPLACEMENTS) {
    if (existingNorms.has(normText(r.question))) throw new Error(`Duplicate detected for ${r.commercialId}`);
    const ws = validateQuestionWarnings(r, { testId: r.testId, position: r.position });
    if (ws.length > 0) throw new Error(`Warnings for ${r.commercialId}: ${JSON.stringify(ws)}`);

    const { oldDupId, testId, position, ...docFields } = r;

    // 1. Insert replacement question idempotently
    let ins = await qb.findOne({ commercialId: r.commercialId });
    let newObjId;
    if (ins) {
      newObjId = ins._id;
    } else {
      const now = new Date();
      const res = await qb.insertOne({ ...docFields, isActive: true, status: 'published', source: 'Self-Verified Basic Concepts 2026-12-02 Replacement', createdAt: now, updatedAt: now });
      newObjId = res.insertedId;
    }

    // 2. Backup & update testPaper slot
    const tp = await tpColl.findOne({ testId });
    if (!tp) throw new Error(`Missing testPaper ${testId}`);
    if (!(await tpBak.findOne({ testId }))) {
      const { _id, ...rest } = tp;
      await tpBak.insertOne({ ...rest, origObjectId: _id, backedUpAt: new Date() });
    }

    const idx = position - 1;
    const curId = String(tp.questions[idx]);
    if (curId !== oldDupId && curId !== String(newObjId)) {
      throw new Error(`Slot mismatch on ${testId} pos=${position}: expected ${oldDupId}, got ${curId}`);
    }
    if (curId === oldDupId) {
      const newQs = [...tp.questions];
      newQs[idx] = tp.questions[idx] instanceof ObjectId ? newObjId : String(newObjId);
      const $set = { questions: newQs, updatedAt: new Date() };
      if (Array.isArray(tp.questionIds)) $set.questionIds = newQs.map(String);
      await tpColl.updateOne({ _id: tp._id }, { $set });
    }

    replacementMapping.push({
      originalDuplicateId: oldDupId,
      testId,
      testName: tp.title,
      newReplacementId: String(newObjId),
      position,
      difficulty: r.difficulty,
      mappingStatus: 'REPLACED_AND_VERIFIED'
    });
    console.log(`Replaced ${testId} pos=${position}: ${oldDupId} -> ${newObjId}`);
  }

  // 3. Backup & permanently delete the 2 confirmed duplicate records
  const dupIds = [
    { delId: '6a72f96fb0179203eda838b3', retainedId: '6b0f68bf02225fe9a84a275a' },
    { delId: '6b0f68d602225fe9a84a275e', retainedId: '6a9e27bdd22f5162baf18f78' }
  ];
  const deletionLog = [];

  for (const item of dupIds) {
    const delObjId = new ObjectId(item.delId);
    const variants = [delObjId, item.delId];
    const doc = await qb.findOne({ _id: delObjId });
    if (doc && !(await dupBak.findOne({ origObjectId: delObjId }))) {
      const { _id, ...rest } = doc;
      await dupBak.insertOne({ ...rest, origObjectId: _id, retainedCounterpartId: item.retainedId, backedUpAt: new Date() });
    }

    const remTp = await tpColl.countDocuments({ $or: [{ questions: { $in: variants } }, { questionIds: { $in: variants } }] });
    let histRefs = 0;
    for (const col of ['testResults', 'testSessions', 'pollCompletions', 'pollSubmissions', 'questionReports', 'testViolations']) {
      histRefs += await db.collection(col).countDocuments({
        $or: [{ questionId: { $in: variants } }, { questions: { $in: variants } }, { 'answers.questionId': { $in: variants } }]
      });
    }

    if (remTp > 0 || histRefs > 0) {
      deletionLog.push({ ...item, status: 'RETAINED_CONFLICT', remTp, histRefs });
    } else {
      const res = await qb.deleteOne({ _id: delObjId });
      deletionLog.push({ ...item, deletedCount: res.deletedCount, status: 'PERMANENTLY_DELETED' });
    }
  }

  console.log('Deletion log:', deletionLog);
  fs.writeFileSync(`${SCRATCH_DIR}/basic_concepts_replacement_and_deletion.json`, JSON.stringify({ replacementMapping, deletionLog }, null, 2));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
