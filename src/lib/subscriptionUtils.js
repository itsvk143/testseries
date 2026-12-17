/**
 * subscriptionUtils.js
 * Canonical subscription & Poll Practice redirection helpers.
 */

export const POLL_PRACTICE_ROUTE = '/poll';

/**
 * Evaluates whether a student currently has an active, non-expired paid subscription.
 * Never treats expired, pending-approval, or suspended accounts as active.
 */
export function evaluateSubscriptionAccess(user, nowMs = Date.now()) {
    if (!user) {
        return {
            isActive: false,
            status: 'UNAUTHENTICATED',
            isExpired: false,
            startDate: null,
            expiryDate: null,
            paidExam: null,
        };
    }

    if (user.accountStatus === 'SUSPENDED') {
        return {
            isActive: false,
            status: 'SUSPENDED',
            isExpired: false,
            startDate: user.authorizationStartDate || null,
            expiryDate: user.authorizationExpiryDate || null,
            paidExam: user.paidExam || user.exam || null,
        };
    }

    const isPaidFlag = user.paymentStatus === 'CONFIRMED' || user.paymentStatus === 'PAID';
    if (!isPaidFlag || user.accountStatus === 'PENDING_APPROVAL') {
        return {
            isActive: false,
            status: 'NONE',
            isExpired: false,
            startDate: null,
            expiryDate: null,
            paidExam: null,
        };
    }

    if (user.authorizationExpiryDate) {
        const expiryMs = new Date(user.authorizationExpiryDate).getTime();
        if (isNaN(expiryMs) || nowMs > expiryMs) {
            return {
                isActive: false,
                status: 'EXPIRED',
                isExpired: true,
                startDate: user.authorizationStartDate || null,
                expiryDate: user.authorizationExpiryDate,
                paidExam: user.paidExam || user.exam || null,
            };
        }
    }

    return {
        isActive: true,
        status: 'ACTIVE',
        isExpired: false,
        startDate: user.authorizationStartDate || null,
        expiryDate: user.authorizationExpiryDate || null,
        paidExam: user.paidExam || user.exam || null,
    };
}
