/**
 * Central Authorization & Access Control Service
 * Supports NEET, JEE Main, and BITSAT.
 * Enforces strict 732-day authorization period upon payment confirmation.
 */

export const AUTHORIZATION_DAYS = 732;
export const CLASS_11_AUTHORIZATION_DAYS = 732;
export const CLASS_12_AUTHORIZATION_DAYS = 366;
export const DROPPER_AUTHORIZATION_DAYS = 366;
export const FREE_ACCESS_HOURS = 6;
export const CANONICAL_EXAMS = ['NEET', 'JEE_MAIN', 'BITSAT'];

/**
 * Returns the configured production effective Date for class-based subscription validity,
 * or null if CLASS_BASED_SUBSCRIPTION_EFFECTIVE_AT is not configured.
 */
export function getClassBasedPolicyEffectiveDate() {
    const raw = process.env.CLASS_BASED_SUBSCRIPTION_EFFECTIVE_AT;
    if (!raw || typeof raw !== 'string') return null;
    const parsed = new Date(raw.trim());
    if (isNaN(parsed.getTime())) return null;
    return parsed;
}

/**
 * Normalizes student registration class to 'Class 11' | 'Class 12' | 'Dropper' | ''.
 */
export function normalizeStudentClass(rawClass) {
    if (!rawClass || typeof rawClass !== 'string') return '';
    const norm = rawClass.trim().toLowerCase().replace(/\s+/g, ' ');
    if (norm === 'class 11' || norm === '11' || norm === '11th') return 'Class 11';
    if (norm === 'class 12' || norm === '12' || norm === '12th') return 'Class 12';
    if (norm === 'dropper' || norm === '12 passed' || norm === '12th passed' || norm === 'repeater') return 'Dropper';
    return '';
}

/**
 * Determines whether a student account qualifies for the new class-based subscription policy.
 * Only accounts with a trusted server-side createdAt >= production effective timestamp qualify.
 */
export function isEligibleForClassBasedPolicy(user) {
    const effectiveDate = getClassBasedPolicyEffectiveDate();
    if (!effectiveDate || !user?.createdAt) return false;
    const createdMs = new Date(user.createdAt).getTime();
    if (isNaN(createdMs)) return false;
    return createdMs >= effectiveDate.getTime();
}

/**
 * Computes subscription validity duration in days exclusively on the server.
 * Existing students (created before effective timestamp or when policy is unset) always retain 732 days.
 * New eligible students receive: Class 11 -> 732 days, Class 12 -> 366 days, Dropper -> 366 days.
 */
export function getSubscriptionDurationDaysForUser(user) {
    if (!isEligibleForClassBasedPolicy(user)) {
        return AUTHORIZATION_DAYS;
    }
    const normalizedClass = normalizeStudentClass(user?.studentClass);
    if (normalizedClass === 'Class 11') return CLASS_11_AUTHORIZATION_DAYS;
    if (normalizedClass === 'Class 12') return CLASS_12_AUTHORIZATION_DAYS;
    if (normalizedClass === 'Dropper') return DROPPER_AUTHORIZATION_DAYS;
    return CLASS_12_AUTHORIZATION_DAYS;
}

/**
 * Calculates subscription expiry Date for a specific user based on server-side policy eligibility.
 */
export function calculateSubscriptionExpiryForUser(user, startDate = new Date()) {
    const start = new Date(startDate);
    const days = getSubscriptionDurationDaysForUser(user);
    return {
        durationDays: days,
        policyType: isEligibleForClassBasedPolicy(user) ? 'CLASS_BASED' : 'LEGACY_732',
        expiryDate: new Date(start.getTime() + days * 24 * 60 * 60 * 1000)
    };
}

/**
 * Checks whether a user currently has an active 6-hour free access window.
 */
export function hasActiveFreeAccess(user, nowMs = Date.now()) {
    if (!user?.freeAccess) return false;
    if (user.freeAccess.status !== 'ACTIVE') return false;
    if (!user.freeAccess.startTime || !user.freeAccess.expiryTime) return false;
    const start = new Date(user.freeAccess.startTime).getTime();
    const expiry = new Date(user.freeAccess.expiryTime).getTime();
    if (isNaN(start) || isNaN(expiry)) return false;
    return nowMs >= start && nowMs < expiry;
}

