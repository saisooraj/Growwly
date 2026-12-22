'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Sun, LayoutGrid, ArrowLeftRight, Landmark, Settings2, UserRound, Check, ArrowUp, MessageCircle, type LucideIcon } from 'lucide-react'
import AppShell from '@/components/layout/AppShell'
import CardErrorBoundary from '@/components/ui/CardErrorBoundary'
import ClaudeConnectorCard from '@/components/settings/ClaudeConnectorCard'
import { useAuth } from '@/context/AuthContext'
import { isOwner } from '@/lib/ai/owner'
import { fetchMemory } from '@/lib/ai/local/memoryClient'
import { loadChatbotSettings } from '@/lib/ai/chatbotSettings'
import { claudeModelLabel } from '@/lib/ai/local/models'
import { savedChatSummary, describeSavedChat, type SavedChatSummary } from '@/lib/ai/local/savedChat'
import AiProfileCard from './AiProfileCard'
import AiMemoryCard from './AiMemoryCard'
import { OPEN_COMMAND_EVENT } from './AiCommandBar'
import AiDailyInsights from './AiDailyInsights'
import AiAfford from './AiAfford'
import AiPaydayPlan from './AiPaydayPlan'
import AiMonthlyRecap from './AiMonthlyRecap'
import AiTransactionTools from './AiTransactionTools'
import AiReceiptReader from './AiReceiptReader'
import AiBudgetSuggestions from './AiBudgetSuggestions'
import AiSpendingExplanation from './AiSpendingExplanation'
import AiRecurringBills from './AiRecurringBills'
import AiGoalCoach from './AiGoalCoach'
import AiReminderDrafts from './AiReminderDrafts'
import AiNetWorthReview from './AiNetWorthReview'
import AiMarketDigest from './AiMarketDigest'
import AiFeedbackTriage from './AiFeedbackTriage'
import { AI_STYLES } from './aiStyles'
import Cat from '@/components/ui/Cat'

type TabId = 'today' | 'plan' | 'activity' | 'wealth' | 'setup'

const TABS: { id: TabId; label: string; icon: LucideIcon; note?: string }[] = [
  { id: 'today',    label: 'Today',    icon: Sun },
  { id: 'plan',     label: 'Plan',     icon: LayoutGrid, note: 'Uses the month selected in the header.' },
  { id: 'activity', label: 'Activity', icon: ArrowLeftRight },
  { id: 'wealth',   label: 'Wealth',   icon: Landmark },
  { id: 'setup',    label: 'Setup',    icon: Settings2 },
]
const TAB_KEY = 'growwly-ai-tab'

const QUICK = ['How am I doing this month?', 'Where can I cut back?', 'Am I on track for my goals?']

const card = (label: string, node: React.ReactNode) => <CardErrorBoundary label={label}>{node}</CardErrorBoundary>

