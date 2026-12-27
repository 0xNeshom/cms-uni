import type { NextConfig } from 'next';
const config: NextConfig = {
  experimental: { useTypeScriptCli: false },
  async rewrites() { return [{ source: '/api/:path*', destination: `${process.env.API_URL || 'http://localhost:5080'}/api/:path*` }]; },
};
export default config;