/**
 * Validates and converts any exam identifier to strict canonical enum:
 * 'NEET' | 'JEE_MAIN' | 'BITSAT'. Returns '' if invalid.
 * Strictly rejects arrays, JEE Advanced, and combined options.
 */
export function normalizeToCanonicalExam(exam) {
    if (!exam || Array.isArray(exam)) return '';
    const str = String(exam).trim();
    const upper = str.toUpperCase().replace(/[\s-]+/g, '_');

    // Explicitly reject forbidden multi-exam or unsupported values
    if (upper.includes('ADVANCE') || upper.includes('BOTH') || upper.includes('ALL') || upper.includes('+') || upper.includes('&')) {
        return '';
    }

    if (upper === 'NEET') return 'NEET';
    if (upper === 'JEE_MAIN' || upper === 'JEE_MAINS' || upper === 'JEEM' || upper === 'JEE') return 'JEE_MAIN';
    if (upper === 'BITSAT') return 'BITSAT';
    return '';
}

export function canonicalToExamSlug(canonicalExam) {
    if (canonicalExam === 'NEET') return 'neet';
    if (canonicalExam === 'JEE_MAIN') return 'jee-mains';
    if (canonicalExam === 'BITSAT') return 'bitsat';
    return '';
}

export function examSlugToCanonical(slug) {
    if (!slug) return '';
    const s = String(slug).trim().toLowerCase();
    if (s === 'neet') return 'NEET';
    if (s === 'jee-mains' || s === 'jee-main' || s === 'jeem') return 'JEE_MAIN';
    if (s === 'bitsat') return 'BITSAT';
    return '';
}

export function getCanonicalExamDisplay(canonicalExam) {
    if (canonicalExam === 'NEET') return 'NEET';
    if (canonicalExam === 'JEE_MAIN') return 'JEE MAIN';
    if (canonicalExam === 'BITSAT') return 'BITSAT';
    return canonicalExam || '';
}

/**
 * Calculates exact calendar expiry timestamp 732 days from given start date.
 */
export function calculate732DayExpiry(startDate = new Date()) {
    const start = new Date(startDate);
    return new Date(start.getTime() + AUTHORIZATION_DAYS * 24 * 60 * 60 * 1000);
}

export function extractTestExam(testId = '', testObject = null, examSlug = '') {
    const id = String(testId || testObject?.id || testObject?.testId || '').trim().toLowerCase();
    if (id.startsWith('neet') || id.includes('neet-') || id.includes('-neet')) return 'NEET';
    if (id.startsWith('jee-mains') || id.startsWith('jee-main') || id.startsWith('jeem') || id.includes('jee-mains') || id.includes('jeem-')) return 'JEE_MAIN';
    if (id.startsWith('bitsat') || id.includes('bitsat-') || id.includes('-bitsat')) return 'BITSAT';

    if (testObject?.exam) {
        const canonical = normalizeToCanonicalExam(testObject.exam);
        if (canonical) return canonical;
    }

    if (examSlug) {
        const fromSlug = examSlugToCanonical(examSlug) || normalizeToCanonicalExam(examSlug);
        if (fromSlug) return fromSlug;
    }

    return '';
}

/**
 * Normalizes exam names for access checking.
 */
export function normalizeExam(exam) {
    if (!exam) return '';
    const s = exam.toString().trim().toLowerCase();
    if (s.includes('neet')) return 'neet';
    if (s.includes('jee')) return 'jee-mains';
    if (s.includes('bitsat')) return 'bitsat';
    return s;
}

/**
 * Checks overall student authorization status.
 * Evaluates paymentStatus, accountStatus, and 732-day calendar expiry.
 * Admins are permanently exempt.
 */
