'use client';

const DB_NAME = 'polltest_cache_db';
const DB_VERSION = 1;
const STORE_NAME = 'testSeries';
const META_PREFIX = 'polltest_ts_meta_';

function openCacheDB() {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
        return Promise.resolve(null);
    }
    return new Promise((resolve) => {
        try {
            const req = window.indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    db.createObjectStore(STORE_NAME, { keyPath: 'exam' });
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
        } catch {
            resolve(null);
        }
    });
}

export async function readCachedTestSeries(exam) {
    if (!exam || typeof window === 'undefined') return null;
    try {
        const db = await openCacheDB();
        if (!db) return null;
        return await new Promise((resolve) => {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const store = tx.objectStore(STORE_NAME);
            const req = store.get(exam);
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => resolve(null);
        });
    } catch {
        return null;
    }
}

export async function writeCachedTestSeries(exam, tests) {
    if (!exam || !Array.isArray(tests) || typeof window === 'undefined') return;
    const updatedAt = Date.now();
    // Layer 2a: small metadata in localStorage for synchronous availability
    try {
        const counts = {};
        for (const t of tests) {
            const tp = t.type || 'OTHER';
            counts[tp] = (counts[tp] || 0) + 1;
        }
        window.localStorage.setItem(
            `${META_PREFIX}${exam}`,
            JSON.stringify({ updatedAt, total: tests.length, counts })
        );
    } catch {}

    // Layer 2b: full test metadata dataset in IndexedDB
    try {
        const db = await openCacheDB();
        if (!db) return;
        await new Promise((resolve) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            const store = tx.objectStore(STORE_NAME);
            store.put({ exam, tests, updatedAt });
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
        });
    } catch {}
}

export function readCachedTestSeriesMeta(exam) {
    if (!exam || typeof window === 'undefined') return null;
    try {
        const raw = window.localStorage.getItem(`${META_PREFIX}${exam}`);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

export function mergeExamTests(baseTests, payload, exam) {
    const customData = payload?.customTests || payload || {};
    const dynamicSubtopics = Array.isArray(payload?.subtopicTests) ? payload.subtopicTests : null;
    const dynamicSubjects = Array.isArray(payload?.subjectTests) ? payload.subjectTests : null;

    let baseFiltered = dynamicSubtopics ? baseTests.filter(t => t.type !== 'SUBTOPIC') : baseTests;
    if (dynamicSubjects) {
        baseFiltered = baseFiltered.filter(t => t.type !== 'SUBJECT');
    }

    const mergedTests = baseFiltered.map(test =>
        customData[test.id] ? { ...test, ...customData[test.id] } : test
    );

    const mergedDynamicSubjects = (dynamicSubjects || []).map(st =>
        customData[st.id] ? { ...st, ...customData[st.id] } : st
    );

    const mergedSubtopics = [];
    if (dynamicSubtopics) {
        const seenSubKey = new Set();
        for (const st of dynamicSubtopics) {
            const enriched = customData[st.id] ? { ...st, ...customData[st.id] } : st;
            const k = `${(enriched.subject || '').toLowerCase()}||${(enriched.chapter || '').toLowerCase()}||${(enriched.subtopic || enriched.title || '').toLowerCase()}`;
            if (!seenSubKey.has(k)) {
                seenSubKey.add(k);
                mergedSubtopics.push(enriched);
            }
        }
    }

    const existingIds = new Set(
        [...mergedTests, ...mergedDynamicSubjects, ...mergedSubtopics].map(t => t.id)
    );
    const purelyCustomTests = Object.values(customData).filter(
        ct => ct && ct.category === exam && !existingIds.has(ct.id)
    );

    return [...mergedTests, ...mergedDynamicSubjects, ...mergedSubtopics, ...purelyCustomTests];
}
