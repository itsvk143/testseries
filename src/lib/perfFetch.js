/**
 * perfFetch.js
 * Request deduplication, timeout protection, safe retries, and network-aware helpers.
 */

const inFlightGets = new Map();

export function isSlowConnection() {
  if (typeof navigator === 'undefined') return false;
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (!conn) return false;
  if (conn.saveData) return true;
  return conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g';
}

export async function dedupFetchJson(url, { timeoutMs = 12000, retries = 1, ...fetchOpts } = {}) {
  const method = String(fetchOpts.method || 'GET').toUpperCase();
  const key = method === 'GET' ? url : null;

  if (key && inFlightGets.has(key)) {
    return inFlightGets.get(key);
  }

  const execute = async () => {
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, { ...fetchOpts, signal: controller.signal });
        clearTimeout(timer);
        const data = await res.json().catch(() => ({}));
        if (!res.ok && res.status >= 500 && attempt < retries) {
          await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
          continue;
        }
        return { ok: res.ok, status: res.status, data };
      } catch (err) {
        clearTimeout(timer);
        lastErr = err;
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
          continue;
        }
      }
    }
    throw lastErr || new Error('Network request failed');
  };

  const promise = execute().finally(() => {
    if (key) inFlightGets.delete(key);
  });

  if (key) inFlightGets.set(key, promise);
  return promise;
}
