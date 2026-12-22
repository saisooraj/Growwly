import { notFound } from 'next/navigation'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import AppShell from '@/components/layout/AppShell'
import ChatScreen from '@/components/chat/ChatScreen'

export const dynamic = 'force-dynamic'

// Groowtt on the Claude CLI: laptop only. In a production build this is a 404; /chat stays on Groq.
export default function AiChatPage() {
  if (!LOCAL_AI) notFound()
  return (
    <AppShell title="Groowtt x Claude" fillPage>
      <ChatScreen engine="claude" />
    </AppShell>
  )
}
