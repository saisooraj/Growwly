import { notFound } from 'next/navigation'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import AiHub from '@/components/ai/AiHub'

export const dynamic = 'force-dynamic'

// Growwly x Claude: laptop only. In a production build LOCAL_AI is false and this is a 404.
export default function AiPage() {
  if (!LOCAL_AI) notFound()
  return <AiHub />
}
