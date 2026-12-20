# System Monitor Architecture Report — PollTest.in

- **UI Route:** `/admin/system-monitor` (`src/app/admin/system-monitor/page.js`)
- **API Route:** `GET /api/admin/system-monitor` (`src/app/api/admin/system-monitor/route.js`)
- **Core Engine:** `src/lib/systemMonitor.js`
- **Access Control:** `requireAdminSession(auth)` + `checkRateLimit()` + `logSecurityEvent('ADMIN_SYSTEM_MONITOR_ACCESS')`
- **Read-Only Guarantee:** Zero mutations to `questionBank`, `testPapers`, `users`, `payments`, or `backup_*` collections.
- **Caching:** 90-second in-memory cache for MongoDB `collStats` + 15-second UI polling for live Node.js `process.memoryUsage()` / `monitorEventLoopDelay`.
