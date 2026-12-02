import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { pathToFileURL } from 'url';

const require = createRequire(process.cwd() + '/package.json');
const dotenv = require('dotenv');
const { MongoClient, ObjectId } = require('mongodb');
const v = require(process.cwd() + '/src/lib/neetTestValidator.js');

dotenv.config({ path: '.env.local' });

const DRY_RUN = process.argv.includes('--dry-run');
const BACKUP_COLL = 'backup_pre_stage2_live_52_20261202_testPapers';
const AUDIT_VERSION = '2026.12.02-live-52-stage2-v1';

const neetMod = await import(pathToFileURL(path.resolve('src/data/exams/neet.js')).href);
const liveCards = neetMod.neetTests.filter((t) => t.type === 'LIVE');

const CHAPTER_ALIASES = {
  'units & measurements': ['units and measurements', 'units & measurements', 'physics and measurement'],
  'motion in a straight line': ['motion in a straight line', 'kinematics'],
  'motion in a plane': ['motion in a plane', 'kinematics'],
  'laws of motion': ['laws of motion'],
  'work, energy & power': ['work, energy and power', 'work, energy, and power', 'work energy and power'],
  'system of particles & rotational motion': ['system of particles and rotational motion', 'rotational motion'],
  'gravitation': ['gravitation'],
  'mechanical properties of solids': ['mechanical properties of solids', 'properties of solids and liquids'],
  'mechanical properties of fluids': ['mechanical properties of fluids', 'properties of solids and liquids'],
  'thermal properties of matter': ['thermal properties of matter', 'properties of solids and liquids'],
  'thermodynamics': ['thermodynamics', 'chemical thermodynamics'],
  'kinetic theory': ['kinetic theory', 'kinetic theory of gases'],
  'oscillations': ['oscillations', 'oscillations and waves'],
  'waves': ['waves', 'oscillations and waves'],
  'electric charges & fields': ['electric charges and fields', 'electrostatics'],
  'electrostatic potential & capacitance': ['electrostatic potential and capacitance', 'electrostatics'],
  'current electricity': ['current electricity'],
  'moving charges & magnetism': ['moving charges and magnetism', 'magnetic effects of current and magnetism'],
  'magnetism & matter': ['magnetism and matter', 'magnetic effects of current and magnetism'],
  'electromagnetic induction': ['electromagnetic induction', 'electromagnetic induction and alternating currents'],
  'alternating current': ['alternating current', 'electromagnetic induction and alternating currents'],
  'electromagnetic waves': ['electromagnetic waves'],
  'ray optics & optical instruments': ['ray optics and optical instruments', 'optics'],
  'wave optics': ['wave optics', 'optics'],
  'dual nature of radiation & matter': ['dual nature of radiation and matter', 'dual nature of matter and radiation'],
  'atoms': ['atoms', 'atoms and nuclei'],
  'nuclei': ['nuclei', 'atoms and nuclei'],
  'semiconductor electronics': ['semiconductor electronics', 'electronic devices'],
  'some basic concepts of chemistry': ['some basic concepts of chemistry', 'some basic concepts in chemistry'],
  'structure of atom': ['structure of atom', 'atomic structure'],
  'classification of elements and periodicity': ['classification of elements and periodicity in properties', 'classification of elements and periodicity'],
  'chemical bonding and molecular structure': ['chemical bonding and molecular structure'],
  'equilibrium': ['equilibrium'],
  'redox reactions': ['redox reactions', 'redox reactions and electrochemistry'],
  'the p-block elements': ['the p-block elements', 'p-block elements', 'p-block elements (group 13 & 14)'],
  'organic chemistry – some basic principles and techniques': ['organic chemistry - some basic principles and techniques', 'some basic principles of organic chemistry', 'organic reaction mechanism', 'organic name reactions'],
  'hydrocarbons': ['hydrocarbons'],
  'solutions': ['solutions'],
  'electrochemistry': ['electrochemistry', 'redox reactions and electrochemistry'],
  'chemical kinetics': ['chemical kinetics'],
  'd- and f-block elements': ['d and f block elements', 'd and f- block elements'],
  'coordination compounds': ['coordination compounds', 'co-ordination compounds'],
  'haloalkanes and haloarenes': ['haloalkanes and haloarenes', 'organic compounds containing halogens'],
  'alcohols, phenols and ethers': ['alcohols, phenols and ethers', 'alcohols, phenols, and ethers'],
  'aldehydes, ketones and carboxylic acids': ['aldehydes, ketones and carboxylic acids', 'organic compounds containing oxygen'],
  'amines': ['amines', 'organic compounds containing nitrogen'],
  'biomolecules': ['biomolecules'],
  'the living world': ['the living world', 'biological classification']
};

