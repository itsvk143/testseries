import { auth } from '@/lib/auth';
import clientPromise from '@/lib/mongodb';
import { getProductForExam } from '@/lib/paymentConfig';
import { normalizeToCanonicalExam, getCanonicalExamDisplay } from '@/lib/authorization';
import { evaluateSubscriptionAccess, POLL_PRACTICE_ROUTE } from '@/lib/subscriptionUtils';
import { activateStudentTestAccess } from '@/lib/paymentService';
import { buildExactEmailRegex } from '@/lib/security';

export async function GET(request) {
    try {
        const session = await auth();

        if (!session?.user?.email) {
            return Response.json({ error: 'Unauthorized. Please sign in.' }, { status: 401 });
        }

        const client = await clientPromise;
        const db = client.db('testseries');
        const userEmail = session.user.email.toLowerCase().trim();

        const user = await db.collection('users').findOne({
            email: buildExactEmailRegex(userEmail)
        });

        if (!user) {
            return Response.json({ error: 'User account not found.' }, { status: 404 });
        }

        // Student's registered exam
        const canonicalExam = normalizeToCanonicalExam(user.exam || user.examPreparingFor);
        if (!canonicalExam) {
            return Response.json({
                error: 'EXAM_NOT_SELECTED',
                message: 'Please complete your student profile and select your target exam before proceeding to payment.',
                redirectTo: '/dashboard'
            }, { status: 400 });
        }

        const product = getProductForExam(canonicalExam);
        if (!product) {
            return Response.json({
                error: 'PRODUCT_NOT_FOUND',
                message: `No test series package found for exam: ${getCanonicalExamDisplay(canonicalExam)}`
            }, { status: 404 });
        }

        let currentUser = user;
        let subState = evaluateSubscriptionAccess(currentUser);

        // Reconcile verified PAID payment if activation previously failed/pended
        if (!subState.isActive && !subState.isExpired) {
            const pendingVerifiedPayment = await db.collection('payments').findOne(
                {
                    email: buildExactEmailRegex(userEmail),
                    paymentStatus: 'PAID',
                    amountVerified: true,
                    activationStatus: { $ne: 'ACTIVATED' }
                },
                { sort: { paidAt: -1, createdAt: -1 } }
            );
            if (pendingVerifiedPayment) {
                try {
                    const updatedUser = await activateStudentTestAccess({
                        db,
                        studentEmail: userEmail,
                        paymentRecord: pendingVerifiedPayment
                    });
                    await db.collection('payments').updateOne(
                        { _id: pendingVerifiedPayment._id },
                        { $set: { activationStatus: 'ACTIVATED', activatedAt: new Date(), updatedAt: new Date() } }
                    );
                    if (updatedUser) {
                        currentUser = updatedUser;
                        subState = evaluateSubscriptionAccess(currentUser);
                    }
                } catch (reconcileErr) {
                    console.error('Pending activation reconciliation failed:', reconcileErr);
                }
            }
        }

        // Check latest payment record for pending/failed status awareness
        const latestPayment = await db.collection('payments').findOne(
            { email: buildExactEmailRegex(userEmail) },
            { sort: { createdAt: -1 }, projection: { razorpayOrderId: 1, paymentStatus: 1, finalAmount: 1, failureReason: 1, activationStatus: 1, updatedAt: 1 } }
        );

        const razorpayKeyId = process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || '';

        return Response.json({
            student: {
                id: currentUser._id.toString(),
                name: currentUser.name || session.user.name || '',
                email: currentUser.email || userEmail,
                mobile: currentUser.mobileNo || currentUser.phone || '',
                studentCode: currentUser.studentCode || session.user.studentCode || '',
                exam: canonicalExam,
                examDisplay: getCanonicalExamDisplay(canonicalExam),
                profileCompleted: !!currentUser.profileCompleted
            },
            product,
            isPaid: subState.isActive,
            subscriptionStatus: subState.status,
            isExpired: subState.isExpired,
            subscription: {
                status: subState.status,
                startDate: subState.startDate,
                expiryDate: subState.expiryDate,
                exam: subState.paidExam || canonicalExam
            },
            redirectTo: subState.isActive ? POLL_PRACTICE_ROUTE : null,
            latestPayment: latestPayment ? {
                orderId: latestPayment.razorpayOrderId,
                status: latestPayment.paymentStatus,
                activationStatus: latestPayment.activationStatus || null,
                failureReason: latestPayment.failureReason || null
            } : null,
            paymentStatus: currentUser.paymentStatus || 'PENDING',
            accountStatus: currentUser.accountStatus || 'PENDING_APPROVAL',
            razorpayKeyId
        });
    } catch (error) {
        console.error('Failed to get payment details:', error);
        return Response.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