export function checkStudentAuthorization(user) {
    if (!user) {
        return {
            authorized: false,
            reason: 'UNAUTHENTICATED',
            status: 'UNAUTHENTICATED',
            message: 'You must be signed in to access test papers.'
        };
    }

    const adminEmails = (process.env.ADMIN_EMAILS || '')
        .split(',')
        .map(e => e.trim().toLowerCase())
        .filter(Boolean);

    const isAdmin = user.role === 'admin' ||
        user.isAdmin === true ||
        (user.email && adminEmails.includes(user.email.toLowerCase()));

    if (isAdmin) {
        return {
            authorized: true,
            isAdmin: true,
            status: 'ACTIVE',
            daysRemaining: Infinity,
            message: 'Admin access granted.'
        };
    }

    // Check account suspension
    if (user.accountStatus === 'SUSPENDED') {
        return {
            authorized: false,
            reason: 'SUSPENDED',
            status: 'SUSPENDED',
            message: 'Your account has been suspended. Please contact the administrator.'
        };
    }

    const now = Date.now();

    // Check paid subscription first (existing paid students retain paid access)
    const isPaid = user.paymentStatus === 'CONFIRMED' || user.paymentStatus === 'PAID';
    if (isPaid && user.accountStatus !== 'PENDING_APPROVAL' && user.authorizationExpiryDate) {
        const expiryTime = new Date(user.authorizationExpiryDate).getTime();
        if (!isNaN(expiryTime) && now <= expiryTime) {
            const msRemaining = expiryTime - now;
            const daysRemaining = Math.max(0, Math.ceil(msRemaining / (1000 * 60 * 60 * 24)));
            const isExpiringSoon = daysRemaining <= 30;
            return {
                authorized: true,
                isAdmin: false,
                isPaidAccess: true,
                status: isExpiringSoon ? 'EXPIRING_SOON' : 'ACTIVE',
                daysRemaining,
                authorizationStartDate: user.authorizationStartDate,
                authorizationExpiryDate: user.authorizationExpiryDate,
                message: 'Test access authorized.'
            };
        }
    }

    // Check temporary 6-hour free access window
    if (hasActiveFreeAccess(user, now)) {
        const freeExpiry = new Date(user.freeAccess.expiryTime).getTime();
        return {
            authorized: true,
            isAdmin: false,
            isFreeAccess: true,
            status: 'FREE_ACCESS_ACTIVE',
            freeAccessStartTime: user.freeAccess.startTime,
            freeAccessExpiryTime: user.freeAccess.expiryTime,
            msRemaining: freeExpiry - now,
            daysRemaining: 1,
            message: 'Your 6-hour introductory free access is active.'
        };
    }

    // Fall back to existing payment/expiry rejection reasons
    if (!isPaid) {
        const isRejected = user.paymentStatus === 'REJECTED' || user.paymentStatus === 'NOT PAID';
        return {
            authorized: false,
            reason: isRejected ? 'PAYMENT_REJECTED' : 'PAYMENT_PENDING',
            status: isRejected ? 'REJECTED' : 'PENDING_APPROVAL',
            message: isRejected
                ? 'Your payment was unsuccessful. Please complete payment to activate test access.'
                : 'Payment required. Complete your Razorpay payment to activate test access.'
        };
    }

    if (user.accountStatus === 'PENDING_APPROVAL' || !user.authorizationExpiryDate) {
        return {
            authorized: false,
            reason: 'APPROVAL_PENDING',
            status: 'PENDING_APPROVAL',
            message: 'Your account is awaiting administrator authorization.'
        };
    }

    // Check actual calendar 732-day expiry against server time
    const expiryTime = new Date(user.authorizationExpiryDate).getTime();

    if (isNaN(expiryTime) || now > expiryTime) {
        return {
            authorized: false,
            reason: 'EXPIRED',
            status: 'EXPIRED',
            daysRemaining: 0,
            authorizationStartDate: user.authorizationStartDate,
            authorizationExpiryDate: user.authorizationExpiryDate,
            message: 'Your 732-day test authorization has expired. Please complete renewal/payment to regain test access.'
        };
    }
}

/**
 * Checks test access for a specific test and exam.
 * Combines Student Authorization + Strict Single Exam Match + Test Category Permission.
 */
