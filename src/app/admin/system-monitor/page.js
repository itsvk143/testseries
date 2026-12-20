'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
    Activity, Database, HardDrive, Cpu, AlertTriangle, RefreshCw,
    Download, Printer, Layers, Archive, Monitor, ShieldCheck, CheckCircle2
} from 'lucide-react';
import {
    ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip,
    PieChart, Pie, Cell, LineChart, Line, CartesianGrid, Legend
} from 'recharts';

const SECTIONS = [
    { id: 'overview', label: 'Overview', icon: Activity },
    { id: 'database', label: 'Database Storage', icon: Database },
    { id: 'collections', label: 'Collections', icon: Layers },
    { id: 'backups', label: 'Backup Storage', icon: Archive },
    { id: 'ram', label: 'Backend RAM', icon: HardDrive },
    { id: 'frontend', label: 'Frontend Performance', icon: Monitor },
    { id: 'cpu', label: 'CPU & API Performance', icon: Cpu },
    { id: 'alerts', label: 'Alerts', icon: AlertTriangle },
    { id: 'reports', label: 'Reports', icon: Download },
];

const PIE_COLORS = ['#6366f1', '#f59e0b', '#10b981', '#ec4899'];

function severityColor(sev) {
    if (sev === 'EMERGENCY') return { bg: '#7f1d1d', text: '#fecaca', border: '#ef4444' };
    if (sev === 'CRITICAL') return { bg: '#78350f', text: '#fde68a', border: '#f59e0b' };
    if (sev === 'WARNING') return { bg: '#713f12', text: '#fef08a', border: '#eab308' };
    return { bg: '#064e3b', text: '#a7f3d0', border: '#10b981' };
}

