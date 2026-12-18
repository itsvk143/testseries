import { auth } from '@/lib/auth';
import { requireAdminSession, checkRateLimit, getClientIp } from '@/lib/security';
import { logSecurityEvent } from '@/lib/securityAudit';
import {
    getDatabaseStorageMetrics,
    getProcessTelemetry,
    buildAlerts,
    appendSnapshotAndForecast,
    recordMonitorRequestMetric,
} from '@/lib/systemMonitor';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request) {
    const start = Date.now();
    try {
        const adminCheck = await requireAdminSession(auth);
        if (!adminCheck.ok) {
            recordMonitorRequestMetric(Date.now() - start, true);
            return adminCheck.response;
        }

        const adminEmail = adminCheck.session.user.email.toLowerCase();
        const rl = checkRateLimit(`sysmon:${adminEmail}:${getClientIp(request)}`, { maxRequests: 60, windowMs: 60_000 });
        if (!rl.allowed) {
            recordMonitorRequestMetric(Date.now() - start, true);
            return Response.json({ error: 'Too many monitoring requests' }, { status: 429 });
        }

        const { searchParams } = new URL(request.url);
        const forceRefresh = searchParams.get('refresh') === '1';

        const [dbMetrics, procMetrics] = await Promise.all([
            getDatabaseStorageMetrics(forceRefresh),
            Promise.resolve(getProcessTelemetry()),
        ]);

        const alerts = buildAlerts(dbMetrics, procMetrics);
        const { history, forecast } = appendSnapshotAndForecast(dbMetrics, procMetrics);

        // Non-blocking admin access audit log (silently ignored if Atlas M0 quota blocks writes)
        if (forceRefresh) {
            logSecurityEvent({
                eventType: 'ADMIN_SYSTEM_MONITOR_ACCESS',
                userEmail: adminEmail,
                actorType: 'ADMIN',
                source: 'SYSTEM_MONITOR_API',
                result: 'SUCCESS',
                severity: 'INFO',
                ip: getClientIp(request),
            });
        }

        recordMonitorRequestMetric(Date.now() - start, false);

        return Response.json(
            {
                success: true,
                generatedAt: new Date().toISOString(),
                database: dbMetrics,
                backendProcess: procMetrics,
                alerts,
                history,
                forecast,
            },
            {
                headers: {
                    'Cache-Control': 'no-store, no-cache, must-revalidate',
                },
            }
        );
    } catch (error) {
        recordMonitorRequestMetric(Date.now() - start, true);
        console.error('Error in GET /api/admin/system-monitor:', error);
        return Response.json({ error: 'Failed to collect system metrics' }, { status: 500 });
    }
}
