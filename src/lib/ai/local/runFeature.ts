// Browser side of /api/ai/run: sends the app's own data (so Claude's tools never read Firestore)
// and the chosen models, and returns the feature's JSON. Only works under `next dev`.

import { auth } from '../../firebase'
import { useAppStore } from '@/store/appStore'
import { loadChatbotSettings } from '../chatbotSettings'
import { loadAiProfile } from './profile'
import type { AiFeatureId } from '../features/types'
import { readEventStream } from './chatClient'
import type { FeatureEvent, SessionUsage } from './events'

export interface FeatureRun<T> {
  result: T
  model: string
  usage: SessionUsage
}

export async function runAiFeature<T>(
  feature: AiFeatureId,
  input: Record<string, unknown> = {},
  image?: { mediaType: string; base64: string },
  onStep?: (text: string) => void,   // progress lines as Claude works, for the screen
): Promise<FeatureRun<T>> {
  const user = auth?.currentUser
  if (!user) throw new Error('Not signed in')
  const s = useAppStore.getState()
  const { claudeModel, claudeQuickModel } = loadChatbotSettings(user.uid)

  const res = await fetch('/api/ai/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
    body: JSON.stringify({
      feature,
      input,
      image,
      model: claudeModel,
      quickModel: claudeQuickModel,
      profile: loadAiProfile(user.uid),
      data: {
        transactions: s.transactions, budgets: s.budgets, projects: s.projects, borrowings: s.borrowings,
        emergencyFund: s.emergencyFund, settings: s.settings, savingsGoals: s.savingsGoals,
        upcomingExpenses: s.upcomingExpenses, upcomingPayments: s.upcomingPayments,
        assets: s.assets, liabilities: s.liabilities, tasks: s.tasks, scribbles: s.scribbles,
      },
    }),
  })
  let done: FeatureRun<T> | null = null
  let failure: string | null = null
  await readEventStream<FeatureEvent>(res, ev => {
    if (ev.type === 'step') onStep?.(ev.text)
    else if (ev.type === 'done') done = { result: ev.result as T, model: ev.model, usage: ev.usage }
    else failure = ev.message
  })
  if (failure) throw new Error(failure)
  if (!done) throw new Error('The answer was cut off. Try again.')
  return done
}

/** A Blob as { mediaType, base64 } for a feature that reads a photo. */
export async function imageForAi(blob: Blob): Promise<{ mediaType: string; base64: string }> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)))
  }
  return { mediaType: blob.type || 'image/jpeg', base64: btoa(binary) }
}
