'use client'

import { Brain } from 'lucide-react'
import AiCard, { AiNote } from './AiCard'
import AiMemoryPanel from './AiMemoryPanel'

// Setup tab: what Groowtt remembers between chats, editable
export default function AiMemoryCard() {
  return (
    <AiCard icon={Brain} title="Groowtt's memory">
      <AiNote>
        What the chat remembers between conversations: your plans, things the app can&apos;t see, and how you like
        answers. It adds to this as you talk and checks your plans against your records later. Edit or remove anything.
        It&apos;s kept on this laptop and stays when you clear a chat.
      </AiNote>
      <AiMemoryPanel />
    </AiCard>
  )
}
