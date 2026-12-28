import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  transpilePackages: ['react-i18next'],
  experimental: {
    optimizePackageImports: ['lucide-react', 'date-fns', 'recharts', 'xlsx', 'jspdf'],
  },
  // Required for Next.js 16 with webpack plugins (like next-pwa)
  turbopack: {},
  images: {
    dangerouslyAllowSVG: false,
    contentDispositionType: 'attachment',
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    unoptimized: false,
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 86400,
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    localPatterns: [
      {
        pathname: '/**',
      },
    ],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
    ],
  },
  allowedDevOrigins: [
    '*.run.app',
    '*.us-west2.run.app',
    'ais-dev-bdislxxyovvumvun56bapj-675664137550.us-west2.run.app',
    'ais-pre-bdislxxyovvumvun56bapj-675664137550.us-west2.run.app',
    'localhost',
    '127.0.0.1',
  ],
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: '/manifest.json',
          destination: '/api/pwa/manifest',
        },
        {
          source: '/.well-known/assetlinks.json',
          destination: '/api/well-known/assetlinks',
        },
      ],
      fallback: [
        {
          source: '/images/travel/:file',
          destination: '/api/assets/travel/:file',
        },
        {
          source: '/sw.js',
          destination: '/api/pwa/sw',
        },
      ],
    };
  },
};

// Unified PWA & Staff Offline Service Worker lives at /public/sw.js and is registered
// by <PwaServiceWorkerRegister /> in RootLayout (active in both preview and production builds,
// without next-pwa/Workbox overwriting it or enforcing 32-entry JS chunk eviction).
export default nextConfig;
