import dotenv from 'dotenv';
dotenv.config({ path: '/Users/laxmikumari/Desktop/web/testseries/.env.local' });

import fs from 'node:fs';
import path from 'node:path';
import { MongoClient, ObjectId } from 'mongodb';

async function main() {
    const outDir = '/Users/laxmikumari/Desktop/web/testseries/reports/poll-difficulty-reordering';
    const updatesPath = path.join(outDir, 'proposed-updates.json');
    if (!fs.existsSync(updatesPath)) {
        throw new Error('proposed-updates.json not found. Run poll_difficulty_diagram_audit.mjs first.');
    }

    const updates = JSON.parse(fs.readFileSync(updatesPath, 'utf8'));
    console.log(`Loaded ${updates.length} proposed question metadata updates.`);

    const client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    const db = client.db('testseries');
    const qCol = db.collection('questionBank');

    const allIdCandidates = [];
    for (const u of updates) {
        allIdCandidates.push(u._idStr);
        if (ObjectId.isValid(u._idStr) && u._idStr.length === 24) {
            allIdCandidates.push(new ObjectId(u._idStr));
        }
    }

    // Stage 7: Pre-migration backup of existing difficulty/ordering fields
    const backupDocs = await qCol
        .find(
            { _id: { $in: allIdCandidates } },
            {
                projection: {
                    _id: 1,
                    subject: 1,
                    chapter: 1,
                    subtopic: 1,
                    subTopic: 1,
                    difficulty: 1,
                    difficultyScore: 1,
                    difficultyLevel: 1,
                    hasDiagram: 1,
                    diagramType: 1,
                    diagramPriority: 1,
                    reasoningComplexity: 1,
                    pollSortRank: 1,
                },
            }
        )
        .toArray();

    fs.writeFileSync(
        path.join(outDir, 'pre_migration_backup_20261217.json'),
        JSON.stringify(backupDocs)
    );
    console.log(`Saved pre-migration backup for ${backupDocs.length} documents.`);

    if (backupDocs.length !== updates.length) {
        throw new Error(`Count mismatch: backup=${backupDocs.length}, updates=${updates.length}. Aborting.`);
    }

    const idTypeMap = new Map();
    for (const doc of backupDocs) {
        idTypeMap.set(doc._id.toString(), doc._id);
    }

    // Stage 8: Controlled batched bulkWrite (metadata fields ONLY)
    const BATCH_SIZE = 2000;
    let modifiedCount = 0;
    let matchedCount = 0;

    for (let i = 0; i < updates.length; i += BATCH_SIZE) {
        const batch = updates.slice(i, i + BATCH_SIZE);
        const ops = batch.map((u) => ({
            updateOne: {
                filter: { _id: idTypeMap.get(u._idStr) || u._idStr },
                update: {
                    $set: {
                        difficultyScore: u.difficultyScore,
                        difficultyLevel: u.difficultyLevel,
                        hasDiagram: u.hasDiagram,
                        diagramType: u.diagramType,
                        diagramPriority: u.diagramPriority,
                        reasoningComplexity: u.reasoningComplexity,
                        pollSortRank: u.pollSortRank,
                    },
                },
            },
        }));
        const res = await qCol.bulkWrite(ops, { ordered: false });
        matchedCount += res.matchedCount;
        modifiedCount += res.modifiedCount;
    }

    // Ensure indexes for fast deterministic poll sorting
    await qCol.createIndex(
        { difficultyScore: -1, diagramPriority: -1, reasoningComplexity: -1, _id: 1 },
        { name: 'idx_poll_difficulty_diagram_sort', background: true }
    );

    // Invalidate pollMetadataCache so getSubjectChaptersMetadata rebuilds with new order
    const cacheClear = await db.collection('pollMetadataCache').deleteMany({});

    console.log('MIGRATION_COMPLETE:', JSON.stringify({
        totalUpdates: updates.length,
        matchedCount,
        modifiedCount,
        pollMetadataCacheCleared: cacheClear.deletedCount,
    }));

    await client.close();
}

main().catch((err) => {
    console.error('MIGRATION_FAILED:', err);
    process.exit(1);
});
