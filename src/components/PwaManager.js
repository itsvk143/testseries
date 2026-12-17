'use client';

import { useEffect, useState, useRef, useSyncExternalStore } from 'react';
import { useSession } from 'next-auth/react';
import { usePathname } from 'next/navigation';
import { clearAccountHierarchyCache, requestPersistentStorage } from '@/lib/pollHierarchyDb';
import {
  initPwaInstallListeners,
  subscribePwaInstall,
  getPwaInstallSnapshot,
  triggerPwaInstall,
  closePwaGuide,
  dismissPwaBanner,
} from '@/lib/pwaInstallStore';

export default function PwaManager() {
  const { data: session, status } = useSession();
  const pathname = usePathname();
  const [isOffline, setIsOffline] = useState(false);
  const [updateWaiting, setUpdateWaiting] = useState(null);
  const prevEmailRef = useRef(null);

  const installState = useSyncExternalStore(
    subscribePwaInstall,
    getPwaInstallSnapshot,
    getPwaInstallSnapshot
  );

  // Detect active exam routes so we never interrupt students during an active test
  const isExamActiveRoute =
    pathname?.startsWith('/poll/take') ||
    /^\/test-series\/[^/]+\/[^/]+/.test(pathname || '');

  // 1. Register Service Worker + attach single PWA install listeners
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOffline(!navigator.onLine);
    initPwaInstallListeners();

    const onOnline = () => {
      setIsOffline(false);
      if ('serviceWorker' in navigator && 'SyncManager' in window) {
        navigator.serviceWorker.ready
          .then((reg) => reg.sync?.register('polltest-hierarchy-sync'))
          .catch(() => {});
      }
    };
    const onOffline = () => setIsOffline(true);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((reg) => {
          if (reg.waiting) {
            setUpdateWaiting(reg.waiting);
          }
          reg.addEventListener('updatefound', () => {
            const newWorker = reg.installing;
            if (!newWorker) return;
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                setUpdateWaiting(newWorker);
              }
            });
          });
        })
        .catch(() => {});

      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!refreshing) {
          refreshing = true;
          window.location.reload();
        }
      });
    }

    requestPersistentStorage().catch(() => {});

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Close guide modal on Escape key
  useEffect(() => {
    if (!installState.guideOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') closePwaGuide();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [installState.guideOpen]);

  // 2. Isolate & clean user-scoped local caches on logout or account switch
  useEffect(() => {
    const currentEmail = session?.user?.email?.trim().toLowerCase() || null;

    if (status === 'unauthenticated' && prevEmailRef.current) {
      clearAccountHierarchyCache(prevEmailRef.current).catch(() => {});
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_USER_CACHES' });
      }
      prevEmailRef.current = null;
      return;
    }

    if (status === 'authenticated' && currentEmail) {
      if (prevEmailRef.current && prevEmailRef.current !== currentEmail) {
        clearAccountHierarchyCache(prevEmailRef.current).catch(() => {});
        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_USER_CACHES' });
        }
      }
      prevEmailRef.current = currentEmail;
    }
  }, [status, session?.user?.email]);

  const handleApplyUpdate = () => {
    if (!updateWaiting) return;
    updateWaiting.postMessage({ type: 'SKIP_WAITING' });
    setUpdateWaiting(null);
  };

  return (
    <>
      {isOffline && (
        <div
          role="status"
          style={{
            position: 'fixed',
            bottom: '16px',
            left: '16px',
            zIndex: 9999,
            background: 'rgba(15, 23, 42, 0.95)',
            border: '1px solid rgba(245, 158, 11, 0.45)',
            color: '#fcd34d',
            padding: '10px 14px',
            borderRadius: '10px',
            fontSize: '0.82rem',
            fontWeight: 600,
            boxShadow: '0 10px 25px rgba(0,0,0,0.45)',
            maxWidth: 'calc(100vw - 32px)',
          }}
        >
          Offline Mode — Cached hierarchy available. Payments &amp; submissions require internet.
        </div>
      )}

      {updateWaiting && !isExamActiveRoute && (
        <div
          role="alert"
          style={{
            position: 'fixed',
            bottom: isOffline ? '64px' : '16px',
            right: '16px',
            zIndex: 9999,
            background: 'rgba(15, 23, 42, 0.96)',
            border: '1px solid rgba(99, 102, 241, 0.5)',
            color: '#e0e7ff',
            padding: '10px 14px',
            borderRadius: '10px',
            fontSize: '0.84rem',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            boxShadow: '0 10px 25px rgba(0,0,0,0.45)',
          }}
        >
          <span>New PollTest update ready</span>
          <button
            type="button"
            onClick={handleApplyUpdate}
            style={{
              background: '#6366f1',
              color: '#fff',
              border: 'none',
              borderRadius: '7px',
              padding: '5px 10px',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Update
          </button>
        </div>
      )}

      {installState.canInstallNatively &&
        !installState.isInstalled &&
        !installState.dismissedBanner &&
        !isOffline &&
        !updateWaiting &&
        !isExamActiveRoute && (
          <div
            style={{
              position: 'fixed',
              bottom: '16px',
              right: '16px',
              zIndex: 9998,
              background: 'rgba(15, 23, 42, 0.94)',
              border: '1px solid rgba(168, 85, 247, 0.45)',
              color: '#e2e8f0',
              padding: '8px 12px',
              borderRadius: '10px',
              fontSize: '0.8rem',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: '0 10px 25px rgba(0,0,0,0.4)',
            }}
          >
            <span>Install PollTest App</span>
            <button
              type="button"
              onClick={() => triggerPwaInstall()}
              style={{
                background: 'linear-gradient(135deg, #6366f1, #a855f7)',
                color: '#fff',
                border: 'none',
                borderRadius: '6px',
                padding: '4px 10px',
                fontSize: '0.76rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Install
            </button>
            <button
              type="button"
              aria-label="Dismiss install prompt"
              onClick={() => dismissPwaBanner()}
              style={{
                background: 'transparent',
                color: '#94a3b8',
                border: 'none',
                cursor: 'pointer',
                fontSize: '0.9rem',
                padding: '0 4px',
              }}
            >
              ×
            </button>
          </div>
        )}

      {installState.guideOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          onClick={() => closePwaGuide()}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10000,
            background: 'rgba(2, 6, 23, 0.72)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '420px',
              background: '#0f172a',
              border: '1px solid rgba(99, 102, 241, 0.45)',
              borderRadius: '16px',
              padding: '22px',
              color: '#f8fafc',
              boxShadow: '0 24px 48px rgba(0,0,0,0.55)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h2 id="pwa-install-guide-title" style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>
                Install PollTest App
              </h2>
              <button
                type="button"
                aria-label="Close install instructions"
                onClick={() => closePwaGuide()}
                style={{
                  background: 'rgba(148, 163, 184, 0.15)',
                  border: 'none',
                  color: '#cbd5e1',
                  width: '28px',
                  height: '28px',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  fontSize: '1rem',
                  fontWeight: 700,
                }}
              >
                ×
              </button>
            </div>

            {installState.platform === 'ios' ? (
              <div style={{ fontSize: '0.92rem', lineHeight: 1.6, color: '#cbd5e1' }}>
                <p style={{ marginTop: 0 }}>Follow these steps to install PollTest on your iPhone or iPad:</p>
                <ol style={{ paddingLeft: '20px', margin: '10px 0 0' }}>
                  <li>Open <strong>PollTest.in</strong> in <strong>Safari</strong>.</li>
                  <li>Tap the <strong>Share</strong> icon in the Safari toolbar.</li>
                  <li>Select <strong>Add to Home Screen</strong>.</li>
                  <li>Tap <strong>Add</strong> in the top-right corner.</li>
                </ol>
              </div>
            ) : installState.platform === 'android' ? (
              <div style={{ fontSize: '0.92rem', lineHeight: 1.6, color: '#cbd5e1' }}>
                <p style={{ marginTop: 0 }}>To install PollTest on Android:</p>
                <ol style={{ paddingLeft: '20px', margin: '10px 0 0' }}>
                  <li>Open <strong>PollTest.in</strong> in <strong>Chrome</strong>.</li>
                  <li>Tap the <strong>⋮ Menu</strong> in the top-right corner.</li>
                  <li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                </ol>
              </div>
            ) : (
              <div style={{ fontSize: '0.92rem', lineHeight: 1.6, color: '#cbd5e1' }}>
                <p style={{ marginTop: 0 }}>To install PollTest on Desktop (Chrome / Edge):</p>
                <ol style={{ paddingLeft: '20px', margin: '10px 0 0' }}>
                  <li>Look for the <strong>Install</strong> icon on the right side of your browser address bar.</li>
                  <li>Or open the browser menu (<strong>⋮</strong> / <strong>⋯</strong>) and select <strong>Install PollTest</strong>.</li>
                </ol>
              </div>
            )}

            <button
              type="button"
              onClick={() => closePwaGuide()}
              style={{
                marginTop: '18px',
                width: '100%',
                background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
                color: '#fff',
                border: 'none',
                borderRadius: '10px',
                padding: '10px 14px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
