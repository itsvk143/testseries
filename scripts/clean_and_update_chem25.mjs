import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';
import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });

const uri = process.env.MONGODB_URI;
const PRIMARY_TEST_ID = 'neet-SUBJECT-Chemistry-25';
const ALIAS_TEST_ID = 'neet-SUBJECT-Chemistry-12-MOCK-7';
const SUBJECT = 'Chemistry';
const CHAPTER = 'Chemical Bonding and the Periodic Table';

const texPath = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/.user_uploaded/media_1796000771052_90408f59.tex';
const tex = fs.readFileSync(texPath, 'utf8');

// 1. Slice Sections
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

// 3. Parse Solutions
const solItems = sol_text.split(/\n\s*\\item\s+/).slice(1);
const solutions = {};
solItems.forEach((it, idx) => {
  const qNum = idx + 1;
  let clean = it.replace(/\\end\{enumerate\}[\s\S]*$/, '').trim();
  clean = clean.replace(/^\\textbf\{\([A-D]\)\}\s*/, '').trim();
  solutions[qNum] = clean;
});

// Helper to convert LaTeX to clean, natural markdown and simple language
function cleanLatex(s) {
  if (!s) return '';
  let res = s.trim();

  // Remove center and sizing environment around tables
  res = res.replace(/\\begin\{center\}\s*\\small/g, '').replace(/\\end\{center\}/g, '');

  // Strip leading \item
  res = res.replace(/^\\item\s*/, '');

  // Convert tabular match-lists to clean Markdown tables
  const tabStart = res.indexOf('\\begin{tabular}');
  const tabEnd = res.indexOf('\\end{tabular}');
  if (tabStart !== -1 && tabEnd !== -1) {
    const tabContent = res.slice(tabStart, tabEnd + '\\end{tabular}'.length);
    const rows = tabContent.split('\\\\').map(r => r.trim()).filter(Boolean);
    const mdRows = [];
    for (const r of rows) {
      const cleanR = r.replace(/\\toprule|\\midrule|\\bottomrule/g, '').trim();
      if (!cleanR || (cleanR.includes('List-I') && cleanR.includes('List-II'))) continue;
      const cells = cleanR.split('&').map(c => c.trim());
      if (cells.length === 4) {
        mdRows.push(`| ${cells[0]} ${cells[1]} | ${cells[2]} ${cells[3]} |`);
      }
    }
    const mdTable = `\n\n| List-I | List-II |\n| :--- | :--- |\n` + mdRows.join('\n') + `\n\n`;
    res = res.slice(0, tabStart) + mdTable + res.slice(tabEnd + '\\end{tabular}'.length);
  }

  // Convert itemize to numbered lines (I), (II)...
  res = res.replace(/\\begin\{itemize\}[^\]]*\]/g, '');
  res = res.replace(/\\end\{itemize\}/g, '');
  res = res.replace(/\\item\[\((I|II|III|IV|V)\)\]/g, '\n($1) ');

  // Convert bold, italic, underline
  res = res.replace(/\\textbf\{Assertion\s*\(A\):\}/gi, '**Assertion (A):**');
  res = res.replace(/\\textbf\{Reason\s*\(R\):\}/gi, '**Reason (R):**');
  res = res.replace(/\\textbf\{Statement\s*I:\}/gi, '**Statement I:**');
  res = res.replace(/\\textbf\{Statement\s*II:\}/gi, '**Statement II:**');
  res = res.replace(/\\textbf\{([^}]*)\}/g, '**$1**');
  res = res.replace(/\\textit\{([^}]*)\}/g, '*$1*');
  res = res.replace(/\\underline\{([^}]*)\}/g, '$1');

  // Handle Assertion-Reason structure
  if (/Assertion\s*\(A\):/i.test(res) && /Reason\s*\(R\):/i.test(res)) {
    const prefix = 'Given below are two statements: one is labelled as Assertion (A) and the other is labelled as Reason (R).';
    let body = res.replace(/^[\s\S]*?(?:Given below are two statements[^\n.]*[.]\s*)/i, '').trim();
    const match = body.match(/(?:\*\*|\b)Assertion\s*(?:\(A\))?\s*:\s*(?:\*\*)?\s*([\s\S]+?)\s*(?:\*\*|\b)Reason\s*(?:\(R\))?\s*:\s*(?:\*\*)?\s*([\s\S]+)$/i);
    if (match) {
      let aText = match[1].replace(/^\s*\}?\s*/, '').replace(/(?:\\textbf\{|\*\*|\\\\)\s*$/, '').trim();
      let rText = match[2].replace(/^\s*\}?\s*/, '').replace(/\s*\$\s*$/, '').trim();
      res = `${prefix}\n\n**Assertion (A):** ${aText}\n\n**Reason (R):** ${rText}`;
    }
  }

  // Handle Statement I & II structure
  if (/Statement\s*I\s*:/i.test(res) && /Statement\s*II\s*:/i.test(res)) {
    res = res.replace(/(?:\*\*|\\textbf\{)?\s*Statement\s*I\s*:\s*(?:\*\*|\})?\s*/gi, '**Statement I:** ')
             .replace(/(?:\*\*|\\textbf\{)?\s*Statement\s*II\s*:\s*(?:\*\*|\})?\s*/gi, '\n\n**Statement II:** ');
  }

  // Clean formatting commands
  res = res.replace(/\\\\/g, '\n\n');
  res = res.replace(/\\hspace\{[^}]*\}/g, ' ');
  res = res.replace(/\\vspace\{[^}]*\}/g, '\n');
  res = res.replace(/\\hrule/g, '');
  res = res.replace(/\\toprule|\\midrule|\\bottomrule/g, '');

  // Convert \( ... \) to $ ... $
  res = res.replace(/\\\(\s*\$?([\s\S]*?)\$?\s*\\\)/g, '$$$1$$');
  res = res.replace(/\\\[([\s\S]*?)\\\]/g, '$$$$$1$$$$');

  // Strip unclosed trailing \textbf{ if any
  res = res.replace(/\\textbf\{\s*$/gm, '');

  // Clean multiple newlines
  res = res.replace(/\n{3,}/g, '\n\n').trim();
  return res;
}

