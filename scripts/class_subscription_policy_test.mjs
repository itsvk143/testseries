import assert from 'node:assert/strict';
import {
    getClassBasedPolicyEffectiveDate,
    normalizeStudentClass,
    isEligibleForClassBasedPolicy,
    getSubscriptionDurationDaysForUser,
    calculateSubscriptionExpiryForUser
} from '../src/lib/authorization.js';

const EFFECTIVE_ISO = '2026-12-18T00:00:00.000Z';
const BEFORE_EFFECTIVE = new Date('2026-12-17T23:59:59.000Z');
const AT_OR_AFTER_EFFECTIVE = new Date('2026-12-18T00:00:01.000Z');
const START = new Date('2026-12-18T12:00:00.000Z');

// 1. When CLASS_BASED_SUBSCRIPTION_EFFECTIVE_AT is unset, everyone retains legacy 732 days
delete process.env.CLASS_BASED_SUBSCRIPTION_EFFECTIVE_AT;
assert.equal(getClassBasedPolicyEffectiveDate(), null);
assert.equal(isEligibleForClassBasedPolicy({ createdAt: AT_OR_AFTER_EFFECTIVE, studentClass: 'Class 12' }), false);
assert.equal(getSubscriptionDurationDaysForUser({ createdAt: AT_OR_AFTER_EFFECTIVE, studentClass: 'Class 12' }), 732);

// 2. Enable effective timestamp
process.env.CLASS_BASED_SUBSCRIPTION_EFFECTIVE_AT = EFFECTIVE_ISO;
assert.equal(getClassBasedPolicyEffectiveDate()?.toISOString(), EFFECTIVE_ISO);

// 3. Existing students (created before effective timestamp) retain 732 days regardless of class
for (const cls of ['Class 11', 'Class 12', 'Dropper', '12 Passed']) {
    const existing = { createdAt: BEFORE_EFFECTIVE, studentClass: cls };
    assert.equal(isEligibleForClassBasedPolicy(existing), false, `Existing ${cls} must not be eligible`);
    assert.equal(getSubscriptionDurationDaysForUser(existing), 732, `Existing ${cls} must retain 732 days`);
    const exp = calculateSubscriptionExpiryForUser(existing, START);
    assert.equal(exp.durationDays, 732);
    assert.equal(exp.policyType, 'LEGACY_732');
}

// 4. New students (created >= effective timestamp) receive class-based validity
const new11 = calculateSubscriptionExpiryForUser({ createdAt: AT_OR_AFTER_EFFECTIVE, studentClass: 'Class 11' }, START);
assert.equal(new11.durationDays, 732);
assert.equal(new11.policyType, 'CLASS_BASED');
assert.equal(Math.round((new11.expiryDate - START) / 86400000), 732);

const new12 = calculateSubscriptionExpiryForUser({ createdAt: AT_OR_AFTER_EFFECTIVE, studentClass: 'Class 12' }, START);
assert.equal(new12.durationDays, 366);
assert.equal(new12.policyType, 'CLASS_BASED');
assert.equal(Math.round((new12.expiryDate - START) / 86400000), 366);

const newDropper = calculateSubscriptionExpiryForUser({ createdAt: AT_OR_AFTER_EFFECTIVE, studentClass: 'Dropper' }, START);
assert.equal(newDropper.durationDays, 366);
assert.equal(newDropper.policyType, 'CLASS_BASED');
assert.equal(Math.round((newDropper.expiryDate - START) / 86400000), 366);

// 5. Normalization checks
assert.equal(normalizeStudentClass('Class 11'), 'Class 11');
assert.equal(normalizeStudentClass('Class 12'), 'Class 12');
assert.equal(normalizeStudentClass('Dropper'), 'Dropper');
assert.equal(normalizeStudentClass('12 Passed'), 'Dropper');
assert.equal(normalizeStudentClass('Class 9'), '');

console.log('CLASS_BASED_SUBSCRIPTION_POLICY_TESTS_PASSED');
