'use client'

import { Fragment, useEffect, useRef, useState } from 'react'
import { Dialog, Transition } from '@headlessui/react'
import { Camera, Image as ImageIcon, X, AlertTriangle } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAppStore } from '@/store/appStore'
import AddTransactionModal from '@/components/transactions/AddTransactionModal'
import ConfirmSheet from '@/components/ui/ConfirmSheet'
import { ProgressBar } from '@/components/ui/ProgressBar'
import { resizeForUpload } from '@/lib/ocr/resizeImage'
import { authHeaders } from '@/lib/authFetch'
import { parseReceiptText } from '@/lib/ocr/receiptParser'
import { suggestCategoryFromText } from '@/lib/ocr/categoryKeywordMap'
import { findRule, rulesOf } from '@/lib/categoryRules'
import { findPossibleDuplicate } from '@/lib/ocr/duplicateCheck'
import type { BillReading } from '@/lib/ocr/readBill'
import type { Transaction } from '@/types'
import Cat, { CatOr } from '@/components/ui/Cat'

interface Props {
  open: boolean
  onClose: () => void
  initialBlob?: Blob | null
}

type Step = 'choose' | 'ocr' | 'confirm' | 'failed'

interface Prefill {
  amount?: number
  category?: string
  date?: string
  notes?: string
  source: 'scan' | 'share-target'
}

const MAX_IMAGE_BYTES = 12_000_000

