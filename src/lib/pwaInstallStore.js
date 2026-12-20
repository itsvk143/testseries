'use client';

let _deferredPrompt = null;
let _initialized = false;

let _state = {
    isInstalled: false,
    canInstallNatively: false,
    platform: 'unsupported', // 'ios' | 'android' | 'desktop-chromium' | 'unsupported'
    guideOpen: false,
    dismissedBanner: false,
};

const _listeners = new Set();

function emit() {
    for (const listener of _listeners) {
        listener();
    }
}

function setState(patch) {
    _state = { ..._state, ...patch };
    emit();
}

export function detectPlatform() {
    if (typeof window === 'undefined') return 'unsupported';
    const ua = window.navigator.userAgent || '';
    const isIos =
        /iphone|ipad|ipod/i.test(ua) ||
        (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
    if (isIos) return 'ios';
    if (/android/i.test(ua)) return 'android';
    const isFirefox = /firefox|fxios/i.test(ua);
    const isChromium = /chrome|edg|opr|brave|chromium/i.test(ua) && !isFirefox;
    if (isChromium) return 'desktop-chromium';
    return 'unsupported';
}

export function checkIsStandalone() {
    if (typeof window === 'undefined') return false;
    return (
        window.matchMedia('(display-mode: standalone)').matches ||
        window.navigator.standalone === true
    );
}

export function initPwaInstallListeners() {
    if (typeof window === 'undefined' || _initialized) return;
    _initialized = true;

    const platform = detectPlatform();
    const isInstalled = checkIsStandalone();
    setState({ platform, isInstalled });

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const onDisplayModeChange = (e) => {
        if (e.matches) {
            _deferredPrompt = null;
            setState({ isInstalled: true, canInstallNatively: false, guideOpen: false });
        }
    };
    if (mediaQuery?.addEventListener) {
        mediaQuery.addEventListener('change', onDisplayModeChange);
    }

    const onBeforeInstallPrompt = (e) => {
        e.preventDefault();
        _deferredPrompt = e;
        setState({ canInstallNatively: true, dismissedBanner: false });
    };

    const onAppInstalled = () => {
        _deferredPrompt = null;
        setState({ isInstalled: true, canInstallNatively: false, guideOpen: false });
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
}

export async function triggerPwaInstall() {
    if (_state.isInstalled) return { outcome: 'already_installed' };

    if (_deferredPrompt) {
        try {
            _deferredPrompt.prompt();
            const choice = await _deferredPrompt.userChoice;
            _deferredPrompt = null;
            if (choice?.outcome === 'accepted') {
                setState({ isInstalled: true, canInstallNatively: false, guideOpen: false });
            } else {
                setState({ canInstallNatively: false, dismissedBanner: true });
            }
            return choice || { outcome: 'dismissed' };
        } catch {
            _deferredPrompt = null;
            setState({ canInstallNatively: false, guideOpen: true });
            return { outcome: 'fallback_guide' };
        }
    }

    // Native prompt not available (e.g. iOS Safari or Desktop when prompt hasn't fired)
    setState({ guideOpen: true });
    return { outcome: 'guide_opened' };
}

export function closePwaGuide() {
    setState({ guideOpen: false });
}

export function dismissPwaBanner() {
    setState({ dismissedBanner: true });
}

export function subscribePwaInstall(listener) {
    _listeners.add(listener);
    return () => _listeners.delete(listener);
}

export function getPwaInstallSnapshot() {
    return _state;
}
