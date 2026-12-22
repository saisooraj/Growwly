const withPWA = require('@ducanh2912/next-pwa').default({
  dest: 'public',
  disable: process.env.NODE_ENV === 'development',
  cacheOnFrontEndNav: true,
  aggressiveFrontEndNavCaching: true,
  customWorkerSrc: 'src/worker',
  // The Cat theme's pictures: cached when first shown, not downloaded by everyone on install
  publicExcludes: ['!noprecache/**/*', '!cats/**/*'],
  // Same as the plugin's own rule for other sites, except that it leaves Google's APIs alone.
  // With them included, the service worker kept copies of Firestore's replies (the user's
  // transactions) that outlived signing out, and held old connections open after a reload.
  extendDefaultRuntimeCaching: true,
  workboxOptions: {
    runtimeCaching: [
      {
        urlPattern: ({ sameOrigin, url }) => !sameOrigin && !url.hostname.endsWith('.googleapis.com'),
        handler: 'NetworkFirst',
        options: {
          cacheName: 'cross-origin',
          expiration: { maxEntries: 32, maxAgeSeconds: 60 * 60 },
          networkTimeoutSeconds: 10,
        },
      },
    ],
  },
})

const securityHeaders = [
  // Prevent clickjacking — admin cannot be embedded in any iframe
  { key: 'X-Frame-Options', value: 'DENY' },
  // Stop browsers from sniffing MIME types
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Enable XSS auditor in older browsers
  { key: 'X-XSS-Protection', value: '1; mode=block' },
  // Only send the origin (no path) in Referer headers
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Disable camera/mic/geo — admin panel doesn't need any of these
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  // HSTS — enforces HTTPS for 2 years (Vercel always serves over HTTPS)
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  // Prevent caching of admin responses in shared/proxy caches
  { key: 'Surrogate-Control', value: 'no-store' },
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  // next/image is only used for Google profile photos. unoptimized turns off the /_next/image
  // optimizer endpoint, which is where Next 14's unpatched image advisories (incl. RCE) live.
  images: { domains: ['lh3.googleusercontent.com'], unoptimized: true },
  // firebase-admin uses native Node.js modules — must NOT be bundled by webpack
  serverExternalPackages: ['firebase-admin'],
  async rewrites() {
    // Proxy Firebase's auth handler through your own domain so iOS Safari's ITP
    // doesn't block it. authDomain in firebase.ts must be set to this domain.
    return [
      {
        source: '/__/auth/:path*',
        destination: `https://${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID}.firebaseapp.com/__/auth/:path*`,
      },
    ]
  },
  async headers() {
    return [
      {
        // Baseline headers for the whole app. Listed FIRST: when several rules match a path,
        // Next.js lets the later one win for the same header, so the stricter admin rules below
        // must come after this (before, this rule's SAMEORIGIN overrode admin's DENY).
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
          // The bill scanner uses the phone's camera through the file picker, so camera stays allowed for this site
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()' },
          // No plugins, no <base> hijacking, no forms posting to other sites, no framing by other sites.
          // script-src is not locked down: Next 14 inline scripts would need per-request nonces.
          { key: 'Content-Security-Policy', value: "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'" },
        ],
      },
      {
        // Apply strict security headers to all admin routes
        source: '/admin/:path*',
        headers: [
          ...securityHeaders,
          { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate, proxy-revalidate' },
          { key: 'Pragma', value: 'no-cache' },
        ],
      },
      {
        // API routes: no caching + stricter headers
        source: '/api/admin/:path*',
        headers: [
          ...securityHeaders,
          { key: 'Cache-Control', value: 'no-store' },
          { key: 'Content-Type', value: 'application/json' },
        ],
      },
    ]
  },
}

module.exports = withPWA(nextConfig)