export default function AdminSystemMonitorPage() {
    const [activeSection, setActiveSection] = useState('overview');
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [searchCol, setSearchCol] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('ALL');
    const [backupTypeFilter, setBackupTypeFilter] = useState('ALL');
    const [limitRows, setLimitRows] = useState(25);
    const [expandedCol, setExpandedCol] = useState(null);
    const [ackedAlerts, setAckedAlerts] = useState({});
    const [browserTelemetry, setBrowserTelemetry] = useState(null);

    const fetchMetrics = useCallback(async (force = false) => {
        try {
            const res = await fetch(`/api/admin/system-monitor${force ? '?refresh=1' : ''}`, { cache: 'no-store' });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err.error || `HTTP ${res.status}`);
            }
            const json = await res.json();
            setData(json);
            setError('');
        } catch (err) {
            setError(err.message || 'Failed to load monitoring data');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchMetrics(false);
        const timer = setInterval(() => fetchMetrics(false), 15000);
        return () => clearInterval(timer);
    }, [fetchMetrics]);

    // Privacy-conscious client-side browser performance telemetry (no PII or question data)
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const nav = performance.getEntriesByType?.('navigation')?.[0];
        const mem = performance.memory;
        const ua = navigator.userAgent || '';
        const browser = /edg/i.test(ua) ? 'Edge' : /chrome/i.test(ua) ? 'Chrome' : /safari/i.test(ua) ? 'Safari' : /firefox/i.test(ua) ? 'Firefox' : 'Other';
        const device = /mobi|android|iphone|ipad/i.test(ua) ? 'Mobile/Tablet' : 'Desktop';
        setBrowserTelemetry({
            jsHeapUsedMB: mem?.usedJSHeapSize ? Number((mem.usedJSHeapSize / (1024 * 1024)).toFixed(2)) : 'N/A',
            jsHeapLimitMB: mem?.jsHeapSizeLimit ? Number((mem.jsHeapSizeLimit / (1024 * 1024)).toFixed(2)) : 'N/A',
            deviceMemoryGB: navigator.deviceMemory ? `${navigator.deviceMemory} GB` : 'N/A',
            pageLoadMs: nav?.loadEventEnd ? Math.round(nav.loadEventEnd - nav.startTime) : 'N/A',
            domInteractiveMs: nav?.domInteractive ? Math.round(nav.domInteractive - nav.startTime) : 'N/A',
            browser,
            deviceCategory: device,
        });
    }, [data?.generatedAt]);

    const db = data?.database;
    const proc = data?.backendProcess;
    const alerts = data?.alerts || [];

    const filteredCollections = useMemo(() => {
        const list = db?.collections || [];
        return list
            .filter((c) => categoryFilter === 'ALL' || c.category === categoryFilter)
            .filter((c) => !searchCol.trim() || c.name.toLowerCase().includes(searchCol.trim().toLowerCase()));
    }, [db?.collections, categoryFilter, searchCol]);

    const displayedCollections = limitRows === 'ALL' ? filteredCollections : filteredCollections.slice(0, Number(limitRows));

    const backupCollections = useMemo(() => {
        const list = (db?.collections || []).filter((c) => c.category === 'Backup');
        return list.filter((c) => backupTypeFilter === 'ALL' || c.backupType === backupTypeFilter);
    }, [db?.collections, backupTypeFilter]);

    const categoryChartData = useMemo(() => {
        if (!db?.categoryTotals) return [];
        return Object.entries(db.categoryTotals).map(([name, value]) => ({ name, value }));
    }, [db?.categoryTotals]);

    const top10Collections = useMemo(() => (db?.collections || []).slice(0, 10), [db?.collections]);

    const exportCsv = () => {
        const rows = [
            ['Collection', 'Category', 'BackupType', 'Documents', 'DataSizeMB', 'StorageSizeMB', 'IndexSizeMB', 'TotalFootprintMB', 'PercentOfDB', 'CreatedDate'],
            ...filteredCollections.map((c) => [
                c.name, c.category, c.backupType || '', c.documents,
                c.dataSizeMB, c.storageSizeMB, c.indexSizeMB, c.totalFootprintMB, c.percentOfDb, c.createdDate || ''
            ])
        ];
        const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `polltest-storage-report-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const cardStyle = {
        background: '#111827',
        border: '1px solid #1f2937',
        borderRadius: '12px',
        padding: '16px',
    };

    return (
        <div style={{ minHeight: '100vh', background: '#0b1020', color: '#e2e8f0', display: 'flex', flexWrap: 'wrap' }}>
            {/* Sidebar */}
            <aside style={{ width: '240px', flex: '0 0 240px', background: '#0f172a', borderRight: '1px solid #1e293b', padding: '20px 14px' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 800, letterSpacing: '0.08em', color: '#818cf8', marginBottom: '12px', paddingLeft: '10px' }}>
                    SYSTEM MONITOR
                </div>
                <nav style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {SECTIONS.map((sec) => {
                        const Icon = sec.icon;
                        const active = activeSection === sec.id;
                        return (
                            <button
                                key={sec.id}
                                onClick={() => setActiveSection(sec.id)}
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '10px',
                                    padding: '9px 12px',
                                    borderRadius: '8px',
                                    border: 'none',
                                    background: active ? 'rgba(99, 102, 241, 0.2)' : 'transparent',
                                    color: active ? '#c7d2fe' : '#94a3b8',
                                    fontWeight: active ? 700 : 500,
                                    fontSize: '0.88rem',
                                    cursor: 'pointer',
                                    textAlign: 'left',
                                }}
                            >
                                <Icon size={16} />
                                <span>{sec.label}</span>
                            </button>
                        );
                    })}
                </nav>
                <div style={{ marginTop: '24px', paddingTop: '16px', borderTop: '1px solid #1e293b' }}>
                    <Link href="/admin" style={{ display: 'block', color: '#93c5fd', fontSize: '0.85rem', textDecoration: 'none', padding: '6px 10px' }}>
                        ← Back to Admin Panel
                    </Link>
                    <Link href="/admin/security" style={{ display: 'block', color: '#a5b4fc', fontSize: '0.85rem', textDecoration: 'none', padding: '6px 10px' }}>
                        🛡️ Security Dashboard
                    </Link>
                </div>
            </aside>

            {/* Main Content */}
            <main style={{ flex: '1 1 600px', padding: '24px', maxWidth: '1400px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
                    <div>
                        <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 800 }}>PollTest.in — System Resource Monitor</h1>
                        <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#94a3b8' }}>
                            Read-only infrastructure telemetry · Last updated: {data?.generatedAt ? new Date(data.generatedAt).toLocaleString() : 'Loading...'}
                        </p>
                    </div>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <button onClick={() => fetchMetrics(true)} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: '#1e293b', color: '#e2e8f0', border: '1px solid #334155', padding: '8px 12px', borderRadius: '8px', cursor: 'pointer' }}>
                            <RefreshCw size={14} /> Refresh Now
                        </button>
                        <button onClick={exportCsv} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: '#312e81', color: '#fff', border: 'none', padding: '8px 12px', borderRadius: '8px', cursor: 'pointer' }}>
                            <Download size={14} /> Export CSV
                        </button>
                        <button onClick={() => window.print()} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: '#0f172a', color: '#cbd5e1', border: '1px solid #334155', padding: '8px 12px', borderRadius: '8px', cursor: 'pointer' }}>
                            <Printer size={14} /> Print / PDF
                        </button>
                    </div>
                </div>

                {error && (
                    <div style={{ background: '#7f1d1d', border: '1px solid #ef4444', color: '#fecaca', padding: '12px 16px', borderRadius: '10px', marginBottom: '16px' }}>
                        Error loading telemetry: {error}
                    </div>
                )}

                {loading && !data ? (
                    <p style={{ color: '#94a3b8' }}>Collecting live MongoDB and Node.js telemetry...</p>
                ) : (
                    <>
                        {/* Top KPI Cards (Overview & always visible summary) */}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px', marginBottom: '20px' }}>
                            <div style={cardStyle}>
                                <div style={{ color: '#94a3b8', fontSize: '0.78rem' }}>MongoDB Storage (Data + Index)</div>
                                <div style={{ fontSize: '1.55rem', fontWeight: 800, marginTop: '4px', color: db?.percentConsumed >= 85 ? '#f87171' : '#34d399' }}>
                                    {db?.atlasConsumedMB ?? '--'} MB
                                </div>
                                <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '4px' }}>
                                    of {db?.atlasLimitMB ?? 512} MB ({db?.percentConsumed ?? 0}%) · {db?.severity}
                                </div>
                            </div>

                            <div style={cardStyle}>
                                <div style={{ color: '#94a3b8', fontSize: '0.78rem' }}>Collections / Backup Collections</div>
                                <div style={{ fontSize: '1.55rem', fontWeight: 800, marginTop: '4px' }}>
                                    {db?.collectionCount ?? '--'} <span style={{ fontSize: '0.95rem', color: '#fbbf24' }}>({db?.backupSummary?.count ?? 0} backups)</span>
                                </div>
                                <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '4px' }}>
                                    {db?.totalDocuments?.toLocaleString() ?? '--'} total documents
                                </div>
                            </div>

                            <div style={cardStyle}>
                                <div style={{ color: '#94a3b8', fontSize: '0.78rem' }}>Database Indexes</div>
                                <div style={{ fontSize: '1.55rem', fontWeight: 800, marginTop: '4px', color: '#818cf8' }}>
                                    {db?.totalIndexSizeMB ?? '--'} MB
                                </div>
                                <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '4px' }}>
                                    Logical data: {db?.totalLogicalDataMB ?? '--'} MB · Physical: {db?.totalPhysicalStorageMB ?? '--'} MB
                                </div>
                            </div>

                            <div style={cardStyle}>
                                <div style={{ color: '#94a3b8', fontSize: '0.78rem' }}>Backend Node.js RAM (RSS / Heap)</div>
                                <div style={{ fontSize: '1.55rem', fontWeight: 800, marginTop: '4px', color: '#38bdf8' }}>
                                    {proc?.rssMB ?? '--'} MB
                                </div>
                                <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '4px' }}>
                                    Heap: {proc?.heapUsedMB ?? '--'} / {proc?.heapTotalMB ?? '--'} MB ({proc?.heapUsagePercent ?? 0}%)
                                </div>
                            </div>
                        </div>

                        {/* Alerts Banner / Section */}
                        {(activeSection === 'overview' || activeSection === 'alerts') && alerts.length > 0 && (
                            <div style={{ ...cardStyle, marginBottom: '20px', borderColor: '#ef4444' }}>
                                <h2 style={{ margin: '0 0 12px', fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    <AlertTriangle size={18} color="#f87171" /> Active Threshold Alerts ({alerts.length})
                                </h2>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                    {alerts.map((al) => {
                                        const c = severityColor(al.severity);
                                        const isAck = Boolean(ackedAlerts[al.id]);
                                        return (
                                            <div key={al.id} style={{ background: '#0f172a', border: `1px solid ${c.border}`, borderRadius: '10px', padding: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', opacity: isAck ? 0.6 : 1 }}>
                                                <div>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                        <span style={{ background: c.bg, color: c.text, fontSize: '0.72rem', fontWeight: 800, padding: '2px 8px', borderRadius: '999px' }}>{al.severity}</span>
                                                        <strong>{al.metric}</strong>
                                                        <span style={{ color: '#94a3b8', fontSize: '0.82rem' }}>{al.currentValue} (Threshold: {al.threshold})</span>
                                                    </div>
                                                    <div style={{ fontSize: '0.83rem', color: '#cbd5e1', marginTop: '4px' }}>{al.recommendedAction}</div>
                                                </div>
                                                <button
                                                    onClick={() => setAckedAlerts((prev) => ({ ...prev, [al.id]: !prev[al.id] }))}
                                                    style={{ background: '#1e293b', color: '#e2e8f0', border: '1px solid #334155', padding: '6px 10px', borderRadius: '8px', fontSize: '0.78rem', cursor: 'pointer' }}
                                                >
                                                    {isAck ? 'Acknowledged ✓' : 'Acknowledge'}
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {/* Charts (Overview / Database) */}
                        {(activeSection === 'overview' || activeSection === 'database') && (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '16px', marginBottom: '20px' }}>
                                <div style={cardStyle}>
                                    <h3 style={{ margin: '0 0 12px', fontSize: '0.95rem' }}>Top 10 Largest Collections (MB Footprint)</h3>
                                    <div style={{ width: '100%', height: 260 }}>
                                        <ResponsiveContainer>
                                            <BarChart data={top10Collections} layout="vertical" margin={{ left: 20, right: 20 }}>
                                                <XAxis type="number" stroke="#94a3b8" fontSize={11} />
                                                <YAxis type="category" dataKey="name" width={140} stroke="#94a3b8" fontSize={10} />
                                                <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155' }} />
                                                <Bar dataKey="totalFootprintMB" fill="#6366f1" radius={[0, 4, 4, 0]} />
                                            </BarChart>
                                        </ResponsiveContainer>
                                    </div>
                                </div>

                                <div style={cardStyle}>
                                    <h3 style={{ margin: '0 0 12px', fontSize: '0.95rem' }}>Storage Distribution by Category (MB)</h3>
                                    <div style={{ width: '100%', height: 260 }}>
                                        <ResponsiveContainer>
                                            <PieChart>
                                                <Pie data={categoryChartData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={85} label>
                                                    {categoryChartData.map((_, idx) => (
                                                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                                                    ))}
                                                </Pie>
                                                <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155' }} />
                                                <Legend />
                                            </PieChart>
                                        </ResponsiveContainer>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Storage Growth Forecast */}
                        {(activeSection === 'overview' || activeSection === 'database' || activeSection === 'reports') && data?.forecast && (
                            <div style={{ ...cardStyle, marginBottom: '20px' }}>
                                <h3 style={{ margin: '0 0 10px', fontSize: '0.95rem' }}>Storage Growth Forecast (Estimated)</h3>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', fontSize: '0.85rem' }}>
                                    <div>Basis: <strong>{data.forecast.estimationBasis}</strong></div>
                                    <div>80% Threshold: <strong>{data.forecast.reached80Percent}</strong></div>
                                    <div>90% Threshold: <strong>{data.forecast.reached90Percent}</strong></div>
                                    <div>100% Limit: <strong>{data.forecast.reached100Percent}</strong></div>
                                </div>
                            </div>
                        )}

                        {/* Collections Table */}
                        {(activeSection === 'overview' || activeSection === 'collections') && (
                            <div style={{ ...cardStyle, marginBottom: '20px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
                                    <h3 style={{ margin: 0, fontSize: '1rem' }}>Collection-Wise Storage Breakdown ({filteredCollections.length})</h3>
                                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                        <input
                                            type="text"
                                            placeholder="Search collection..."
                                            value={searchCol}
                                            onChange={(e) => setSearchCol(e.target.value)}
                                            style={{ background: '#0f172a', color: '#fff', border: '1px solid #334155', borderRadius: '8px', padding: '6px 10px', fontSize: '0.85rem' }}
                                        />
                                        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} style={{ background: '#0f172a', color: '#fff', border: '1px solid #334155', borderRadius: '8px', padding: '6px 10px' }}>
                                            <option value="ALL">All Categories</option>
                                            <option value="Active">Active</option>
                                            <option value="Backup">Backup</option>
                                            <option value="Audit">Audit</option>
                                            <option value="Temporary">Temporary</option>
                                        </select>
                                        <select value={limitRows} onChange={(e) => setLimitRows(e.target.value)} style={{ background: '#0f172a', color: '#fff', border: '1px solid #334155', borderRadius: '8px', padding: '6px 10px' }}>
                                            <option value="10">Top 10</option>
                                            <option value="25">Top 25</option>
                                            <option value="50">Top 50</option>
                                            <option value="ALL">All</option>
                                        </select>
                                    </div>
                                </div>
                                <div style={{ overflowX: 'auto' }}>
                                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem' }}>
                                        <thead>
                                            <tr style={{ borderBottom: '1px solid #1f2937', color: '#94a3b8', textAlign: 'left' }}>
                                                <th style={{ padding: '8px' }}>Collection</th>
                                                <th style={{ padding: '8px' }}>Category</th>
                                                <th style={{ padding: '8px' }}>Docs</th>
                                                <th style={{ padding: '8px' }}>Data (MB)</th>
                                                <th style={{ padding: '8px' }}>Storage (MB)</th>
                                                <th style={{ padding: '8px' }}>Index (MB)</th>
                                                <th style={{ padding: '8px' }}>Footprint (MB)</th>
                                                <th style={{ padding: '8px' }}>Share %</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {displayedCollections.map((c) => (
                                                <tr
                                                    key={c.name}
                                                    onClick={() => setExpandedCol(expandedCol === c.name ? null : c.name)}
                                                    style={{ borderBottom: '1px solid #1e293b', cursor: 'pointer' }}
                                                >
                                                    <td style={{ padding: '8px', fontWeight: 600 }}>{c.name}</td>
                                                    <td style={{ padding: '8px' }}>{c.category}</td>
                                                    <td style={{ padding: '8px' }}>{c.documents.toLocaleString()}</td>
                                                    <td style={{ padding: '8px' }}>{c.dataSizeMB}</td>
                                                    <td style={{ padding: '8px' }}>{c.storageSizeMB}</td>
                                                    <td style={{ padding: '8px' }}>{c.indexSizeMB}</td>
                                                    <td style={{ padding: '8px', fontWeight: 700 }}>{c.totalFootprintMB}</td>
                                                    <td style={{ padding: '8px' }}>{c.percentOfDb}%</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}

                        {/* Backup Storage Read-Only Analysis */}
                        {(activeSection === 'overview' || activeSection === 'backups') && (
                            <div style={{ ...cardStyle, marginBottom: '20px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
                                    <div>
                                        <h3 style={{ margin: 0, fontSize: '1rem' }}>Backup Storage Analysis (Read-Only · {backupCollections.length} shown)</h3>
                                        <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>
                                            Active: {db?.activeSummary?.collectionsCount ?? '--'} collections ({db?.activeSummary?.totalFootprintMB ?? 0} MB) · Backups: {db?.backupSummary?.count ?? 0} collections ({db?.backupSummary?.totalFootprintMB ?? 0} MB) · Projected after archival: {db?.backupSummary?.projectedStorageAfterArchivalMB ?? 0} MB ({db?.backupSummary?.projectedFreeCapacityAfterArchivalMB ?? 0} MB free) · Archive Status: {db?.backupSummary?.archiveVerificationStatus || 'PENDING'} ({db?.backupSummary?.archivedFilesCount ?? 0} archived files)
                                        </p>
                                    </div>
                                    <select value={backupTypeFilter} onChange={(e) => setBackupTypeFilter(e.target.value)} style={{ background: '#0f172a', color: '#fff', border: '1px solid #334155', borderRadius: '8px', padding: '6px 10px' }}>
                                        <option value="ALL">All Backup Types</option>
                                        <option value="Difficulty Audit">Difficulty Audit</option>
                                        <option value="Question Repair">Question Repair</option>
                                        <option value="Duplicate Removal">Duplicate Removal</option>
                                        <option value="TestPaper Snapshot">TestPaper Snapshot</option>
                                        <option value="Migration Snapshot">Migration Snapshot</option>
                                        <option value="Other Backup">Other Backup</option>
                                    </select>
                                </div>
                                <div style={{ overflowX: 'auto', maxHeight: '340px' }}>
                                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                                        <thead>
                                            <tr style={{ borderBottom: '1px solid #1f2937', color: '#94a3b8', textAlign: 'left' }}>
                                                <th style={{ padding: '7px' }}>Backup Collection</th>
                                                <th style={{ padding: '7px' }}>Type</th>
                                                <th style={{ padding: '7px' }}>Date / Age</th>
                                                <th style={{ padding: '7px' }}>Docs</th>
                                                <th style={{ padding: '7px' }}>Footprint (MB)</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {backupCollections.slice(0, 50).map((b) => (
                                                <tr key={b.name} style={{ borderBottom: '1px solid #1e293b' }}>
                                                    <td style={{ padding: '7px', fontWeight: 600 }}>{b.name}</td>
                                                    <td style={{ padding: '7px' }}>{b.backupType}</td>
                                                    <td style={{ padding: '7px', color: '#94a3b8' }}>{b.createdDate || 'Unknown'} {b.ageDays !== null ? `(${b.ageDays}d)` : ''}</td>
                                                    <td style={{ padding: '7px' }}>{b.documents.toLocaleString()}</td>
                                                    <td style={{ padding: '7px', fontWeight: 700 }}>{b.totalFootprintMB}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}

                        {/* Backend RAM & CPU Trends */}
                        {(activeSection === 'overview' || activeSection === 'ram' || activeSection === 'cpu') && (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px', marginBottom: '20px' }}>
                                <div style={cardStyle}>
                                    <h3 style={{ margin: '0 0 12px', fontSize: '0.95rem' }}>Backend Node.js Memory & CPU ({proc?.environment})</h3>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '0.85rem' }}>
                                        <div>RSS Memory: <strong>{proc?.rssMB} MB</strong></div>
                                        <div>Heap Used: <strong>{proc?.heapUsedMB} MB</strong></div>
                                        <div>Heap Total: <strong>{proc?.heapTotalMB} MB</strong></div>
                                        <div>External: <strong>{proc?.externalMB} MB</strong></div>
                                        <div>ArrayBuffers: <strong>{proc?.arrayBuffersMB} MB</strong></div>
                                        <div>CPU Utilization: <strong>{proc?.cpuPercent}%</strong></div>
                                        <div>Event Loop Lag: <strong>{proc?.eventLoopLagMs !== null ? `${proc.eventLoopLagMs} ms` : 'N/A'}</strong></div>
                                        <div>Uptime: <strong>{proc?.uptimeSeconds}s</strong></div>
                                    </div>
                                </div>

                                <div style={cardStyle}>
                                    <h3 style={{ margin: '0 0 12px', fontSize: '0.95rem' }}>Heap & RSS Memory Trend (MB)</h3>
                                    <div style={{ width: '100%', height: 180 }}>
                                        <ResponsiveContainer>
                                            <LineChart data={data?.history || []}>
                                                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                                                <XAxis dataKey="timestamp" hide />
                                                <YAxis stroke="#94a3b8" fontSize={11} />
                                                <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155' }} />
                                                <Line type="monotone" dataKey="rssMB" name="RSS MB" stroke="#38bdf8" dot={false} />
                                                <Line type="monotone" dataKey="heapUsedMB" name="Heap Used MB" stroke="#a855f7" dot={false} />
                                            </LineChart>
                                        </ResponsiveContainer>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Frontend Browser Memory & Performance */}
                        {(activeSection === 'overview' || activeSection === 'frontend') && browserTelemetry && (
                            <div style={cardStyle}>
                                <h3 style={{ margin: '0 0 12px', fontSize: '0.95rem' }}>Frontend Browser Performance Telemetry (Anonymized)</h3>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', fontSize: '0.85rem' }}>
                                    <div>JS Heap Used: <strong>{browserTelemetry.jsHeapUsedMB} {browserTelemetry.jsHeapUsedMB !== 'N/A' ? 'MB' : ''}</strong></div>
                                    <div>JS Heap Limit: <strong>{browserTelemetry.jsHeapLimitMB} {browserTelemetry.jsHeapLimitMB !== 'N/A' ? 'MB' : ''}</strong></div>
                                    <div>Device Memory: <strong>{browserTelemetry.deviceMemoryGB}</strong></div>
                                    <div>Page Load: <strong>{browserTelemetry.pageLoadMs} {browserTelemetry.pageLoadMs !== 'N/A' ? 'ms' : ''}</strong></div>
                                    <div>DOM Interactive: <strong>{browserTelemetry.domInteractiveMs} {browserTelemetry.domInteractiveMs !== 'N/A' ? 'ms' : ''}</strong></div>
                                    <div>Browser / Device: <strong>{browserTelemetry.browser} / {browserTelemetry.deviceCategory}</strong></div>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </main>
        </div>
    );
}