// 4. Parse all 45 raw questions from TeX file
const delim = '\\begin{enumerate}[label=(\\Alph*), itemsep=2pt]';
const parts = tex.split(delim);
const parsedQuestions = [];

for (let i = 1; i <= 45; i++) {
  const q_part = parts[i - 1];
  let raw_q = '';

  if (i === 1) {
    const lastItem = q_part.lastIndexOf('\\item');
    raw_q = q_part.slice(lastItem + '\\item'.length).trim();
  } else {
    const lastEnd = q_part.lastIndexOf('\\end{enumerate}');
    raw_q = q_part.slice(lastEnd + '\\end{enumerate}'.length).trim();
    if (raw_q.startsWith('\\item')) {
      raw_q = raw_q.slice('\\item'.length).trim();
    }
  }

  if (raw_q.includes('Section B:')) {
    const lastItem = raw_q.lastIndexOf('\\item');
    if (lastItem !== -1) {
      raw_q = raw_q.slice(lastItem + '\\item'.length).trim();
    }
  }

  const opt_part = parts[i];
  const end_enum = opt_part.indexOf('\\end{enumerate}');
  const opt_block = end_enum !== -1 ? opt_part.slice(0, end_enum).trim() : opt_part.trim();
  const opt_lines = opt_block.split(/\n\s*\\item\s+/).map(o => o.trim()).filter(Boolean);
  const options = opt_lines.map(o => {
    let cleanOpt = o.replace(/^\\item\s*/, '').trim();
    return cleanLatex(cleanOpt);
  });

  const ansLetter = answerKey[i] || 'A';
  const optIdx = ['A', 'B', 'C', 'D'].indexOf(ansLetter);

  const cleanedQ = cleanLatex(raw_q);
  const cleanedExpl = cleanLatex(solutions[i] || '');
  const subtopic = i <= 18 ? 'Classification of Elements and Periodicity' : 'Chemical Bonding and Molecular Structure';
  const difficulty = [1, 2, 7, 10, 11, 14, 21, 27, 36, 42].includes(i) ? 'easy' : [3, 4, 8, 15, 17, 20, 24, 28, 30, 37, 44].includes(i) ? 'hard' : 'medium';
  const type = cleanedQ.includes('Assertion (A)') ? 'ASSERTION_REASON' : 'single';

  parsedQuestions.push({
    index: i,
    commercialId: `NEET-CHE-CBPT-${String(i).padStart(3, '0')}`,
    question: cleanedQ,
    text: cleanedQ,
    options,
    correctAnswer: optIdx >= 0 ? optIdx : 0,
    correctOption: ansLetter.toLowerCase(),
    explanation: cleanedExpl,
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

console.log(`Parsed and cleaned ${parsedQuestions.length} questions from TeX file.`);

async function run() {
  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db('testseries');
    const qbCol = db.collection('questionBank');
    const testCol = db.collection('testPapers');

    // 1. Update/upsert all parsed questions in questionBank
    console.log('Upserting all cleaned questions in questionBank...');
    const qbIdMap = new Map();

    for (const q of parsedQuestions) {
      const res = await qbCol.findOneAndUpdate(
        { commercialId: q.commercialId },
        {
          $set: {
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
            updatedAt: new Date()
          },
          $setOnInsert: {
            createdAt: new Date(),
            source: 'Self'
          }
        },
        { upsert: true, returnDocument: 'after' }
      );
      const doc = res && res._id ? res : await qbCol.findOne({ commercialId: q.commercialId });
      qbIdMap.set(q.commercialId, doc._id);
    }
    console.log(`Updated ${qbIdMap.size} questions in questionBank.`);

    // 2. Fetch the Central Question Bank replacement question for Question 17:
    // User requested: "question 17 and 36 are identical, replace question 17 from central question bank of chapter chemical bonding"
    let replacementQ = await qbCol.findOne({ commercialId: 'COM-CHE-10790' });
    if (!replacementQ) {
      replacementQ = await qbCol.findOne({
        chapter: /bonding/i,
        commercialId: { $not: /CBPT/ }
      });
    }

    console.log(`Replacement Q17 from CQB: ${replacementQ.commercialId} - ${replacementQ.question?.slice(0, 60)}`);

    // Clean replacement question's text and options
    await qbCol.updateOne(
      { _id: replacementQ._id },
      {
        $set: {
          text: cleanLatex(replacementQ.question || replacementQ.text),
          question: cleanLatex(replacementQ.question || replacementQ.text),
          options: (replacementQ.options || []).map(opt => {
            const oStr = typeof opt === 'string' ? opt : (opt.text || opt.value || '');
            return cleanLatex(oStr);
          }),
          explanation: cleanLatex(replacementQ.explanation || ''),
          chapter: CHAPTER,
          subtopic: 'Chemical Bonding and Molecular Structure',
          updatedAt: new Date()
        }
      }
    );

    // 3. Assemble the 45 distinct questions for Chemistry Test 25:
    // Positions:
    // 1 to 16: NEET-CHE-CBPT-001 through NEET-CHE-CBPT-016
    // 17: replacementQ._id (from Central Question Bank: COM-CHE-10790)
    // 18 to 45: NEET-CHE-CBPT-018 through NEET-CHE-CBPT-045
    const finalQuestionIds = [];

    for (let i = 1; i <= 16; i++) {
      const commId = `NEET-CHE-CBPT-${String(i).padStart(3, '0')}`;
      finalQuestionIds.push(qbIdMap.get(commId));
    }

    // Question 17: Replacement from Central Question Bank
    finalQuestionIds.push(replacementQ._id);

    for (let i = 18; i <= 45; i++) {
      const commId = `NEET-CHE-CBPT-${String(i).padStart(3, '0')}`;
      finalQuestionIds.push(qbIdMap.get(commId));
    }

    console.log(`Assembled ${finalQuestionIds.length} questions for Chemistry Test 25.`);
    const uniqueIds = new Set(finalQuestionIds.map(id => id.toString()));
    console.log(`Unique questions count: ${uniqueIds.size} / 45`);
    if (uniqueIds.size !== 45) {
      throw new Error(`Expected 45 unique questions, got ${uniqueIds.size}!`);
    }

    // 4. Update testPapers documents
    for (const testId of [PRIMARY_TEST_ID, ALIAS_TEST_ID]) {
      await testCol.findOneAndUpdate(
        { testId },
        {
          $set: {
            testId,
            title: 'Chemistry Test 25',
            subject: SUBJECT,
            type: 'SUBJECT',
            classGrade: '12',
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
            questions: finalQuestionIds,
            status: 'published',
            isLive: true,
            updatedAt: new Date()
          },
          $setOnInsert: { createdAt: new Date() }
        },
        { upsert: true }
      );
      console.log(`Updated testPaper: ${testId}`);
    }

    console.log('✓ Successfully cleaned question formatting, replaced Q17 from CQB, and saved to MongoDB!');
  } catch (err) {
    console.error('Error:', err);
    process.exit(1);
  } finally {
    await client.close();
  }
}

run();
