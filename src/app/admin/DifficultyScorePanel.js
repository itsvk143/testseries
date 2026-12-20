'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Legacy compatibility stub.
 * Difficulty Score Analytics has been unified into Question Bank Explorer
 * (/admin?tab=explorer) to maintain a single source of truth with zero duplicate logic.
 */
export default function DifficultyScorePanel() {
    const router = useRouter();

    useEffect(() => {
        router.replace('/admin?tab=explorer');
    }, [router]);

    return (
        <div style={{ padding: '24px', color: '#cbd5e1', background: 'rgba(15,23,42,0.72)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px' }}>
            Difficulty Score Analytics is now integrated into <strong>Question Bank Explorer</strong>. Redirecting…
        </div>
    );
}
