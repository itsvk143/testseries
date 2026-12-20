import clientPromise from '@/lib/mongodb';
import { auth } from '@/lib/auth';

export async function GET(request) {
    try {
        const session = await auth();
        
        // Authorization Check
        if (!session?.user?.isAdmin) {
            return Response.json({ error: 'Unauthorized. Admin access required.' }, { status: 403 });
        }

        const { searchParams } = new URL(request.url);
        const rawPage = searchParams.get('page');
        const rawLimit = searchParams.get('limit');
        const page = rawPage !== null ? Number(rawPage) : 1;
        const limit = rawLimit !== null ? Number(rawLimit) : 500;

        if ((rawPage !== null && (!Number.isInteger(page) || page < 1)) ||
            (rawLimit !== null && (!Number.isInteger(limit) || limit < 1 || limit > 500))) {
            return Response.json({ error: 'Invalid pagination parameters.' }, { status: 400 });
        }

        const client = await clientPromise;
        const db = client.db('testseries');

        const total = rawPage !== null ? await db.collection('users').countDocuments({}) : null;
        const skip = rawPage !== null ? (page - 1) * limit : 0;

        // Fetch bounded users from the NextAuth collection
        const users = await db.collection('users').find({}, {
            projection: {
                name: 1,
                email: 1,
                image: 1,
                role: 1,
                createdAt: 1,
                profileCompletedAt: 1,
                isApproved: 1,
                approvals: 1,
                exam: 1,
                examPreparingFor: 1,
                paymentStatus: 1,
                accountStatus: 1,
                authorizationStartDate: 1,
                authorizationExpiryDate: 1,
                state: 1,
                city: 1,
                schoolName: 1,
                coachingName: 1,
                mobileNo: 1,
                studentCode: 1,
            }
        }).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).toArray();

        const userEmails = users.map(u => (u.email || '').trim().toLowerCase()).filter(Boolean);

        const [latestNotifications, resultCountsAgg] = await Promise.all([
            db.collection('emailNotifications').aggregate([
                { $match: { studentEmail: { $in: userEmails } } },
                { $sort: { createdAt: -1 } },
                {
                    $group: {
                        _id: '$studentEmail',
                        status: { $first: '$status' },
                        notificationId: { $first: '$notificationId' },
                        sentAt: { $first: '$sentAt' },
                        createdAt: { $first: '$createdAt' },
                        activatedCategories: { $first: '$activatedCategories' },
                        errorMessage: { $first: '$errorMessage' }
                    }
                }
            ]).toArray().catch(err => {
                console.warn('Could not fetch latest notifications:', err.message);
                return [];
            }),
            db.collection('testResults').aggregate([
                {
                    $match: {
                        status: { $nin: ['RESET', 'DELETED'] },
                        isReset: { $ne: true },
                        isDeleted: { $ne: true }
                    }
                },
                {
                    $group: {
                        _id: { $toLower: '$userEmail' },
                        count: { $sum: 1 }
                    }
                }
            ]).toArray().catch(() => [])
        ]);

        const notifMap = new Map(latestNotifications.map(n => [n._id, n]));
        const resultCountMap = new Map(resultCountsAgg.map(r => [r._id, r.count]));

        const adminEmails = (process.env.ADMIN_EMAILS || '').split(',').map(e => e.trim().toLowerCase());
        const usersWithStats = users.map((user) => {
            const emailKey = user.email?.trim().toLowerCase();
            const resultsCount = resultCountMap.get(emailKey) || 0;
            const isAdmin = user.role === 'admin' || adminEmails.includes(emailKey);
            return {
                ...user,
                _id: user._id.toString(),
                testsTaken: resultsCount,
                isAdmin,
                latestEmailNotification: notifMap.get(emailKey) || null
            };
        });

        usersWithStats.sort((a, b) => {
            if (a.isAdmin && !b.isAdmin) return 1;
            if (!a.isAdmin && b.isAdmin) return -1;
            return 0;
        });

        if (rawPage !== null) {
            const totalPages = Math.ceil(total / limit);
            return Response.json({
                items: usersWithStats,
                page,
                limit,
                total,
                totalPages,
                hasNextPage: page < totalPages,
                hasPreviousPage: page > 1
            });
        }

        return Response.json(usersWithStats);
    } catch (error) {
        console.error('Failed to fetch admin users:', error);
        return Response.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
