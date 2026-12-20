'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { Shield, AlertTriangle, CheckCircle2, RefreshCw, LogOut, Lock, Activity } from 'lucide-react';

export default function AdminSecurityDashboard() {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [category, setCategory] = useState('ALL');
    const [severity, setSeverity] = useState('ALL');
    const [revokeEmail, setRevokeEmail] = useState('');
    const [actionMsg, setActionMsg] = useState('');

    const loadSecurityData = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch(`/api/admin/security?category=${category}&severity=${severity}`, { cache: 'no-store' });
            if (res.ok) {
                const json = await res.json();
                setData(json);
            }
        } catch (err) {
            console.error('Failed to load security data:', err);
        } finally {
            setLoading(false);
        }
    }, [category, severity]);

    useEffect(() => {
        loadSecurityData();
    }, [loadSecurityData]);

    const handleRevokeSessions = async (e) => {
        e.preventDefault();
        if (!revokeEmail.trim()) return;
        setActionMsg('');
        try {
            const res = await fetch('/api/admin/security', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'REVOKE_USER_SESSIONS', targetEmail: revokeEmail.trim() })
            });
            const json = await res.json();
            setActionMsg(json.message || json.error || 'Done');
            setRevokeEmail('');
            loadSecurityData();
        } catch {
            setActionMsg('Failed to revoke sessions');
        }
    };

    return (
        <div style={{ minHeight: '100vh', background: '#0b1020', color: '#e2e8f0', padding: '24px' }}>
            <div style={{ maxWidth: '1280px', margin: '0 auto' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '12px' }}>
                    <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <Shield size={26} color="#818cf8" />
                            <h1 style={{ fontSize: '1.6rem', fontWeight: 800, margin: 0 }}>Security Monitoring & Incident Dashboard</h1>
                        </div>
                        <p style={{ color: '#94a3b8', margin: '6px 0 0', fontSize: '0.9rem' }}>
                            Server-generated immutable security events, fraud anomalies, and live control scorecard
                        </p>
                    </div>
                    <div style={{ display: 'flex', gap: '10px' }}>
                        <button
                            onClick={loadSecurityData}
                            style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#1e293b', color: '#e2e8f0', border: '1px solid #334155', padding: '8px 14px', borderRadius: '8px', cursor: 'pointer' }}
                        >
                            <RefreshCw size={15} /> Refresh
                        </button>
                        <Link
                            href="/admin"
                            style={{ display: 'inline-flex', alignItems: 'center', background: '#312e81', color: '#fff', padding: '8px 14px', borderRadius: '8px', textDecoration: 'none', fontWeight: 600 }}
                        >
                            ← Back to Admin
                        </Link>
                    </div>
                </div>

                {data?.summary && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px', marginBottom: '24px' }}>
                        <div style={{ background: '#111827', border: '1px solid #1f2937', borderRadius: '12px', padding: '16px' }}>
                            <div style={{ color: '#94a3b8', fontSize: '0.8rem' }}>Critical / High Alerts</div>
                            <div style={{ fontSize: '1.7rem', fontWeight: 800, color: (data.summary.criticalAlerts + data.summary.highAlerts) > 0 ? '#f87171' : '#34d399' }}>
                                {data.summary.criticalAlerts} / {data.summary.highAlerts}
                            </div>
                        </div>
                        <div style={{ background: '#111827', border: '1px solid #1f2937', borderRadius: '12px', padding: '16px' }}>
                            <div style={{ color: '#94a3b8', fontSize: '0.8rem' }}>Duplicate Payment IDs</div>
                            <div style={{ fontSize: '1.7rem', fontWeight: 800, color: data.summary.duplicatePaymentIdsCount > 0 ? '#f87171' : '#34d399' }}>
                                {data.summary.duplicatePaymentIdsCount}
                            </div>
                        </div>
                        <div style={{ background: '#111827', border: '1px solid #1f2937', borderRadius: '12px', padding: '16px' }}>
                            <div style={{ color: '#94a3b8', fontSize: '0.8rem' }}>Auth / Payment Alerts</div>
                            <div style={{ fontSize: '1.7rem', fontWeight: 800 }}>
                                {data.summary.authAlerts} / {data.summary.paymentAlerts}
                            </div>
                        </div>
                        <div style={{ background: '#111827', border: '1px solid #1f2937', borderRadius: '12px', padding: '16px' }}>
                            <div style={{ color: '#94a3b8', fontSize: '0.8rem' }}>Audit Integrity (Verified / Failed)</div>
                            <div style={{ fontSize: '1.7rem', fontWeight: 800, color: data.summary.integrityFailedCount > 0 ? '#f87171' : '#34d399' }}>
                                {data.summary.integrityVerifiedCount} / {data.summary.integrityFailedCount}
                            </div>
                        </div>
                    </div>
                )}

                {data?.scorecard && (
                    <div style={{ background: '#111827', border: '1px solid #1f2937', borderRadius: '12px', padding: '18px', marginBottom: '24px' }}>
                        <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <Lock size={18} color="#818cf8" /> PollTest Security Scorecard
                        </h2>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                            {data.scorecard.map(item => (
                                <div key={item.area} style={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: '10px', padding: '12px' }}>
                                    <div style={{ fontSize: '0.85rem', color: '#cbd5e1', fontWeight: 600 }}>{item.area}</div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px' }}>
                                        <span style={{ fontSize: '1.25rem', fontWeight: 800, color: item.score >= 90 ? '#34d399' : '#fbbf24' }}>{item.score}%</span>
                                        <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '999px', background: '#1e293b', color: '#94a3b8' }}>{item.status}</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                <div style={{ background: '#111827', border: '1px solid #1f2937', borderRadius: '12px', padding: '18px', marginBottom: '24px' }}>
                    <h2 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <LogOut size={17} color="#f87171" /> Incident Response: Revoke All Sessions for User
                    </h2>
                    <form onSubmit={handleRevokeSessions} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                        <input
                            type="email"
                            placeholder="student@example.com"
                            value={revokeEmail}
                            onChange={(e) => setRevokeEmail(e.target.value)}
                            required
                            style={{ flex: '1 1 260px', background: '#0f172a', color: '#fff', border: '1px solid #334155', borderRadius: '8px', padding: '9px 12px' }}
                        />
                        <button type="submit" style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '8px', padding: '9px 16px', fontWeight: 600, cursor: 'pointer' }}>
                            Revoke All Sessions
                        </button>
                    </form>
                    {actionMsg && <p style={{ marginTop: '10px', color: '#93c5fd', fontSize: '0.9rem' }}>{actionMsg}</p>}
                </div>

                <div style={{ background: '#111827', border: '1px solid #1f2937', borderRadius: '12px', padding: '18px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
                        <h2 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <Activity size={17} color="#34d399" /> Immutable Security Event Timeline
                        </h2>
                        <div style={{ display: 'flex', gap: '8px' }}>
                            <select value={category} onChange={(e) => setCategory(e.target.value)} style={{ background: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '8px', padding: '6px 10px' }}>
                                <option value="ALL">All Categories</option>
                                <option value="AUTH">Auth & Sessions</option>
                                <option value="PAYMENT">Payments & Subscriptions</option>
                                <option value="EXAM">Examination</option>
                                <option value="ADMIN">Admin Actions</option>
                            </select>
                            <select value={severity} onChange={(e) => setSeverity(e.target.value)} style={{ background: '#0f172a', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '8px', padding: '6px 10px' }}>
                                <option value="ALL">All Severities</option>
                                <option value="CRITICAL">CRITICAL</option>
                                <option value="HIGH">HIGH</option>
                                <option value="MEDIUM">MEDIUM</option>
                                <option value="INFO">INFO</option>
                            </select>
                        </div>
                    </div>

                    {loading ? (
                        <p style={{ color: '#94a3b8' }}>Loading security events...</p>
                    ) : !data?.events?.length ? (
                        <p style={{ color: '#94a3b8' }}>No security events recorded for this filter yet.</p>
                    ) : (
                        <div style={{ overflowX: 'auto' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                                <thead>
                                    <tr style={{ borderBottom: '1px solid #1f2937', color: '#94a3b8', textAlign: 'left' }}>
                                        <th style={{ padding: '8px' }}>Timestamp</th>
                                        <th style={{ padding: '8px' }}>Event</th>
                                        <th style={{ padding: '8px' }}>Severity</th>
                                        <th style={{ padding: '8px' }}>User / Actor</th>
                                        <th style={{ padding: '8px' }}>Source</th>
                                        <th style={{ padding: '8px' }}>Result</th>
                                        <th style={{ padding: '8px' }}>Integrity</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {data.events.map(ev => (
                                        <tr key={ev._id} style={{ borderBottom: '1px solid #1e293b' }}>
                                            <td style={{ padding: '8px', whiteSpace: 'nowrap', color: '#94a3b8' }}>{new Date(ev.timestamp).toLocaleString()}</td>
                                            <td style={{ padding: '8px', fontWeight: 600 }}>{ev.eventType}</td>
                                            <td style={{ padding: '8px' }}>
                                                <span style={{
                                                    padding: '2px 8px',
                                                    borderRadius: '999px',
                                                    fontSize: '0.72rem',
                                                    background: ev.severity === 'CRITICAL' ? '#7f1d1d' : ev.severity === 'HIGH' ? '#78350f' : '#1e293b',
                                                    color: ev.severity === 'CRITICAL' ? '#fecaca' : ev.severity === 'HIGH' ? '#fde68a' : '#cbd5e1'
                                                }}>{ev.severity}</span>
                                            </td>
                                            <td style={{ padding: '8px' }}>{ev.userEmail || ev.actorType}</td>
                                            <td style={{ padding: '8px', color: '#94a3b8' }}>{ev.source}</td>
                                            <td style={{ padding: '8px' }}>{ev.result}</td>
                                            <td style={{ padding: '8px' }}>
                                                {ev.integrityValid
                                                    ? <CheckCircle2 size={15} color="#34d399" title="SHA-256 integrity verified" />
                                                    : <AlertTriangle size={15} color="#f87171" title="Integrity mismatch" />}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
