'use client';
import { useEffect, useState, useCallback } from 'react';

export default function AdminFreeAccess() {
    const [data, setData] = useState({ summary: {}, students: [], auditLogs: [] });
    const [statusFilter, setStatusFilter] = useState('ALL');
    const [search, setSearch] = useState('');
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState(null);

    const loadData = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (statusFilter !== 'ALL') params.set('status', statusFilter);
            if (search.trim()) params.set('q', search.trim());
            const res = await fetch(`/api/admin/free-access?${params.toString()}`);
            const json = await res.json();
            if (!json.error) setData(json);
        } catch (err) {
            console.error('Error loading free access data:', err);
        } finally {
            setLoading(false);
        }
    }, [statusFilter, search]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const handleAction = async (studentId, action, hours = 6) => {
        const reason = window.prompt(`Enter reason for ${action} (optional):`, `Admin ${action.toLowerCase()} free access`);
        if (reason === null) return;
        setBusyId(studentId);
        try {
            const res = await fetch('/api/admin/free-access', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ studentId, action, hours, reason })
            });
            if (res.ok) {
                await loadData();
            } else {
                const err = await res.json();
                alert(err.error || 'Action failed');
            }
        } finally {
            setBusyId(null);
        }
    };

    const s = data.summary || {};

    return (
        <div style={{ padding: '24px', background: 'rgba(15, 23, 42, 0.85)', borderRadius: '16px', border: '1px solid rgba(148, 163, 184, 0.2)' }}>
            <h2 style={{ fontSize: '1.35rem', fontWeight: '800', color: '#f8fafc', marginBottom: '16px' }}>
                ⏱️ 6-Hour Free Access Management
            </h2>

            {/* Summary KPIs */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px', marginBottom: '20px' }}>
                {[
                    { label: 'Active Windows', value: s.activeCount ?? 0, color: '#34d399' },
                    { label: 'Expired', value: s.expiredCount ?? 0, color: '#fbbf24' },
                    { label: 'Disabled / Revoked', value: s.disabledCount ?? 0, color: '#f87171' },
                    { label: 'Converted to Paid', value: s.convertedPaidCount ?? 0, color: '#60a5fa' },
                ].map(kpi => (
                    <div key={kpi.label} style={{ padding: '14px', borderRadius: '12px', background: 'rgba(30, 41, 59, 0.8)', border: '1px solid rgba(255,255,255,0.08)' }}>
                        <div style={{ fontSize: '0.78rem', color: '#94a3b8', fontWeight: '600' }}>{kpi.label}</div>
                        <div style={{ fontSize: '1.6rem', fontWeight: '900', color: kpi.color, marginTop: '4px' }}>{kpi.value}</div>
                    </div>
                ))}
            </div>

            {/* Filters */}
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '16px', alignItems: 'center' }}>
                {['ALL', 'ACTIVE', 'EXPIRED', 'DISABLED'].map(st => (
                    <button
                        key={st}
                        onClick={() => setStatusFilter(st)}
                        style={{
                            padding: '6px 14px',
                            borderRadius: '8px',
                            border: '1px solid rgba(255,255,255,0.12)',
                            background: statusFilter === st ? '#7c3aed' : 'rgba(30, 41, 59, 0.8)',
                            color: '#fff',
                            fontWeight: '700',
                            fontSize: '0.8rem',
                            cursor: 'pointer'
                        }}
                    >
                        {st}
                    </button>
                ))}
                <input
                    type="text"
                    placeholder="Search name, email, or student code..."
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    style={{
                        flex: '1 1 220px',
                        padding: '7px 12px',
                        borderRadius: '8px',
                        border: '1px solid rgba(148, 163, 184, 0.25)',
                        background: 'rgba(15, 23, 42, 0.9)',
                        color: '#f8fafc',
                        fontSize: '0.85rem'
                    }}
                />
            </div>

            {/* Student Table */}
            {loading ? (
                <p style={{ color: '#94a3b8' }}>Loading free access records...</p>
            ) : data.students.length === 0 ? (
                <p style={{ color: '#94a3b8', padding: '16px 0' }}>No students found with free access records.</p>
            ) : (
                <div style={{ overflowX: 'auto', marginBottom: '28px' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', color: '#e2e8f0' }}>
                        <thead>
                            <tr style={{ borderBottom: '1px solid rgba(148,163,184,0.2)', textAlign: 'left', color: '#94a3b8' }}>
                                <th style={{ padding: '10px' }}>Student</th>
                                <th style={{ padding: '10px' }}>Activated (UTC)</th>
                                <th style={{ padding: '10px' }}>Expires (UTC)</th>
                                <th style={{ padding: '10px' }}>Free Status</th>
                                <th style={{ padding: '10px' }}>Paid Status</th>
                                <th style={{ padding: '10px' }}>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {data.students.map(st => {
                                const eff = st.freeAccess?.effectiveStatus;
                                const badgeColor = eff === 'ACTIVE' ? '#10b981' : eff === 'DISABLED' ? '#ef4444' : '#f59e0b';
                                return (
                                    <tr key={st._id} style={{ borderBottom: '1px solid rgba(148,163,184,0.1)' }}>
                                        <td style={{ padding: '10px' }}>
                                            <div style={{ fontWeight: '700' }}>{st.name} <span style={{ color: '#94a3b8', fontSize: '0.75rem' }}>{st.studentCode}</span></div>
                                            <div style={{ fontSize: '0.76rem', color: '#94a3b8' }}>{st.email}</div>
                                        </td>
                                        <td style={{ padding: '10px' }}>
                                            {st.freeAccess?.startTime ? new Date(st.freeAccess.startTime).toISOString().replace('T', ' ').slice(0, 19) : '—'}
                                        </td>
                                        <td style={{ padding: '10px' }}>
                                            {st.freeAccess?.expiryTime ? new Date(st.freeAccess.expiryTime).toISOString().replace('T', ' ').slice(0, 19) : '—'}
                                        </td>
                                        <td style={{ padding: '10px' }}>
                                            <span style={{ padding: '2px 8px', borderRadius: '6px', background: `${badgeColor}22`, color: badgeColor, fontWeight: '800', fontSize: '0.75rem' }}>
                                                {eff}
                                            </span>
                                        </td>
                                        <td style={{ padding: '10px' }}>
                                            {st.isPaid ? <span style={{ color: '#60a5fa', fontWeight: '700' }}>PAID</span> : <span style={{ color: '#94a3b8' }}>{st.paymentStatus}</span>}
                                        </td>
                                        <td style={{ padding: '10px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                            <button
                                                disabled={busyId === st._id}
                                                onClick={() => handleAction(st._id, 'EXTEND', 6)}
                                                style={{ padding: '4px 10px', borderRadius: '6px', border: 'none', background: '#059669', color: '#fff', fontWeight: '700', fontSize: '0.75rem', cursor: 'pointer' }}
                                            >
                                                +6h Extend
                                            </button>
                                            {eff !== 'DISABLED' ? (
                                                <button
                                                    disabled={busyId === st._id}
                                                    onClick={() => handleAction(st._id, 'DISABLE')}
                                                    style={{ padding: '4px 10px', borderRadius: '6px', border: 'none', background: '#dc2626', color: '#fff', fontWeight: '700', fontSize: '0.75rem', cursor: 'pointer' }}
                                                >
                                                    Revoke
                                                </button>
                                            ) : (
                                                <button
                                                    disabled={busyId === st._id}
                                                    onClick={() => handleAction(st._id, 'ENABLE', 6)}
                                                    style={{ padding: '4px 10px', borderRadius: '6px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: '700', fontSize: '0.75rem', cursor: 'pointer' }}
                                                >
                                                    Re-enable 6h
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {/* Audit History */}
            <h3 style={{ fontSize: '1rem', fontWeight: '700', color: '#cbd5e1', marginBottom: '10px' }}>
                Recent Free Access Audit Logs
            </h3>
            {data.auditLogs?.length > 0 ? (
                <div style={{ maxHeight: '220px', overflowY: 'auto', fontSize: '0.78rem', color: '#94a3b8', background: 'rgba(2, 6, 23, 0.5)', padding: '12px', borderRadius: '10px' }}>
                    {data.auditLogs.map(log => (
                        <div key={log._id} style={{ padding: '6px 0', borderBottom: '1px solid rgba(148,163,184,0.1)' }}>
                            <strong style={{ color: '#e2e8f0' }}>{log.action}</strong> • Student: {log.details?.studentEmail || log.studentId} • {log.prevStatus} → {log.newStatus} • Admin: {log.adminId} • {new Date(log.timestamp).toISOString().replace('T', ' ').slice(0, 19)} ({log.details?.reason})
                        </div>
                    ))}
                </div>
            ) : (
                <p style={{ fontSize: '0.8rem', color: '#64748b' }}>No manual free-access audit events recorded yet.</p>
            )}
        </div>
    );
}
