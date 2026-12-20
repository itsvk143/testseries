'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession, signIn, signOut } from 'next-auth/react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Download } from 'lucide-react';
import styles from './Navbar.module.css';
import { normalizeToCanonicalExam } from '@/lib/authorization';
import ThemeToggle from './ThemeToggle';
import { subscribePwaInstall, getPwaInstallSnapshot, triggerPwaInstall } from '@/lib/pwaInstallStore';

const Navbar = () => {
    const pathname = usePathname();
    const { data: session, status } = useSession();
    const [userProfile, setUserProfile] = useState(null);
    const [menuOpen, setMenuOpen] = useState(false);
    const [pendingUsersCount, setPendingUsersCount] = useState(0);
    const installState = useSyncExternalStore(
        subscribePwaInstall,
        getPwaInstallSnapshot,
        getPwaInstallSnapshot
    );
    const showInstallButton =
        !installState.isInstalled &&
        (installState.canInstallNatively ||
            installState.platform === 'ios' ||
            installState.platform === 'desktop-chromium');

    useEffect(() => {
        if (session?.user) {
            fetchUserProfile();
        }
    }, [session]);

    useEffect(() => {
        if (!session?.user?.isAdmin) {
            setPendingUsersCount(0);
            return;
        }
        const fetchPendingBadge = () => {
            fetch('/api/admin/users/badge')
                .then(res => res.json())
                .then(data => {
                    if (typeof data?.count === 'number') setPendingUsersCount(data.count);
                })
                .catch(() => {});
        };
        fetchPendingBadge();
        window.addEventListener('admin-users-updated', fetchPendingBadge);
        return () => window.removeEventListener('admin-users-updated', fetchPendingBadge);
    }, [session?.user?.isAdmin, pathname]);

    // Close menu on route changes or outside click
    useEffect(() => {
        const handleResize = () => {
            if (window.innerWidth > 768) setMenuOpen(false);
        };
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const fetchUserProfile = async () => {
        try {
            const res = await fetch('/api/user/profile');
            const data = await res.json();
            setUserProfile(data);
        } catch (error) {
            console.error('Error fetching profile:', error);
        }
    };

    const closeMenu = () => setMenuOpen(false);

    const userCanonicalExam = normalizeToCanonicalExam(userProfile?.exam || userProfile?.examPreparingFor);

    // If logged in and exam is assigned (and user is not admin), lock navigation strictly to their assigned exam
    const isExamAssigned = !!session && !session?.user?.isAdmin && !!userCanonicalExam;

    const shouldShowNEET = !isExamAssigned || userCanonicalExam === 'NEET';
    const shouldShowJEEMains = !isExamAssigned || userCanonicalExam === 'JEE_MAIN';
    const shouldShowBITSAT = !isExamAssigned || userCanonicalExam === 'BITSAT';

    const neetLabel = isExamAssigned ? 'NEET TEST SERIES' : 'NEET';
    const jeeLabel = isExamAssigned ? 'JEE MAIN TEST SERIES' : 'JEE Mains';
    const bitsatLabel = isExamAssigned ? 'BITSAT TEST SERIES' : 'BITSAT';


    return (
        <nav className={styles.navbar}>
            <div className={styles.container}>
                <Link href="/" className={styles.logo}>
                    PollTest<span className={styles.highlight}>Series</span>
                </Link>

                {/* Mobile Right Actions: Install App + Theme Toggle + Sign Up + Hamburger */}
                <div className={styles.mobileRightActions}>
                    {showInstallButton && (
                        <button
                            type="button"
                            onClick={() => triggerPwaInstall()}
                            className={styles.mobileInstallBtn}
                            aria-label="Install PollTest App"
                            title="Install PollTest App"
                        >
                            <Download size={16} aria-hidden="true" />
                        </button>
                    )}
                    <ThemeToggle variant="compact" />

                    {!session && status !== 'loading' && (
                        <button
                            onClick={() => signIn()}
                            className={styles.mobileSignupBtn}
                            aria-label="Sign Up"
                        >
                            Sign Up
                        </button>
                    )}

                    <button
                        className={styles.hamburger}
                        onClick={() => setMenuOpen(!menuOpen)}
                        aria-label="Toggle menu"
                        aria-expanded={menuOpen}
                    >
                        <span className={`${styles.bar} ${menuOpen ? styles.bar1Open : ''}`} />
                        <span className={`${styles.bar} ${menuOpen ? styles.bar2Open : ''}`} />
                        <span className={`${styles.bar} ${menuOpen ? styles.bar3Open : ''}`} />
                    </button>
                </div>

                {/* Desktop Links */}
                <div className={styles.links}>
                    <Link
                        href="/about"
                        className={`${styles.link} ${pathname === '/about' ? styles.activeLink : ''}`}
                    >
                        About
                    </Link>
                    {session && (
                        <Link href="/poll" className={styles.link} style={{ color: '#c084fc', fontWeight: 'bold' }}>
                            🗳️ POLL
                        </Link>
                    )}
                    {shouldShowNEET && <Link href="/test-series/neet" className={styles.link}>{neetLabel}</Link>}
                    {shouldShowJEEMains && <Link href="/test-series/jee-mains" className={styles.link}>{jeeLabel}</Link>}
                    {shouldShowBITSAT && <Link href="/test-series/bitsat" className={styles.link}>{bitsatLabel}</Link>}

                    {showInstallButton && (
                        <button
                            type="button"
                            onClick={() => triggerPwaInstall()}
                            className={styles.installBtn}
                            aria-label="Install PollTest App"
                            title="Install PollTest App"
                        >
                            <Download size={15} aria-hidden="true" />
                            <span>Install App</span>
                        </button>
                    )}

                    {/* Day / Night Theme Toggle */}
                    <ThemeToggle variant="segmented" />

                    {session ? (
                        <>
                            <Link href="/dashboard" className={styles.link} style={{ color: '#34c759', fontWeight: 'bold', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                <span>📊 Dashboard</span>
                                {session.user?.isAdmin && pendingUsersCount > 0 && (
                                    <span style={{
                                        background: '#ef4444',
                                        color: '#fff',
                                        fontSize: '0.7rem',
                                        fontWeight: '800',
                                        padding: '1px 6px',
                                        borderRadius: '10px',
                                        lineHeight: 1.2,
                                        boxShadow: '0 0 8px rgba(239, 68, 68, 0.6)'
                                    }}>
                                        {pendingUsersCount}
                                    </span>
                                )}
                            </Link>
                            <span className={styles.link} style={{ color: '#7dd3fc', fontWeight: 'normal' }}>
                                👤 {session.user?.name}
                            </span>
                            {session.user?.isAdmin && (
                                <Link href="/admin" className={styles.link} style={{ color: '#f59e0b', fontWeight: 'bold' }}>
                                    ⚙️ Admin
                                </Link>
                            )}
                            <button
                                onClick={() => signOut()}
                                className={styles.authBtn}
                                style={{ background: 'rgba(255,59,48,0.2)', border: '1px solid rgba(255,59,48,0.5)' }}
                            >
                                Logout
                            </button>
                        </>
                    ) : (
                        <button
                            onClick={() => signIn()}
                            className={styles.authBtn}
                            style={{ background: 'rgba(52,199,89,0.2)', border: '1px solid rgba(52,199,89,0.5)' }}
                        >
                            Login
                        </button>
                    )}
                </div>
            </div>

            {/* Mobile Dropdown Menu */}
            <div className={`${styles.mobileMenu} ${menuOpen ? styles.mobileMenuOpen : ''}`}>
                <div className={styles.mobileThemeSection}>
                    <span className={styles.mobileThemeLabel}>Theme</span>
                    <ThemeToggle variant="segmented" />
                </div>
                {showInstallButton && (
                    <button
                        type="button"
                        onClick={() => { closeMenu(); triggerPwaInstall(); }}
                        className={styles.mobileMenuInstallBtn}
                    >
                        <Download size={16} aria-hidden="true" />
                        <span>Install App</span>
                    </button>
                )}
                <Link
                    href="/about"
                    className={`${styles.mobileLink} ${pathname === '/about' ? styles.activeMobileLink : ''}`}
                    onClick={closeMenu}
                >
                    About
                </Link>
                <Link
                    href="/contact"
                    className={`${styles.mobileLink} ${pathname === '/contact' ? styles.activeMobileLink : ''}`}
                    onClick={closeMenu}
                >
                    Contact
                </Link>
                {session && (
                    <Link href="/poll" className={styles.mobileLink} onClick={closeMenu} style={{ color: '#c084fc', fontWeight: 'bold' }}>
                        🗳️ POLL
                    </Link>
                )}
                {shouldShowNEET && <Link href="/test-series/neet" className={styles.mobileLink} onClick={closeMenu}>{neetLabel}</Link>}
                {shouldShowJEEMains && <Link href="/test-series/jee-mains" className={styles.mobileLink} onClick={closeMenu}>{jeeLabel}</Link>}
                {shouldShowBITSAT && <Link href="/test-series/bitsat" className={styles.mobileLink} onClick={closeMenu}>{bitsatLabel}</Link>}

                {session ? (
                    <>
                        <Link href="/dashboard" className={styles.mobileLink} onClick={closeMenu} style={{ color: '#34c759', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span>📊 Dashboard</span>
                            {session.user?.isAdmin && pendingUsersCount > 0 && (
                                <span style={{
                                    background: '#ef4444',
                                    color: '#fff',
                                    fontSize: '0.7rem',
                                    fontWeight: '800',
                                    padding: '1px 6px',
                                    borderRadius: '10px',
                                    lineHeight: 1.2,
                                    boxShadow: '0 0 8px rgba(239, 68, 68, 0.6)'
                                }}>
                                    {pendingUsersCount}
                                </span>
                            )}
                        </Link>
                        <span className={styles.mobileLink} style={{ color: '#7dd3fc' }}>
                            👤 {session.user?.name}
                        </span>
                        {session.user?.isAdmin && (
                            <Link href="/admin" className={styles.mobileLink} onClick={closeMenu} style={{ color: '#f59e0b' }}>
                                ⚙️ Admin
                            </Link>
                        )}
                        <button
                            onClick={() => { signOut(); closeMenu(); }}
                            className={`${styles.authBtn} ${styles.mobileAuthBtn}`}
                            style={{ background: 'rgba(255,59,48,0.2)', border: '1px solid rgba(255,59,48,0.5)' }}
                        >
                            Logout
                        </button>
                    </>
                ) : (
                    <>
                        <button
                            onClick={() => { signIn(); closeMenu(); }}
                            className={`${styles.authBtn} ${styles.mobileAuthBtn}`}
                            style={{ background: 'rgba(52,199,89,0.2)', border: '1px solid rgba(52,199,89,0.5)', marginTop: '0.5rem' }}
                        >
                            Login
                        </button>
                        <button
                            onClick={() => { signIn(); closeMenu(); }}
                            className={`${styles.authBtn} ${styles.mobileAuthBtn}`}
                            style={{ background: 'rgba(99,102,241,0.25)', border: '1px solid rgba(99,102,241,0.6)', marginTop: '0.5rem', fontWeight: '700' }}
                        >
                            🎓 Sign Up / Register
                        </button>
                    </>
                )}
            </div>
        </nav>
    );
};

export default Navbar;
