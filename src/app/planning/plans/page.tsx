'use client'

export const dynamic = 'force-dynamic'

import { Suspense } from 'react'
import AppShell from '@/components/layout/AppShell'
import PlanningHeader from '@/components/planning/PlanningHeader'
import AheadScreen from '@/components/ahead/AheadScreen'

/** Planning → Plans: what you're thinking of buying or doing (built as "Ahead") */
export default function PlansPage() {
  return (
    <AppShell title="Planning">
      <div className="anim-page pl-fill" style={{ maxWidth: 1320, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <PlanningHeader active="plans" sub="Things you’re thinking of buying or doing" />
        <Suspense>
          <AheadScreen />
        </Suspense>
      </div>
    </AppShell>
  )
}
