'use client';
import { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import styles from './page.module.css';

// Dynamically load the official Razorpay Checkout SDK
function loadRazorpayScript() {
    return new Promise((resolve) => {
        if (typeof window !== 'undefined' && window.Razorpay) {
            resolve(true);
            return;
        }
        const script = document.createElement('script');
        script.src = 'https://checkout.razorpay.com/v1/checkout.js';
        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);
        document.body.appendChild(script);
    });
}

export default function PaymentPage() {
    const { data: session, status } = useSession();
    const router = useRouter();

    const [details, setDetails] = useState(null);
    const [loading, setLoading] = useState(true);
    const [processing, setProcessing] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');
    const [redirectState, setRedirectState] = useState(null); // null | 'active' | 'verified' | 'pending_activation'

    // Referral Coupon State
    const [couponInput, setCouponInput] = useState('');
    const [couponValidating, setCouponValidating] = useState(false);
    const [couponError, setCouponError] = useState('');
    const [appliedCoupon, setAppliedCoupon] = useState(null);
    const [availableCoupons, setAvailableCoupons] = useState([
        {
            couponCode: 'VIKASH10',
            teacherName: 'Vikash Kumar',
            discountAmount: 100,
            description: 'Flat ₹100 Discount by Vikash Kumar'
        }
    ]);

    // Derived Pricing
    const basePrice = details?.product?.amount || 1099;
    const originalAmount = basePrice;
    const discountAmount = appliedCoupon ? 100 : 0;
    const finalAmount = Math.max(0, originalAmount - discountAmount);

    useEffect(() => {
        if (status === 'unauthenticated') {
            router.push('/auth/signin?callbackUrl=/payment');
            return;
        }

        if (status === 'authenticated') {
            fetchPaymentDetails();
            fetchAvailableCoupons();
            loadRazorpayScript();
        }
    }, [status]);

    // Auto-redirect active subscribers directly to Poll Practice
    useEffect(() => {
        if (!details?.isPaid) return;
        if (!redirectState) {
            setRedirectState('active');
        }
        const target = details.redirectTo || '/poll';
        const timer = setTimeout(() => {
            router.replace(target);
        }, 500);
        return () => clearTimeout(timer);
    }, [details?.isPaid, details?.redirectTo, redirectState, router]);

    // Poll backend when payment/activation is pending webhook or reconciliation
    useEffect(() => {
        if (redirectState !== 'pending_activation') return;
        const interval = setInterval(() => {
            fetchPaymentDetails({ silent: true });
        }, 2500);
        return () => clearInterval(interval);
    }, [redirectState]);

    const fetchAvailableCoupons = async () => {
        try {
            const res = await fetch('/api/payment/available-coupons');
            const data = await res.json();
            if (res.ok && data?.coupons && data.coupons.length > 0) {
                const vikashOnly = data.coupons.filter((c) => (c.couponCode || '').toUpperCase() === 'VIKASH10');
                if (vikashOnly.length > 0) {
                    setAvailableCoupons(vikashOnly);
                }
            }
        } catch (err) {
            console.warn('Could not fetch available coupons:', err);
        }
    };

    const fetchPaymentDetails = async ({ silent = false } = {}) => {
        try {
            if (!silent) {
                setLoading(true);
                setErrorMsg('');
            }
            const res = await fetch('/api/payment/details', { cache: 'no-store' });
            const data = await res.json();

            if (!res.ok) {
                if (data.error === 'EXAM_NOT_SELECTED') {
                    setErrorMsg(data.message || 'Please complete your registration and select your exam.');
                } else {
                    setErrorMsg(data.message || data.error || 'Failed to load payment information.');
                }
                return;
            }

            setDetails(data);
            if (data.isPaid) {
                setRedirectState((prev) => prev || 'active');
            }
        } catch (err) {
            console.error('Error loading payment details:', err);
            if (!silent) {
                setErrorMsg('Network error. Unable to load payment information. Please refresh.');
            }
        } finally {
            if (!silent) setLoading(false);
        }
    };

    const executeApplyCoupon = async (codeToApply) => {
        const trimmed = (codeToApply || '').trim().toUpperCase();

        if (!trimmed) {
            setCouponError('Please enter a coupon code.');
            return;
        }

        try {
            setCouponValidating(true);
            setCouponError('');

            const res = await fetch('/api/payment/validate-coupon', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ couponCode: trimmed })
            });

            const data = await res.json();

            if (res.ok && data.valid) {
                setAppliedCoupon({
                    couponCode: data.couponCode,
                    teacherName: data.teacherName,
                    teacherReferralId: data.teacherReferralId,
                    discountAmount: data.discountAmount || 100
                });
                setCouponInput(data.couponCode);
                setCouponError('');
            } else {
                setAppliedCoupon(null);
                setCouponError(data.error || 'Invalid teacher coupon code.');
            }
        } catch (err) {
            console.error('Error validating coupon:', err);
            setCouponError('Unable to validate coupon. Please try again.');
        } finally {
            setCouponValidating(false);
        }
    };

    const handleApplyCoupon = async (e) => {
        e?.preventDefault();
        await executeApplyCoupon(couponInput);
    };

    const handleSelectAvailableCoupon = async (code) => {
        setCouponInput(code);
        await executeApplyCoupon(code);
    };

    const handleRemoveCoupon = () => {
        setAppliedCoupon(null);
        setCouponInput('');
        setCouponError('');
    };

    const handlePayNow = async () => {
        try {
            setProcessing(true);
            setErrorMsg('');

            const scriptLoaded = await loadRazorpayScript();
            if (!scriptLoaded) {
                setErrorMsg('Failed to load Razorpay payment gateway. Please check your internet connection.');
                setProcessing(false);
                return;
            }

            // Step 1: Create order on server (server validates coupon & locks finalAmount)
            const orderRes = await fetch('/api/payment/create-order', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    couponCode: appliedCoupon?.couponCode || null
                })
            });

            const orderData = await orderRes.json();

            if (!orderRes.ok) {
                if (orderData.alreadyPaid) {
                    setRedirectState('active');
                    router.replace(orderData.redirectTo || '/poll');
                    return;
                }
                setErrorMsg(orderData.message || 'Unable to initiate Razorpay order.');
                setProcessing(false);
                return;
            }

            const { orderId, amount, currency, keyId, student, product } = orderData;

            if (!keyId) {
                setErrorMsg('Payment gateway configuration error: Public Key ID is missing. Please contact administrator.');
                setProcessing(false);
                return;
            }

            // Track checkout modal opened (PAYMENT_PENDING)
            fetch('/api/payment/track-status', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId, action: 'CHECKOUT_OPENED' })
            }).catch(() => {});

            // Step 2: Configure Razorpay Checkout options
            const options = {
                key: keyId,
                amount: amount,
                currency: currency || 'INR',
                name: 'PollTestSeries',
                description: product?.name || 'Test Series Full Access',
                order_id: orderId,
                prefill: {
                    name: student?.name || '',
                    email: student?.email || '',
                    contact: student?.mobile || ''
                },
                theme: {
                    color: '#7c3aed',
                    backdrop_color: 'rgba(9, 13, 22, 0.85)'
                },
                modal: {
                    ondismiss: () => {
                        console.log('Razorpay modal closed by student');
                        setProcessing(false);
                        fetch('/api/payment/track-status', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ orderId, action: 'CHECKOUT_CANCELLED' })
                        }).catch(() => {});
                    }
                },
                handler: async function (response) {
                    // Step 3: Server-side cryptographic signature & amount verification
                    try {
                        const verifyRes = await fetch('/api/payment/verify', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                razorpay_order_id: response.razorpay_order_id,
                                razorpay_payment_id: response.razorpay_payment_id,
                                razorpay_signature: response.razorpay_signature
                            })
                        });

                        const verifyData = await verifyRes.json();

                        if (verifyRes.ok && verifyData.success) {
                            setProcessing(false);
                            setRedirectState('verified');
                            const destination = verifyData.redirectTo || '/poll';
                            setTimeout(() => {
                                router.replace(destination);
                            }, 600);
                        } else if (verifyRes.status === 202 || verifyData.activationPending || verifyData.pending) {
                            setProcessing(false);
                            setRedirectState('pending_activation');
                            setErrorMsg('');
                        } else {
                            setProcessing(false);
                            const errMessage = verifyData.message || 'Signature verification failed.';
                            setErrorMsg(errMessage);
                        }
                    } catch (verifyErr) {
                        console.error('Error during payment verification:', verifyErr);
                        setProcessing(false);
                        setErrorMsg('Network error during payment verification. If you were debited, please wait a moment and refresh.');
                    }
                }
            };

            const rzp = new window.Razorpay(options);
            rzp.on('payment.failed', function (resp) {
                console.error('Razorpay payment failed:', resp.error);
                fetch('/api/payment/track-status', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        orderId,
                        action: 'CHECKOUT_FAILED',
                        reason: resp.error?.description || 'Payment failed at gateway'
                    })
                }).catch(() => {});
                const reason = resp.error?.description || 'Payment failed. You can safely retry below.';
                setProcessing(false);
                setErrorMsg(reason);
            });

            rzp.open();
        } catch (err) {
            console.error('Failed to launch Razorpay checkout:', err);
            setErrorMsg(err.message || 'Unexpected payment error occurred.');
            setProcessing(false);
        }
    };

    if (status === 'loading' || loading) {
        return (
            <div className={styles.container}>
                <Navbar />
                <main className={styles.main}>
                    <div className={styles.headerSection}>
                        <div className={styles.badge}>🔒 VERIFYING ENROLLMENT &amp; ACCESS</div>
                        <h1 className={styles.title}>Preparing Your Enrollment</h1>
                        <p className={styles.subtitle}>Checking your subscription status and test eligibility...</p>
                    </div>
                    <div className={styles.cardGrid}>
                        <div className={styles.panel} style={{ minHeight: '220px', opacity: 0.6 }}>
                            <div style={{ height: '20px', width: '45%', background: 'rgba(255,255,255,0.08)', borderRadius: '6px', marginBottom: '16px' }} />
                            <div style={{ height: '14px', width: '80%', background: 'rgba(255,255,255,0.06)', borderRadius: '6px', marginBottom: '12px' }} />
                            <div style={{ height: '14px', width: '65%', background: 'rgba(255,255,255,0.06)', borderRadius: '6px' }} />
                        </div>
                        <div className={styles.panel} style={{ minHeight: '220px', opacity: 0.6 }}>
                            <div style={{ height: '20px', width: '50%', background: 'rgba(255,255,255,0.08)', borderRadius: '6px', marginBottom: '16px' }} />
                            <div style={{ height: '14px', width: '75%', background: 'rgba(255,255,255,0.06)', borderRadius: '6px', marginBottom: '12px' }} />
                            <div style={{ height: '44px', width: '100%', background: 'rgba(99,102,241,0.15)', borderRadius: '10px', marginTop: '24px' }} />
                        </div>
                    </div>
                </main>
            </div>
        );
    }

    if (!details) {
        return (
            <div className={styles.container}>
                <Navbar />
                <main className={styles.main}>
                    <div className={styles.errorBanner}>
                        <span>⚠️</span>
                        <span>{errorMsg || 'Unable to load payment details.'}</span>
                    </div>
                    <div style={{ textAlign: 'center', marginTop: '2rem' }}>
                        <Link href="/dashboard" className={styles.dashBtn}>
                            Return to Dashboard
                        </Link>
                    </div>
                </main>
            </div>
        );
    }

    const { student, product, isPaid, isExpired, subscription } = details;
    const showActiveOrVerified = isPaid || redirectState === 'active' || redirectState === 'verified';

    return (
        <div className={styles.container}>
            <Navbar />

            <main className={styles.main}>
                <div className={styles.headerSection}>
                    <div className={styles.badge}>
                        🔒 SECURE RAZORPAY GATEWAY
                    </div>
                    <h1 className={styles.title}>
                        {redirectState === 'verified'
                            ? 'Payment Verified Successfully'
                            : showActiveOrVerified
                                ? 'Access Already Active'
                                : 'Complete Your Enrollment'}
                    </h1>
                    <p className={styles.subtitle}>
                        {showActiveOrVerified
                            ? 'Preparing your Poll Practice...'
                            : 'Activate immediate 732-day full access to official NTA-pattern mock tests, topic-wise assessments, and chapter poll practice.'}
                    </p>
                </div>

                {redirectState === 'verified' && (
                    <div className={styles.alreadyPaidBanner}>
                        <h2>✅ Payment Verified Successfully</h2>
                        <p>
                            Your subscription has been activated for <strong>{product.name}</strong>. Preparing your Poll Practice...
                        </p>
                        <Link href="/poll" className={styles.dashBtn}>
                            Enter Poll Practice Now &rarr;
                        </Link>
                    </div>
                )}

                {redirectState !== 'verified' && isPaid && (
                    <div className={styles.alreadyPaidBanner}>
                        <h2>✅ Access Already Active</h2>
                        <p>
                            Your account is authorized for <strong>{product.name}</strong>. No further payment is required.
                            {subscription?.expiryDate ? ` Valid until ${new Date(subscription.expiryDate).toLocaleDateString('en-IN')}.` : ''}
                        </p>
                        <p style={{ fontSize: '0.9rem', color: '#a7f3d0', marginTop: '0.25rem' }}>
                            Amount Payable: <strong>₹0</strong> &bull; Redirecting to Poll Practice...
                        </p>
                        <Link href="/poll" className={styles.dashBtn}>
                            Go to Poll Practice &rarr;
                        </Link>
                    </div>
                )}

                {redirectState === 'pending_activation' && !isPaid && (
                    <div className={styles.alreadyPaidBanner} style={{ borderColor: 'rgba(245, 158, 11, 0.45)' }}>
                        <h2>⏳ Verifying Payment &amp; Activating Access...</h2>
                        <p>
                            Your payment is being confirmed. Do not pay again — we are checking your activation status automatically.
                        </p>
                    </div>
                )}

                {!showActiveOrVerified && isExpired && (
                    <div className={styles.errorBanner}>
                        <span>⚠️</span>
                        <span>Your previous subscription has expired. Complete renewal below to restore Poll Practice access.</span>
                    </div>
                )}

                {errorMsg && (
                    <div className={styles.errorBanner}>
                        <span>⚠️</span>
                        <span>{errorMsg}</span>
                    </div>
                )}

                {!showActiveOrVerified && redirectState !== 'pending_activation' && (
                <>
                <div className={styles.cardGrid}>
                    {/* Panel 1: Student Details (Read-only, auto-filled) */}
                    <div className={styles.panel}>
                        <h2 className={styles.panelTitle}>
                            <span>👤</span> Student Details
                        </h2>
                        <div className={styles.fieldGroup}>
                            <div className={styles.field}>
                                <span className={styles.fieldLabel}>Student Name</span>
                                <div className={styles.fieldValue}>{student.name || 'Student'}</div>
                            </div>

                            <div className={styles.field}>
                                <span className={styles.fieldLabel}>Email Address</span>
                                <div className={styles.fieldValue}>{student.email}</div>
                            </div>

                            <div className={styles.field}>
                                <span className={styles.fieldLabel}>Mobile Number</span>
                                <div className={styles.fieldValue}>{student.mobile || 'Not Provided'}</div>
                            </div>

                            <div className={styles.field}>
                                <span className={styles.fieldLabel}>Student Code</span>
                                <div className={styles.fieldValueMonospace}>{student.studentCode || 'Pending Assignment'}</div>
                            </div>

                            <div className={styles.field}>
                                <span className={styles.fieldLabel}>Target Exam</span>
                                <div>
                                    <span className={styles.examBadge}>{student.examDisplay}</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Panel 2: Order Summary (Strictly server-determined) */}
                    <div className={styles.panel}>
                        <h2 className={styles.panelTitle}>
                            <span>📦</span> Order Summary
                        </h2>

                        <div className={styles.productName}>{product.name}</div>
                        <p className={styles.productDesc}>{product.description}</p>

                        <ul className={styles.featureList}>
                            {product.features?.map((feat, idx) => (
                                <li key={idx} className={styles.featureItem}>
                                    <span className={styles.featureCheck}>✓</span>
                                    <span>{feat}</span>
                                </li>
                            ))}
                        </ul>

                        {/* Have a Referral Coupon Section (Section 8 requirement) */}
                        <div className={styles.couponSection}>
                            <h3 className={styles.couponHeading}>Have a Referral Coupon</h3>

                            {appliedCoupon ? (
                                <div className={styles.couponAppliedCard}>
                                    <div className={styles.couponAppliedInfo}>
                                        <div className={styles.couponAppliedBadge}>
                                            <span>✓</span> Coupon Applied
                                        </div>
                                        <div className={styles.couponAppliedDetail}>
                                            Teacher: <strong>{appliedCoupon.teacherName}</strong>
                                        </div>
                                        <div className={styles.couponAppliedDetail} style={{ fontFamily: 'monospace', color: '#c4b5fd' }}>
                                            Coupon: <strong>{appliedCoupon.couponCode}</strong>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        className={styles.couponRemoveBtn}
                                        onClick={handleRemoveCoupon}
                                    >
                                        Remove
                                    </button>
                                </div>
                            ) : (
                                <div>
                                    <form onSubmit={handleApplyCoupon} className={styles.couponForm}>
                                        <input
                                            type="text"
                                            placeholder="Enter Coupon Code"
                                            value={couponInput}
                                            onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                                            className={styles.couponInput}
                                            maxLength={30}
                                        />
                                        <button
                                            type="submit"
                                            className={styles.couponApplyBtn}
                                            disabled={couponValidating || !couponInput.trim()}
                                        >
                                            {couponValidating ? 'Checking...' : 'Apply'}
                                        </button>
                                    </form>

                                    {couponError && (
                                        <div className={styles.couponErrorMsg}>
                                            <span>⚠️</span>
                                            <span>{couponError}</span>
                                        </div>
                                    )}

                                    {/* Available Coupons */}
                                    {availableCoupons && availableCoupons.length > 0 && (
                                        <div className={styles.availableCouponsSection}>
                                            <div className={styles.availableCouponsHeader}>
                                                <span>🏷️ Available Coupon</span>
                                            </div>
                                            <div className={styles.availableCouponsList}>
                                                {availableCoupons.map((c) => (
                                                    <button
                                                        key={c.couponCode}
                                                        type="button"
                                                        className={styles.couponTagBtn}
                                                        onClick={() => handleSelectAvailableCoupon(c.couponCode)}
                                                        disabled={couponValidating}
                                                        title={`Click to apply ${c.couponCode} and save ₹100`}
                                                    >
                                                        <span className={styles.couponTagCode}>{c.couponCode}</span>
                                                        <span className={styles.couponTagDiscount}>SAVE ₹100</span>
                                                        <span className={styles.couponTagAction}>Apply ➜</span>
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Price Breakdown */}
                        <div className={styles.priceBreakdown}>
                            <div className={styles.priceBreakdownRow}>
                                <span>Test Series Price</span>
                                <span>₹{originalAmount.toLocaleString('en-IN')}</span>
                            </div>

                            {appliedCoupon ? (
                                <div className={styles.discountRow}>
                                    <span>Referral Discount</span>
                                    <span>-₹100</span>
                                </div>
                            ) : (
                                <div className={styles.priceBreakdownRow}>
                                    <span>Discount</span>
                                    <span>₹0</span>
                                </div>
                            )}
                        </div>

                        <div className={styles.priceBox}>
                            <div>
                                <div className={styles.priceLabel}>Amount Payable</div>
                                <div style={{ fontSize: '0.75rem', color: '#10b981', marginTop: '2px' }}>
                                    Inclusive of all taxes
                                </div>
                            </div>
                            <div style={{ textAlign: 'right' }}>
                                <div className={styles.priceValue}>
                                    ₹{finalAmount.toLocaleString('en-IN')}
                                    <span className={styles.pricePeriod}>/ 732 Days</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Action Section */}
                <div className={styles.actionSection}>
                        <button
                            type="button"
                            className={styles.payButton}
                            onClick={handlePayNow}
                            disabled={processing}
                        >
                            {processing ? (
                                <>
                                    <span className={styles.spinner} style={{ width: '20px', height: '20px', margin: 0 }} />
                                    <span>Connecting to Razorpay...</span>
                                </>
                            ) : (
                                <>
                                    <span>🔒</span>
                                    <span>PAY SECURELY WITH RAZORPAY (₹{finalAmount})</span>
                                </>
                            )}
                        </button>

                        <div className={styles.trustBadges}>
                            <div className={styles.trustItem}>
                                <span>⚡</span>
                                <span>Instant Access Activation</span>
                            </div>
                            <div className={styles.trustItem}>
                                <span>🛡️</span>
                                <span>256-Bit SSL Encrypted</span>
                            </div>
                            <div className={styles.trustItem}>
                                <span>💳</span>
                                <span>Powered by Razorpay</span>
                            </div>
                            <div className={styles.trustItem}>
                                <span>🚫</span>
                                <span>No Manual Approval Needed</span>
                            </div>
                        </div>
                    </div>
                </>
                )}
            </main>
        </div>
    );
}
