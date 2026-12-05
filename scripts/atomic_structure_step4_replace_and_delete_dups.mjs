import dotenv from 'dotenv';
import { MongoClient, ObjectId } from 'mongodb';
import { validateQuestionWarnings } from '../src/lib/warningDetector.js';

dotenv.config({ path: '.env.local' });

const NEW_QUESTIONS = [
  {
    slot: { testId: 'neet-MOCK-4-11', position: 62, oldId: '6b0f7a5808a29db90ad25fdf' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Atomic Structure',
      subtopic: 'Electronic configuration',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'What is the total number of electrons with azimuthal quantum number $l = 1$ in a ground-state Phosphorus atom ($Z = 15$)?',
      options: ['$6$', '$9$', '$3$', '$5$'],
      correctAnswer: 1,
      correctOption: 'b',
      explanation: 'The ground-state electronic configuration of Phosphorus ($Z=15$) is $1s^2 2s^2 2p^6 3s^2 3p^3$. Azimuthal quantum number $l=1$ corresponds to $p$-orbitals. Total $p$-electrons $= 6$ (from $2p^6$) $+ 3$ (from $3p^3$) $= 9$.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'jee-mains-CHAPTER-Chemistry-Atomic-Structure-11', position: 11, oldId: '6a72f97bb0179203eda8395e' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Atomic Structure',
      subtopic: 'Dual nature of matter and de Broglie equation',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'A proton and an $\\alpha$-particle are accelerated from rest through the same potential difference $V$. What is the ratio of their de Broglie wavelengths $\\lambda_p : \\lambda_\\alpha$?',
      options: ['$2\\sqrt{2} : 1$', '$2 : 1$', '$\\sqrt{2} : 1$', '$4 : 1$'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'For a particle of mass $m$ and charge $q$ accelerated through potential $V$, $\\lambda = \\frac{h}{\\sqrt{2mqV}}$. Since $m_\\alpha = 4m_p$ and $q_\\alpha = 2q_p$, we get $\\frac{\\lambda_p}{\\lambda_\\alpha} = \\sqrt{\\frac{m_\\alpha q_\\alpha}{m_p q_p}} = \\sqrt{4 \\times 2} = 2\\sqrt{2} : 1$.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'neet-SUBJECT-Chemistry-1', position: 32, oldId: '6a72f97bb0179203eda8395e' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Atomic Structure',
      subtopic: "Bohr's model",
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'According to the Bohr model, what is the ratio of the radius of the $3^{\\text{rd}}$ orbit of $\\text{Li}^{2+}$ ion to the radius of the $1^{\\text{st}}$ orbit of hydrogen atom?',
      options: ['$3 : 1$', '$9 : 1$', '$1 : 3$', '$3 : 2$'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'The Bohr radius of the $n^{\\text{th}}$ orbit is $r_n = \\frac{0.529\\,n^2}{Z}\\text{ \\AA}$. For $\\text{Li}^{2+}$ ($Z=3, n=3$), $r = 0.529 \\times \\frac{3^2}{3} = 3 \\times 0.529\\text{ \\AA}$. For H ($Z=1, n=1$), $r_1 = 0.529\\text{ \\AA}$. Thus the ratio is $3 : 1$.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'neet-SUBTOPIC-Chemistry-structure', position: 14, oldId: '6a72f97bb0179203eda8395e' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Atomic Structure',
      subtopic: 'Heisenberg uncertainty principle',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'If the uncertainty in the position of a moving particle is equal to its de Broglie wavelength $\\lambda$, what is the minimum uncertainty in its velocity?',
      options: ['$\\frac{v}{4\\pi}$', '$\\frac{v}{2\\pi}$', '$\\frac{h}{4\\pi m}$', '$\\frac{v}{\\pi}$'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'By Heisenberg uncertainty principle, $\\Delta x \\cdot m\\Delta v \\ge \\frac{h}{4\\pi}$. Substituting $\\Delta x = \\lambda = \\frac{h}{mv}$, we get $\\frac{h}{mv} \\cdot m\\Delta v \\ge \\frac{h}{4\\pi} \\implies \\Delta v_{\\min} = \\frac{v}{4\\pi}$.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'jee-mains-MOCK-2', position: 44, oldId: '6a72f97bb0179203eda8395e' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Atomic Structure',
      subtopic: 'Orbital shapes',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'How many radial nodes and angular nodes are present in a $4d$ orbital, respectively?',
      options: ['$1$ and $2$', '$2$ and $1$', '$2$ and $2$', '$1$ and $3$'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'For a $4d$ orbital, $n = 4$ and $l = 2$. Number of radial nodes $= n - l - 1 = 4 - 2 - 1 = 1$. Number of angular nodes $= l = 2$.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'neet-SUBTOPIC-Quantum-numbers', position: 30, oldId: '6a72f97bb0179203eda8395e' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Atomic Structure',
      subtopic: 'Quantum numbers',
      difficulty: 'Moderate',
      type: 'MCQ',
      questionType: 'MCQ',
      question: 'What is the maximum number of electrons in an atom that can have the quantum numbers $n = 3$ and $m_s = +\\frac{1}{2}$?',
      options: ['$9$', '$18$', '$6$', '$3$'],
      correctAnswer: 0,
      correctOption: 'a',
      explanation: 'For $n = 3$, the total number of orbitals is $n^2 = 9$ (one $3s$, three $3p$, and five $3d$ orbitals). Each orbital can hold at most one electron with spin $m_s = +\\frac{1}{2}$, so the maximum number of such electrons is $9$.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  },
  {
    slot: { testId: 'neet-MOCK-10', position: 78, oldId: '6b0f6f450b043740bd5d14b2' },
    doc: {
      subject: 'Chemistry',
      chapter: 'Atomic Structure',
      subtopic: 'Quantum numbers',
      difficulty: 'Moderate',
      type: 'multiple-choice',
      questionType: 'multiple-choice',
      question: 'Which of the following sets of quantum numbers $(n, l, m_l, m_s)$ is NOT permissible for an electron in an atom?',
      options: [
        '$(3, 2, -2, +\\frac{1}{2})$',
        '$(4, 0, 0, -\\frac{1}{2})$',
        '$(3, 3, -1, +\\frac{1}{2})$',
        '$(2, 1, 0, -\\frac{1}{2})$'
      ],
      correctAnswer: 2,
      correctOption: 'c',
      explanation: 'For a given principal quantum number $n$, the azimuthal quantum number $l$ can only take integer values from $0$ to $n - 1$. For $n = 3$, $l = 3$ is not allowed ($l$ must be $0, 1,$ or $2$). Hence $(3, 3, -1, +\\frac{1}{2})$ is not permissible.',
      examTags: ['NEET', 'JEE_MAIN', 'JEE_ADVANCED', 'BITSAT'],
      isActive: true
    }
  }
];

const DUP_IDS_TO_DELETE = [
  '6b0f7a5808a29db90ad25fdf',
  '6a72f97bb0179203eda8395e',
  '6b0f6f450b043740bd5d14b2'
];

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const tp = db.collection('testPapers');
  const tpBak = db.collection('backup_pre_atomic_structure_dup_replace_20261202_testPapers');
  const qBak = db.collection('backup_pre_atomic_structure_dup_delete_20261202_questions');

  // 1. Fix wrong answer key on retained Group 4 doc 6a9e27bcd22f5162baf18cbe
  await qb.updateOne(
    { _id: new ObjectId('6a9e27bcd22f5162baf18cbe') },
    { $set: { correctAnswer: 3, correctOption: 'd', updatedAt: new Date() } }
  );

  // 2. Validate & insert 7 new questions, and update exact testPapers slots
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

  // 3. Verify 0 remaining testPapers & historical student references on the 3 dup IDs
  const dupVariants = DUP_IDS_TO_DELETE.flatMap((id) => [new ObjectId(id), id]);
  const remTp = await tp.countDocuments({
    $or: [{ questions: { $in: dupVariants } }, { questionIds: { $in: dupVariants } }]
  });
  if (remTp > 0) {
    throw new Error(`Still found ${remTp} testPapers referencing duplicate IDs!`);
  }

  // 4. Backup & permanently delete the 3 duplicate records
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
    fixedRetainedAnswerKey: '6a9e27bcd22f5162baf18cbe',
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
