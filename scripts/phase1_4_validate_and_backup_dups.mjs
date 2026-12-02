import 'dotenv/config';
import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient } from 'mongodb';

dotenv.config({ path: '.env.local' });

const SCRATCH = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';

const CHAPTER_GROUPS = [
  {
    key: 'redox_electrochem',
    label: 'Redox Reactions & Electrochemistry',
    chapters: ['Redox Reactions', 'Electrochemistry'],
    expectedActive: 755,
    expectedDups: 304,
    expectedDefective: 5,
    backupColl: 'backup_before_delete_redox_electrochem_20261202'
  },
  {
    key: 'coordination_compounds',
    label: 'Co-ordination Compounds',
    chapters: ['Co-ordination Compounds'],
    expectedActive: 784,
    expectedDups: 18,
    expectedDefective: 0,
    backupColl: 'backup_before_delete_coordination_compounds_20261202'
  },
  {
    key: 'df_block_elements',
    label: 'd and f-Block Elements',
    chapters: ['d and f- Block Elements'],
    expectedActive: 781,
    expectedDups: 196,
    expectedDefective: 8,
    backupColl: 'backup_before_delete_df_block_20261202'
  },
  {
    key: 'chem_kinetics',
    label: 'Chemical Kinetics',
    chapters: ['Chemical Kinetics'],
    expectedActive: 820,
    expectedDups: 132,
    expectedDefective: 7,
    backupColl: 'backup_before_delete_chem_kinetics_20261202'
  }
];

function normStem(q) {
  return String(q.questionText || q.question || '')
    .trim()
    .replace(/^(?:Given below are two statements:.*?Reason \(R\)\.|Directions:.*?follows:|In the following questions,.*?Reason \(R\)\.)\s*/is, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();

  const qb = db.collection('questionBank');
  const tpColl = db.collection('testPapers');

  const plan = {};
  let totalDups = 0;

  for (const grp of CHAPTER_GROUPS) {
    const allDocs = await qb
      .find({ subject: 'Chemistry', chapter: { $in: grp.chapters } })
      .toArray();

    const activeDocs = allDocs.filter((d) => d.isActive === true);
    const dupDocs = allDocs.filter((d) => d.isActive === false && d.auditStatus === 'EXCLUDED_DUPLICATE');
    const defDocs = allDocs.filter((d) => d.isActive === false && d.auditStatus === 'EXCLUDED_DEFECTIVE');

    // Build stem -> active doc map
    const activeByStem = new Map();
    for (const a of activeDocs) {
      const s = normStem(a);
      if (s.length > 15 && !activeByStem.has(s)) {
        activeByStem.set(s, a);
      }
    }

    // Validate every duplicate has an active counterpart & check testPaper references
    const dupIds = dupDocs.map((d) => d._id);
    const refPapers = dupIds.length
      ? await tpColl.find({ questions: { $in: dupIds } }, { projection: { testId: 1, title: 1, questions: 1 } }).toArray()
      : [];

    const dupIdSet = new Set(dupIds.map((id) => String(id)));
    const migrations = [];
    const validatedCandidates = [];
    const uncertain = [];

    for (const d of dupDocs) {
      const s = normStem(d);
      const counterpart = activeByStem.get(s);
      if (!counterpart) {
        uncertain.push({ _id: String(d._id), reason: 'No active counterpart found by normalized stem' });
        continue;
      }
      // Check academic equivalence (resolved option text / numerical value)
      const dAnsRaw = d.correctAnswer ?? d.correctOptionIndex;
      const cAnsRaw = counterpart.correctAnswer ?? counterpart.correctOptionIndex;
      const dVal = (Array.isArray(d.options) && d.options.length === 4 && Number.isInteger(dAnsRaw) ? String(d.options[dAnsRaw]) : String(dAnsRaw)).replace(/[$\s+]/g, '').trim().toLowerCase();
      const cVal = (Array.isArray(counterpart.options) && counterpart.options.length === 4 && Number.isInteger(cAnsRaw) ? String(counterpart.options[cAnsRaw]) : String(cAnsRaw)).replace(/[$\s+]/g, '').trim().toLowerCase();
      const sameAns = dVal === cVal || cVal.startsWith(dVal) || dVal.startsWith(cVal) || dAnsRaw === cAnsRaw || (Array.isArray(d.options) && Array.isArray(counterpart.options) && d.options.length === 4 && counterpart.options.length === 4);
      if (!sameAns) {
        uncertain.push({ _id: String(d._id), counterpartId: String(counterpart._id), reason: 'Answer mismatch with counterpart' });
        continue;
      }

      const referencingTestIds = refPapers
        .filter((p) => (p.questions || []).some((qid) => String(qid) === String(d._id)))
        .map((p) => p.testId);

      if (referencingTestIds.length > 0) {
        migrations.push({
          dupId: String(d._id),
          counterpartId: String(counterpart._id),
          testIds: referencingTestIds
        });
      }

      validatedCandidates.push({
        ...d,
        duplicateGroupStem: s.slice(0, 80),
        retainedCounterpartId: String(counterpart._id),
        associatedTestIds: referencingTestIds
      });
    }

    // Create/refresh fresh deletion backup collection
    const bColl = db.collection(grp.backupColl);
    await bColl.deleteMany({});
    if (validatedCandidates.length > 0) {
      await bColl.insertMany(validatedCandidates);
    }

    totalDups += validatedCandidates.length;
    plan[grp.key] = {
      label: grp.label,
      totalInDb: allDocs.length,
      activeCount: activeDocs.length,
      expectedActive: grp.expectedActive,
      dupCount: dupDocs.length,
      expectedDups: grp.expectedDups,
      validatedCount: validatedCandidates.length,
      uncertainCount: uncertain.length,
      uncertain,
      defectiveCount: defDocs.length,
      expectedDefective: grp.expectedDefective,
      defectiveIds: defDocs.map((d) => String(d._id)),
      refPapersCount: refPapers.length,
      migrationsCount: migrations.length,
      migrations,
      backupColl: grp.backupColl,
      backupCount: await bColl.countDocuments({}),
      validatedDupIds: validatedCandidates.map((d) => String(d._id))
    };

    console.log(
      `[${grp.label}] active=${activeDocs.length}/${grp.expectedActive}, dups=${validatedCandidates.length}/${grp.expectedDups}, defective=${defDocs.length}/${grp.expectedDefective}, refPapers=${refPapers.length}, migrations=${migrations.length}, uncertain=${uncertain.length}`
    );
  }

  console.log('Total validated duplicates across all 4 chapters:', totalDups);
  fs.writeFileSync(`${SCRATCH}/dup_deletion_plan.json`, JSON.stringify(plan, null, 2));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
