'use client';

const DB_NAME = 'polltest_pwa_db';
const DB_VERSION = 1;
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export const IDB_STORES = [
  'subjects',
  'chapters',
  'subtopics',
  'testMetadata',
  'pollMetadata',
  'questionMetadata',
  'userPreferences',
  'syncMetadata',
];

let dbPromise = null;

export function normalizeAccountKey(email) {
  return String(email || 'anonymous').trim().toLowerCase() || 'anonymous';
}

export function openHierarchyDB() {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;

        const createStore = (name, keyPath, indexes = []) => {
          if (!db.objectStoreNames.contains(name)) {
            const store = db.createObjectStore(name, { keyPath });
            for (const idx of indexes) {
              store.createIndex(idx.name, idx.keyPath, { unique: Boolean(idx.unique) });
            }
          }
        };

        createStore('subjects', 'id', [
          { name: 'accountKey', keyPath: 'accountKey' },
          { name: 'exam', keyPath: 'exam' },
          { name: 'updatedAt', keyPath: 'updatedAt' },
        ]);
        createStore('chapters', 'id', [
          { name: 'accountKey', keyPath: 'accountKey' },
          { name: 'parentId', keyPath: 'parentId' },
          { name: 'subject', keyPath: 'subject' },
          { name: 'updatedAt', keyPath: 'updatedAt' },
        ]);
        createStore('subtopics', 'id', [
          { name: 'accountKey', keyPath: 'accountKey' },
          { name: 'parentId', keyPath: 'parentId' },
          { name: 'updatedAt', keyPath: 'updatedAt' },
        ]);
        createStore('testMetadata', 'id', [
          { name: 'accountKey', keyPath: 'accountKey' },
          { name: 'exam', keyPath: 'exam' },
          { name: 'updatedAt', keyPath: 'updatedAt' },
        ]);
        createStore('pollMetadata', 'id', [
          { name: 'accountKey', keyPath: 'accountKey' },
          { name: 'parentId', keyPath: 'parentId' },
          { name: 'subject', keyPath: 'subject' },
          { name: 'updatedAt', keyPath: 'updatedAt' },
        ]);
        createStore('questionMetadata', 'id', [
          { name: 'accountKey', keyPath: 'accountKey' },
          { name: 'parentId', keyPath: 'parentId' },
          { name: 'updatedAt', keyPath: 'updatedAt' },
        ]);
        createStore('userPreferences', 'key');
        createStore('syncMetadata', 'key');
      };

      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

