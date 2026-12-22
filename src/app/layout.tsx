import type { Metadata, Viewport } from 'next'
import './globals.css'
import { AuthProvider } from '@/context/AuthContext'
import ThemeProvider from '@/components/ui/ThemeProvider'
import { EARLY_ACCENT_SCRIPT } from '@/lib/catTheme'
import AppToaster from '@/components/ui/AppToaster'

export const metadata: Metadata = {
  title: 'Growwly – Personal Finance Tracker',
  description: 'Track expenses, plan budgets, and grow your finances.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Growwly',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Pinch-zoom stays on; input zoom is prevented by 16px touch inputs in globals.css
  viewportFit: 'cover',                 // paint under the notch, pad with env(safe-area-inset-*)
  interactiveWidget: 'resizes-content', // Android keyboard shrinks the layout like iOS
  themeColor: '#16a34a',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: EARLY_ACCENT_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Geist:wght@300;400;500;600;700&family=Geist+Mono:wght@400;500;600&family=Instrument+Serif:ital@0;1&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <ThemeProvider>
          <AuthProvider>
            {children}
            <AppToaster />
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
