'use client'

import { useEffect, useState } from 'react'
import { formatDistanceToNowStrict, parseISO } from 'date-fns'
import { useAuth } from '@/context/AuthContext'
import { useSavedAi } from '@/hooks/useAi'
import { claudeModelLabel } from '@/lib/ai/local/models'
import type { DailyInsights } from '@/lib/ai/features/types'
import type { SmartInsightsAi, Alert } from '@/components/dashboard/SmartInsights'

const SEVERITY: Record<DailyInsights['insights'][number]['severity'], Alert['sev']> = { act: 'bad', watch: 'warn', good: 'info' }
const modeKey = (uid: string) => `growwly-smart-insights-ai-${uid}`

// Smart Insights on the laptop: the same card, plus an AI mode with Claude's insights (the same
// result as "Today's insights" on /ai). Only mounted under `next dev`; production renders the
// plain card and never reads anything for it.
// The card comes in as a prop so this file and SmartInsights don't import each other
export default function SmartInsightsLocal({ Card }: { Card: React.ComponentType<{ ai?: SmartInsightsAi }> }) {
  const { user } = useAuth()
  const { output, busy, error, steps, generate, stale } = useSavedAi<DailyInsights>('daily_insights')
  const [on, setOn] = useState(false)

  useEffect(() => {
    if (!user) return
    try { setOn(localStorage.getItem(modeKey(user.uid)) === '1') } catch { /* storage blocked: rules mode */ }
  }, [user])

  const toggle = () => {
    const next = !on
    setOn(next)
    if (user) try { localStorage.setItem(modeKey(user.uid), next ? '1' : '0') } catch { /* not remembered */ }
  }

  const ai: SmartInsightsAi = {
    on,
    toggle,
    loading: output === undefined,
    alerts: output
      ? output.data.insights.map((i, n) => ({
          id: `ai-${n}`,
          sev: SEVERITY[i.severity],
          title: i.title,
          detail: i.detail,
          cta: i.href ? (i.cta?.trim() || 'Open') : '',
          href: i.href,
        }))
      : null,
    busy,
    steps,
    error,
    stale,
    meta: output ? `${formatDistanceToNowStrict(parseISO(output.generatedAt))} ago · ${claudeModelLabel(output.model)}` : null,
    generate: () => generate(),
  }

  return <Card ai={ai} />
}
