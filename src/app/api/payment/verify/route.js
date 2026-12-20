import { auth } from '@/lib/auth';
import clientPromise from '@/lib/mongodb';
import { verifyPaymentSignature, activateStudentTestAccess } from '@/lib/paymentService';
import { getRazorpayClient } from '@/lib/paymentConfig';
import { POLL_PRACTICE_ROUTE } from '@/lib/subscriptionUtils';
import { logSecurityEvent } from '@/lib/securityAudit';
import { getClientIp } from '@/lib/security';

export async function POST(request) {
    try {
        const session = await auth();

        if (!session?.user?.email) {
            return Response.json({ error: 'Unauthorized. Please sign in.' }, { status: 401 });
        }

        const body = await request.json();
        const {
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature
        } = body;

        if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
            return Response.json({
                error: 'MISSING_PAYMENT_DETAILS',
                message: 'Incomplete Razorpay verification payload.'
            }, { status: 400 });
        }

        const client = await clientPromise;
        const db = client.db('testseries');
        const userEmail = session.user.email.toLowerCase().trim();

        // 1. Locate the internal payment order record
        const paymentRecord = await db.collection('payments').findOne({
            razorpayOrderId: razorpay_order_id
        });

        if (!paymentRecord) {
            return Response.json({
                error: 'ORDER_NOT_FOUND',
                message: 'No corresponding order record found in database.'
            }, { status: 404 });
        }

        // 1b. Order ownership check: ensure this order belongs to the authenticated student
        if ((paymentRecord.email || '').toLowerCase().trim() !== userEmail) {
            return Response.json({
                error: 'ORDER_OWNERSHIP_MISMATCH',
                message: 'You are not authorized to verify this payment order.'
            }, { status: 403 });
        }

        // 2. Idempotency check: If already marked PAID and amountVerified, ensure activated and return verified result immediately
        if (paymentRecord.paymentStatus === 'PAID' && paymentRecord.amountVerified) {
            if (paymentRecord.activationStatus !== 'ACTIVATED') {
                try {
                    await activateStudentTestAccess({
                        db,
                        studentEmail: userEmail,
                        paymentRecord
                    });
                    await db.collection('payments').updateOne(
                        { _id: paymentRecord._id },
                        { $set: { activationStatus: 'ACTIVATED', activatedAt: new Date(), updatedAt: new Date() } }
                    );
                } catch (reconcileErr) {
                    return Response.json({
                        success: false,
                        paymentVerified: true,
                        activationPending: true,
                        error: 'ACTIVATION_PENDING',
                        message: 'Payment is verified, but access activation is still completing. Please retry in a moment without paying again.'
                    }, { status: 202 });
                }
            }
            return Response.json({
                success: true,
                verified: true,
                activated: true,
                redirectTo: POLL_PRACTICE_ROUTE,
                message: 'Payment already verified and active.',
                paymentId: paymentRecord.razorpayPaymentId || razorpay_payment_id,
                orderId: paymentRecord.razorpayOrderId,
                amount: paymentRecord.finalAmount || paymentRecord.amount,
                exam: paymentRecord.exam,
                productName: paymentRecord.productName
            });
        }

        const now = new Date();

        // 3. Transition to PAYMENT_VERIFICATION
        await db.collection('payments').updateOne(
            { _id: paymentRecord._id },
            {
                $set: { paymentStatus: 'PAYMENT_VERIFICATION', updatedAt: now },
                $push: {
                    statusHistory: {
                        previousStatus: paymentRecord.paymentStatus || 'PAYMENT_PENDING',
                        newStatus: 'PAYMENT_VERIFICATION',
                        timestamp: now,
                        reason: 'Initiated cryptographic verification'
                    }
                }
            }
        );

        // 4. Verify cryptographic signature (HMAC-SHA256)
        const isValidSignature = verifyPaymentSignature({
            orderId: razorpay_order_id,
            paymentId: razorpay_payment_id,
            signature: razorpay_signature
        });

        if (!isValidSignature) {
            console.error('❌ Cryptographic signature verification failed for order:', razorpay_order_id);
            logSecurityEvent({
                eventType: 'PAYMENT_SIGNATURE_INVALID',
                userEmail,
                actorType: 'USER',
                source: 'PAYMENT_VERIFY_API',
                result: 'REJECTED',
                severity: 'HIGH',
                ip: getClientIp(request),
                paymentId: razorpay_payment_id,
                metadata: { orderId: razorpay_order_id },
                db
            });
            await db.collection('payments').updateOne(
                { _id: paymentRecord._id },
                {
                    $set: {
                        paymentStatus: 'VERIFICATION_FAILED',
                        status: 'failed',
                        amountVerified: false,
                        failureReason: 'Cryptographic signature mismatch',
                        razorpayPaymentId: razorpay_payment_id,
                        updatedAt: now
                    },
                    $push: {
                        statusHistory: {
                            previousStatus: 'PAYMENT_VERIFICATION',
                            newStatus: 'VERIFICATION_FAILED',
                            timestamp: now,
                            reason: 'Cryptographic signature mismatch'
                        }
                    }
                }
            );

            return Response.json({
                error: 'INVALID_SIGNATURE',
                message: 'Payment verification failed: Signature mismatch. If you were debited, please contact support.'
            }, { status: 400 });
        }

        // 5. Amount Verification: Expected vs Actual
        const expectedFinalAmount = paymentRecord.finalAmount || paymentRecord.amount;
        const expectedAmountInPaise = Math.round(expectedFinalAmount * 100);

        try {
            const razorpay = getRazorpayClient();
            const rzpPayment = await razorpay.payments.fetch(razorpay_payment_id);

            if (rzpPayment) {
                // Ensure order ID matches
                if (rzpPayment.order_id && rzpPayment.order_id !== razorpay_order_id) {
                    await db.collection('payments').updateOne(
                        { _id: paymentRecord._id },
                        {
                            $set: {
                                paymentStatus: 'VERIFICATION_FAILED',
                                status: 'failed',
                                amountVerified: false,
                                failureReason: 'Razorpay order ID mismatch with payment entity',
                                updatedAt: now
                            }
                        }
                    );
                    return Response.json({
                        error: 'VERIFICATION_FAILED',
                        message: 'Payment verification failed: Order ID mismatch.'
                    }, { status: 400 });
                }

                // Ensure actual amount matches expected amount
                if (rzpPayment.amount && Number(rzpPayment.amount) !== expectedAmountInPaise) {
                    console.error(`🚨 Amount mismatch! Expected ${expectedAmountInPaise} paise, but Razorpay reports ${rzpPayment.amount} paise.`);
                    logSecurityEvent({
                        eventType: 'PAYMENT_AMOUNT_MISMATCH',
                        userEmail,
                        actorType: 'USER',
                        source: 'PAYMENT_VERIFY_API',
                        result: 'REJECTED',
                        severity: 'CRITICAL',
                        ip: getClientIp(request),
                        paymentId: razorpay_payment_id,
                        metadata: { orderId: razorpay_order_id, expectedAmountInPaise, actualAmountInPaise: rzpPayment.amount },
                        db
                    });
                    await db.collection('payments').updateOne(
                        { _id: paymentRecord._id },
                        {
                            $set: {
                                paymentStatus: 'VERIFICATION_FAILED',
                                status: 'failed',
                                amountVerified: false,
                                failureReason: `Amount mismatch: expected ${expectedAmountInPaise} paise, received ${rzpPayment.amount} paise`,
                                updatedAt: now
                            },
                            $push: {
                                statusHistory: {
                                    previousStatus: 'PAYMENT_VERIFICATION',
                                    newStatus: 'VERIFICATION_FAILED',
                                    timestamp: now,
                                    reason: `Amount mismatch: expected ₹${expectedFinalAmount}, got ₹${rzpPayment.amount / 100}`
                                }
                            }
                        }
                    );
                    return Response.json({
                        error: 'VERIFICATION_FAILED',
                        message: 'Payment verification failed: Transaction amount mismatch.'
                    }, { status: 400 });
                }
                // Ensure currency matches expected currency
                const expectedCurrency = paymentRecord.currency || 'INR';
                if (rzpPayment.currency && rzpPayment.currency !== expectedCurrency) {
                    await db.collection('payments').updateOne(
                        { _id: paymentRecord._id },
                        {
                            $set: {
                                paymentStatus: 'VERIFICATION_FAILED',
                                status: 'failed',
                                amountVerified: false,
                                failureReason: `Currency mismatch: expected ${expectedCurrency}, got ${rzpPayment.currency}`,
                                updatedAt: now
                            }
                        }
                    );
                    return Response.json({
                        error: 'VERIFICATION_FAILED',
                        message: 'Payment verification failed: Currency mismatch.'
                    }, { status: 400 });
                }

                // Ensure Razorpay payment status is captured or authorized (never failed/refunded)
                if (rzpPayment.status && !['captured', 'authorized'].includes(rzpPayment.status)) {
                    await db.collection('payments').updateOne(
                        { _id: paymentRecord._id },
                        {
                            $set: {
                                paymentStatus: rzpPayment.status === 'failed' ? 'FAILED' : 'PAYMENT_PENDING',
                                status: rzpPayment.status,
                                amountVerified: false,
                                failureReason: `Razorpay payment status is '${rzpPayment.status}'`,
                                updatedAt: now
                            }
                        }
                    );
                    return Response.json({
                        error: rzpPayment.status === 'failed' ? 'PAYMENT_FAILED' : 'PAYMENT_PENDING',
                        pending: rzpPayment.status !== 'failed',
                        message: rzpPayment.status === 'failed'
                            ? 'Payment failed at gateway. Please try again.'
                            : 'Payment is still processing at the bank. Access will activate automatically once confirmed.'
                    }, { status: rzpPayment.status === 'failed' ? 400 : 202 });
                }
            }
        } catch (rzpFetchErr) {
            console.error('Razorpay API payment fetch failed (fail-closed):', rzpFetchErr.message);
            return Response.json({
                error: 'GATEWAY_VERIFICATION_UNAVAILABLE',
                message: 'Could not confirm payment status with Razorpay right now. Please retry verification in a moment without paying again.'
            }, { status: 503 });
        }

        // 6. Check for duplicate processing of razorpayPaymentId across other orders
        const duplicateProcessing = await db.collection('payments').findOne({
            _id: { $ne: paymentRecord._id },
            razorpayPaymentId: razorpay_payment_id,
            paymentStatus: 'PAID'
        });

        if (duplicateProcessing) {
            logSecurityEvent({
                eventType: 'PAYMENT_FRAUD_DUPLICATE',
                userEmail,
                actorType: 'USER',
                source: 'PAYMENT_VERIFY_API',
                result: 'REJECTED',
                severity: 'CRITICAL',
                ip: getClientIp(request),
                paymentId: razorpay_payment_id,
                metadata: { orderId: razorpay_order_id, existingOrderId: duplicateProcessing.razorpayOrderId },
                db
            });
            return Response.json({
                error: 'DUPLICATE_PAYMENT',
                message: 'This Razorpay payment transaction has already been applied to another record.'
            }, { status: 400 });
        }

        // 7. Mark payment as PAID with amountVerified = true
        await db.collection('payments').updateOne(
            { _id: paymentRecord._id },
            {
                $set: {
                    paymentStatus: 'PAID',
                    status: 'paid', // legacy mirror
                    amountVerified: true,
                    razorpayPaymentId: razorpay_payment_id,
                    razorpaySignature: razorpay_signature,
                    paymentVerifiedAt: now,
                    paidAt: now,
                    updatedAt: now
                },
                $push: {
                    statusHistory: {
                        previousStatus: 'PAYMENT_VERIFICATION',
                        newStatus: 'PAID',
                        timestamp: now,
                        reason: 'Cryptographic signature and amount verified',
                        razorpayPaymentId: razorpay_payment_id
                    }
                }
            }
        );

        // 8. Automatically activate student test access (strictly requires paymentStatus === 'PAID')
        try {
            await activateStudentTestAccess({
                db,
                studentEmail: userEmail,
                paymentRecord: {
                    ...paymentRecord,
                    paymentStatus: 'PAID',
                    amountVerified: true,
                    razorpayPaymentId: razorpay_payment_id
                }
            });
            await db.collection('payments').updateOne(
                { _id: paymentRecord._id },
                { $set: { activationStatus: 'ACTIVATED', activatedAt: new Date(), updatedAt: new Date() } }
            );
        } catch (activationErr) {
            console.error('⚠️ Payment verified PAID, but subscription activation failed:', activationErr);
            await db.collection('payments').updateOne(
                { _id: paymentRecord._id },
                {
                    $set: {
                        activationStatus: 'PENDING_ACTIVATION',
                        activationError: activationErr.message || 'Activation failed',
                        updatedAt: new Date()
                    }
                }
            );
            return Response.json({
                success: false,
                paymentVerified: true,
                activationPending: true,
                error: 'ACTIVATION_PENDING',
                message: 'Payment verified successfully, but access activation is taking longer than expected. Do not pay again — click Retry Activation or refresh.',
                paymentId: razorpay_payment_id,
                orderId: razorpay_order_id
            }, { status: 202 });
        }

        console.log(`✅ Automated 732-day test access activated for ${userEmail} (Payment: ${razorpay_payment_id})`);
        logSecurityEvent({
            eventType: 'SUBSCRIPTION_ACTIVATED',
            userEmail,
            actorType: 'SYSTEM',
            source: 'PAYMENT_VERIFY_API',
            result: 'SUCCESS',
            severity: 'INFO',
            ip: getClientIp(request),
            paymentId: razorpay_payment_id,
            metadata: { orderId: razorpay_order_id, amount: expectedFinalAmount, exam: paymentRecord.exam },
            db
        });

        return Response.json({
            success: true,
            verified: true,
            activated: true,
            redirectTo: POLL_PRACTICE_ROUTE,
            message: 'Payment verified successfully. Preparing your Poll Practice...',
            paymentId: razorpay_payment_id,
            orderId: razorpay_order_id,
            amount: expectedFinalAmount,
            exam: paymentRecord.exam,
            productName: paymentRecord.productName,
            studentName: paymentRecord.studentName,
            studentCode: paymentRecord.studentCode
        });
    } catch (error) {
        console.error('Payment verification failed:', error);
        return Response.json({
            error: 'VERIFICATION_ERROR',
            message: error.message || 'Payment verification encountered an unexpected error.'
        }, { status: 500 });
    }
}
