import type { NextConfig } from 'next';

// Domain proxy recorder (lihat lib/px.ts). Semua path di domain itu, termasuk /_next, diteruskan ke situs yang direkam.
const pxHost = (() => { try { return process.env.PROXY_ORIGIN ? new URL(process.env.PROXY_ORIGIN).host : null; } catch { return null; } })();

const config: NextConfig = {
  transpilePackages: ['@qatalyst/core'],
  // Situs yang direkam bisa memakai URL berakhiran "/"; pengalihan untuk domain utama ada di proxy.ts.
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return {
      beforeFiles: pxHost ? [{ source: '/:path*', has: [{ type: 'host', value: pxHost.split(':')[0].replace(/\./g, '\.') }], destination: '/pxh/:path*' }] : [],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default config;
