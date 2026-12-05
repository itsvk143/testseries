import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient } from 'mongodb';

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';

const JEE_SUBJECTS = new Set(['Physics', 'Chemistry', 'Mathematics']);
const NEET_SUBJECTS = new Set(['Physics', 'Chemistry', 'Botany', 'Zoology']);

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const qb = db.collection('questionBank');
  const tp = db.collection('testPapers');

  // 1. Aggregate all active, valid questions by (subject, chapter, subtopic)
  const qbGroups = await qb.aggregate([
    {
      $match: {
        isActive: { $ne: false },
        subject: { $in: ['Physics', 'Chemistry', 'Mathematics', 'Botany', 'Zoology'] }
      }
    },
    {
      $project: {
        subject: 1,
        chapter: 1,
        subtopic: { $trim: { input: { $ifNull: ['$subtopic', { $ifNull: ['$subTopic', ''] }] } } },
        difficulty: 1,
        qType: { $ifNull: ['$type', '$questionType'] },
        examTags: 1
      }
    },
    {
      $match: {
        chapter: { $nin: ['', null] },
        subtopic: { $nin: ['', null] }
      }
    },
    {
      $group: {
        _id: { subject: '$subject', chapter: '$chapter', subtopic: '$subtopic' },
        totalValid: { $sum: 1 },
        qIds: { $push: '$_id' }
      }
    }
  ]).toArray();

  // 2. Fetch all existing SUBTOPIC testPapers for jee-mains and neet
  const existingJee = await tp.find({ testId: /^jee-mains-SUBTOPIC/i }).toArray();
  const existingNeet = await tp.find({ testId: /^neet-SUBTOPIC/i }).toArray();

  const indexByKey = (papers) => {
    const map = new Map();
    for (const p of papers) {
      const sub = (p.subject || '').trim();
      const ch = (p.chapter || '').trim();
      const st = (p.subtopic || p.subTopic || p.title || '').trim();
      const key = `${sub.toLowerCase()}||${ch.toLowerCase()}||${st.toLowerCase()}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(p);
    }
    return map;
  };

  const jeeMap = indexByKey(existingJee);
  const neetMap = indexByKey(existingNeet);

  const report = {
    jee: { totalSubtopics: 0, ge25: 0, lt25: 0, existingMatching: 0, missing: 0, wrongConfig: 0, dupKeys: 0, missingList: [] },
    neet: { totalSubtopics: 0, ge45: 0, lt45: 0, existingMatching: 0, missing: 0, wrongConfig: 0, dupKeys: 0, missingList: [] }
  };

  for (const g of qbGroups) {
    const { subject, chapter, subtopic } = g._id;
    const key = `${subject.toLowerCase()}||${chapter.toLowerCase()}||${subtopic.toLowerCase()}`;

    if (JEE_SUBJECTS.has(subject)) {
      report.jee.totalSubtopics++;
      if (g.totalValid >= 25) report.jee.ge25++;
      else report.jee.lt25++;
      const matches = jeeMap.get(key) || [];
      if (matches.length === 0) {
        report.jee.missing++;
        report.jee.missingList.push({ subject, chapter, subtopic, validQ: g.totalValid });
      } else {
        report.jee.existingMatching++;
        if (matches.length > 1) report.jee.dupKeys++;
        if (matches.some((m) => m.totalMarks !== 100 || (m.questions?.length || 0) > 25 || m.duration !== 60)) {
          report.jee.wrongConfig++;
        }
      }
    }

    if (NEET_SUBJECTS.has(subject)) {
      report.neet.totalSubtopics++;
      if (g.totalValid >= 45) report.neet.ge45++;
      else report.neet.lt45++;
      const matches = neetMap.get(key) || [];
      if (matches.length === 0) {
        report.neet.missing++;
        report.neet.missingList.push({ subject, chapter, subtopic, validQ: g.totalValid });
      } else {
        report.neet.existingMatching++;
        if (matches.length > 1) report.neet.dupKeys++;
        if (matches.some((m) => m.totalMarks !== 180 || (m.questions?.length || 0) > 45 || m.duration !== 60)) {
          report.neet.wrongConfig++;
        }
      }
    }
  }

  console.log('=== SUBTOPIC COVERAGE AUDIT ===');
  console.log('JEE:', { ...report.jee, existingTotalPapers: existingJee.length, missingListSample: report.jee.missingList.slice(0, 10) });
  console.log('NEET:', { ...report.neet, existingTotalPapers: existingNeet.length, missingListSample: report.neet.missingList.slice(0, 10) });

  fs.writeFileSync(`${SCRATCH_DIR}/subtopic_audit_baseline.json`, JSON.stringify({
    jee: { ...report.jee, existingTotalPapers: existingJee.length },
    neet: { ...report.neet, existingTotalPapers: existingNeet.length }
  }, null, 2));

  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
