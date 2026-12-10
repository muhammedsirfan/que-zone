import type { NextConfig } from 'next';

// The app is built with `--webpack` (see CLAUDE.md): Turbopack needs the native compiler, which Windows
// Smart App Control can block. With webpack, Next falls back to the official WebAssembly compiler.
const nextConfig: NextConfig = {
  // The dev server would otherwise print server action arguments and ticket searches, which can hold
  // phone numbers.
  logging: { serverFunctions: false, incomingRequests: { ignore: [/[?&]q=/] } },
  poweredByHeader: false,
  // Logo uploads (1 MB at most, checked by the service) plus form overhead.
  experimental: { serverActions: { bodySizeLimit: '2mb' } },
  // The content security policy is set per request in src/proxy.ts. Later rules win over earlier ones.
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self)' },
      ],
    },
    // The tag in a status page address is what grants access, so it must not leak to other sites.
    { source: '/t/:token*', headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] },
    // The staff scan address carries the same token (PLAN Q77).
    { source: '/s/:token*', headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] },
    { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
  ],
};

export default nextConfig;