function isCleanQuestion(q) {
  if (q.exam && !/NEET/i.test(q.exam) && !/JEE Main/i.test(q.exam)) return false;
  if (!v.validateNeetQuestion(q, 'FULL').valid) return false;
  const txt = v.getQuestionText(q);
  const all = [txt, ...(q.options || []), q.explanation || ''].join(' ');
  const stripped = all.replace(/\$\$[\s\S]*?\$\$/g, '').replace(/\$[^$]*?\$/g, '').replace(/\\\([\s\S]*?\\\)/g, '');
  if (/\\(frac|sqrt|times|div|alpha|beta|theta|ce|mathrm|begin\{aligned\})/.test(stripped)) return false;
  if (/\\\\(frac|sqrt|times|ce|mathrm)/.test(all)) return false;
  if (/recompute|wait,|let me|\boops\b|actually,|sorry|as an ai|options provided are incorrect|options do not match|does not match/i.test(all)) return false;
  return true;
}

function hashSeed(str) {
  return crypto.createHash('md5').update(String(str)).digest().readUInt32BE(0);
}

const client = new MongoClient(process.env.MONGODB_URI);
await client.connect();
const db = client.db();

console.log(`Loading clean questionBank pool (DRY_RUN=${DRY_RUN})...`);
const allQs = await db.collection('questionBank').find({ subject: { $in: v.NEET_SUBJECTS } }).toArray();

// Index clean questions by subject -> chapterLower -> [docs]
const poolBySubjChap = { Physics: {}, Chemistry: {}, Botany: {}, Zoology: {} };
for (const q of allQs) {
  if (!isCleanQuestion(q)) continue;
  const ch = (q.chapter || q.topic || '').toLowerCase().trim();
  if (!ch) continue;
  if (!poolBySubjChap[q.subject][ch]) poolBySubjChap[q.subject][ch] = [];
  poolBySubjChap[q.subject][ch].push(q);
}

function getBucketsForCardChapters(subject, cardChapters, classGrade) {
  const buckets = [];
  for (const ch of cardChapters) {
    const lc = ch.toLowerCase().trim();
    const aliases = CHAPTER_ALIASES[lc] || [lc];
    const bucket = [];
    const seen = new Set();
    for (const a of aliases) {
      for (const q of poolBySubjChap[subject][a] || []) {
        const idStr = q._id.toString();
        if (seen.has(idStr)) continue;
        const qCls = v.classifyQuestionClass(q);
        if (classGrade === '11' && qCls !== '11') {
          if (!(lc === 'the p-block elements' && q.class !== 'Class 12')) continue;
        }
        if (classGrade === '12' && qCls !== '12') continue;
        seen.add(idStr);
        bucket.push(q);
      }
    }
    if (bucket.length > 0) buckets.push(bucket);
  }
  return buckets;
}

const tpColl = db.collection('testPapers');
const backupColl = db.collection(BACKUP_COLL);
const reportColl = db.collection('testAuditReports');

const summary = {
  dryRun: DRY_RUN,
  totalCards: liveCards.length,
  repairedExisting: 0,
  initializedMissing: 0,
  failed: []
};

