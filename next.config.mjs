import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** @type {import('next').NextConfig} */
const nextConfig = {
    // Explicitly define project root for Turbopack to prevent scanning parent/home folder lockfiles
    turbopack: {
        root: __dirname,
    },

    // Compress responses with gzip
    compress: true,

    // Allow question/diagram images from common upload sources
    images: {
        remotePatterns: [
            {
                protocol: 'https',
                hostname: 'lh3.googleusercontent.com', // Google avatars
            },
            {
                protocol: 'https',
                hostname: '**.vercel.app',             // Vercel-hosted assets
            },
        ],
        // Serve images in modern formats (WebP/AVIF) where supported
        formats: ['image/avif', 'image/webp'],
    },

    // Strict React mode for catching bugs early
    reactStrictMode: true,

    // Ensure Service Worker, Web App Manifest, and global security headers
    async headers() {
        const securityHeaders = [
            { key: 'X-Frame-Options', value: 'DENY' },
            { key: 'X-Content-Type-Options', value: 'nosniff' },
            { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
            { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
            { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
            {
                key: 'Content-Security-Policy',
                value: [
                    "default-src 'self'",
                    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://checkout.razorpay.com",
                    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
                    "font-src 'self' data: https://fonts.gstatic.com",
                    "img-src 'self' data: blob: https://lh3.googleusercontent.com https://*.vercel.app https://*.razorpay.com",
                    "connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com https://*.razorpay.com",
                    "frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com",
                    "object-src 'none'",
                    "base-uri 'self'",
                    "frame-ancestors 'none'"
                ].join('; ')
            }
        ];

        return [
            {
                source: '/(.*)',
                headers: securityHeaders,
            },
            {
                source: '/sw.js',
                headers: [
                    { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
                    { key: 'Service-Worker-Allowed', value: '/' },
                ],
            },
            {
                source: '/manifest.webmanifest',
                headers: [
                    { key: 'Cache-Control', value: 'public, max-age=3600' },
                ],
            },
        ];
    },

    // Experimental optimizations
    experimental: {
        // Optimise CSS delivery (inlines critical CSS)
        optimizeCss: false, // set true only if you install critters: npm i critters
    },
};

export default nextConfig;
