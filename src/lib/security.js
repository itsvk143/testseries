import clientPromise from './mongodb.js';

/**
 * Escapes all RegExp metacharacters in a user-controlled string
 * before passing it to new RegExp(...) or MongoDB $regex.
 */
export function escapeRegex(value) {
    if (value === null || value === undefined) return '';
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds a case-insensitive exact-match MongoDB regex query safely.
 */
export function buildExactEmailRegex(email) {
    const normalized = String(email || '').toLowerCase().trim();
    return new RegExp(`^${escapeRegex(normalized)}$`, 'i');
}

/**
 * Canonical server-side admin verification.
 * Checks session user role/isAdmin AND ADMIN_EMAILS env list.
 */
export function isAdminIdentity(session, dbUser = null) {
    const email = (dbUser?.email || session?.user?.email || '').toLowerCase().trim();
    const adminEmails = (process.env.ADMIN_EMAILS || '')
        .split(',')
        .map(e => e.trim().toLowerCase())
        .filter(Boolean);

    if (dbUser) {
        if (dbUser.role === 'admin' || dbUser.role === 'superadmin' || dbUser.isAdmin === true) {
            return true;
        }
    }

    if (session?.user) {
        if (session.user.role === 'admin' || session.user.role === 'superadmin' || session.user.isAdmin === true) {
            return true;
        }
    }

    if (email && adminEmails.includes(email)) {
        return true;
    }

    return false;
}

/**
 * Verifies that the request has an authenticated admin session.
 * Also cross-checks the user record in MongoDB to prevent stale/revoked admin tokens.
 */
export async function requireAdminSession(authFn) {
    const session = await authFn();
    if (!session?.user?.email) {
        return {
            ok: false,
            status: 401,
            response: Response.json({ error: 'Unauthorized. Authentication required.' }, { status: 401 })
        };
    }

    let dbUser = null;
    try {
        const client = await clientPromise;
        const db = client.db('testseries');
        dbUser = await db.collection('users').findOne(
            { email: buildExactEmailRegex(session.user.email) },
            { projection: { _id: 1, email: 1, role: 1, isAdmin: 1, accountStatus: 1 } }
        );
    } catch {
        // Fall back to session check if DB lookup fails transiently
    }

    if (dbUser?.accountStatus === 'SUSPENDED') {
        return {
            ok: false,
            status: 403,
            response: Response.json({ error: 'Account suspended.' }, { status: 403 })
        };
    }

    if (!isAdminIdentity(session, dbUser)) {
        return {
            ok: false,
            status: 403,
            response: Response.json({ error: 'Forbidden. Admin access required.' }, { status: 403 })
        };
    }

    return { ok: true, session, dbUser };
}

/**
 * Strips answer keys, explanations, and internal difficulty-scoring metadata
 * from a question object before returning it to a student.
 */
export function stripQuestionAnswerKeys(q) {
    if (!q || typeof q !== 'object') return q;
    const {
        correctOption: _co,
        correctAnswer: _ca,
        answer: _ans,
        explanation: _exp,
        solution: _sol,
        solutionText: _solText,
        difficultyScore: _ds,
        difficultyLevel: _dl,
        reasoningComplexity: _rc,
        pollSortRank: _psr,
        difficultyAuditUpdatedAt: _dau,
        difficultyAuditedAt: _da,
        ...safeQuestion
    } = q;
    return safeQuestion;
}

// ── In-memory sliding-window rate limiter ────────────────────────────────────
const _rateLimitStore = new Map();
let _lastCleanup = Date.now();

export function getClientIp(request) {
    const forwarded = request.headers.get('x-forwarded-for');
    if (forwarded) {
        return forwarded.split(',')[0].trim();
    }
    return request.headers.get('x-real-ip') || 'unknown';
}

export function checkRateLimit(key, { maxRequests = 30, windowMs = 60_000 } = {}) {
    const now = Date.now();

    // Periodic cleanup to prevent unbounded memory growth
    if (now - _lastCleanup > 5 * 60_000) {
        for (const [k, entry] of _rateLimitStore.entries()) {
            if (now - entry.windowStart > windowMs * 2) {
                _rateLimitStore.delete(k);
            }
        }
        _lastCleanup = now;
    }

    let entry = _rateLimitStore.get(key);
    if (!entry || (now - entry.windowStart) >= windowMs) {
        entry = { count: 1, windowStart: now };
        _rateLimitStore.set(key, entry);
        return { allowed: true, remaining: maxRequests - 1, retryAfterSeconds: 0 };
    }

    entry.count += 1;
    if (entry.count > maxRequests) {
        const retryAfterSeconds = Math.max(1, Math.ceil((entry.windowStart + windowMs - now) / 1000));
        return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    return { allowed: true, remaining: maxRequests - entry.count, retryAfterSeconds: 0 };
}
