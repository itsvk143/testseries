import clientPromise from '@/lib/mongodb';
import { auth } from '@/lib/auth';

export async function GET() {
    try {
        const session = await auth();
        if (!session?.user?.isAdmin) {
            return Response.json({ count: 0 });
        }

        const client = await clientPromise;
        const db = client.db('testseries');

        const adminEmails = (process.env.ADMIN_EMAILS || '')
            .split(',')
            .map(e => e.trim().toLowerCase())
            .filter(Boolean);

        const query = {
            role: { $ne: 'admin' },
            accountStatus: { $ne: 'SUSPENDED' },
            isApproved: { $ne: true },
            paymentStatus: { $nin: ['CONFIRMED', 'PAID'] },
        };

        if (adminEmails.length > 0) {
            query.email = {
                $not: new RegExp(`^(${adminEmails.map(e => e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})$`, 'i')
            };
        }

        const count = await db.collection('users').countDocuments(query);
        return Response.json({ count });
    } catch (error) {
        console.error('[GET /api/admin/users/badge] Error:', error);
        return Response.json({ count: 0 }, { status: 500 });
    }
}
