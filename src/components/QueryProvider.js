'use client';

import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

export default function QueryProvider({ children }) {
    const [queryClient] = useState(
        () =>
            new QueryClient({
                defaultOptions: {
                    queries: {
                        staleTime: 5 * 60 * 1000, // 5 minutes fresh
                        gcTime: 30 * 60 * 1000,   // 30 minutes in memory
                        retry: 2,
                        refetchOnWindowFocus: false,
                        refetchOnReconnect: true,
                        networkMode: 'offlineFirst',
                    },
                },
            })
    );

    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
