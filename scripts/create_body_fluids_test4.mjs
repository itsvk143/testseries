import { MongoClient, ObjectId } from 'mongodb';
import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });

const uri = process.env.MONGODB_URI;
const TEST3_ID = 'neet-CHAPTER-Zoology-Body-Fluids-and-Circulation-11-TEST-3';
const TEST4_ID = 'neet-CHAPTER-Zoology-Body-Fluids-and-Circulation-11-TEST-4';
const SUBJECT = 'Zoology';
const CHAPTER = 'Body Fluids and Circulation';
const CLASS_GRADE = '11';

function cleanARQuestionText(rawText) {
  let text = (rawText || '').trim();

  // Extract Assertion and Reason
  const matchA = text.match(/(?:\*\*|\b)Assertion\s*(?:\(A\))?\s*:\s*(?:\*\*)?\s*([\s\S]+?)\s*(?:\*\*|\b)Reason\s*(?:\(R\))?\s*:\s*(?:\*\*)?\s*([\s\S]+)$/i);
  if (matchA) {
    let a = matchA[1].replace(/^\s*\}?\s*/, '').replace(/(?:\\textbf\{|\*\*|\\\\)\s*$/, '').trim();
    let r = matchA[2].replace(/^\s*\}?\s*/, '').replace(/\s*\$\s*$/, '').trim();

    // Standardize to clean NEET format
    return `Given below are two statements: one is labelled as Assertion (A) and the other is labelled as Reason (R).\n\n**Assertion (A):** ${a}\n\n**Reason (R):** ${r}`;
  }

  return text;
}

const standardAROptions = [
  'Both (A) and (R) are true and (R) is the correct explanation of (A)',
  'Both (A) and (R) are true but (R) is not the correct explanation of (A)',
  '(A) is true but (R) is false',
  '(A) is false but (R) is true'
];

async function run() {
  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db('testseries');
    const qbCol = db.collection('questionBank');
    const testCol = db.collection('testPapers');

    // 1. Update Test 3: Remove AR Special tag, set Practice Test 3
    console.log(`Updating ${TEST3_ID} to remove AR Special tag...`);
    await testCol.updateOne(
      { testId: TEST3_ID },
      {
        $set: {
          difficultyTier: 'Practice Test 3',
          isSpecial: false,
          updatedAt: new Date()
        }
      }
    );
    console.log(`✓ ${TEST3_ID} updated: tag is now PRACTICE (A&R SPECIAL removed).`);

    // 2. Fetch all AR questions for Body Fluids and Circulation
    console.log('Fetching Assertion-Reasoning questions for Body Fluids and Circulation...');
    const arQuestions = await qbCol.find({
      $and: [
        { $or: [{ chapter: /Body Fluids/i }, { topic: /Body Fluids/i }] },
        { $or: [{ type: { $regex: /assertion|ar/i } }, { question: { $regex: /Assertion.*Reason/i } }] }
      ]
    }).toArray();

    console.log(`Found ${arQuestions.length} AR questions in questionBank.`);

    // Deduplicate by normalized Assertion text
    const uniqueMap = new Map();
    for (const q of arQuestions) {
      const match = q.question.match(/Assertion\s*(?:\(A\))?\s*:\s*([^.\n]+)/i);
      const key = match ? match[1].toLowerCase().replace(/[^a-z0-9]/g, '') : q.question.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, q);
      }
    }

    const uniqueARList = Array.from(uniqueMap.values());
    console.log(`Unique AR questions available: ${uniqueARList.length}`);

    if (uniqueARList.length < 45) {
      throw new Error(`Insufficient unique AR questions: needed 45, got ${uniqueARList.length}`);
    }

    const selected45 = uniqueARList.slice(0, 45);
    const test4QuestionIds = [];

    // Clean and update each of the 45 questions in questionBank
    for (let i = 0; i < selected45.length; i++) {
      const q = selected45[i];
      const cleanedText = cleanARQuestionText(q.question || q.text);
      const updateDoc = {
        question: cleanedText,
        text: cleanedText,
        type: 'ASSERTION_REASON',
        chapter: CHAPTER,
        subject: SUBJECT,
        classGrade: CLASS_GRADE,
        difficulty: q.difficulty || 'hard',
        examType: 'neet',
        isActive: true,
        status: 'published',
        updatedAt: new Date()
      };

      // Standardize options if needed
      if (!q.options || q.options.length !== 4) {
        updateDoc.options = standardAROptions;
      }

      await qbCol.updateOne({ _id: q._id }, { $set: updateDoc });
      test4QuestionIds.push(q._id);
    }

    console.log(`Successfully verified and cleaned ${test4QuestionIds.length} AR questions for Test 4.`);

    // 3. Create or update Body Fluids and Circulation — Practice Test 4
    console.log(`Upserting testPaper for ${TEST4_ID}...`);
    const test4Doc = {
      testId: TEST4_ID,
      title: 'Body Fluids and Circulation — Practice Test 4',
      subject: SUBJECT,
      chapter: CHAPTER,
      chapters: [CHAPTER],
      subtopic: 'Dedicated Assertion–Reasoning Special Test',
      classGrade: CLASS_GRADE,
      exam: 'NEET',
      examType: 'neet',
      category: 'neet',
      type: 'CHAPTER',
      testType: 'CHAPTER',
      testNum: 4,
      difficulty: 'Hard',
      difficultyTier: 'AR Special',
      duration: 60,
      totalMarks: 180,
      questionsCount: 45,
      targetQuestionsCount: 45,
      questions: test4QuestionIds,
      isSpecial: true,
      isLive: true,
      status: 'PUBLISHED',
      updatedAt: new Date()
    };

    await testCol.findOneAndUpdate(
      { testId: TEST4_ID },
      {
        $set: test4Doc,
        $setOnInsert: { createdAt: new Date() }
      },
      { upsert: true }
    );

    console.log(`✓ Successfully created and published ${TEST4_ID} with tag A&R SPECIAL and 45 AR questions!`);
  } catch (err) {
    console.error('Error during execution:', err);
    process.exit(1);
  } finally {
    await client.close();
  }
}

run();