export default function BillScannerModal({ open, onClose, initialBlob }: Props) {
  const transactions = useAppStore(s => s.transactions)

  const [step, setStep] = useState<Step>('choose')
  const [prefill, setPrefill] = useState<Prefill | null>(null)
  const [initialTab, setInitialTab] = useState<'expense' | 'income'>('expense')
  const [manualFallback, setManualFallback] = useState(false)
  const [duplicate, setDuplicate] = useState<Transaction | null>(null)
  const [duplicateAcknowledged, setDuplicateAcknowledged] = useState(false)
  // ConfirmSheet also calls onClose after a confirm; only a cancel should close the scanner
  const addingAnyway = useRef(false)
  // The scanned picture, shown as a thumbnail while reviewing what was read from it
  const [scanImage, setScanImage] = useState<string | null>(null)
  // The photo being read, and whether the last failure was the service being busy (not the photo)
  const lastScan = useRef<{ blob: Blob; source: 'scan' | 'share-target' } | null>(null)
  const [busy, setBusy] = useState(false)

  const cameraInputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  function reset() {
    setStep('choose')
    setPrefill(null)
    setInitialTab('expense')
    setManualFallback(false)
    setDuplicate(null)
    setDuplicateAcknowledged(false)
    setScanImage(null)
  }

  useEffect(() => () => { if (scanImage) URL.revokeObjectURL(scanImage) }, [scanImage])

  useEffect(() => {
    if (!open) {
      reset()
      return
    }
    if (initialBlob) runOcr(initialBlob, 'share-target')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialBlob])

  async function validateImage(file: File): Promise<boolean> {
    if (!file.type.startsWith('image/')) {
      toast.error("That doesn't look like an image")
      return false
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error('Image is too large (max 12MB)')
      return false
    }
    try {
      const bitmap = await createImageBitmap(file)
      bitmap.close()
    } catch {
      toast.error("This image looks corrupted — couldn't open it")
      return false
    }
    return true
  }

  async function handleFileSelected(file: File | undefined) {
    if (!file) return
    const ok = await validateImage(file)
    if (!ok) return
    runOcr(file, 'scan')
  }

  async function runOcr(blob: Blob, source: 'scan' | 'share-target') {
    setStep('ocr')
    setBusy(false)
    lastScan.current = { blob, source }
    setScanImage(URL.createObjectURL(blob))
    try {
      const upload = await resizeForUpload(blob)
      const formData = new FormData()
      formData.append('image', upload, 'receipt.jpg')

      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 45_000)
      let res: Response
      try {
        res = await fetch('/api/chat/scan-receipt', { method: 'POST', body: formData, signal: controller.signal, headers: await authHeaders() })
      } finally {
        clearTimeout(timeout)
      }
      if (!res.ok) {
        const body = await res.json().catch(() => null)
        console.error('[BillScanner] scan-receipt failed:', res.status, body)
        setBusy(body?.reason === 'busy' || res.status === 429)
        throw new Error('scan failed')
      }
      const { text, fields }: BillReading = await res.json()

      // What the model read off the bill; from the plain text only if it sent nothing else
      const parsed = fields ?? parseReceiptText(text)
      // The user's own rule (on the merchant name) beats the built-in keyword guess
      const rule = parsed.merchant ? findRule(parsed.merchant, parsed.type, rulesOf(useAppStore.getState().settings)) : null
      const category = rule?.category ?? suggestCategoryFromText(parsed.merchant, text, parsed.type)

      setPrefill({
        amount: parsed.amount ?? undefined,
        category,
        date: parsed.date ?? undefined,
        notes: parsed.merchant ?? undefined,
        source,
      })
      setInitialTab(parsed.type)
      setManualFallback(false)

      setDuplicate(
        parsed.amount != null && parsed.date != null
          ? findPossibleDuplicate({ amount: parsed.amount, category, date: parsed.date, merchant: parsed.merchant }, transactions)
          : null
      )
      setDuplicateAcknowledged(false)
      setStep('confirm')
    } catch {
      setStep('failed')
    }
  }

  function handleEnterManually() {
    setPrefill(null)
    setManualFallback(true)
    setStep('confirm')
  }

  const sheetOpen = open && (step === 'choose' || step === 'ocr' || step === 'failed')
  const showDuplicateGate = step === 'confirm' && !!duplicate && !duplicateAcknowledged && !manualFallback
  const showAddModal = step === 'confirm' && !showDuplicateGate

  return (
    <>
      <Transition appear show={sheetOpen} as={Fragment}>
        <Dialog as="div" style={{ position: 'relative', zIndex: 50 }} onClose={onClose}>
          <Transition.Child
            as={Fragment}
            enter="ease-out-strong duration-200" enterFrom="opacity-0" enterTo="opacity-100"
            leave="ease-out-strong duration-150" leaveFrom="opacity-100" leaveTo="opacity-0"
          >
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(4px)' }} />
          </Transition.Child>

          <div style={{ position: 'fixed', inset: 0, overflowY: 'auto', overscrollBehavior: 'contain' }}>
            <div style={{ display: 'flex', minHeight: '100%', justifyContent: 'center' }} className="items-end lg:items-center lg:p-4">
              <Transition.Child
                as={Fragment}
                enter="ease-drawer duration-300"
                enterFrom="opacity-0 translate-y-full lg:translate-y-4 lg:opacity-0"
                enterTo="opacity-100 translate-y-0"
                leave="ease-out-strong duration-200"
                leaveFrom="opacity-100 translate-y-0"
                leaveTo="opacity-0 translate-y-full lg:translate-y-4 lg:opacity-0"
              >
                <Dialog.Panel
                  className="rounded-t-3xl lg:rounded-3xl max-w-[420px] sm:max-w-[640px] lg:max-w-[420px]"
                  style={{
                    width: '100%',
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    boxShadow: 'var(--shadow-lg)',
                    overflow: 'hidden',
                    display: 'flex', flexDirection: 'column',
                    maxHeight: '92dvh',
                  }}
                >
                  <div className="lg:hidden" style={{ display: 'flex', justifyContent: 'center', paddingTop: 10, paddingBottom: 4, flexShrink: 0 }}>
                    <div style={{ width: 36, height: 4, borderRadius: 999, background: 'var(--border-strong)', opacity: 0.6 }} />
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 20px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
                    <Dialog.Title style={{ fontSize: 15, fontWeight: 600, color: 'var(--text)' }}>
                      {step === 'ocr' ? 'Reading bill…' : step === 'failed' ? (busy ? 'Scanner is busy' : "Couldn't read image") : 'Scan / Upload Bill'}
                    </Dialog.Title>
                    <button
                      onClick={onClose}
                      style={{ padding: 6, borderRadius: 8, color: 'var(--text-3)', background: 'none', border: 'none', cursor: 'pointer' }}
                      onMouseEnter={e => (e.currentTarget.style.background = 'var(--surface-2)')}
                      onMouseLeave={e => (e.currentTarget.style.background = 'none')}
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {step === 'choose' && (
                      <>
                        <Cat mood="receipt" size={112} style={{ alignSelf: 'center' }} />
                        <button
                          type="button"
                          onClick={() => cameraInputRef.current?.click()}
                          className="btn-brand"
                          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '14px 16px', fontSize: 14 }}
                        >
                          <Camera size={17} /> Take Photo
                        </button>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="btn"
                          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '14px 16px', fontSize: 14 }}
                        >
                          <ImageIcon size={17} /> Choose Image
                        </button>
                        <p style={{ fontSize: 12, color: 'var(--text-3)', textAlign: 'center', margin: 0 }}>
                          Tip: on your phone, you can also share a payment screenshot to Growwly directly from Photos.
                        </p>
                        <input
                          ref={cameraInputRef}
                          type="file"
                          accept="image/*"
                          capture="environment"
                          style={{ display: 'none' }}
                          onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; handleFileSelected(f) }}
                        />
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; handleFileSelected(f) }}
                        />
                      </>
                    )}

                    {step === 'ocr' && (
                      <div style={{ padding: '12px 0 4px' }}>
                        <Cat mood="receipt" size={112} style={{ margin: '0 auto 14px' }} />
                        <ProgressBar indeterminate label="Reading image…" />
                      </div>
                    )}

                    {step === 'failed' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center', textAlign: 'center', padding: '8px 0' }}>
                        <CatOr mood="oops" size={112}><div style={{ width: 44, height: 44, borderRadius: 12, background: 'var(--bad-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <AlertTriangle size={20} style={{ color: 'var(--bad-ink)' }} />
                        </div></CatOr>
                        <p style={{ fontSize: 13.5, color: 'var(--text-2)', margin: 0 }}>
                          {busy
                            ? 'Too many bills are being read right now. Your photo is fine: try again in a minute, or enter it manually.'
                            : <>We couldn&rsquo;t read this image. You can try another photo or enter the transaction manually.</>}
                        </p>
                        <div style={{ display: 'flex', gap: 8, width: '100%' }}>
                          <button type="button" className="btn" style={{ flex: 1 }} onClick={() => { if (busy && lastScan.current) void runOcr(lastScan.current.blob, lastScan.current.source); else setStep('choose') }}>Try Again</button>
                          <button type="button" className="btn-brand" style={{ flex: 1 }} onClick={handleEnterManually}>Enter Manually</button>
                        </div>
                      </div>
                    )}
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>

      <ConfirmSheet
        open={showDuplicateGate}
        title="Possible duplicate"
        message={duplicate ? `A similar transaction already exists: ₹${duplicate.amount} · ${duplicate.category} on ${duplicate.date}.` : ''}
        confirmLabel="Add Anyway"
        onConfirm={() => { addingAnyway.current = true; setDuplicateAcknowledged(true) }}
        onClose={() => { if (addingAnyway.current) addingAnyway.current = false; else onClose() }}
      />

      <AddTransactionModal
        open={showAddModal}
        onClose={onClose}
        initialTab={initialTab}
        initialPrefill={prefill}
        scanImage={scanImage}
        onRescan={() => { setPrefill(null); setDuplicate(null); setStep('choose') }}
      />
    </>
  )
}