export function checkTestAccess(user, testIdOrTest, examHint = '') {
    const authStatus = checkStudentAuthorization(user);
    if (!authStatus.authorized) {
        return authStatus;
    }

    // Admins have unrestricted access to all tests
    if (authStatus.isAdmin) {
        return { allowed: true, isAdmin: true };
    }

    // Active 6-hour free access grants unrestricted access to all published tests
    if (authStatus.isFreeAccess) {
        return {
            allowed: true,
            isFreeAccess: true,
            freeAccessStartTime: authStatus.freeAccessStartTime,
            freeAccessExpiryTime: authStatus.freeAccessExpiryTime,
            msRemaining: authStatus.msRemaining
        };
    }

    const testId = typeof testIdOrTest === 'string' ? testIdOrTest : (testIdOrTest?.id || testIdOrTest?.testId || '');
    const testObject = typeof testIdOrTest === 'object' ? testIdOrTest : null;
    const testIdUpper = testId.toUpperCase();

    // 1. Identify test exam in canonical form
    const testExam = extractTestExam(testId, testObject, examHint);

    // 2. Verify student's ONE assigned exam
    const studentExam = normalizeToCanonicalExam(user.exam || user.examPreparingFor);

    if (!studentExam) {
        return {
            allowed: false,
            reason: 'EXAM_NOT_ASSIGNED',
            message: 'Please complete your student registration and select your exam.'
        };
    }

    // Critical rule: ONE STUDENT = ONE EXAM. STUDENT EXAM must equal TEST EXAM.
    if (testExam && studentExam !== testExam) {
        return {
            allowed: false,
            reason: 'EXAM_MISMATCH',
            studentExam,
            testExam,
            message: `ACCESS DENIED: Your account is registered for ${getCanonicalExamDisplay(studentExam)}. You cannot access ${getCanonicalExamDisplay(testExam)} tests.`
        };
    }

    // 3. Identify test category / permission key
    // Permitted categories: mock, part, live, subject, chapter, subtopic
    let requiredKey = 'mock';
    if (testIdUpper.includes('-PART-') || testIdOrTest?.type === 'PART') {
        requiredKey = 'part';
    } else if (testIdUpper.includes('-LIVE-') || testIdUpper.includes('-SUNDAY-') || testIdOrTest?.type === 'LIVE') {
        requiredKey = 'live';
    } else if (testIdUpper.includes('-SUBJECT-') || testIdOrTest?.type === 'SUBJECT') {
        requiredKey = 'subject';
    } else if (testIdUpper.includes('-CHAPTER-') || testIdOrTest?.type === 'CHAPTER') {
        requiredKey = 'chapter';
    } else if (testIdUpper.includes('-SUBTOPIC-') || testIdOrTest?.type === 'SUBTOPIC') {
        requiredKey = 'subtopic';
    } else if (testIdUpper.includes('-MOCK-') || testIdOrTest?.type === 'MOCK') {
        requiredKey = 'mock';
    }

    // 4. Check permissions (supports exam-specific approvals or flat approvals)
    const approvals = user.approvals || {};
    let hasPermission = false;

    const checkApproval = (apprObj) => {
        if (!apprObj) return false;
        if (requiredKey === 'part') {
            return apprObj.part !== undefined ? !!apprObj.part : (!!apprObj.mock || !!apprObj.live);
        }
        return !!apprObj[requiredKey];
    };

    if (testExam && approvals[testExam] && typeof approvals[testExam] === 'object') {
        hasPermission = checkApproval(approvals[testExam]);
    } else {
        hasPermission = checkApproval(approvals);
    }

    if (!hasPermission) {
        const categoryLabels = {
            mock: 'Full Tests',
            part: 'Part Tests',
            live: 'Cumulative / Live Tests',
            subject: 'Subject-wise Tests',
            chapter: 'Chapter-wise Tests',
            subtopic: 'Topic-wise Tests'
        };
        return {
            allowed: false,
            reason: 'PERMISSION_DENIED',
            category: requiredKey,
            message: `You do not have access to ${categoryLabels[requiredKey] || requiredKey.toUpperCase()}. Please contact your administrator to grant access.`
        };
    }

    return {
        allowed: true,
        category: requiredKey,
        daysRemaining: authStatus.daysRemaining,
        authorizationExpiryDate: authStatus.authorizationExpiryDate
    };
}

/**
 * Records an audit log entry in the database.
 */
export async function logAdminAudit(db, { action, studentId, adminId, prevStatus = null, newStatus = null, details = {} }) {
    try {
        await db.collection('auditLogs').insertOne({
            action,
            studentId: studentId?.toString() || null,
            adminId: adminId?.toString() || null,
            prevStatus,
            newStatus,
            details,
            timestamp: new Date()
        });
    } catch (err) {
        console.error('Failed to write audit log:', err);
    }
}
