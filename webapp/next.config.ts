import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactCompiler: false,
  env: {
    // Versions the service worker per deploy (see PwaManager + public/sw.js).
    NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA || String(Date.now()),
  },
  async headers() {
    return [
      {
        // The service worker must always be revalidated so updates roll out promptly.
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        // Matches the root and any deep paths (e.g., / or /setup)
        source: '/:path*', 
        has: [
          { 
            type: 'host', 
            value: 'extension.unfugly.app' 
          }
        ],
        // Routes everyone directly to your specific Chrome Web Store link
        destination: 'https://chromewebstore.google.com/detail/lfjlfkbcnoioefacgcjanjdiodphnoce',
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
