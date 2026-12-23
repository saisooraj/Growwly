'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowLeft, ShieldCheck } from 'lucide-react'
import { useRouter } from 'next/navigation'

// The app's own colours (light/dark and accent are set on <html> before this page draws, even signed out)
const CARD: React.CSSProperties = {
  background: 'var(--surface)', borderRadius: 20, padding: '18px 18px 20px',
  boxShadow: '0 1px 2px rgba(28,27,24,0.05), 0 12px 32px -14px rgba(28,27,24,0.14)',
}
const H2: React.CSSProperties = { margin: '0 0 8px', fontSize: 15.5, fontWeight: 700, letterSpacing: '-0.01em', color: 'var(--text)' }
const STRONG: React.CSSProperties = { color: 'var(--text)', fontWeight: 600 }

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section style={CARD}>
      <h2 style={H2}>{title}</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>{children}</div>
    </section>
  )
}
const P = ({ children }: { children: ReactNode }) => <p style={{ margin: 0 }}>{children}</p>
const List = ({ children }: { children: ReactNode }) => (
  <ul style={{ margin: 0, paddingLeft: 20, listStyle: 'disc', display: 'flex', flexDirection: 'column', gap: 8 }}>{children}</ul>
)

// Every statement here describes what the code does. When a feature starts storing something new or
// calls another outside service, update this page, PRIVACY_NOTICE (lib/announcements) and lib/changelog.
export default function PrivacyPage() {
  const router = useRouter()

  function dismiss() {
    if (window.history.length <= 1) window.close()
    else router.back()
  }

  function handleAgree() {
    // Signal the sign-up form in the original tab to auto-check the privacy box.
    // The localStorage storage event fires in all OTHER open tabs.
    localStorage.setItem('gw_privacy_agreed', Date.now().toString())
    dismiss()
  }

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', color: 'var(--text)', padding: 'calc(env(safe-area-inset-top, 0px) + 16px) 16px calc(env(safe-area-inset-bottom, 0px) + 40px)' }}>
      <div style={{ maxWidth: 680, margin: '0 auto' }}>

        <button
          type="button"
          onClick={dismiss}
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

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 6 }}>
          <div style={{ width: 42, height: 42, borderRadius: 14, background: 'var(--brand-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <ShieldCheck size={20} style={{ color: 'var(--brand-ink)' }} />
          </div>
          <h1 className="page-title">Privacy Policy</h1>
        </div>
        <p style={{ margin: '0 0 24px', fontSize: 13, color: 'var(--text-3)', fontWeight: 500 }}>Last updated: 23 December 2026</p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 14, lineHeight: 1.6, color: 'var(--text-2)' }}>

          <Section title="In short">
            <List>
              <li>Your data is never sold, and there are no ads.</li>
              <li>Other users can&apos;t see it. The developer technically can, and the rules for that are below.</li>
              <li>Some features send part of your data to outside services. Each one is listed below, with what it gets.</li>
              <li>You can export or delete everything yourself, any time.</li>
            </List>
          </Section>

          <Section title="What Growwly stores">
            <List>
              <li><b style={STRONG}>Your money:</b> transactions and their notes, budgets, goals, projects, borrowings, bills, subscriptions, investments, loans, plans and scribbles.</li>
              <li><b style={STRONG}>People you add:</b> names and phone numbers you save as contacts, and names on borrowings, splits and scribbles.</li>
              <li><b style={STRONG}>Other details you choose to add:</b> health routines and logs, vehicles and odometer readings, your date of birth in the FIRE planner, and the stocks and funds you watch or hide on Market.</li>
              <li><b style={STRONG}>Your account:</b> your email or phone number, the name and photo from your Google account if you use one, when you joined and when you last opened the app.</li>
              <li><b style={STRONG}>Feedback you send,</b> with your name and email so we can reply.</li>
              <li><b style={STRONG}>How you use in-app announcements:</b> which ones you saw, tapped or closed.</li>
              <li><b style={STRONG}>Reminders and shortcuts:</b> if you turn them on, the address your browser gives us for notifications, and a scrambled copy of your iPhone shortcut&apos;s key.</li>
              <li><b style={STRONG}>Sign-in errors:</b> the error and your browser type, not linked to your account.</li>
            </List>
            <P>Bill photos you scan are not stored by Growwly.</P>
          </Section>

          <Section title="Where it is kept">
            <P>Your data is stored in Firebase, run by Google. Database rules let only your own account read or change your records. It is encrypted on the way and in storage, but not end to end, which is why the developer can technically reach it.</P>
            <P>The app runs on Vercel, so anything handled by our server, such as a chat question or a bill scan, passes through it.</P>
            <P>A copy is also kept on your device so the app opens quickly. Signing out deletes your financial records from it. A few preferences, such as the last tab you had open, may stay.</P>
          </Section>

          <Section title="Developer access">
            <P>
              As the developer and Firebase administrator, I have technical access to the underlying database. I can see your data, but I will not look at your financial records unless you have asked for support and given permission.
            </P>
            <P>The admin page I use to run the app shows names, emails, when people joined and were last active, and how many records they have. It never shows amounts, categories or notes.</P>
          </Section>

          <Section title="AI features">
            <List>
              <li><b style={STRONG}>Category suggestions</b> are on unless you turn them off. While you add or edit a transaction, or log a scribble, its note may be sent to Groq to suggest a category. Only the note and whether it is income or an expense are sent. If one of your category rules matches, nothing is sent. Turn this off in Settings, under Data &amp; privacy.</li>
              <li><b style={STRONG}>AI chat</b> runs only when you use it. It sends Groq your question and the earlier messages in that chat, with your monthly totals for up to six months, free cash, budgets, goals, projects, emergency fund, bills and income due soon, open borrowings with names, how much is waiting in Scribbles, and up to 90 days of transactions with their notes.</li>
              <li><b style={STRONG}>Bill scanning</b> runs only when you use it. It sends the photo to Groq to read it. If Groq is busy, it goes to OpenRouter instead, which passes it to a free AI model. Free models may keep what they receive, so crop out card numbers, account numbers and addresses first.</li>
            </List>
            <P>Some Claude features are being tried on the developer&apos;s own account only. They don&apos;t read anyone else&apos;s data.</P>
          </Section>

          <Section title="Other outside services">
            <List>
              <li><b style={STRONG}>Prices:</b> fund codes, stock symbols and the words you type when searching for a fund or stock go to mfapi.in, npsnav.in and Yahoo Finance. Your name and amounts are never sent.</li>
              <li><b style={STRONG}>News:</b> the For you headlines search Google News for the stocks and fund houses you hold, and for topics such as EPF or gold if you have them. Amounts are never sent. Overview shows these headlines too, unless you hide the News card or pick another topic.</li>
              <li><b style={STRONG}>Upstash:</b> counts how often our server is called, to block abuse such as guessing a PIN. It gets scrambled codes, never your name, email or address.</li>
              <li><b style={STRONG}>Google:</b> handles sign-in, and your browser loads the app&apos;s fonts from Google.</li>
              <li><b style={STRONG}>Notifications:</b> daily reminders go through your browser&apos;s notification service. They never include amounts.</li>
              <li><b style={STRONG}>WhatsApp:</b> opens with a ready-made message only when you tap Remind on a borrowing. You decide whether to send it.</li>
            </List>
            <P>Price and news requests come from our server, so those services don&apos;t learn who asked.</P>
          </Section>

          <Section title="What we don&apos;t do">
            <P>Your data is never sold or rented, and it is not used for advertising. There are no outside tracking or analytics tools in the app. We do count sign-ups, active users, records and announcement taps to understand how Growwly is being used.</P>
          </Section>

          <Section title="Your choices">
            <List>
              <li><b style={STRONG}>Get a copy:</b> Settings, Data &amp; privacy, Export a backup.</li>
              <li><b style={STRONG}>Delete everything:</b> Settings, Data &amp; privacy, Delete account. This removes your data and your login straight away. Sign-in error logs stay, as does a note if an admin ever blocked the account; neither holds financial data.</li>
            </List>
            <P>Anything already sent to an outside service follows that service&apos;s own policy, and deleting your account here doesn&apos;t reach it.</P>
            <P>
              Questions? Write to{' '}
              <a href="mailto:saisoorajpnair@gmail.com" style={{ color: 'var(--brand-ink)', fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 2 }}>
                saisoorajpnair@gmail.com
              </a>.
            </P>
          </Section>

          <Section title="Changes to this policy">
            <P>If this policy changes in a way that matters, you will see a notice in the app. Changes are also listed under <Link href="/changelog" style={{ color: 'var(--brand-ink)', fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 2 }}>What&apos;s new</Link>.</P>
          </Section>

        </div>

        <div style={{ marginTop: 28, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button
            type="button"
            onClick={handleAgree}
            className="pressable"
            style={{
              flex: '1 1 220px', height: 50, borderRadius: 16, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
              background: 'var(--brand)', color: '#fff', fontSize: 14.5, fontWeight: 700,
            }}
          >
            I Understand & Agree
          </button>
          <button
            type="button"
            onClick={dismiss}
            className="pressable"
            style={{
              flex: '1 1 220px', height: 50, borderRadius: 16, cursor: 'pointer', fontFamily: 'inherit',
              background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text-2)', fontSize: 14.5, fontWeight: 600,
            }}
          >
            Go Back
          </button>
        </div>

        <p style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-4)', margin: '18px 0 0' }}>
          Continuing to use Growwly means you accept this policy.
        </p>

      </div>
    </div>
  )
}
