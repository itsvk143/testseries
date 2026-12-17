import { Inter, Geist_Mono } from "next/font/google";
import "./globals.css";
// katex global CSS must live here (layout.js) — NOT inside client components
import "katex/dist/katex.min.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata = {
  title: "PollTest - Master Your Exams",
  description: "Premium Test Series for NEET, JEE Mains, and BITSAT. Practice with authentic mock tests, subjectwise, chapterwise, and topic tests.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "PollTest",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { url: "/icons/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport = {
  themeColor: "#0b1120",
  width: "device-width",
  initialScale: 1,
};

import AuthProvider from "../components/AuthProvider";
import QueryProvider from "../components/QueryProvider";
import PwaManager from "../components/PwaManager";
import AppErrorBoundary from "../components/AppErrorBoundary";
import { ThemeProvider } from "../context/ThemeContext";

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var stored = localStorage.getItem('polltest_theme');
                  var theme = stored || (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
                  document.documentElement.setAttribute('data-theme', theme);
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body className={`${inter.variable} ${geistMono.variable}`}>
        <ThemeProvider>
          <QueryProvider>
            <AuthProvider>
              <AppErrorBoundary>
                {children}
              </AppErrorBoundary>
              <PwaManager />
            </AuthProvider>
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
