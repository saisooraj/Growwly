'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import { useAppStore } from '@/store/appStore'
import { useAuth } from '@/context/AuthContext'
import { buildFinancialSnapshot } from '@/lib/ai/buildContext'
import { executeAction } from '@/lib/ai/actionExecutor'
import { applyCategoryRule } from '@/lib/ai/chatRules'
import { rulesOf } from '@/lib/categoryRules'
import { streamLocalChat } from '@/lib/ai/local/chatClient'
import { splitNsq } from '@/lib/ai/local/nsq'
import { STEP_THINKING, STEP_THINKING_AGAIN } from '@/lib/ai/local/events'
import { loadAiProfile } from '@/lib/ai/local/profile'
import { readSavedChat, writeSavedChat, forgetSavedChat } from '@/lib/ai/local/savedChat'
import { deleteChatSessions } from '@/lib/ai/local/memoryClient'
import type { SessionUsage } from '@/lib/ai/local/events'
import {
  loadChatbotSettings,
  saveChatbotSettings,
  DEFAULT_CHATBOT_CONFIG,
  type ChatbotProviderConfig,
} from '@/lib/ai/chatbotSettings'
import type { ChatMessage, PendingAction } from '@/lib/ai/types'
import toast from 'react-hot-toast'

let msgCounter = 0
function makeId() { return `msg-${++msgCounter}-${Date.now()}` }

/** The AI's proposal with the user's own category rules applied */
const withRules = (action: PendingAction, earlier: ChatMessage[], content: string) =>
  applyCategoryRule(action, rulesOf(useAppStore.getState().settings), [...earlier.filter(m => m.role === 'user').map(m => m.content), content])

/** A photo attached to a chat message (Claude engine only). */
export interface ChatPhoto { mediaType: string; base64: string }

/** groq: the app's chat (/chat). claude: Groowtt on the local Claude CLI (/ai/chat, laptop only). */
export type ChatEngine = 'groq' | 'claude'

/**
 * cardContext (Claude engine): what an AI card shows, for "Ask about this" on the card. It goes
 * to Claude with the first message of each conversation.
 */
