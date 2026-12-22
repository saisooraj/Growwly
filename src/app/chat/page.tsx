'use client'

import AppShell from '@/components/layout/AppShell'
import ChatScreen from '@/components/chat/ChatScreen'

export default function ChatPage() {
  return (
    <AppShell title="Groowtt" fillPage>
      <ChatScreen engine="groq" />
    </AppShell>
  )
}
