import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';
import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error('MONGODB_URI is not set in .env.local');
  process.exit(1);
}

const PRIMARY_TEST_ID = 'neet-SUBJECT-Chemistry-25';
const ALIAS_TEST_ID = 'neet-SUBJECT-Chemistry-12-MOCK-7';
const SUBJECT = 'Chemistry';
const CHAPTER = 'Chemical Bonding and the Periodic Table';
const CLASS_GRADE = '12';

const texPath = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/.user_uploaded/media_1796000771052_90408f59.tex';
const tex = fs.readFileSync(texPath, 'utf8');

// 1. Slice Sections
const idx_A = tex.indexOf('Section A');
const idx_B = tex.indexOf('Section B');
const idx_AK = tex.indexOf('Answer Key');
const idx_Hints = tex.indexOf('Hints');
const idx_End = tex.indexOf('\\end{document}');

const ak_text = tex.slice(idx_AK, idx_Hints);
const sol_text = tex.slice(idx_Hints, idx_End);

// 2. Parse Answer Key
const answerKey = {};
const akRegex = /(\d+)\s*&\s*\(([A-D])\)/g;
let akMatch;
while ((akMatch = akRegex.exec(ak_text)) !== null) {
  answerKey[parseInt(akMatch[1], 10)] = akMatch[2].toUpperCase();
}
console.log(`Extracted ${Object.keys(answerKey).length} answers from Answer Key.`);

// 3. Parse Solutions
const solItems = sol_text.split(/\n\s*\\item\s+/).slice(1);
const solutions = {};
solItems.forEach((it, idx) => {
  const qNum = idx + 1;
  let clean = it.replace(/\\end\{enumerate\}[\s\S]*$/, '').trim();
  clean = clean.replace(/^\\textbf\{\([A-D]\)\}\s*/, '').trim();
  solutions[qNum] = clean;
});
console.log(`Extracted ${Object.keys(solutions).length} solutions.`);

// Helper to format tables into Markdown
function formatQuestionText(text) {
  let cleaned = text.trim();
  
  // Convert tabular to Markdown table
  const tabStart = cleaned.indexOf('\\begin{tabular}');
  const tabEnd = cleaned.indexOf('\\end{tabular}');
  if (tabStart !== -1 && tabEnd !== -1) {
    const tabContent = cleaned.slice(tabStart, tabEnd + '\\end{tabular}'.length);
    const rows = tabContent.split('\\\\').map(r => r.trim()).filter(Boolean);
    const mdRows = [];
    for (const r of rows) {
      const cleanR = r.replace(/\\toprule|\\midrule|\\bottomrule/g, '').trim();
      if (!cleanR || (cleanR.includes('List-I') && cleanR.includes('List-II'))) continue;
      const cells = cleanR.split('&').map(c => c.trim());
      if (cells.length === 4) {
        mdRows.push(`| ${cells[0]} ${cells[1]} | ${cells[2]} ${cells[3]} |`);
      } else if (cells.length >= 2) {
        mdRows.push(`| ${cells.slice(0, Math.floor(cells.length / 2)).join(' ')} | ${cells.slice(Math.floor(cells.length / 2)).join(' ')} |`);
      }
    }
    const mdTable = `\n\n| List-I | List-II |\n| :--- | :--- |\n` + mdRows.join('\n') + `\n\n`;
    cleaned = cleaned.slice(0, tabStart) + mdTable + cleaned.slice(tabEnd + '\\end{tabular}'.length);
  }

  // Convert itemize to neat bullet / numbered lines
  cleaned = cleaned.replace(/\\begin\{itemize\}[^\]]*\]/g, '');
  cleaned = cleaned.replace(/\\end\{itemize\}/g, '');
  cleaned = cleaned.replace(/\\item\[\((I|II|III|IV|V)\)\]/g, '\n($1)');
  cleaned = cleaned.replace(/\\\\/g, '\n');

  return cleaned.trim();
}

// 4. Parse Questions
const delim = '\\begin{enumerate}[label=(\\Alph*), itemsep=2pt]';
const parts = tex.split(delim);
const parsedQuestions = [];

