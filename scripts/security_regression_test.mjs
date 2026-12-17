import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    escapeRegex,
    buildExactEmailRegex,
    isAdminIdentity,
    stripQuestionAnswerKeys,
    checkRateLimit
} from '../src/lib/security.js';
import {
    redactSensitiveMetadata,
    computeEventIntegrityHash,
    verifyEventIntegrity
} from '../src/lib/securityAudit.js';
import { checkStudentAuthorization, checkTestAccess } from '../src/lib/authorization.js';
import { POST as legacyOrderPost } from '../src/app/api/create-order/route.js';
import { POST as legacyVerifyPost } from '../src/app/api/verify-payment/route.js';
import nextConfig from '../next.config.mjs';

async function run() {
    // 1. Regex injection protection
    assert.equal(escapeRegex('a+b.*(c)?[d]'), 'a\\+b\\.\\*\\(c\\)\\?\\[d\\]');
    const emailRx = buildExactEmailRegex('user+test@example.com');
    assert.equal(emailRx.test('User+Test@Example.com'), true);
    assert.equal(emailRx.test('userXtest@example.com'), false);

    // 2. Admin identity checks
    assert.equal(isAdminIdentity({ user: { email: 'student@example.com', role: 'student' } }), false);
    assert.equal(isAdminIdentity({ user: { email: 'admin@example.com', role: 'admin' } }), true);

    // 3. Answer-key stripping
    const stripped = stripQuestionAnswerKeys({
        _id: 'q1',
        text: 'What is 2+2?',
        options: [{ id: 'a', text: '4' }],
        correctOption: 'a',
        correctAnswer: 0,
        answer: 'a',
        explanation: '2+2=4',
        solution: 'sol',
        solutionText: 'solText'
    });
    for (const k of ['correctOption', 'correctAnswer', 'answer', 'explanation', 'solution', 'solutionText']) {
        assert.equal(k in stripped, false, `Key ${k} must be stripped`);
    }

    // 4. Rate limiter
    const rlKey = `ci-rl-${Date.now()}`;
    assert.equal(checkRateLimit(rlKey, { maxRequests: 2, windowMs: 60000 }).allowed, true);
    assert.equal(checkRateLimit(rlKey, { maxRequests: 2, windowMs: 60000 }).allowed, true);
    assert.equal(checkRateLimit(rlKey, { maxRequests: 2, windowMs: 60000 }).allowed, false);

    // 5. Immutable audit log redaction & tamper detection
    const redacted = redactSensitiveMetadata({
        razorpay_signature: 'sig_123',
        accessToken: 'tok_abc',
        orderId: 'order_1'
    });
    assert.equal(redacted.razorpay_signature, '[REDACTED]');
    assert.equal(redacted.accessToken, '[REDACTED]');
    assert.equal(redacted.orderId, 'order_1');

    const ev = {
        eventId: 'sec_1',
        eventType: 'SUBSCRIPTION_ACTIVATED',
        userId: 'u1',
        userEmail: 'stu@example.com',
        actorType: 'SYSTEM',
        source: 'RAZORPAY_WEBHOOK',
        result: 'SUCCESS',
        severity: 'INFO',
        timestamp: new Date('2026-12-17T00:00:00.000Z'),
        correlationId: 'sec_1',
        metadata: { orderId: 'order_1' }
    };
    ev.integrityHash = computeEventIntegrityHash(ev);
    assert.equal(verifyEventIntegrity(ev), true);
    assert.equal(verifyEventIntegrity({ ...ev, result: 'TAMPERED' }), false);

    // 6. Authorization & suspended student enforcement
    assert.equal(checkStudentAuthorization(null).authorized, false);
    const suspendedAuth = checkStudentAuthorization({
        email: 's@example.com',
        accountStatus: 'SUSPENDED',
        paymentStatus: 'CONFIRMED',
        authorizationExpiryDate: new Date(Date.now() + 86400000).toISOString()
    });
    assert.equal(suspendedAuth.authorized, false);
    assert.equal(suspendedAuth.reason, 'SUSPENDED');

    const examMismatch = checkTestAccess({
        email: 's@example.com',
        accountStatus: 'ACTIVE',
        paymentStatus: 'PAID',
        authorizationExpiryDate: new Date(Date.now() + 86400000).toISOString(),
        exam: 'NEET',
        approvals: { mock: true }
    }, 'jee-mains-MOCK-1');
    assert.equal(examMismatch.allowed, false);
    assert.equal(examMismatch.reason, 'EXAM_MISMATCH');

    // 7. Legacy payment endpoints decommissioned (HTTP 410)
    assert.equal((await legacyOrderPost()).status, 410);
    assert.equal((await legacyVerifyPost()).status, 410);

    // 8. Global security headers
    const hdrs = await nextConfig.headers();
    const globalRule = hdrs.find(h => h.source === '/(.*)');
    assert.ok(globalRule, 'Global security header rule must exist');
    const keys = globalRule.headers.map(h => h.key);
    for (const hKey of ['X-Frame-Options', 'X-Content-Type-Options', 'Referrer-Policy', 'Strict-Transport-Security', 'Content-Security-Policy']) {
        assert.ok(keys.includes(hKey), `Missing header ${hKey}`);
    }

    // 9. Static check: every /api/admin/**/route.js handler enforces admin check
    const adminDir = path.join(process.cwd(), 'src/app/api/admin');
    const walk = (dir) => {
        let files = [];
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) files = files.concat(walk(full));
            else if (entry.name === 'route.js') files.push(full);
        }
        return files;
    };
    const adminRoutes = walk(adminDir);
    assert.ok(adminRoutes.length >= 50, 'Expected >= 50 admin routes');
    for (const file of adminRoutes) {
        const txt = fs.readFileSync(file, 'utf8');
        const matches = [...txt.matchAll(/export\s+async\s+function\s+(GET|POST|PUT|PATCH|DELETE)/g)];
        for (let i = 0; i < matches.length; i++) {
            const start = matches[i].index;
            const end = i + 1 < matches.length ? matches[i + 1].index : txt.length;
            const chunk = txt.slice(start, end).slice(0, 800);
            const hasAdmin = /isAdmin|isUserAdmin|requireAdmin|verifyAdminSession|ADMIN_EMAILS|superadmin|role\s*[!=]==\s*'admin'/.test(chunk);
            assert.ok(hasAdmin, `Missing admin check in ${file} (${matches[i][1]})`);
        }
    }

    console.log(`SECURITY_REGRESSION_SUITE_PASSED (adminRoutes=${adminRoutes.length})`);
    process.exit(0);
}

run().catch((err) => {
    console.error('SECURITY_REGRESSION_SUITE_FAILED:', err);
    process.exit(1);
});