export function useChat(engine: ChatEngine = 'groq', cardContext?: string) {
  const { user } = useAuth()
  const cardContextRef = useRef(cardContext)
  cardContextRef.current = cardContext

  const transactions    = useAppStore(s => s.transactions)
  const budgets         = useAppStore(s => s.budgets)
  const savingsGoals    = useAppStore(s => s.savingsGoals)
  const emergencyFund   = useAppStore(s => s.emergencyFund)
  const borrowings      = useAppStore(s => s.borrowings)
  const settings        = useAppStore(s => s.settings)
  const projects        = useAppStore(s => s.projects)
  const upcomingExpenses = useAppStore(s => s.upcomingExpenses)
  const upcomingPayments = useAppStore(s => s.upcomingPayments)
  const assets          = useAppStore(s => s.assets)
  const liabilities     = useAppStore(s => s.liabilities)
  const tasks           = useAppStore(s => s.tasks)
  const scribbles       = useAppStore(s => s.scribbles)

  const [messages, setMessages]             = useState<ChatMessage[]>([])
  const [pendingAction, setPendingAction]   = useState<PendingAction | null>(null)
  const [loading, setLoading]               = useState(false)
  const [confirming, setConfirming]         = useState(false)
  const [providerConfig, setProviderConfig] = useState<ChatbotProviderConfig>(DEFAULT_CHATBOT_CONFIG)
  // Local Claude path only: what Claude is doing right now, and whether its reply is streaming in
  const [activity, setActivity]             = useState<string | null>(null)
  const [replying, setReplying]             = useState(false)
  // Local Claude path: this turn's steps so far, and when it started (for the live checklist)
  const [steps, setSteps]                   = useState<string[]>([])
  const [turnStartedAt, setTurnStartedAt]   = useState<number | null>(null)
  const sessionIdRef  = useRef<string | null>(null)  // the CLI keeps the history; we keep its id
  const idTokenRef    = useRef<string | null>(null)  // last token, so a page being closed can still clean up
  const userRef       = useRef(user)
  userRef.current = user
  const actionNoteRef = useRef<string | null>(null)  // tells Claude what became of its last proposal
  // Running totals for the current conversation, as of the last reply (see SessionUsage)
  const [sessionUsage, setSessionUsage] = useState<SessionUsage | null>(null)
  const prevUsageRef  = useRef<SessionUsage | null>(null)

  // Kept chat (Claude page only): restore it once the user is known, then save every change
  const keepUid = engine === 'claude' && cardContext === undefined ? user?.uid ?? null : null
  const [restored, setRestored] = useState(engine !== 'claude' || cardContext !== undefined)
  const restoredForRef = useRef<string | null>(null)
  // When the chat on screen was read back from the browser: the time of its last message
  const [restoredFrom, setRestoredFrom] = useState<number | null>(null)

  useEffect(() => {
    if (!keepUid || restoredForRef.current === keepUid) return
    restoredForRef.current = keepUid
    const saved = readSavedChat(keepUid)
    if (saved) {
      setMessages(saved.messages)
      setPendingAction(saved.pendingAction ?? null)
      sessionIdRef.current = saved.sessionId ?? null
      actionNoteRef.current = saved.actionNote ?? null
      prevUsageRef.current = saved.usage ?? null
      setSessionUsage(saved.usage ?? null)
      setRestoredFrom(saved.messages.at(-1)?.timestamp ?? Date.now())
    }
    setRestored(true)
  }, [keepUid])

  useEffect(() => {
    if (!keepUid || !restored || restoredForRef.current !== keepUid) return
    if (messages.length === 0) { forgetSavedChat(keepUid); return }
    writeSavedChat(keepUid, {
      messages,
      pendingAction,
      sessionId: sessionIdRef.current,
      actionNote: actionNoteRef.current,
      usage: prevUsageRef.current,
    })
  }, [keepUid, restored, messages, pendingAction, sessionUsage])

  // Load saved settings once the user uid is available
  useEffect(() => {
    if (user?.uid) {
      setProviderConfig(loadChatbotSettings(user.uid))
    }
  }, [user?.uid])

  const updateProviderConfig = useCallback((config: ChatbotProviderConfig) => {
    setProviderConfig(config)
    if (user?.uid) saveChatbotSettings(user.uid, config)
  }, [user?.uid])

  const addMessage = useCallback((msg: Omit<ChatMessage, 'id' | 'timestamp'>) => {
    const full: ChatMessage = { ...msg, id: makeId(), timestamp: Date.now() }
    setMessages(prev => [...prev, full])
    return full
  }, [])

  // Groowtt on the Claude CLI (next dev only): Claude reads through tools, so no snapshot is sent
  const sendLocal = useCallback(async (content: string, photo?: ChatPhoto) => {
    if (!user || loading) return

    addMessage({ role: 'user', content, ...(photo ? { imageUrl: `data:${photo.mediaType};base64,${photo.base64}` } : {}) })
    setLoading(true)
    const note = actionNoteRef.current
    actionNoteRef.current = null
    const context = sessionIdRef.current ? null : cardContextRef.current ?? null
    let replyId: string | null = null   // the bubble the reply is streaming into
    let lastReplyId: string | null = null  // this turn's last assistant message, which shows its usage
    let raw = ''                            // the streaming bubble's text as sent, suggestions line included
    let firstTextId: string | null = null   // the turn's first reply bubble, which keeps the steps
    let turnSteps: string[] = []
    const started = Date.now()
    setSteps([])
    setTurnStartedAt(started)

    try {
      const idToken = await user.getIdToken()
      idTokenRef.current = idToken
      await streamLocalChat({
        idToken,
        message: content,
        sessionId: sessionIdRef.current,
        model: providerConfig.claudeModel,
        note,
        context,
        data: { transactions, budgets, projects, borrowings, emergencyFund, settings, savingsGoals, upcomingExpenses, upcomingPayments, assets, liabilities, tasks, scribbles },
        image: photo,
        profile: loadAiProfile(user.uid),
        onEvent: ev => {
          switch (ev.type) {
            case 'session':
              // A different session (new topic, or the old one was lost) starts its totals at zero
              if (ev.sessionId !== sessionIdRef.current) prevUsageRef.current = null
              sessionIdRef.current = ev.sessionId
              break
            case 'step': {
              // Thinking again after a lookup reads as a new step, not a repeat of the first
              const text = ev.text === STEP_THINKING && turnSteps.length ? STEP_THINKING_AGAIN : ev.text
              if (turnSteps.at(-1) !== text) {
                turnSteps = [...turnSteps, text]
                setSteps(turnSteps)
              }
              setActivity(`${text}…`)
              break
            }
            case 'text': {
              setActivity(null)
              if (replyId === null) {
                if (!ev.text.trim()) break
                raw = ev.text.trimStart()
                replyId = addMessage({ role: 'assistant', content: splitNsq(raw).text }).id
                lastReplyId = replyId
                firstTextId ??= replyId
                setReplying(true)
              } else {
                const id = replyId
                raw += ev.text
                const { text } = splitNsq(raw)
                setMessages(prev => prev.map(m => (m.id === id ? { ...m, content: text } : m)))
              }
              break
            }
            case 'action': {
              const action = withRules(ev.action, messages, content)
              setPendingAction(action)
              lastReplyId = addMessage({ role: 'assistant', content: action.preview, action }).id
              replyId = null   // text after the card goes in a new bubble below it
              setReplying(false)
              break
            }
            case 'done': {
              // This reply's share = the conversation's totals now minus as of the last reply
              const prev = prevUsageRef.current
              const turn = {
                inputTokens: ev.usage.inputTokens - (prev?.inputTokens ?? 0),
                outputTokens: ev.usage.outputTokens - (prev?.outputTokens ?? 0),
                costUsd: ev.usage.costUsd - (prev?.costUsd ?? 0),
              }
              prevUsageRef.current = ev.usage
              setSessionUsage(ev.usage)
              const id = lastReplyId
              const { suggestions } = id === replyId ? splitNsq(raw) : { suggestions: [] }
              const thought = turnSteps.length ? { steps: turnSteps, ms: Date.now() - started } : null
              setMessages(prev => prev.map(m => {
                let next = m
                if (m.id === id) next = { ...next, usage: turn, ...(suggestions.length ? { suggestions } : {}) }
                if (m.id === firstTextId && thought) next = { ...next, thought }
                return next
              }))
              break
            }
            case 'error':
              throw new Error(ev.message)
          }
        },
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Something went wrong'
      addMessage({ role: 'assistant', content: `Sorry, I ran into an error: ${msg}`, isError: true })
    } finally {
      setLoading(false)
      setActivity(null)
      setReplying(false)
      setSteps([])
      setTurnStartedAt(null)
    }
  }, [user, loading, messages, providerConfig.claudeModel, addMessage,
      transactions, budgets, projects, borrowings, emergencyFund, settings, savingsGoals, upcomingExpenses, upcomingPayments, assets, liabilities, tasks, scribbles])

  const sendMessage = useCallback(async (content: string, photo?: ChatPhoto) => {
    if (!user?.uid || loading) return
    if (engine === 'claude') return sendLocal(content, photo)

    addMessage({ role: 'user', content })
    setLoading(true)

    try {
      const snapshot = buildFinancialSnapshot({
        userId: user.uid,
        transactions,
        budgets,
        savingsGoals,
        emergencyFund,
        borrowings,
        settings,
        projects,
        upcomingExpenses,
        upcomingPayments,
        scribbles,
      })

      const apiMessages = [
        ...messages.map(m => ({ role: m.role, content: m.content })),
        { role: 'user' as const, content },
      ]

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
        body: JSON.stringify({ messages: apiMessages, snapshot, providerConfig }),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Request failed' }))
        throw new Error(err.error ?? `HTTP ${res.status}`)
      }

      const data = await res.json()

      if (data.type === 'action') {
        const action = withRules(data.action as PendingAction, messages, content)
        setPendingAction(action)
        addMessage({ role: 'assistant', content: action.preview, action })
      } else if (data.type === 'message') {
        addMessage({ role: 'assistant', content: data.content ?? 'No response received.' })
      } else {
        throw new Error('Unexpected response format')
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Something went wrong'
      addMessage({ role: 'assistant', content: `Sorry, I ran into an error: ${msg}`, isError: true })
    } finally {
      setLoading(false)
    }
  }, [user, loading, messages, transactions, budgets, savingsGoals, emergencyFund, borrowings, settings, projects, upcomingExpenses, upcomingPayments, scribbles, providerConfig, addMessage, sendLocal, engine])

  const confirmAction = useCallback(async () => {
    if (!pendingAction || !user?.uid || confirming) return
    setConfirming(true)

    try {
      const result = await executeAction(pendingAction, user.uid)

      if (result.success) {
        // The live listeners (hooks/useData) bring the change into the app; nothing to re-read
        setPendingAction(null)
        addMessage({ role: 'assistant', content: `Done! ${result.message}` })
        actionNoteRef.current = pendingAction.edited
          ? `The user edited your proposal before confirming, and this was saved: ${result.message}`
          : `The user confirmed your proposal and it was saved: ${result.message}`
        toast.success('Done!')
      } else {
        addMessage({ role: 'assistant', content: `Could not complete: ${result.message}`, isError: true })
        actionNoteRef.current = `The user confirmed your proposal but saving failed: ${result.message}`
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Execution failed'
      addMessage({ role: 'assistant', content: `Error: ${msg}`, isError: true })
      actionNoteRef.current = `The user confirmed your proposal but saving failed: ${msg}`
      toast.error('Action failed')
    } finally {
      setConfirming(false)
    }
  }, [pendingAction, user, confirming, addMessage])

  // The user changed the proposal on the confirm card; Confirm then saves the edited version
  const editPendingAction = useCallback((action: PendingAction) => {
    setPendingAction(action)
  }, [])

  const cancelAction = useCallback(() => {
    setPendingAction(null)
    addMessage({ role: 'assistant', content: 'Cancelled. Let me know if you need anything else.' })
    actionNoteRef.current = 'The user cancelled your proposal; nothing was saved.'
  }, [addMessage])

  // A conversation that is over (cleared, a new topic, a card thread closed): delete the copy the
  // Claude CLI keeps of it on this laptop, so its messages and tool results don't stay behind.
  // Through refs, so clearMessages keeps one identity (AiCardChat clears in an effect).
  const dropSession = useCallback((id: string | null, keepalive = false) => {
    if (engine !== 'claude' || !id) return
    const cached = idTokenRef.current
    if (keepalive && cached) { void deleteChatSessions(cached, [id], true); return }
    userRef.current?.getIdToken()
      .then(token => deleteChatSessions(token, [id], keepalive))
      .catch(() => { /* signed out: nothing to clean up from here */ })
  }, [engine])

  // Card threads aren't kept after the page closes, so their CLI session goes with them
  useEffect(() => {
    if (engine !== 'claude' || cardContext === undefined) return
    const onHide = () => dropSession(sessionIdRef.current, true)
    window.addEventListener('pagehide', onHide)
    return () => { window.removeEventListener('pagehide', onHide); onHide() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, dropSession])

  const clearMessages = useCallback(() => {
    dropSession(sessionIdRef.current)
    setMessages([])
    setPendingAction(null)
    sessionIdRef.current = null
    actionNoteRef.current = null
    prevUsageRef.current = null
    setSessionUsage(null)
    setRestoredFrom(null)
    if (keepUid) forgetSavedChat(keepUid)
  }, [keepUid, dropSession])

  // Local Claude chat: start a fresh conversation for Claude but keep the messages on screen
  const newTopic = useCallback(() => {
    if (!sessionIdRef.current) return
    dropSession(sessionIdRef.current)
    sessionIdRef.current = null
    actionNoteRef.current = null
    prevUsageRef.current = null
    setSessionUsage(null)
    addMessage({ role: 'assistant', content: 'New topic — Groowtt starts fresh from here and keeps only its memory.', divider: true })
  }, [addMessage, dropSession])

  return {
    messages,
    pendingAction,
    loading,
    confirming,
    activity,
    replying,
    steps,
    turnStartedAt,
    providerConfig,
    sendMessage,
    confirmAction,
    cancelAction,
    clearMessages,
    updateProviderConfig,
    editPendingAction,
    newTopic,
    sessionUsage,
    /** False until a kept chat has been read back, so the welcome screen doesn't flash first */
    restored,
    /** Whether this chat is kept in the browser (Claude page only) */
    kept: keepUid !== null,
    /** Set when the chat on screen came back from the browser: when its last message was */
    restoredFrom,
  }
}