function getAllByIndex(store, indexName, value) {
  return new Promise((resolve) => {
    try {
      const idx = store.index(indexName);
      const req = idx.getAll(value);
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

function getRecord(store, key) {
  return new Promise((resolve) => {
    try {
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Saves Poll Practice meta (exam, subjects, progress summary) to IndexedDB
 * scoped by accountKey. Never stores payment/subscription authorization proof.
 */
export async function savePollMetaHierarchy(accountEmail, metaPayload) {
  if (!metaPayload || typeof window === 'undefined') return;
  const db = await openHierarchyDB();
  if (!db) return;

  const accountKey = normalizeAccountKey(accountEmail);
  const now = Date.now();
  const expiresAt = now + DEFAULT_TTL_MS;
  const exam = String(metaPayload.exam || 'NEET');
  const subjects = Array.isArray(metaPayload.subjects) ? metaPayload.subjects : [];

  await new Promise((resolve) => {
    const tx = db.transaction(['subjects', 'syncMetadata'], 'readwrite');
    const subStore = tx.objectStore('subjects');
    const syncStore = tx.objectStore('syncMetadata');

    // Prune deleted/unauthorized subjects for this account
    getAllByIndex(subStore, 'accountKey', accountKey).then((existing) => {
      const incomingIds = new Set(subjects.map((s) => `${accountKey}::${exam}::${s.subject || s}`));
      for (const row of existing) {
        if (!incomingIds.has(row.id)) {
          subStore.delete(row.id);
        }
      }
      subjects.forEach((s, idx) => {
        const subjectName = typeof s === 'string' ? s : s.subject;
        const id = `${accountKey}::${exam}::${subjectName}`;
        subStore.put({
          id,
          accountKey,
          parentId: exam,
          exam,
          subject: subjectName,
          order: idx,
          summary: typeof s === 'object' ? s : { subject: subjectName },
          version: Number(metaPayload.fetchedAt || now),
          updatedAt: now,
          lastSyncedAt: now,
          expiresAt,
        });
      });

      syncStore.put({
        key: `poll_meta::${accountKey}`,
        accountKey,
        exam,
        version: Number(metaPayload.fetchedAt || now),
        lastSyncedAt: now,
        expiresAt,
        payloadMeta: {
          exam,
          totalPolls: metaPayload.totalPolls || 0,
          completedPolls: metaPayload.completedPolls || 0,
          fetchedAt: metaPayload.fetchedAt || now,
        },
      });
    });

    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

/**
 * Reads cached Poll Practice subject hierarchy from IndexedDB immediately.
 */
export async function readPollMetaHierarchy(accountEmail) {
  if (typeof window === 'undefined') return null;
  const db = await openHierarchyDB();
  if (!db) return null;

  const accountKey = normalizeAccountKey(accountEmail);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(['subjects', 'syncMetadata'], 'readonly');
      const subStore = tx.objectStore('subjects');
      const syncStore = tx.objectStore('syncMetadata');

      Promise.all([
        getAllByIndex(subStore, 'accountKey', accountKey),
        getRecord(syncStore, `poll_meta::${accountKey}`),
      ]).then(([subjectRows, syncRow]) => {
        if (!syncRow || !subjectRows || subjectRows.length === 0) {
          resolve(null);
          return;
        }
        if (syncRow.expiresAt && Date.now() > syncRow.expiresAt) {
          resolve(null);
          return;
        }
        subjectRows.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        resolve({
          ...syncRow.payloadMeta,
          subjects: subjectRows.map((r) => r.summary),
          fromIndexedDB: true,
          lastSyncedAt: syncRow.lastSyncedAt,
        });
      });
    } catch {
      resolve(null);
    }
  });
}

/**
 * Saves Subject -> Chapters -> Subtopics -> Polls hierarchy into IndexedDB
 * and prunes any chapters/subtopics/polls removed on the backend.
 */
export async function saveSubjectHierarchy(accountEmail, subjectData) {
  if (!subjectData?.subject || typeof window === 'undefined') return;
  const db = await openHierarchyDB();
  if (!db) return;

  const accountKey = normalizeAccountKey(accountEmail);
  const subjectName = subjectData.subject;
  const now = Date.now();
  const expiresAt = now + DEFAULT_TTL_MS;
  const chapters = Array.isArray(subjectData.chapters) ? subjectData.chapters : [];

  await new Promise((resolve) => {
    const tx = db.transaction(['chapters', 'subtopics', 'pollMetadata', 'syncMetadata'], 'readwrite');
    const chStore = tx.objectStore('chapters');
    const stStore = tx.objectStore('subtopics');
    const pollStore = tx.objectStore('pollMetadata');
    const syncStore = tx.objectStore('syncMetadata');

    Promise.all([
      getAllByIndex(chStore, 'accountKey', accountKey),
      getAllByIndex(stStore, 'accountKey', accountKey),
      getAllByIndex(pollStore, 'accountKey', accountKey),
    ]).then(([oldChapters, oldSubtopics, oldPolls]) => {
      const nextChIds = new Set();
      const nextStIds = new Set();
      const nextPollIds = new Set();

      chapters.forEach((ch, chIdx) => {
        const chId = `${accountKey}::${subjectName}::${ch.chapter}`;
        nextChIds.add(chId);
        const { subtopics: chSubs = [], ...chRest } = ch;
        chStore.put({
          id: chId,
          accountKey,
          parentId: subjectName,
          subject: subjectName,
          chapter: ch.chapter,
          order: chIdx,
          data: chRest,
          version: Number(subjectData.fetchedAt || now),
          updatedAt: now,
          lastSyncedAt: now,
          expiresAt,
        });

        chSubs.forEach((st, stIdx) => {
          const stId = `${chId}::${st.subtopic}`;
          nextStIds.add(stId);
          const { polls = [], ...stRest } = st;
          stStore.put({
            id: stId,
            accountKey,
            parentId: chId,
            subject: subjectName,
            chapter: ch.chapter,
            subtopic: st.subtopic,
            order: stIdx,
            data: stRest,
            version: Number(subjectData.fetchedAt || now),
            updatedAt: now,
            lastSyncedAt: now,
            expiresAt,
          });

          polls.forEach((poll, pIdx) => {
            const pId = `${stId}::${poll.pollId || poll.pollNumber || pIdx}`;
            nextPollIds.add(pId);
            pollStore.put({
              id: pId,
              accountKey,
              parentId: stId,
              subject: subjectName,
              chapter: ch.chapter,
              subtopic: st.subtopic,
              order: pIdx,
              data: poll,
              version: Number(subjectData.fetchedAt || now),
              updatedAt: now,
              lastSyncedAt: now,
              expiresAt,
            });
          });
        });
      });

      // Prune deleted chapters/subtopics/polls for this subject
      for (const row of oldChapters) {
        if (row.subject === subjectName && !nextChIds.has(row.id)) chStore.delete(row.id);
      }
      for (const row of oldSubtopics) {
        if (row.subject === subjectName && !nextStIds.has(row.id)) stStore.delete(row.id);
      }
      for (const row of oldPolls) {
        if (row.subject === subjectName && !nextPollIds.has(row.id)) pollStore.delete(row.id);
      }

      syncStore.put({
        key: `subject::${accountKey}::${subjectName}`,
        accountKey,
        subject: subjectName,
        version: Number(subjectData.fetchedAt || now),
        lastSyncedAt: now,
        expiresAt,
        fetchedAt: subjectData.fetchedAt || now,
      });
    });

    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

/**
 * Reconstructs Subject -> Chapters -> Subtopics -> Polls hierarchy from IndexedDB.
 */
export async function readSubjectHierarchy(accountEmail, subjectName) {
  if (!subjectName || typeof window === 'undefined') return null;
  const db = await openHierarchyDB();
  if (!db) return null;

  const accountKey = normalizeAccountKey(accountEmail);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(['chapters', 'subtopics', 'pollMetadata', 'syncMetadata'], 'readonly');
      Promise.all([
        getAllByIndex(tx.objectStore('chapters'), 'accountKey', accountKey),
        getAllByIndex(tx.objectStore('subtopics'), 'accountKey', accountKey),
        getAllByIndex(tx.objectStore('pollMetadata'), 'accountKey', accountKey),
        getRecord(tx.objectStore('syncMetadata'), `subject::${accountKey}::${subjectName}`),
      ]).then(([allCh, allSt, allPolls, syncRow]) => {
        if (!syncRow || (syncRow.expiresAt && Date.now() > syncRow.expiresAt)) {
          resolve(null);
          return;
        }
        const chapters = allCh
          .filter((c) => c.subject === subjectName)
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        if (chapters.length === 0) {
          resolve(null);
          return;
        }

        const stByParent = new Map();
        for (const st of allSt.filter((s) => s.subject === subjectName)) {
          const list = stByParent.get(st.parentId) || [];
          list.push(st);
          stByParent.set(st.parentId, list);
        }

        const pollByParent = new Map();
        for (const p of allPolls.filter((x) => x.subject === subjectName)) {
          const list = pollByParent.get(p.parentId) || [];
          list.push(p);
          pollByParent.set(p.parentId, list);
        }

        const hydratedChapters = chapters.map((ch) => {
          const subs = (stByParent.get(ch.id) || []).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
          return {
            ...ch.data,
            subtopics: subs.map((st) => {
              const polls = (pollByParent.get(st.id) || []).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
              return {
                ...st.data,
                polls: polls.map((p) => p.data),
              };
            }),
          };
        });

        resolve({
          subject: subjectName,
          chapters: hydratedChapters,
          fetchedAt: syncRow.fetchedAt,
          fromIndexedDB: true,
        });
      });
    } catch {
      resolve(null);
    }
  });
}

/**
 * Clears all user-scoped cached records on logout or account switch.
 */
export async function clearAccountHierarchyCache(accountEmail = null) {
  if (typeof window === 'undefined') return;
  const db = await openHierarchyDB();
  if (!db) return;

  const targetKey = accountEmail ? normalizeAccountKey(accountEmail) : null;
  const storesToClean = ['subjects', 'chapters', 'subtopics', 'testMetadata', 'pollMetadata', 'questionMetadata', 'syncMetadata'];

  await new Promise((resolve) => {
    const tx = db.transaction(storesToClean, 'readwrite');
    for (const storeName of storesToClean) {
      const store = tx.objectStore(storeName);
      if (!targetKey) {
        store.clear();
      } else if (store.indexNames.contains('accountKey')) {
        getAllByIndex(store, 'accountKey', targetKey).then((rows) => {
          rows.forEach((r) => store.delete(r.id || r.key));
        });
      }
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function getStorageStats() {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return null;
  }
  try {
    const est = await navigator.storage.estimate();
    return {
      usageBytes: est.usage || 0,
      quotaBytes: est.quota || 0,
      usagePercent: est.quota ? Number(((est.usage / est.quota) * 100).toFixed(2)) : 0,
    };
  } catch {
    return null;
  }
}

export async function requestPersistentStorage() {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return false;
  }
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
