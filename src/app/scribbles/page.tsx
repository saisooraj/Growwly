'use client'

export const dynamic = 'force-dynamic'

import { Suspense } from 'react'
import AppShell from '@/components/layout/AppShell'
import ScribblesScreen from '@/components/scribbles/ScribblesScreen'

export default function ScribblesPage() {
  return (
    <AppShell title="Scribbles">
      <Suspense>
        <ScribblesScreen />
      </Suspense>
    </AppShell>
  )
}
