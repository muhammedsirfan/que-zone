import type { NextConfig } from 'next';

// The app is built with `--webpack` (see CLAUDE.md): Turbopack needs the native compiler, which Windows
// Smart App Control can block. With webpack, Next falls back to the official WebAssembly compiler.
const nextConfig: NextConfig = {
  // The dev server would otherwise print server action arguments and ticket searches, which can hold
  // phone numbers.
  logging: { serverFunctions: false, incomingRequests: { ignore: [/[?&]q=/] } },
  // The tag in a status page address is what grants access, so it must not leak to other sites.
  headers: async () => [
    { source: '/t/:token*', headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] },
  ],
};

export default nextConfig;
