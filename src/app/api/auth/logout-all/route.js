import { ObjectId } from 'mongodb';
import { auth } from '@/lib/auth';
import clientPromise from '@/lib/mongodb';
import { buildExactEmailRegex } from '@/lib/security';
import { logSecurityEvent } from '@/lib/securityAudit';

export async function POST() {
    try {
        const session = await auth();
        if (!session?.user?.email) {
            return Response.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const client = await clientPromise;
        const db = client.db('testseries');
        const email = session.user.email.toLowerCase().trim();

        const user = await db.collection('users').findOne(
            { email: buildExactEmailRegex(email) },
            { projection: { _id: 1, email: 1 } }
        );

        const userIdFilters = [];
        if (user?._id) {
            userIdFilters.push({ userId: user._id }, { userId: user._id.toString() });
        }
        if (session.user.id) {
            userIdFilters.push({ userId: session.user.id });
            if (ObjectId.isValid(session.user.id) && String(session.user.id).length === 24) {
                userIdFilters.push({ userId: new ObjectId(session.user.id) });
            }
        }

        let deletedCount = 0;
        if (userIdFilters.length > 0) {
            const res = await db.collection('sessions').deleteMany({ $or: userIdFilters });
            deletedCount = res.deletedCount || 0;
        }

        await logSecurityEvent({
            eventType: 'AUTH_LOGOUT_ALL_DEVICES',
            userId: user?._id?.toString() || session.user.id || null,
            userEmail: email,
            actorType: 'USER',
            source: 'LOGOUT_ALL_API',
            result: 'SUCCESS',
            severity: 'INFO',
            metadata: { revokedSessions: deletedCount },
            db
        });

        return Response.json({
            success: true,
            revokedSessions: deletedCount,
            message: 'All active sessions have been revoked.'
        });
    } catch (error) {
        console.error('Error in logout-all:', error);
        return Response.json({ error: 'Failed to revoke sessions' }, { status: 500 });
    }
}
