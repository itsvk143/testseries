import crypto from 'crypto';
import clientPromise from './mongodb.js';

const REDACTED_KEYS = new Set([
    'password', 'secret', 'token', 'accessToken', 'refreshToken',
    'id_token', 'sessionToken', 'razorpay_signature', 'signature',
    'authorization', 'cookie', 'apiKey'
]);

/**
 * Recursively redacts sensitive credential fields before persisting audit metadata.
 */
export function redactSensitiveMetadata(obj, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 4) return obj;
    if (Array.isArray(obj)) {
        return obj.slice(0, 20).map(item => redactSensitiveMetadata(item, depth + 1));
    }
    const cleaned = {};
    for (const [k, v] of Object.entries(obj)) {
        if (REDACTED_KEYS.has(k) || /secret|password|token|signature/i.test(k)) {
            cleaned[k] = '[REDACTED]';
        } else if (typeof v === 'object' && v !== null) {
            cleaned[k] = redactSensitiveMetadata(v, depth + 1);
        } else if (typeof v === 'string' && v.length > 500) {
            cleaned[k] = v.slice(0, 500) + '...';
        } else {
            cleaned[k] = v;
        }
    }
    return cleaned;
}

/**
 * Computes a deterministic SHA-256 integrity digest over the immutable security event fields.
 */
export function computeEventIntegrityHash(eventPayload) {
    const canonical = JSON.stringify({
        eventId: eventPayload.eventId,
        eventType: eventPayload.eventType,
        userId: eventPayload.userId,
        userEmail: eventPayload.userEmail,
        actorType: eventPayload.actorType,
        source: eventPayload.source,
        result: eventPayload.result,
        severity: eventPayload.severity,
        timestamp: eventPayload.timestamp instanceof Date
            ? eventPayload.timestamp.toISOString()
            : eventPayload.timestamp,
        correlationId: eventPayload.correlationId,
        metadata: eventPayload.metadata
    });
    return crypto.createHash('sha256').update(canonical).digest('hex');
}

/**
 * Appends an immutable, server-timestamped security event to MongoDB `securityEvents`.
 * Non-blocking and safe: never throws into caller business logic.
 */
export async function logSecurityEvent({
    eventType,
    userId = null,
    userEmail = null,
    actorType = 'SYSTEM',
    source = 'API',
    result = 'SUCCESS',
    severity = 'INFO',
    correlationId = null,
    paymentId = null,
    ip = null,
    metadata = {},
    db: existingDb = null
}) {
    try {
        const db = existingDb || (await clientPromise).db('testseries');
        const timestamp = new Date();
        const eventId = `sec_${crypto.randomUUID()}`;
        const safeMeta = redactSensitiveMetadata(metadata || {});

        const baseEvent = {
            eventId,
            eventType: String(eventType || 'UNKNOWN_EVENT'),
            userId: userId ? String(userId) : null,
            userEmail: userEmail ? String(userEmail).toLowerCase().trim() : null,
            actorType,
            source,
            result,
            severity,
            paymentId: paymentId ? String(paymentId) : null,
            ip: ip ? String(ip) : null,
            correlationId: correlationId || eventId,
            timestamp,
            metadata: safeMeta,
            immutable: true
        };

        baseEvent.integrityHash = computeEventIntegrityHash(baseEvent);

        await db.collection('securityEvents').insertOne(baseEvent);
        return baseEvent;
    } catch (err) {
        console.error('[SecurityAudit] Failed to log security event:', err?.message || err);
        return null;
    }
}

/**
 * Verifies the SHA-256 integrityHash of a stored securityEvent document.
 */
export function verifyEventIntegrity(doc) {
    if (!doc || !doc.integrityHash) return false;
    const expected = computeEventIntegrityHash(doc);
    return doc.integrityHash === expected;
}
