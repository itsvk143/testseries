import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

const require = createRequire(process.cwd() + '/package.json');
const dotenv = require('dotenv');
const { MongoClient, ObjectId } = require('mongodb');

dotenv.config({ path: '.env.local' });

const SCRATCH_DIR = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const jmMod = await import(pathToFileURL(path.resolve('src/data/exams/jeeMains.js')).href);
const liveCards = jmMod.jeeMainsTests.filter((t) => t.type === 'LIVE');
const cardMap = new Map(liveCards.map((c) => [c.id, c]));

const CHAPTER_ALIASES = {
  'physics and measurement': ['units and measurements', 'units & measurements', 'physics and measurement'],
  'kinematics': ['motion in a straight line', 'motion in a plane', 'kinematics'],
  'laws of motion': ['laws of motion'],
  'work, energy and power': ['work, energy and power', 'work, energy & power', 'work energy and power'],
  'rotational motion': ['system of particles and rotational motion', 'system of particles & rotational motion', 'rotational motion'],
  'gravitation': ['gravitation'],
  'properties of solids and liquids': ['mechanical properties of solids', 'mechanical properties of fluids', 'thermal properties of matter', 'properties of solids and liquids'],
  'thermodynamics': ['thermodynamics', 'chemical thermodynamics'],
  'kinetic theory of gases': ['kinetic theory', 'kinetic theory of gases'],
  'oscillations and waves': ['oscillations', 'waves', 'oscillations and waves'],
  'electrostatics': ['electric charges and fields', 'electric charges & fields', 'electrostatic potential and capacitance', 'electrostatic potential & capacitance', 'electrostatics'],
  'current electricity': ['current electricity'],
  'magnetic effects of current and magnetism': ['moving charges and magnetism', 'moving charges & magnetism', 'magnetism and matter', 'magnetism & matter', 'magnetic effects of current and magnetism'],
  'electromagnetic induction and alternating currents': ['electromagnetic induction', 'alternating current', 'electromagnetic induction and alternating currents'],
  'electromagnetic waves': ['electromagnetic waves'],
  'optics': ['ray optics and optical instruments', 'ray optics & optical instruments', 'wave optics', 'optics'],
  'dual nature of matter and radiation': ['dual nature of radiation and matter', 'dual nature of radiation & matter', 'dual nature of matter and radiation'],
  'atoms and nuclei': ['atoms', 'nuclei', 'atoms and nuclei'],
  'electronic devices': ['semiconductor electronics', 'electronic devices'],
  'experimental skills': ['experimental skills'],
  'some basic concepts in chemistry': ['some basic concepts in chemistry', 'some basic concepts of chemistry'],
  'atomic structure': ['atomic structure', 'structure of atom'],
  'chemical bonding and molecular structure': ['chemical bonding and molecular structure'],
  'chemical thermodynamics': ['chemical thermodynamics', 'thermodynamics'],
  'solutions': ['solutions'],
  'equilibrium': ['equilibrium'],
  'redox reactions and electrochemistry': ['redox reactions and electrochemistry', 'redox reactions', 'electrochemistry'],
  'chemical kinetics': ['chemical kinetics'],
  'classification of elements and periodicity in properties': ['classification of elements and periodicity in properties', 'classification of elements and periodicity'],
  'p-block elements': ['p-block elements', 'the p-block elements', 'p-block elements (group 13 & 14)'],
  'd- and f-block elements': ['d- and f-block elements', 'd and f- block elements', 'd and f block elements', 'd and f-block elements'],
  'coordination compounds': ['coordination compounds', 'co-ordination compounds'],
  'purification and characterisation of organic compounds': ['purification and characterisation of organic compounds', 'organic chemistry - some basic principles and techniques'],
  'some basic principles of organic chemistry': ['some basic principles of organic chemistry', 'organic chemistry - some basic principles and techniques', 'organic reaction mechanism', 'organic name reactions'],
  'hydrocarbons': ['hydrocarbons'],
  'organic compounds containing halogens': ['organic compounds containing halogens', 'haloalkanes and haloarenes'],
  'organic compounds containing oxygen': ['organic compounds containing oxygen', 'alcohols, phenols and ethers', 'aldehydes, ketones and carboxylic acids'],
  'organic compounds containing nitrogen': ['organic compounds containing nitrogen', 'amines'],
  'biomolecules': ['biomolecules'],
  'principles related to practical chemistry': ['principles related to practical chemistry'],
  'sets, relations and functions': ['sets, relations and functions', 'sets', 'relations and functions', 'relations and functions (12)', 'sets, relations, and functions'],
  'complex numbers and quadratic equations': ['complex numbers and quadratic equations', 'complex numbers', 'quadratic equations'],
  'matrices and determinants': ['matrices and determinants', 'matrices & determinants', 'matrices', 'determinants'],
  'permutations and combinations': ['permutations and combinations', 'permutations & combinations'],
  'binomial theorem and its simple applications': ['binomial theorem and its simple applications', 'binomial theorem'],
  'sequence and series': ['sequence and series', 'sequences and series', 'sequences & series'],
  'limit, continuity and differentiability': ['limit, continuity and differentiability', 'limits, continuity & differentiability', 'limits and derivatives', 'continuity and differentiability', 'application of derivatives', 'applications of derivatives'],
  'integral calculus': ['integral calculus', 'integrals', 'indefinite integration', 'definite integration', 'application of integrals', 'applications of integrals', 'area under curves', 'areas'],
  'differential equations': ['differential equations'],
  'coordinate geometry': ['coordinate geometry', 'straight lines', 'circles', 'conic sections', 'conic sections (parabola, ellipse, hyperbola)', 'parabola', 'ellipse', 'hyperbola'],
  'three dimensional geometry': ['three dimensional geometry', 'three-dimensional geometry', 'introduction to three dimensional geometry', '3d geometry'],
  'vector algebra': ['vector algebra', 'vectors'],
  'statistics and probability': ['statistics and probability', 'statistics', 'probability', 'probability (12)'],
  'trigonometry': ['trigonometry', 'trigonometric functions', 'inverse trigonometric functions', 'trigonometric identities']
};

