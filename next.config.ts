import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV === 'development';

const nextConfig: NextConfig = {
  output: 'standalone',
  transpilePackages: ['react-i18next'],
  experimental: {
    optimizePackageImports: ['lucide-react', 'date-fns', 'recharts', 'xlsx', 'jspdf'],
  },
  // Required for Next.js 16 with webpack plugins (like next-pwa)
  turbopack: {},
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    dangerouslyAllowSVG: true,
    unoptimized: false,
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
      {
        protocol: 'http',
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
};

let exportedConfig: NextConfig = nextConfig;

if (!isDev) {
  try {
    const defaultRuntimeCaching = require('next-pwa/cache');
    const customRuntimeCaching = [
      {
        urlPattern: /\/_next\/static\/chunks\/.*\.js$/i,
        handler: 'StaleWhileRevalidate',
        options: {
          cacheName: 'next-static-js-chunks',
          expiration: {
            maxEntries: 250,
            maxAgeSeconds: 30 * 24 * 60 * 60, // 30 days
          },
        },
      },
      {
        urlPattern: /\/_next\/static\/css\/.*\.css$/i,
        handler: 'StaleWhileRevalidate',
        options: {
          cacheName: 'next-static-css-assets',
          expiration: {
            maxEntries: 64,
            maxAgeSeconds: 30 * 24 * 60 * 60,
          },
        },
      },
      {
        urlPattern: /\/_next\/static\/media\/.*/i,
        handler: 'CacheFirst',
        options: {
          cacheName: 'next-static-media-assets',
          expiration: {
            maxEntries: 120,
            maxAgeSeconds: 30 * 24 * 60 * 60,
          },
        },
      },
      {
        urlPattern: ({ url }: { url: URL }) =>
          url.pathname.startsWith('/admin/dashboard') ||
          url.pathname.startsWith('/employee/dashboard'),
        handler: 'NetworkFirst',
        options: {
          cacheName: 'staff-dashboard-pages',
          networkTimeoutSeconds: 3,
          expiration: {
            maxEntries: 120,
            maxAgeSeconds: 30 * 24 * 60 * 60,
          },
        },
      },
      ...(Array.isArray(defaultRuntimeCaching) ? defaultRuntimeCaching : []),
    ];

    const withPWA = require('next-pwa')({
      dest: 'public',
      register: true,
      skipWaiting: true,
      disable: false,
      runtimeCaching: customRuntimeCaching,
    });
    exportedConfig = withPWA(nextConfig);
  } catch (err) {
    console.warn('[next.config] next-pwa skipped:', err);
  }
}

export default exportedConfig;
