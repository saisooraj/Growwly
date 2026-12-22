'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/context/AuthContext'
import { useAppStore } from '@/store/appStore'
import { getAiOutput, saveAiOutput, dataFingerprint, type AiOutput } from '@/lib/ai/outputs'
import { runAiFeature, type FeatureRun } from '@/lib/ai/local/runFeature'
import type { SessionUsage } from '@/lib/ai/local/events'
import type { AiFeatureId, SavedAiFeature } from '@/lib/ai/features/types'
import { isOwner } from '@/lib/ai/owner'

const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong')

// The real Firestore error, plus what usually fixes it
function saveMessage(e: unknown): string {
  const text = message(e)
  const hint = /insufficient permissions|permission-denied/i.test(text)
    ? ' The aiOutputs rule is probably not deployed yet: firebase deploy --only firestore:rules --project <your project id>'
    : ''
  return `Generated, but not saved — production won't show it. Firestore said: ${text}.${hint}`
}

// Saved results already read this session, so moving between pages doesn't read them again
const sessionCache = new Map<string, AiOutput<unknown> | null>()

/**
 * A saved AI result (lib/ai/outputs): read once, regenerated on demand on the laptop, and shown
 * read-only in production. `stale` means the user's data changed since it was generated.
 */
export function useSavedAi<T>(feature: SavedAiFeature) {
  const { user } = useAuth()
  const key = user ? `${user.uid}_${feature}` : null
  const [output, setOutput] = useState<AiOutput<T> | null | undefined>(() =>
    key && sessionCache.has(key) ? (sessionCache.get(key) as AiOutput<T> | null) : undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [steps, setSteps] = useState<string[]>([])            // progress while generating
  const [usage, setUsage] = useState<SessionUsage | null>(null) // what the last run used

  const transactions     = useAppStore(s => s.transactions)
  const budgets          = useAppStore(s => s.budgets)
  const savingsGoals     = useAppStore(s => s.savingsGoals)
  const borrowings       = useAppStore(s => s.borrowings)
  const upcomingExpenses = useAppStore(s => s.upcomingExpenses)
  const emergencyFund    = useAppStore(s => s.emergencyFund)
  const fingerprint = useMemo(
    () => dataFingerprint({ transactions, budgets, savingsGoals, borrowings, upcomingExpenses, emergencyFund }),
    [transactions, budgets, savingsGoals, borrowings, upcomingExpenses, emergencyFund],
  )

  useEffect(() => {
    if (!user || !key) return
    // Only the owner has saved results; for anyone else, skip the read entirely
    if (!isOwner(user)) { setOutput(null); return }
    if (sessionCache.has(key)) {
      setOutput(sessionCache.get(key) as AiOutput<T> | null)
      return
    }
    let cancelled = false
    getAiOutput<T>(user.uid, feature)
      .then(o => { sessionCache.set(key, o); if (!cancelled) setOutput(o) })
      .catch(() => { if (!cancelled) setOutput(null) })
    return () => { cancelled = true }
  }, [user, key, feature])

  const generate = useCallback(async (input: Record<string, unknown> = {}) => {
    if (!user || !key) return
    setBusy(true)
    setError(null)
    setSteps([])
    let generated: FeatureRun<T>
    try {
      generated = await runAiFeature<T>(feature, input, undefined, step => setSteps(s => [...s, step]))
    } catch (e) {
      setError(message(e))
      setBusy(false)
      setSteps([])
      return
    }
    // Show it straight away; saving only decides whether production can show it too
    const { result, model } = generated
    setUsage(generated.usage)
    setSteps([])
    setOutput({ userId: user.uid, feature, data: result, model, fingerprint, generatedAt: new Date().toISOString() })
    try {
      const saved = await saveAiOutput(user.uid, feature, result, model, fingerprint)
      sessionCache.set(key, saved)
      setOutput(saved)
    } catch (e) {
      setError(saveMessage(e))
    } finally {
      setBusy(false)
    }
  }, [user, key, feature, fingerprint])

  return { output, busy, error, steps, usage, generate, stale: !!output && output.fingerprint !== fingerprint }
}

/** An on-demand AI result that is not saved: ask, show, discard. Laptop only. */
export function useAiAction<T>(feature: AiFeatureId) {
  const [result, setResult] = useState<T | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [steps, setSteps] = useState<string[]>([])
  const [usage, setUsage] = useState<SessionUsage | null>(null)

  const run = useCallback(async (input: Record<string, unknown> = {}, image?: { mediaType: string; base64: string }) => {
    setBusy(true)
    setError(null)
    setSteps([])
    try {
      const out = await runAiFeature<T>(feature, input, image, step => setSteps(s => [...s, step]))
      setResult(out.result)
      setUsage(out.usage)
      return out.result
    } catch (e) {
      setError(message(e))
      return null
    } finally {
      setBusy(false)
      setSteps([])
    }
  }, [feature])

  return { result, busy, error, steps, usage, run, clear: () => { setResult(null); setError(null) } }
}
