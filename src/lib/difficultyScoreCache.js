/**
 * Shared in-process cache version counter for admin difficulty-score analytics.
 * Zero DB dependencies. Never imported in client bundles.
 */
let _cacheVersion = 1;

export function getDifficultyScoreCacheVersion() {
    return _cacheVersion;
}

export function invalidateDifficultyScoreCache() {
    _cacheVersion += 1;
    return _cacheVersion;
}
