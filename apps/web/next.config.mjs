/** @type {import('next').NextConfig} */
export default {
  output: 'standalone',
  transpilePackages: ['@ludo/shared'],
  reactStrictMode: true,
  compress: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
          // The Content-Security-Policy (with a per-request nonce) is set in src/middleware.ts.
        ],
      },
    ];
  },
};
