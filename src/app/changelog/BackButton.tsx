'use client'

import { ArrowLeft } from 'lucide-react'
import { useRouter } from 'next/navigation'

export default function BackButton() {
  const router = useRouter()
  return (
    <button
      type="button"
      // Opened from a shared link there is nothing to go back to, so go to the app
      onClick={() => (window.history.length > 1 ? router.back() : router.push('/'))}
      className="pressable"
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 6, height: 36, padding: '0 14px 0 10px', borderRadius: 999,
        border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-2)',
        fontSize: 13.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', marginBottom: 24,
      }}
    >
      <ArrowLeft size={15} />
      Back
    </button>
  )
}