for (let idx = 0; idx < liveCards.length; idx++) {
  const card = liveCards[idx];
  const existing = await tpColl.findOne({ testId: card.id });

  if (existing && !DRY_RUN) {
    const hasBackup = await backupColl.findOne({ testId: card.id });
    if (!hasBackup) {
      const { _id, ...rest } = existing;
      await backupColl.insertOne({ ...rest, backedUpAt: new Date(), auditVersion: AUDIT_VERSION });
    }
  }

  const usedIds = new Set();
  const usedStems = new Set();
  const finalQuestions = [];
  const seed = hashSeed(card.id);
  const diffRank = (d) => {
    const target = card.difficulty || 'Medium';
    if (target === 'Easy') return d === 'Easy' ? 0 : d === 'Medium' || d === 'Moderate' ? 1 : 2;
    if (target === 'Hard') return d === 'Difficult' || d === 'Hard' || d === 'hard' ? 0 : d === 'Medium' || d === 'Moderate' ? 1 : 2;
    return d === 'Medium' || d === 'Moderate' ? 0 : d === 'Easy' ? 1 : 2;
  };

  let subjShortage = null;
  for (let sIdx = 0; sIdx < v.NEET_SUBJECTS.length; sIdx++) {
    const subj = v.NEET_SUBJECTS[sIdx];
    const cardChapters = card.syllabus?.[subj] || [];
    const buckets = getBucketsForCardChapters(subj, cardChapters, card.classGrade);
    // Sort and rotate each chapter bucket independently, then round-robin across buckets
    const orderedBuckets = buckets.map((bucket, bIdx) => {
      const sorted = [...bucket].sort((a, b) => diffRank(a.difficulty) - diffRank(b.difficulty));
      const offset = sorted.length > 0 ? (seed + sIdx * 41 + bIdx * 17) % sorted.length : 0;
      const rotated = [...sorted.slice(offset), ...sorted.slice(0, offset)];
      const nonAr = rotated.filter((q) => !/Assertion|Reason/i.test(v.getQuestionText(q)));
      const ar = rotated.filter((q) => /Assertion|Reason/i.test(v.getQuestionText(q)));
      return [...nonAr, ...ar.slice(0, 1)];
    });

    const picked = [];
    const ptrs = orderedBuckets.map(() => 0);
    while (picked.length < v.NEET_TARGET_PER_SUBJECT) {
      let progressed = false;
      for (let b = 0; b < orderedBuckets.length && picked.length < v.NEET_TARGET_PER_SUBJECT; b++) {
        const list = orderedBuckets[b];
        while (ptrs[b] < list.length) {
          const q = list[ptrs[b]++];
          const idStr = q._id.toString();
          const stem = v.getQuestionText(q).toLowerCase().replace(/\s+/g, ' ').trim();
          if (usedIds.has(idStr) || usedStems.has(stem)) continue;
          usedIds.add(idStr);
          usedStems.add(stem);
          picked.push(q);
          progressed = true;
          break;
        }
      }
      if (!progressed) break;
    }

    if (picked.length < v.NEET_TARGET_PER_SUBJECT) {
      subjShortage = { subj, got: picked.length, chapters: cardChapters };
      break;
    }
    finalQuestions.push(...picked);
  }

  if (subjShortage) {
    summary.failed.push({ testId: card.id, ...subjShortage });
    continue;
  }

  const check = v.validateNeetTest({
    testId: card.id,
    title: card.title,
    exam: 'NEET',
    questions: finalQuestions,
    duration: 180,
    totalMarks: 720
  });

  if (!check.valid) {
    summary.failed.push({ testId: card.id, errors: check.errors });
    continue;
  }

  if (!DRY_RUN) {
    const qIds = finalQuestions.map((q) => q._id);
    if (existing) {
      await tpColl.updateOne(
        { _id: existing._id },
        {
          $set: {
            title: card.title,
            type: 'LIVE',
            exam: 'NEET',
            classGrade: card.classGrade,
            difficulty: card.difficulty,
            syllabus: card.syllabus,
            liveStart: card.liveStart,
            liveEnd: card.liveEnd,
            questions: qIds,
            duration: 180,
            totalMarks: 720,
            lastAuditedAt: new Date(),
            auditVersion: AUDIT_VERSION,
            updatedAt: new Date()
          }
        }
      );
    } else {
      await tpColl.insertOne({
        testId: card.id,
        title: card.title,
        type: 'LIVE',
        exam: 'NEET',
        subject: 'Mixed',
        classGrade: card.classGrade,
        difficulty: card.difficulty,
        syllabus: card.syllabus,
        liveStart: card.liveStart,
        liveEnd: card.liveEnd,
        questions: qIds,
        duration: 180,
        totalMarks: 720,
        createdAt: new Date(),
        lastAuditedAt: new Date(),
        auditVersion: AUDIT_VERSION,
        updatedAt: new Date()
      });
    }

    await reportColl.updateOne(
      { testId: card.id },
      {
        $set: {
          testId: card.id,
          title: card.title,
          status: 'VERIFIED',
          auditVersion: AUDIT_VERSION,
          auditedAt: new Date(),
          subjectCounts: check.subjectCounts,
          totalQuestions: finalQuestions.length,
          syllabus: card.syllabus
        }
      },
      { upsert: true }
    );
  }

  if (existing) summary.repairedExisting++;
  else summary.initializedMissing++;
}

console.log('=== STAGE 2 REPAIR SUMMARY ===');
console.log(JSON.stringify(summary, null, 2));
await client.close();
