import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient } from 'mongodb';
import { PART1_QUESTIONS } from './generate_living_world_180_part1.mjs';
import { PART2_QUESTIONS } from './generate_living_world_180_part2.mjs';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';

function normText(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/^(?:given below are two statements:.*?reason \(r\)\.|in the light of the above statements,.*?below:)\s*/is, '')
    .replace(/[^a-z0-9]/g, '');
}

async function main() {
  const all = [...PART1_QUESTIONS, ...PART2_QUESTIONS];
  console.log('Total generated:', all.length);

  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();

  // Existing active Botany/Biology questions for duplicate comparison
  const existing = await db.collection('questionBank').find({
    subject: { $in: ['Botany', 'Biology'] },
    isActive: { $ne: false }
  }).project({ question: 1, questionText: 1 }).toArray();

  const existingNorms = new Set(existing.map((d) => normText(d.questionText || d.question)));

  const seenNorms = new Set();
  const verified = [];
  const rejected = [];

  const diffCounts = { Easy: 0, Moderate: 0, Difficult: 0 };
  const typeCounts = { single: 0, 'assertion-reason': 0 };
  const subtopicCounts = {};

  all.forEach((item, idx) => {
    const errs = [];
    if (!item.question || item.question.trim().length < 15) errs.push('SHORT_QUESTION');
    if (!Array.isArray(item.options) || item.options.length !== 4) errs.push('BAD_OPTIONS_LEN');
    else {
      const opts = item.options.map((o) => String(o).trim());
      if (opts.some((o) => !o)) errs.push('BLANK_OPTION');
      if (new Set(opts.map((o) => o.toLowerCase())).size < 4) errs.push('DUP_OPTIONS');
    }
    if (!Number.isInteger(item.correctAnswer) || item.correctAnswer < 0 || item.correctAnswer > 3) errs.push('BAD_ANSWER');
    if (!item.explanation || item.explanation.trim().length < 20) errs.push('SHORT_EXPLANATION');

    const nt = normText(item.question);
    if (seenNorms.has(nt)) errs.push('INTERNAL_DUPLICATE');
    if (existingNorms.has(nt)) errs.push('DB_DUPLICATE');

    const combined = [item.question, ...(item.options || []), item.explanation].join(' ');
    if (((combined.match(/(?<!\\)\$/g) || []).length) % 2 !== 0) errs.push('ODD_DOLLAR');

    if (errs.length > 0) {
      rejected.push({ index: idx + 1, errs, question: item.question.slice(0, 80) });
    } else {
      seenNorms.add(nt);
      diffCounts[item.difficulty] = (diffCounts[item.difficulty] || 0) + 1;
      typeCounts[item.type] = (typeCounts[item.type] || 0) + 1;
      subtopicCounts[item.subtopic] = (subtopicCounts[item.subtopic] || 0) + 1;

      const commId = `NEET-BOT-TLW-${String(idx + 1).padStart(3, '0')}`;
      verified.push({
        commercialId: commId,
        subject: 'Botany',
        department: 'Botany',
        stream: 'Biology',
        chapter: 'The Living World',
        subtopic: item.subtopic,
        question: item.question,
        options: item.options,
        correctAnswer: item.correctAnswer,
        correctOption: ['a', 'b', 'c', 'd'][item.correctAnswer],
        explanation: item.explanation,
        difficulty: item.difficulty,
        type: item.type,
        examType: 'neet',
        exam: 'NEET',
        isActive: true,
        status: 'published',
        source: 'NCERT Class XI Biology Ch. 1 (The Living World)',
        auditStatus: 'VERIFIED'
      });
    }
  });

  console.log('Verified:', verified.length, 'Rejected:', rejected.length);
  console.log('Difficulty:', diffCounts);
  console.log('Type:', typeCounts);
  console.log('Subtopics:', subtopicCounts);
  if (rejected.length > 0) console.log('Rejected details:', rejected);

  fs.writeFileSync(`${SCRATCH_DIR}/living_world_180_verified_manifest.json`, JSON.stringify({
    totalGenerated: all.length,
    totalVerified: verified.length,
    totalRejected: rejected.length,
    diffCounts,
    typeCounts,
    subtopicCounts,
    rejected,
    questions: verified
  }, null, 2));

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
