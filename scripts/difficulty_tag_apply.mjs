import dotenv from 'dotenv';
dotenv.config({ path: '/Users/laxmikumari/Desktop/web/testseries/.env.local' });

import fs from 'node:fs';
import path from 'node:path';
import { MongoClient, ObjectId } from 'mongodb';

async function main() {
    const outDir = '/Users/laxmikumari/Desktop/web/testseries/reports/difficulty-tag-audit';
    const manifestPath = path.join(outDir, 'correction-manifest.json');
    if (!fs.existsSync(manifestPath)) {
        throw new Error('correction-manifest.json not found. Run difficulty_tag_audit.mjs first.');
    }

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    console.log(`Loaded ${manifest.length} verified tag corrections.`);

    const client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    const db = client.db('testseries');
    const qCol = db.collection('questionBank');

    const BATCH_SIZE = 2000;
    let matchedCount = 0;
    let modifiedCount = 0;

    try {
        for (let i = 0; i < manifest.length; i += BATCH_SIZE) {
            const batch = manifest.slice(i, i + BATCH_SIZE);
            const ops = batch.map((item) => {
                const idFilter =
                    ObjectId.isValid(item.questionId) && item.questionId.length === 24
                        ? { $in: [new ObjectId(item.questionId), item.questionId] }
                        : item.questionId;
                return {
                    updateOne: {
                        filter: { _id: idFilter },
                        update: {
                            $set: {
                                difficulty: item.newDifficulty.label,
                                difficultyScore: item.newDifficulty.score,
                                difficultyLevel: item.newDifficulty.label,
                                difficultyAuditedAt: new Date(),
                            },
                        },
                    },
                };
            });
            const res = await qCol.bulkWrite(ops, { ordered: false });
            matchedCount += res.matchedCount;
            modifiedCount += res.modifiedCount;
        }
        console.log('DIFFICULTY_TAG_CORRECTIONS_APPLIED:', JSON.stringify({ matchedCount, modifiedCount }));
    } catch (err) {
        if (err?.code === 8000 || /over your space quota/i.test(err?.message || '')) {
            console.warn('BLOCKED_BY_ATLAS_QUOTA:', err.message);
            await client.close();
            process.exit(2);
        }
        throw err;
    }

    await client.close();
}

main().catch((err) => {
    console.error('DIFFICULTY_TAG_APPLY_FAILED:', err);
    process.exit(1);
});