function greeting(): string {
  const h = new Date().getHours()
  return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

// Everything Claude-powered, in one place: /ai, laptop only (the route 404s in production and the
// menu item only exists under `next dev`). One ask box up top, then the cards in tabs so only a
// few are on screen at a time. Every tab stays mounted, so switching never loses a result.
export default function AiHub() {
  const { user } = useAuth()
  const router = useRouter()
  const [tab, setTab] = useState<TabId>('today')
  const [ask, setAsk] = useState('')
  const [hello, setHello] = useState('')
  const [model, setModel] = useState('')
  const [hasProfile, setHasProfile] = useState(false)
  const [savedChat, setSavedChat] = useState<SavedChatSummary | null>(null)

  // Browser-only bits after mount (time of day, saved tab, settings), so the first render matches
  useEffect(() => {
    setHello(greeting())
    try {
      const saved = localStorage.getItem(TAB_KEY) as TabId | null
      if (saved && TABS.some(t => t.id === saved)) setTab(saved)
    } catch { /* storage blocked: start on Today */ }
  }, [])
  useEffect(() => {
    if (!user) return
    setModel(claudeModelLabel(loadChatbotSettings(user.uid).claudeModel))
    user.getIdToken().then(t => fetchMemory(t, user.uid))
      .then(m => setHasProfile(!!m.about.trim() || m.entries.length > 0))
      .catch(() => setHasProfile(false))
    setSavedChat(savedChatSummary(user.uid))
  }, [user, tab])

  const pick = (id: TabId) => {
    setTab(id)
    try { localStorage.setItem(TAB_KEY, id) } catch { /* not remembered, that's fine */ }
  }
  const toChat = (q: string) => { if (q.trim()) router.push(`/ai/chat?q=${encodeURIComponent(q.trim())}`) }
  const firstName = user?.displayName?.split(' ')[0]

  return (
    <AppShell title="Growwly x Claude">
      <style>{AI_STYLES}</style>
      <div className="anim-page" style={{ maxWidth: 1080, display: 'flex', flexDirection: 'column', gap: 22 }}>

        {/* Hero: one place to ask anything */}
        <div className="ai-hero">
          <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: 'radial-gradient(ellipse 70% 80% at 105% -20%, rgba(255,255,255,.18), transparent 60%)' }} />
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.1em', textTransform: 'uppercase', color: 'rgba(255,255,255,.7)' }}>
              Claude{model ? ` · ${model}` : ''}
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button onClick={() => pick('setup')} className="ai-hero-pill">
                {hasProfile ? <Check size={12} /> : <UserRound size={12} />} {hasProfile ? 'Knows you' : 'Tell Claude about you'}
              </button>
              <button onClick={() => window.dispatchEvent(new Event(OPEN_COMMAND_EVENT))} className="ai-hero-pill ai-kbd">⌘K</button>
            </div>
          </div>

          <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', gap: 12 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 'clamp(22px, 3.2vw, 28px)', fontWeight: 800, letterSpacing: '-0.03em', color: '#fff', lineHeight: 1.15, minHeight: '1.15em' }}>
              {hello && `${hello}${firstName ? `, ${firstName}` : ''}`}
            </div>
            <div style={{ fontSize: 13.5, color: 'rgba(255,255,255,.78)', marginTop: 4 }}>
              Ask anything about your money. Claude checks it against your real numbers.
            </div>
            </div>
            <Cat mood="chat" size={84} sticker />
          </div>

          <form
            onSubmit={e => { e.preventDefault(); toChat(ask) }}
            style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,.96)', borderRadius: 16, padding: '5px 5px 5px 16px', boxShadow: '0 10px 30px -12px rgba(0,0,0,.35)' }}
          >
            <input
              value={ask}
              onChange={e => setAsk(e.target.value)}
              placeholder="e.g. Why was last month so expensive?"
              style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', fontSize: 15, color: '#14151A', fontFamily: 'inherit', padding: '9px 0' }}
            />
            <button type="submit" aria-label="Ask Claude" disabled={!ask.trim()} style={{ width: 40, height: 40, borderRadius: 12, border: 'none', cursor: ask.trim() ? 'pointer' : 'default', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: ask.trim() ? 'var(--brand-deep)' : '#E6E4DA', color: ask.trim() ? '#fff' : '#8B8C92', transition: 'background .15s' }}>
              <ArrowUp size={17} />
            </button>
          </form>

          <div className="gw-hscroll" style={{ position: 'relative', display: 'flex', gap: 6, overflowX: 'auto' }}>
            {/* Back to the chat kept in this browser, as it was left */}
            {savedChat && (
              <button
                onClick={() => router.push('/ai/chat')}
                className="ai-hero-pill ai-hero-continue"
                title={savedChat.lastQuestion ? `Last asked: ${savedChat.lastQuestion}` : 'Open your saved chat'}
              >
                <MessageCircle size={12} /> Continue chat <span style={{ opacity: .7, fontWeight: 500 }}>· {describeSavedChat(savedChat)}</span>
              </button>
            )}
            {QUICK.map(q => <button key={q} onClick={() => toChat(q)} className="ai-hero-pill">{q}</button>)}
          </div>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="ai-tabs gw-hscroll" role="tablist">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => pick(id)} className="ai-tab">
                <Icon size={14} /> {label}
              </button>
            ))}
          </div>
          {/* Same height on every tab, so the cards below never jump */}
          <div style={{ fontSize: 12, color: 'var(--text-4)', minHeight: 16, paddingLeft: 4 }}>{TABS.find(t => t.id === tab)?.note ?? ''}</div>
        </div>

        <TabPanel id="today" tab={tab}>
          {card('AI insights', <AiDailyInsights />)}
          {card('Can I afford it', <AiAfford />)}
          {card('Payday plan', <AiPaydayPlan />)}
          {card('Monthly recap', <AiMonthlyRecap />)}
        </TabPanel>

        <TabPanel id="plan" tab={tab}>
          {card('Budget suggestions', <AiBudgetSuggestions />)}
          {card('Spending explained', <AiSpendingExplanation />)}
          {card('Goal coach', <AiGoalCoach />)}
          {card('Repeating bills', <AiRecurringBills />)}
        </TabPanel>

        <TabPanel id="activity" tab={tab}>
          {card('Transaction tools', <AiTransactionTools />)}
          {card('Receipt reader', <AiReceiptReader />)}
          {card('Reminder drafts', <AiReminderDrafts />)}
        </TabPanel>

        <TabPanel id="wealth" tab={tab}>
          {card('Net worth review', <AiNetWorthReview />)}
          {card('Market news', <AiMarketDigest />)}
        </TabPanel>

        <TabPanel id="setup" tab={tab}>
          {card('About you', <AiProfileCard />)}
          {card('Memory', <AiMemoryCard />)}
          {card('Claude connector', <ClaudeConnectorCard />)}
          {isOwner(user) && card('Feedback triage', <AiFeedbackTriage />)}
        </TabPanel>
      </div>

    </AppShell>
  )
}

function TabPanel({ id, tab, children }: { id: TabId; tab: TabId; children: React.ReactNode }) {
  const active = id === tab
  return (
    <div role="tabpanel" hidden={!active} className={active ? 'ai-grid2 gw-stagger' : 'ai-grid2'} style={{ marginTop: -10 }}>
      {children}
    </div>
  )
}
