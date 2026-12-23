const withPWA = require('@ducanh2912/next-pwa').default({
  dest: 'public',
  disable: process.env.NODE_ENV === 'development',
  cacheOnFrontEndNav: true,
  aggressiveFrontEndNavCaching: true,
  customWorkerSrc: 'src/worker',
  // The Cat theme's pictures: cached when first shown, not downloaded by everyone on install
  publicExcludes: ['!noprecache/**/*', '!cats/**/*', '!sw-off.js'],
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

// ── Content-Security-Policy ──────────────────────────────────────────────────
// The only sites a page may load from or talk to. If something hostile ever got to run in the app,
// this is what stops it fetching more code or sending the user's data to a site of its own.
// Adding a feature that calls a new site from the browser? Add the site here or it is blocked
// (the console says "Refused to connect"). Calls made by our own server aren't affected.
//
// Inline scripts stay allowed: Next writes some into every page, and allowing only those would need
// a new code per request, which means rendering every page on the server instead of serving it cached.
const dev = process.env.NODE_ENV === 'development'
const AUTH_HOSTS = [...new Set([
  process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID && `${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID}.firebaseapp.com`,
].filter(Boolean))].map(h => `https://${h}`)
const RECAPTCHA = ['https://www.google.com/recaptcha/', 'https://www.gstatic.com/recaptcha/'] // phone sign-in
const PHOTOS = 'https://*.googleusercontent.com'                                            // Google profile photos
const FONTS = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com']

const CSP = Object.entries({
  'default-src': ["'self'"],
  'script-src': ["'self'", "'unsafe-inline'", 'https://apis.google.com', ...RECAPTCHA, ...(dev ? ["'unsafe-eval'"] : [])],
  'style-src': ["'self'", "'unsafe-inline'", FONTS[0]],
  'font-src': ["'self'", 'data:', FONTS[1]],
  'img-src': ["'self'", 'data:', 'blob:', PHOTOS, 'https://www.gstatic.com'],
  'connect-src': [
    "'self'",
    'https://firestore.googleapis.com', 'https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com', // Firebase
    'https://www.googleapis.com', 'https://oauth2.googleapis.com', // Save to Google Drive
    'https://api.mfapi.in',                                        // mutual fund returns (services/mfCAGR)
    // The service worker re-fetches what pages load from other sites, and its fetches count as connections
    ...FONTS, PHOTOS, 'https://apis.google.com', ...RECAPTCHA,
    ...(dev ? ['ws:'] : []),
  ],
  'frame-src': ["'self'", ...AUTH_HOSTS, 'https://www.google.com/recaptcha/', 'https://recaptcha.google.com/recaptcha/'],
  'worker-src': ["'self'", 'blob:'],
  'media-src': ["'self'", 'blob:', 'data:'],
  'manifest-src': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
  'frame-ancestors': ["'self'"],
}).map(([k, v]) => `${k} ${v.join(' ')}`).join('; ')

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
  // next/image is only used for Google profile photos, so the /_next/image optimizer endpoint
  // stays off: it has had several serious holes, and nothing here needs it.
  images: { remotePatterns: [{ protocol: 'https', hostname: 'lh3.googleusercontent.com' }], unoptimized: true },
  // Don't tell visitors which framework this runs on
  poweredByHeader: false,
  // firebase-admin uses native Node.js modules — must NOT be bundled by webpack
  serverExternalPackages: ['firebase-admin'],
  async rewrites() {
    // Proxy Firebase's auth handler through your own domain so iOS Safari's ITP
    // doesn't block it. authDomain in firebase.ts must be set to this domain.
    const auth = {
      source: '/__/auth/:path*',
      destination: `https://${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID}.firebaseapp.com/__/auth/:path*`,
    }
    return {
      // beforeFiles, because public/sw.js from the last production build is usually still there
      beforeFiles: dev ? [{ source: '/sw.js', destination: '/sw-off.js' }] : [],
      afterFiles: [auth],
    }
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
        ],
      },
      {
        // Not on /__/auth: that is Firebase's own sign-in page, passed through from Google, and it
        // loads scripts this policy doesn't list
        source: '/((?!__/auth/).*)',
        headers: [{ key: 'Content-Security-Policy', value: CSP }],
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
