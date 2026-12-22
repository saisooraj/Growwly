'use client'

import { useRef, useState } from 'react'
import { format } from 'date-fns'
import toast from 'react-hot-toast'
import { Camera, ScanLine } from 'lucide-react'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import { useAiAction } from '@/hooks/useAi'
import { useAppStore } from '@/store/appStore'
import { resizeForUpload } from '@/lib/ocr/resizeImage'
import { imageForAi } from '@/lib/ai/local/runFeature'
import { categoryLists } from '@/lib/ai/features/categories'
import AddTransactionModal from '@/components/transactions/AddTransactionModal'
import type { ScannedReceipt } from '@/lib/ai/features/types'
import AiCard from './AiCard'

// Claude reads a receipt or payment screenshot and opens the add sheet filled in. Laptop only;
// the app's own bill scanner is unchanged.
export default function AiReceiptReader() {
  const settings = useAppStore(s => s.settings)
  const inputRef = useRef<HTMLInputElement>(null)
  const { busy, error, steps, usage, run } = useAiAction<ScannedReceipt>('scan_receipt')
  const [entry, setEntry] = useState<ScannedReceipt | null>(null)
  if (!LOCAL_AI) return null

  async function read(file: File | undefined) {
    if (!file) return
    if (!file.type.startsWith('image/')) { toast.error("That doesn't look like a photo"); return }
    const image = await imageForAi(await resizeForUpload(file))
    const result = await run({ today: format(new Date(), 'yyyy-MM-dd'), categories: categoryLists(settings?.customCategories).categories }, image)
    if (!result) return
    if (result.amount > 0) setEntry(result)
    else toast.error("Claude couldn't find a total on that photo")
  }

  return (
    <>
      <AiCard icon={ScanLine} title="Read a receipt" busy={busy} steps={steps} usage={usage} error={error}>
        <input ref={inputRef} type="file" accept="image/*" hidden onChange={e => { read(e.target.files?.[0]); e.target.value = '' }} />
        {!busy && (
          <button
            onClick={() => inputRef.current?.click()}
            onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); read(e.dataTransfer.files?.[0]) }}
            className="ai-drop"
          >
            <Camera size={20} style={{ color: 'var(--brand)' }} />
            <span style={{ fontSize: 13.5, fontWeight: 650, color: 'var(--text)' }}>Drop a bill or UPI screenshot</span>
            <span style={{ fontSize: 12, color: 'var(--text-3)' }}>or click to choose · Claude fills in the add sheet for you to check</span>
          </button>
        )}
      </AiCard>

      {entry && (
        <AddTransactionModal
          open
          onClose={() => setEntry(null)}
          initialTab={entry.type}
          initialPrefill={{ amount: entry.amount, category: entry.category, date: entry.date, notes: entry.merchant || undefined, source: 'scan' }}
        />
      )}
    </>
  )
}