for (let i = 1; i <= 45; i++) {
  const q_part = parts[i - 1];
  
  let raw_q = '';
  const last_end = q_part.lastIndexOf('\\end{enumerate}');
  if (last_end !== -1) {
    raw_q = q_part.slice(last_end + '\\end{enumerate}'.length).trim();
  } else {
    const last_start = q_part.lastIndexOf('leftmargin=*]');
    if (last_start !== -1) {
      raw_q = q_part.slice(last_start + 'leftmargin=*]'.length).trim();
    } else {
      raw_q = q_part.trim();
    }
  }

  if (raw_q.includes('Section B:')) {
    const last_start = raw_q.lastIndexOf('leftmargin=*]');
    if (last_start !== -1) {
      raw_q = raw_q.slice(last_start + 'leftmargin=*]'.length).trim();
    }
  }

  if (raw_q.startsWith('\\item')) {
    raw_q = raw_q.slice('\\item'.length).trim();
  }

  const opt_part = parts[i];
  const end_enum = opt_part.indexOf('\\end{enumerate}');
  const opt_block = end_enum !== -1 ? opt_part.slice(0, end_enum).trim() : opt_part.trim();
  const opt_lines = opt_block.split(/\n\s*\\item\s+/).map(o => o.trim()).filter(Boolean);
  const options = opt_lines.map(o => o.replace(/^\\item\s*/, '').trim());

  const ansLetter = answerKey[i] || 'A';
  const optIdx = ['A', 'B', 'C', 'D'].indexOf(ansLetter);

  const formattedQ = formatQuestionText(raw_q);
  const subtopic = i <= 18 ? 'Classification of Elements and Periodicity' : 'Chemical Bonding and Molecular Structure';
  const difficulty = [1, 2, 7, 10, 11, 14, 21, 27, 36, 42].includes(i) ? 'easy' : [3, 4, 8, 15, 17, 20, 24, 28, 30, 37, 44].includes(i) ? 'hard' : 'medium';
  const type = formattedQ.includes('Assertion (A)') ? 'ASSERTION_REASON' : 'single';

  parsedQuestions.push({
    index: i,
    commercialId: `NEET-CHE-CBPT-${String(i).padStart(3, '0')}`,
    question: formattedQ,
    text: formattedQ,
    options,
    correctAnswer: optIdx >= 0 ? optIdx : 0,
    correctOption: ansLetter.toLowerCase(),
    explanation: solutions[i] || 'Detailed solution provided in test key.',
    subject: SUBJECT,
    chapter: CHAPTER,
    subtopic,
    difficulty,
    examType: 'neet',
    type,
    isActive: true,
    status: 'published',
    source: 'Self'
  });
}

console.log(`Successfully parsed all ${parsedQuestions.length} questions.`);

// 5. Connect to MongoDB and Import
async function run() {
  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db('testseries');
    const qbCol = db.collection('questionBank');
    const testCol = db.collection('testPapers');

    console.log(`Upserting ${parsedQuestions.length} questions into questionBank...`);
    const assignedQuestionIds = [];

    for (const q of parsedQuestions) {
      const doc = {
        commercialId: q.commercialId,
        question: q.question,
        text: q.text,
        options: q.options,
        correctAnswer: q.correctAnswer,
        correctOption: q.correctOption,
        explanation: q.explanation,
        subject: q.subject,
        chapter: q.chapter,
        subtopic: q.subtopic,
        difficulty: q.difficulty,
        examType: q.examType,
        type: q.type,
        isActive: true,
        status: 'published',
        source: 'Self',
        updatedAt: new Date()
      };

      const result = await qbCol.findOneAndUpdate(
        { commercialId: q.commercialId },
        {
          $set: doc,
          $setOnInsert: { createdAt: new Date() }
        },
        { upsert: true, returnDocument: 'after' }
      );

      const savedId = result._id || result.value?._id;
      if (!savedId) {
        const fetched = await qbCol.findOne({ commercialId: q.commercialId });
        assignedQuestionIds.push(fetched._id);
      } else {
        assignedQuestionIds.push(savedId);
      }
    }

    console.log(`Successfully assigned ${assignedQuestionIds.length} ObjectIds in questionBank.`);

    // Upsert primary testPaper: neet-SUBJECT-Chemistry-25 and alias neet-SUBJECT-Chemistry-12-MOCK-7
    const testIdsToUpsert = [PRIMARY_TEST_ID, ALIAS_TEST_ID];

    for (const testId of testIdsToUpsert) {
      await testCol.findOneAndUpdate(
        { testId },
        {
          $set: {
            testId,
            title: 'Chemistry Test 25',
            subject: SUBJECT,
            type: 'SUBJECT',
            classGrade: CLASS_GRADE,
            chapter: CHAPTER,
            chapters: [CHAPTER],
            syllabus: { 'Chemistry': [CHAPTER] },
            subtopic: 'Chemical Bonding & Periodic Table',
            examType: 'neet',
            category: 'neet',
            difficulty: 'Mixed',
            duration: 60,
            totalMarks: 180,
            questionsCount: 45,
            questions: assignedQuestionIds,
            status: 'published',
            isLive: true,
            updatedAt: new Date()
          },
          $setOnInsert: { createdAt: new Date() }
        },
        { upsert: true }
      );
      console.log(`Upserted testPaper: ${testId}`);
    }

    console.log('Central Question Bank and Test Papers updated successfully!');
  } catch (err) {
    console.error('Error during import:', err);
    process.exit(1);
  } finally {
    await client.close();
  }
}

run();
