import type { NextConfig } from 'next';

// The app is built with `--webpack` (see CLAUDE.md): Turbopack needs the native compiler, which Windows
// Smart App Control can block. With webpack, Next falls back to the official WebAssembly compiler.
const nextConfig: NextConfig = {};

export default nextConfig;
