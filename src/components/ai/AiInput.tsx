'use client'

import { ArrowUp, type LucideIcon } from 'lucide-react'

interface Props {
  value: string
  onChange: (v: string) => void
  onSubmit: () => void
  placeholder: string
  busy?: boolean
  icon?: LucideIcon
}

/** The one-line question box used by the AI cards: a soft field with a send button inside it. */
export function AiInput({ value, onChange, onSubmit, placeholder, busy, icon: Icon = ArrowUp }: Props) {
  const ready = !!value.trim() && !busy
  return (
    <div className="ai-input">
      <input
        value={value}
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && ready) onSubmit() }}
        placeholder={placeholder}
        disabled={busy}
      />
      <button onClick={onSubmit} disabled={!ready} aria-label="Ask" className={ready ? 'ready' : undefined}>
        <Icon size={15} />
      </button>
    </div>
  )
}
