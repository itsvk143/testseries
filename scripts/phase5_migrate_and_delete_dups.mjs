import 'dotenv/config';
import dotenv from 'dotenv';
import fs from 'fs';
import { MongoClient, ObjectId } from 'mongodb';

dotenv.config({ path: '.env.local' });

const SCRATCH = '/Users/laxmikumari/.gemini/antigravity/brain/cc80d53a-c2a3-4462-a796-acaeab950ff6/scratch';
const plan = JSON.parse(fs.readFileSync(`${SCRATCH}/dup_deletion_plan.json`, 'utf8'));

function toIdVariants(ids) {
  return ids.flatMap((id) => {
    try {
      return [new ObjectId(id), String(id)];
    } catch {
      return [String(id)];
    }
  });
}

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db();

  const qb = db.collection('questionBank');
  const tpColl = db.collection('testPapers');
  const tpBackupColl = db.collection('backup_before_delete_testPapers_20261202');

  const deletionResults = {};

  for (const key of ['redox_electrochem', 'coordination_compounds', 'df_block_elements', 'chem_kinetics']) {
    const grp = plan[key];
    console.log(`\n--- Processing ${grp.label} ---`);

    if (grp.uncertainCount > 0 || grp.validatedCount !== grp.expectedDups) {
      throw new Error(`Validation failed for ${grp.label}: validated=${grp.validatedCount}, expected=${grp.expectedDups}, uncertain=${grp.uncertainCount}`);
    }

    // Check if already deleted in a previous step
    const idVariants = toIdVariants(grp.validatedDupIds);
    const currentDupInDb = await qb.countDocuments({ _id: { $in: idVariants }, isActive: false, auditStatus: 'EXCLUDED_DUPLICATE' });
    if (currentDupInDb === 0) {
      console.log(`[${grp.label}] Already deleted (${grp.expectedDups}). Skipping.`);
      deletionResults[key] = { label: grp.label, migratedPaperCount: 0, migratedSlotCount: 0, deletedCount: grp.expectedDups };
      continue;
    }

    // 1. Migrate any testPaper references (ObjectId OR string) from dupId -> counterpartId
    const backupDocs = await db.collection(grp.backupColl).find({}).toArray();
    const dupToCp = new Map(backupDocs.map((d) => [String(d._id), String(d.retainedCounterpartId)]));
    let migratedPaperCount = 0;
    let migratedSlotCount = 0;

    const papers = await tpColl.find({ questions: { $in: idVariants } }).toArray();
    for (const p of papers) {
      const hasBackup = await tpBackupColl.findOne({ testId: p.testId });
      if (!hasBackup) {
        const { _id, ...rest } = p;
        await tpBackupColl.insertOne({ ...rest, backedUpAt: new Date() });
      }

      let changed = false;
      const updatedQs = (p.questions || []).map((qid) => {
        const s = String(qid);
        if (dupToCp.has(s)) {
          changed = true;
          migratedSlotCount++;
          const cpId = dupToCp.get(s);
          return qid instanceof ObjectId ? new ObjectId(cpId) : cpId;
        }
        return qid;
      });

      if (changed) {
        await tpColl.updateOne(
          { _id: p._id },
          { $set: { questions: updatedQs, updatedAt: new Date() } }
        );
        migratedPaperCount++;
      }
    }

    // 2. Verify zero remaining testPapers reference any duplicate ID in this chapter
    const remainingRefs = await tpColl.countDocuments({ questions: { $in: idVariants } });
    if (remainingRefs > 0) {
      throw new Error(`Aborting ${grp.label}: ${remainingRefs} testPapers still reference duplicate IDs!`);
    }

    // 3. Verify defective IDs are NOT in deletion list
    const defSet = new Set(grp.defectiveIds);
    for (const did of grp.validatedDupIds) {
      if (defSet.has(did)) {
        throw new Error(`Aborting ${grp.label}: defective ID ${did} found in deletion list!`);
      }
    }

    // 4. Execute safe permanent deletion using validated _ids + strict inactive/duplicate filter
    const delRes = await qb.deleteMany({
      _id: { $in: idVariants },
      isActive: false,
      auditStatus: 'EXCLUDED_DUPLICATE'
    });

    console.log(
      `[${grp.label}] migratedPapers=${migratedPaperCount}, migratedSlots=${migratedSlotCount}, deletedCount=${delRes.deletedCount}/${grp.expectedDups}`
    );

    if (delRes.deletedCount !== grp.expectedDups) {
      throw new Error(`Deletion count mismatch for ${grp.label}: deleted ${delRes.deletedCount}, expected ${grp.expectedDups}`);
    }

    deletionResults[key] = {
      label: grp.label,
      migratedPaperCount,
      migratedSlotCount,
      deletedCount: delRes.deletedCount
    };
  }

  fs.writeFileSync(`${SCRATCH}/dup_deletion_results.json`, JSON.stringify(deletionResults, null, 2));
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
