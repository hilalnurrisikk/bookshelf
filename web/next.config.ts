import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  async rewrites() {
    const rawOrigin =
      process.env.NEXT_PUBLIC_API_URL ||
      process.env.API_ORIGIN ||
      'http://localhost:4000';
    const apiOrigin = rawOrigin.replace(/\/+$/, '');
    return [
      {
        source: '/api/:path*',
        destination: `${apiOrigin}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
