'use client'

import { usePathname, useRouter } from 'next/navigation'
import { Sparkles } from 'lucide-react'
import { CatOr } from '@/components/ui/Cat'

const HIDDEN_PAGES = new Set(['/chat', '/ai/chat', '/login'])

export default function FloatingActions() {
  const pathname = usePathname()
  const router   = useRouter()

  if (HIDDEN_PAGES.has(pathname)) return null

  return (
    <>
      <style>{`
        /* Phones: a plain button, so the nav's + stays the one bright action */
        .gw-ai-fab {
          background: var(--surface); color: var(--brand-ink);
          border: 1px solid var(--border); box-shadow: 0 8px 24px -10px rgba(20,21,26,.35);
        }
        @media (min-width: 1024px) {
          .gw-ai-fab {
            background: linear-gradient(150deg, var(--brand-2), var(--brand)); color: #fff;
            border-color: transparent; background-origin: border-box; box-shadow: 0 6px 20px -4px var(--brand);
          }
        }
        .gw-ai-fab:active { transform: scale(0.91) !important; }
      `}</style>

      {/*
        Mobile : right-3.5 (14px), 100px up (more above a home indicator) — clears the floating nav pill.
                Pages leave --page-foot (globals.css) so their last row scrolls clear of it.
        Desktop: lg:right-6 (24px), lg:bottom-6 (24px)
      */}
      <button
        onClick={() => router.push('/chat')}
        aria-label="Open Groowtt AI"
        className="gw-ai-fab fixed z-40 right-3.5 bottom-[max(100px,calc(env(safe-area-inset-bottom,0px)+80px))] lg:right-6 lg:bottom-6 flex items-center justify-center"
        style={{
          width: 50, height: 50,
          borderRadius: 16,
          cursor: 'pointer',
          WebkitTapHighlightColor: 'transparent',
          transition: 'transform .14s cubic-bezier(.2,.8,.2,1)',
        }}
        onPointerDown={e => (e.currentTarget.style.transform = 'scale(0.91)')}
        onPointerUp={e => (e.currentTarget.style.transform = 'scale(1)')}
        onPointerLeave={e => (e.currentTarget.style.transform = 'scale(1)')}
      >
        <CatOr mood="head" size={38} sticker><Sparkles size={22} strokeWidth={1.8} /></CatOr>
      </button>
    </>
  )
}
