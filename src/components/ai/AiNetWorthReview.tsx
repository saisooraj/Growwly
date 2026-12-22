'use client'

import { useMemo } from 'react'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import { useSavedAi } from '@/hooks/useAi'
import { useAppStore } from '@/store/appStore'
import { useLivePrices } from '@/hooks/useLivePrices'
import { computeValue } from '@/lib/assetValuation'
import type { NetWorthReview } from '@/lib/ai/features/types'
import { PieChart } from 'lucide-react'
import AiCard, { AiLead, AiList, AiRow } from './AiCard'

function ReviewBody({ review }: { review?: NetWorthReview }) {
  if (!review) return null
  return (
    <>
      <AiLead>{review.summary}</AiLead>
      <AiList limit={3}>
        {review.points.map((p, i) => <AiRow key={i} title={p.title} detail={p.detail} />)}
      </AiList>
      <div style={{ fontSize: 11, color: 'var(--text-4)' }}>For information only — not investment advice.</div>
    </>
  )
}

// On the laptop: values holdings at live prices (as the Net Worth page does) and sends that summary
function LocalReview() {
  const assets = useAppStore(s => s.assets)
  const liabilities = useAppStore(s => s.liabilities)
  const emergencyFund = useAppStore(s => s.emergencyFund)
  const transactions = useAppStore(s => s.transactions)
  const prices = useLivePrices(assets)
  const { output, busy, error, steps, usage, generate, stale } = useSavedAi<NetWorthReview>('net_worth_review')

  const input = useMemo(() => {
    const since = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10)
    const spent90 = transactions.filter(t => t.type === 'expense' && t.date >= since).reduce((s, t) => s + t.amount, 0)
    return {
      holdings: assets.map(a => {
        const v = computeValue(a, prices)
        return { name: a.name, kind: a.kind, invested: Math.round(a.investedAmount ?? v.currentValue - v.gain), currentValue: Math.round(v.currentValue) }
      }),
      liabilities: liabilities.map(l => ({ name: l.name, kind: l.kind, principal: l.principal, interestRate: l.interestRate, tenureMonths: l.tenureMonths, startDate: l.startDate, emi: l.emiAmount })),
      emergencyFund: emergencyFund ? { balance: emergencyFund.currentBalance, target: emergencyFund.targetAmount } : null,
      averageMonthlySpending: Math.round(spent90 / 3),
    }
  }, [assets, liabilities, emergencyFund, transactions, prices])

  return (
    <AiCard
      icon={PieChart} title="Net worth review" ask={output?.data} loading={output === undefined}
      generatedAt={output?.generatedAt} model={output?.model} stale={stale}
      busy={busy} steps={steps} usage={usage} error={error}
      onGenerate={() => generate(input)} generateLabel={output ? 'Review again' : 'Review my holdings'}
      intro="How your holdings are spread, how much is liquid, and what stands out. Information, not advice."
    >
      <ReviewBody review={output?.data} />
    </AiCard>
  )
}

function SavedReview() {
  const { output } = useSavedAi<NetWorthReview>('net_worth_review')
  if (!output) return null
  return (
    <AiCard icon={PieChart} title="Net worth review" generatedAt={output.generatedAt} model={output.model}>
      <ReviewBody review={output.data} />
    </AiCard>
  )
}

export default function AiNetWorthReview() {
  return LOCAL_AI ? <LocalReview /> : <SavedReview />
}
