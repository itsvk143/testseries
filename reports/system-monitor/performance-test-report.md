# Performance Test Report — System Monitor

- **DB Scan Caching:** `getDatabaseStorageMetrics()` caches `collStats` across `209` collections for `90s` (`fromCache: true` on subsequent 15s RAM polls).
- **Build Verification:** `npm run build` compiled `90/90` routes cleanly (`exit code 0`).
- **Serverless Limitation:** On Vercel Serverless, `process.memoryUsage()` and `_history` reflect the active warm Lambda/Node.js instance rather than a persistent VM.