function normChapter(ch) {
  return String(ch || '').toLowerCase().replace(/[–—]/g, '-').replace(/,\s+and\s+/g, ' and ').replace(/\s+/g, ' ').trim();
}

function getAliasSet(ch) {
  const n = normChapter(ch);
  const set = new Set([n]);
  for (const [k, arr] of Object.entries(CHAPTER_ALIASES)) {
    const grp = new Set([normChapter(k), ...arr.map(normChapter)]);
    if (grp.has(n)) for (const g of grp) set.add(g);
  }
  return set;
}

function isCleanActive(q) {
  if (!q || q.isActive === false) return false;
  const txt = String(q.questionText || q.question || '').trim();
  const exp = String(q.explanation || '').trim();
  if (txt.length < 10 || exp.length < 10) return false;
  const opts = Array.isArray(q.options) ? q.options : [];
  const optTexts = opts.map((o) => String(typeof o === 'string' ? o : o?.text ?? '').trim());
  const isNum = /numerical|integer/i.test(q.questionType || q.type || '') || opts.length === 0;
  if (!isNum) {
    if (opts.length !== 4 || optTexts.some((t) => !t) || new Set(optTexts).size < 4) return false;
    const ans = q.correctAnswer ?? q.correctOptionIndex;
    if (!Number.isInteger(ans) || ans < 0 || ans > 3) return false;
  } else {
    const numVal = q.correctAnswer ?? q.numericalAnswer ?? q.answer;
    if (numVal === undefined || numVal === null || String(numVal).trim() === '' || Number.isNaN(Number(String(numVal).trim()))) return false;
  }
  const all = [txt, ...optTexts, exp].join(' ');
  if (((all.match(/(?<!\\)\$/g) || []).length) % 2 !== 0) return false;
  const stripped = all.replace(/\$\$[\s\S]*?\$\$/g, '').replace(/\$[^$]*?\$/g, '').replace(/\\\([\s\S]*?\\\)/g, '');
  if (/\\(frac|sqrt|times|div|alpha|beta|theta|ce|mathrm|int|lim|begin\{aligned\})/.test(stripped)) return false;
  if (/recompute|wait,|let me|\boops\b|actually,|sorry|as an ai|options provided are incorrect|options do not match|does not match/i.test(all)) return false;
  return true;
}

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();
  const tpColl = db.collection('testPapers');
  const qbColl = db.collection('questionBank');

  // Preload all clean active Physics, Chemistry, Math questions grouped by subject + normChapter
  const allPool = await qbColl.find({
    subject: { $in: ['Physics', 'Chemistry', 'Mathematics'] },
    isActive: { $ne: false }
  }).toArray();

  const cleanBySubjChap = { Physics: new Map(), Chemistry: new Map(), Mathematics: new Map() };
  for (const q of allPool) {
    if (!isCleanActive(q)) continue;
    const nc = normChapter(q.chapter);
    if (!cleanBySubjChap[q.subject].has(nc)) cleanBySubjChap[q.subject].set(nc, []);
    cleanBySubjChap[q.subject].get(nc).push(q);
  }

  function findCandidates(subj, targetChapter, usedIds) {
    const aliases = getAliasSet(targetChapter);
    const out = [];
    for (const [nc, arr] of cleanBySubjChap[subj].entries()) {
      if (aliases.has(nc)) {
        for (const q of arr) {
          if (!usedIds.has(String(q._id))) out.push(q);
        }
      }
    }
    return out;
  }

  const repairLogs = [];
  const globalPickIdx = new Map();

  for (const card of liveCards) {
    const tp = await tpColl.findOne({ testId: card.id });
    if (!tp) continue;
    const qIds = tp.questions.map((id) => new ObjectId(String(id)));
    const qDocs = await qbColl.find({ _id: { $in: qIds } }).toArray();
    const qMap = new Map(qDocs.map((d) => [String(d._id), d]));

    const newQuestions = [...tp.questions];
    const usedIds = new Set(newQuestions.map(String));
    const slotsModified = [];

    for (const subj of ['Physics', 'Chemistry', 'Mathematics']) {
      const dispChaps = card.syllabus?.[subj] || [];
      if (dispChaps.length === 0) continue;

      // Collect indices of this subject in the test
      const subjIndices = [];
      for (let i = 0; i < newQuestions.length; i++) {
        const q = qMap.get(String(newQuestions[i]));
        if (q?.subject === subj) subjIndices.push(i);
      }

      // 1. Replace any out-of-syllabus slot for this subject
      const allowedSet = new Set();
      for (const ch of dispChaps) for (const a of getAliasSet(ch)) allowedSet.add(a);

      let rrIdx = 0;
      for (const idx of subjIndices) {
        const q = qMap.get(String(newQuestions[idx]));
        if (!allowedSet.has(normChapter(q?.chapter))) {
          const targetChap = dispChaps[rrIdx % dispChaps.length];
          rrIdx++;
          const cands = findCandidates(subj, targetChap, usedIds);
          if (cands.length > 0) {
            const gKey = `${subj}|${normChapter(targetChap)}`;
            const offset = globalPickIdx.get(gKey) || 0;
            const pick = cands[offset % cands.length];
            globalPickIdx.set(gKey, offset + 1);

            const origId = String(newQuestions[idx]);
            newQuestions[idx] = newQuestions[idx] instanceof ObjectId ? pick._id : String(pick._id);
            usedIds.add(String(pick._id));
            qMap.set(String(pick._id), pick);
            slotsModified.push({
              subject: subj,
              position: idx + 1,
              originalQuestionId: origId,
              originalChapter: q?.chapter,
              replacementQuestionId: String(pick._id),
              replacementChapter: pick.chapter,
              reason: 'Out-of-syllabus mismatch'
            });
          }
        }
      }

      // 2. Ensure every displayed chapter (when dispChaps.length <= 25) has >= 1 question
      if (dispChaps.length <= subjIndices.length) {
        const coveredSet = new Set();
        for (const idx of subjIndices) {
          const q = qMap.get(String(newQuestions[idx]));
          if (q?.chapter) coveredSet.add(normChapter(q.chapter));
        }

        const missingChaps = dispChaps.filter((ch) => {
          const aliases = getAliasSet(ch);
          return ![...aliases].some((a) => coveredSet.has(a));
        });

        if (missingChaps.length > 0) {
          // Find slots from chapters that have > 1 question in this test
          const countByNormChap = {};
          for (const idx of subjIndices) {
            const q = qMap.get(String(newQuestions[idx]));
            const nc = normChapter(q?.chapter);
            countByNormChap[nc] = (countByNormChap[nc] || 0) + 1;
          }

          for (const mChap of missingChaps) {
            // Find a donor slot whose chapter has >= 2 questions
            const donorIdx = subjIndices.find((idx) => {
              const q = qMap.get(String(newQuestions[idx]));
              return (countByNormChap[normChapter(q?.chapter)] || 0) >= 2;
            });
            if (donorIdx === undefined) continue;

            const cands = findCandidates(subj, mChap, usedIds);
            if (cands.length === 0) {
              console.log(`WARNING: No clean candidates for ${card.id} | ${subj} | ${mChap}`);
              continue;
            }

            const gKey = `${subj}|${normChapter(mChap)}`;
            const offset = globalPickIdx.get(gKey) || 0;
            const pick = cands[offset % cands.length];
            globalPickIdx.set(gKey, offset + 1);

            const donorQ = qMap.get(String(newQuestions[donorIdx]));
            const donorNc = normChapter(donorQ?.chapter);
            countByNormChap[donorNc]--;
            countByNormChap[normChapter(pick.chapter)] = (countByNormChap[normChapter(pick.chapter)] || 0) + 1;

            const origId = String(newQuestions[donorIdx]);
            newQuestions[donorIdx] = newQuestions[donorIdx] instanceof ObjectId ? pick._id : String(pick._id);
            usedIds.add(String(pick._id));
            qMap.set(String(pick._id), pick);
            slotsModified.push({
              subject: subj,
              position: donorIdx + 1,
              originalQuestionId: origId,
              originalChapter: donorQ?.chapter,
              replacementQuestionId: String(pick._id),
              replacementChapter: pick.chapter,
              reason: `Missing chapter coverage for ${mChap}`
            });
          }
        }
      }
    }

    if (slotsModified.length > 0) {
      const updateObj = { questions: newQuestions, updatedAt: new Date() };
      if (Array.isArray(tp.questionIds)) updateObj.questionIds = newQuestions.map(String);
      await tpColl.updateOne({ _id: tp._id }, { $set: updateObj });
      repairLogs.push({ testId: card.id, slotsModifiedCount: slotsModified.length, slotsModified });
      console.log(`Repaired ${card.id}: ${slotsModified.length} slots`);
    }
  }

  fs.writeFileSync(`${SCRATCH_DIR}/jee_mains_test_repair_log.json`, JSON.stringify({
    totalTestsModified: repairLogs.length,
    totalSlotsModified: repairLogs.reduce((s, r) => s + r.slotsModifiedCount, 0),
    repairLogs
  }, null, 2));

  console.log('Total tests modified:', repairLogs.length, 'Total slots modified:', repairLogs.reduce((s, r) => s + r.slotsModifiedCount, 0));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
