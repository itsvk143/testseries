import { ObjectId } from 'mongodb';
import clientPromise from '@/lib/mongodb';
import { auth } from '@/lib/auth';
import { logAdminAudit } from '@/lib/authorization';

export async function GET(request) {
    try {
        const session = await auth();
        if (!session?.user?.isAdmin) {
            return Response.json({ error: 'Unauthorized. Admin access required.' }, { status: 403 });
        }

        const { searchParams } = new URL(request.url);
        const statusFilter = (searchParams.get('status') || 'ALL').toUpperCase();
        const search = (searchParams.get('q') || '').trim().toLowerCase();

        const client = await clientPromise;
        const db = client.db('testseries');

        const users = await db.collection('users').find(
            {
                role: { $ne: 'admin' },
                freeAccess: { $exists: true, $ne: null }
            },
            {
                projection: {
                    name: 1,
                    email: 1,
                    studentCode: 1,
                    paymentStatus: 1,
                    accountStatus: 1,
                    exam: 1,
                    freeAccess: 1,
                    createdAt: 1
                }
            }
        ).sort({ 'freeAccess.startTime': -1, createdAt: -1 }).toArray();

        const now = Date.now();
        let activeCount = 0;
        let expiredCount = 0;
        let disabledCount = 0;
        let convertedPaidCount = 0;

        const normalized = users.map(u => {
            const fa = u.freeAccess || {};
            let effectiveStatus = fa.status || 'EXPIRED';
            const expMs = fa.expiryTime ? new Date(fa.expiryTime).getTime() : 0;
            if (effectiveStatus === 'ACTIVE' && (!expMs || now >= expMs)) {
                effectiveStatus = 'EXPIRED';
            }

            if (effectiveStatus === 'ACTIVE') activeCount++;
            else if (effectiveStatus === 'DISABLED') disabledCount++;
            else expiredCount++;

            const isPaid = u.paymentStatus === 'CONFIRMED' || u.paymentStatus === 'PAID';
            if (isPaid) convertedPaidCount++;

            return {
                _id: u._id.toString(),
                name: u.name || 'Unnamed Student',
                email: u.email || '',
                studentCode: u.studentCode || '',
                exam: u.exam || '',
                paymentStatus: u.paymentStatus || 'PENDING',
                isPaid,
                freeAccess: {
                    ...fa,
                    effectiveStatus
                }
            };
        });

        const filtered = normalized.filter(u => {
            if (statusFilter !== 'ALL' && u.freeAccess.effectiveStatus !== statusFilter) return false;
            if (search) {
                const hay = `${u.name} ${u.email} ${u.studentCode}`.toLowerCase();
                if (!hay.includes(search)) return false;
            }
            return true;
        });

        const auditLogs = await db.collection('auditLogs')
            .find({ action: { $regex: /^FREE_ACCESS_/ } })
            .sort({ timestamp: -1 })
            .limit(50)
            .toArray();

        return Response.json({
            summary: {
                total: normalized.length,
                activeCount,
                expiredCount,
                disabledCount,
                convertedPaidCount
            },
            students: filtered,
            auditLogs: auditLogs.map(l => ({ ...l, _id: l._id.toString() }))
        });
    } catch (error) {
        console.error('[GET /api/admin/free-access] Error:', error);
        return Response.json({ error: 'Failed to load free access records' }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        const session = await auth();
        if (!session?.user?.isAdmin) {
            return Response.json({ error: 'Unauthorized. Admin access required.' }, { status: 403 });
        }

        const body = await request.json();
        const { studentId, action, hours = 6, reason = '' } = body || {};
        if (!studentId || !ObjectId.isValid(studentId)) {
            return Response.json({ error: 'Valid studentId is required' }, { status: 400 });
        }

        const act = String(action || '').toUpperCase();
        if (!['EXTEND', 'DISABLE', 'ENABLE'].includes(act)) {
            return Response.json({ error: 'Invalid action. Use EXTEND, DISABLE, or ENABLE.' }, { status: 400 });
        }

        const client = await clientPromise;
        const db = client.db('testseries');
        const userObjId = new ObjectId(studentId);
        const student = await db.collection('users').findOne({ _id: userObjId });
        if (!student) {
            return Response.json({ error: 'Student not found' }, { status: 404 });
        }

        const now = new Date();
        const prevFa = student.freeAccess || {};
        const prevStatus = prevFa.status || 'NONE';
        const extendHours = Math.max(1, Math.min(168, Number(hours) || 6));

        let nextFa = { ...prevFa };
        if (act === 'DISABLE') {
            nextFa = {
                ...prevFa,
                isEligible: prevFa.isEligible ?? true,
                status: 'DISABLED',
                disabledAt: now
            };
        } else if (act === 'EXTEND') {
            const baseTime = prevFa.expiryTime && new Date(prevFa.expiryTime).getTime() > now.getTime()
                ? new Date(prevFa.expiryTime).getTime()
                : now.getTime();
            const newExpiry = new Date(baseTime + extendHours * 60 * 60 * 1000);
            nextFa = {
                ...prevFa,
                isEligible: true,
                status: 'ACTIVE',
                durationHours: (prevFa.durationHours || 6) + extendHours,
                startTime: prevFa.startTime || now,
                expiryTime: newExpiry
            };
        } else if (act === 'ENABLE') {
            const newExpiry = new Date(now.getTime() + extendHours * 60 * 60 * 1000);
            nextFa = {
                isEligible: true,
                status: 'ACTIVE',
                durationHours: extendHours,
                startTime: prevFa.startTime || now,
                expiryTime: newExpiry
            };
        }

        await db.collection('users').updateOne(
            { _id: userObjId },
            { $set: { freeAccess: nextFa, updatedAt: now } }
        );

        await logAdminAudit(db, {
            action: `FREE_ACCESS_${act}`,
            studentId: student._id.toString(),
            adminId: session.user.id || session.user.email,
            prevStatus,
            newStatus: nextFa.status,
            details: {
                studentEmail: student.email,
                studentName: student.name,
                hours: extendHours,
                reason: reason || `Admin ${act.toLowerCase()} action`,
                prevExpiry: prevFa.expiryTime || null,
                newExpiry: nextFa.expiryTime || null
            }
        });

        return Response.json({ success: true, freeAccess: nextFa });
    } catch (error) {
        console.error('[POST /api/admin/free-access] Error:', error);
        return Response.json({ error: 'Failed to update free access' }, { status: 500 });
    }
}
