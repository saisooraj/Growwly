'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

function useWide(): boolean {
  const [wide, setWide] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const on = () => setWide(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return wide
}

/** The visible part of the screen (above the on-screen keyboard), while `active` */
function useVisualViewport(active: boolean) {
  const [vv, setVv] = useState<{ h: number; top: number } | null>(null)
  useEffect(() => {
    const v = window.visualViewport
    if (!active || !v) { setVv(null); return }
    const on = () => setVv({ h: v.height, top: v.offsetTop })
    on()
    v.addEventListener('resize', on)
    v.addEventListener('scroll', on)
    return () => { v.removeEventListener('resize', on); v.removeEventListener('scroll', on) }
  }, [active])
  return vv
}

/** The app's one sheet: a bottom sheet on phones (swipe the handle down to close) and a centred
 *  dialog from 1024px. Rendered on <body>, closes on Escape or a tap on the backdrop, and locks the
 *  page scroll while open. `className` adds a page's colour scope (e.g. "nw-scope") when its
 *  content relies on that page's colours. `followKeyboard` (for sheets with text fields) keeps a
 *  phone sheet inside the visible area above the keyboard, and puts the page back where it was on
 *  close, since iOS scrolls the page to make room for the keyboard and doesn't scroll it back. */
export default function Sheet({ onClose, children, label, className, maxWidth = 540, zIndex = 200, followKeyboard = false, background = 'var(--surface)' }: {
  onClose: () => void
  children: ReactNode
  label: string
  className?: string
  maxWidth?: number
  zIndex?: number
  followKeyboard?: boolean
  /** Sheet colour; Planning's edit sheet uses the page colour so its white card stands out */
  background?: string
}) {
  const desktop = useWide()
  const vv = useVisualViewport(followKeyboard && !desktop)
  const close = useRef(onClose)
  close.current = onClose
  const [drag, setDrag] = useState(0)
  const start = useRef<number | null>(null)

  useEffect(() => {
    const previous = document.body.style.overflow
    const scrollY = window.scrollY
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current() }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKey)
      if (followKeyboard) requestAnimationFrame(() => { if (window.scrollY !== scrollY) window.scrollTo(0, scrollY) })
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Swipe down on the handle to close
  const handle = {
    onPointerDown: (e: React.PointerEvent) => { start.current = e.clientY; (e.target as Element).setPointerCapture?.(e.pointerId) },
    onPointerMove: (e: React.PointerEvent) => { if (start.current != null) setDrag(Math.max(0, e.clientY - start.current)) },
    onPointerUp: () => { if (drag > 90) close.current(); start.current = null; setDrag(0) },
    onPointerCancel: () => { start.current = null; setDrag(0) },
  }

  return createPortal(
    <div
      className={`nw-fade${className ? ` ${className}` : ''}`} role="dialog" aria-modal="true" aria-label={label}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
      style={{
        position: 'fixed', left: 0, right: 0, top: vv ? vv.top : 0, height: vv ? vv.h : '100%', zIndex, background: 'var(--scrim, rgba(20,21,26,.38))', display: 'flex', justifyContent: 'center', boxSizing: 'border-box',
        alignItems: desktop ? 'center' : 'flex-end', padding: desktop ? 40 : 0,
      }}
    >
      <div
        className={desktop ? 'nw-sheet-pop' : 'nw-sheet-up'}
        style={{
          width: '100%', maxWidth: desktop ? maxWidth : '100%', maxHeight: desktop ? '100%' : '90%', overflowY: 'auto', overscrollBehavior: 'contain',
          background, color: 'var(--text)', borderRadius: desktop ? 24 : '28px 28px 0 0', boxShadow: 'var(--elev-lg)',
          padding: desktop ? '10px 20px 24px' : '10px 20px max(24px, calc(env(safe-area-inset-bottom, 0px) + 16px))',
          boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 16,
          transform: drag ? `translateY(${drag}px)` : undefined, transition: drag ? 'none' : 'transform .2s',
        }}
      >
        {!desktop && (
          <div {...handle} style={{ display: 'flex', justifyContent: 'center', padding: '0 0 2px', margin: '-10px -20px 0', paddingTop: 10, touchAction: 'none', cursor: 'grab' }}>
            <span style={{ width: 38, height: 5, borderRadius: 3, background: 'var(--surface-3)' }} />
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body,
  )
}
