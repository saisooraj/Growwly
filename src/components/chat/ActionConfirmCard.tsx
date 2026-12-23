'use client'

import { useState } from 'react'
import type { PendingAction, ActionPayload, AddTransactionPayload, UpdateTransactionPayload, DeleteTransactionPayload } from '@/lib/ai/types'
import { Check, X, AlertTriangle, Pencil } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { SAVINGS_VEHICLES } from '@/lib/utils'
import { categoryLists } from '@/lib/ai/features/categories'
import { getCategoryDisplayName } from '@/lib/categoryIcons'
import { ACTION_FIELDS, fieldError, type ActionField, type OptionLists } from './actionFields'

interface Props {
  action: PendingAction
  onConfirm: () => void
  onCancel: () => void
  /** Replaces the pending action with the user's edited version; absent = no Edit button */
  onEdit?: (action: PendingAction) => void
  loading?: boolean
}

function displayValue(field: ActionField, value: unknown): string {
  if (value === undefined || value === null || value === '') return '—'
  if (field.kind === 'number') return `₹${Number(value).toLocaleString('en-IN')}`
  if (field.kind === 'date') return formatDateHuman(String(value))
  if (field.kind === 'checkbox') return value ? 'Yes' : 'No'
  return String(value)
}

// Edit form: one input per field, validated before it replaces the proposal
function EditForm({ action, onDone, onBack }: { action: PendingAction; onDone: (a: PendingAction) => void; onBack: () => void }) {
  const fields = ACTION_FIELDS[action.type] ?? []
  const settings = useAppStore(s => s.settings)
  const savingsGoals = useAppStore(s => s.savingsGoals)
  const [draft, setDraft] = useState<Record<string, unknown>>({ ...(action.payload as unknown as Record<string, unknown>) })
  const [error, setError] = useState<string | null>(null)

  const { categories, incomeCategories } = categoryLists(settings?.customCategories)
  const lists: OptionLists = {
    expenseCategories: categories,
    incomeCategories,
    vehicles: Array.from(new Set([...SAVINGS_VEHICLES.filter(v => v !== 'Gold'), ...(settings?.customSavingsVehicles ?? []), ...savingsGoals.map(g => g.name)])),
  }

  function done() {
    for (const f of fields) {
      const problem = fieldError(f, draft[f.key])
      if (problem) { setError(problem); return }
    }
    // Empty optional fields are dropped rather than saved as empty strings
    const payload = Object.fromEntries(Object.entries(draft).filter(([, v]) => v !== '' && v !== undefined))
    onDone({ ...action, payload: payload as unknown as ActionPayload, edited: true })
  }

  const inputStyle: React.CSSProperties = { width: '100%', padding: '7px 10px', fontSize: 13.5 }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, margin: '12px 0' }}>
      {fields.map(f => {
        const value = draft[f.key]
        const set = (v: unknown) => { setDraft(d => ({ ...d, [f.key]: v })); setError(null) }
        let input: React.ReactNode
        if (f.kind === 'select') {
          const options = f.options?.(lists, draft) ?? []
          const all = typeof value === 'string' && value && !options.includes(value) ? [value, ...options] : options
          input = (
            <select className="input" style={inputStyle} value={String(value ?? '')} onChange={e => set(e.target.value)}>
              {f.optional && <option value="">—</option>}
              {all.map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          )
        } else if (f.kind === 'checkbox') {
          input = <input type="checkbox" checked={!!value} onChange={e => set(e.target.checked)} />
        } else {
          input = (
            <input
              className="input"
              style={inputStyle}
              type={f.kind === 'number' ? 'number' : f.kind === 'date' ? 'date' : f.kind === 'month' ? 'month' : 'text'}
              inputMode={f.kind === 'number' ? 'decimal' : undefined}
              value={value === undefined || value === null ? '' : String(value)}
              onChange={e => set(f.kind === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)}
            />
          )
        }
        return (
          <label key={f.key} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-3)', width: 80, flexShrink: 0 }}>{f.label}</span>
            <span style={{ flex: 1, minWidth: 0 }}>{input}</span>
          </label>
        )
      })}
      {error && <div style={{ fontSize: 12.5, color: 'var(--bad-ink)' }}>{error}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={onBack} className="btn btn-secondary btn-sm">Back</button>
        <button onClick={done} className="btn btn-brand btn-sm" style={{ flex: 1 }}>Done</button>
      </div>
    </div>
  )
}

function formatDateHuman(dateStr: string): string {
  try {
    return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-IN', {
      day: 'numeric', month: 'long', year: 'numeric',
    })
  } catch {
    return dateStr
  }
}

function ActionDetails({ action }: { action: PendingAction }) {
  if (action.type === 'add_transaction') {
    const p = action.payload as AddTransactionPayload
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, margin: '12px 0' }}>
        <Row label="Type" value={p.type === 'income' ? '📈 Income' : '📉 Expense'} />
        <Row label="Category" value={getCategoryDisplayName(p.category) + (action.rule?.category === p.category ? ` · your rule for “${action.rule.match}”` : '')} />
        <Row label="Amount" value={`₹${p.amount.toLocaleString('en-IN')}`} highlight />
        <Row label="Date" value={formatDateHuman(p.date)} />
        {p.notes && <Row label="Notes" value={p.notes} />}
      </div>
    )
  }

  if (action.type === 'update_transaction') {
    const p = action.payload as UpdateTransactionPayload
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, margin: '12px 0' }}>
        {p.amount !== undefined && <Row label="New Amount" value={`₹${p.amount.toLocaleString('en-IN')}`} highlight />}
        {p.category !== undefined && <Row label="New Category" value={p.category} />}
        {p.date !== undefined && <Row label="New Date" value={formatDateHuman(p.date)} />}
        {p.notes !== undefined && <Row label="New Notes" value={p.notes} />}
      </div>
    )
  }

  if (action.type === 'delete_transaction') {
    const p = action.payload as DeleteTransactionPayload
    return (
      <div style={{
        margin: '12px 0',
        padding: '10px 12px',
        background: 'var(--bad-soft)',
        borderRadius: 12,
        color: 'var(--bad-ink)',
        fontSize: 13,
        display: 'flex', alignItems: 'center', gap: 8,
      }}>
        <AlertTriangle size={15} style={{ flexShrink: 0 }} />
        <span>This action cannot be undone. Will delete: <strong>{p.description}</strong></span>
      </div>
    )
  }

  // Edited by the user: show the values as they now stand
  const fields = ACTION_FIELDS[action.type]
  if (action.edited && fields) {
    const p = action.payload as unknown as Record<string, unknown>
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, margin: '12px 0' }}>
        {fields.filter(f => p[f.key] !== undefined).map(f => (
          <Row key={f.key} label={f.label} value={displayValue(f, p[f.key])} highlight={f.kind === 'number'} />
        ))}
      </div>
    )
  }

  // Every other action: the preview its proposal carries, minus the "Please confirm" line
  const lines = action.preview.split('\n').map(l => l.trim()).filter(l => l && !/^please confirm/i.test(l))
  if (!lines.length) return null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, margin: '12px 0', fontSize: 14, color: 'var(--text-2)', lineHeight: 1.5 }}>
      {lines.map((l, i) => <div key={i}>{l}</div>)}
    </div>
  )
}

function Row({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-3)', width: 80, flexShrink: 0 }}>{label}</span>
      <span style={{
        fontSize: 14, fontWeight: highlight ? 700 : 500,
        color: highlight ? 'var(--text)' : 'var(--text-2)',
      }}>{value}</span>
    </div>
  )
}

const ACTION_LABELS: Record<string, { title: string; confirmLabel: string; confirmStyle: 'brand' | 'danger' }> = {
  add_transaction:    { title: 'Add Transaction',    confirmLabel: 'Confirm & Add',    confirmStyle: 'brand' },
  update_transaction: { title: 'Update Transaction', confirmLabel: 'Confirm & Update', confirmStyle: 'brand' },
  delete_transaction: { title: 'Delete Transaction', confirmLabel: 'Confirm & Delete', confirmStyle: 'danger' },
  set_budget:         { title: 'Set Budget',         confirmLabel: 'Confirm & Set',    confirmStyle: 'brand' },
  create_goal:        { title: 'New Savings Goal',   confirmLabel: 'Confirm & Create', confirmStyle: 'brand' },
  create_project:     { title: 'New Project',        confirmLabel: 'Confirm & Create', confirmStyle: 'brand' },
  add_borrowing:      { title: 'Record Borrowing',   confirmLabel: 'Confirm & Add',    confirmStyle: 'brand' },
  add_upcoming:       { title: 'Add to Upcoming',    confirmLabel: 'Confirm & Add',    confirmStyle: 'brand' },
  savings_transfer:   { title: 'Savings Transfer',   confirmLabel: 'Confirm & Move',   confirmStyle: 'brand' },
  add_refund:         { title: 'Log Refund',         confirmLabel: 'Confirm & Log',    confirmStyle: 'brand' },
  add_task:           { title: 'Note in Plans',      confirmLabel: 'Confirm & Note',   confirmStyle: 'brand' },
}

export default function ActionConfirmCard({ action, onConfirm, onCancel, onEdit, loading }: Props) {
  const meta = ACTION_LABELS[action.type] ?? { title: 'Confirm Action', confirmLabel: 'Confirm', confirmStyle: 'brand' as const }
  const [editing, setEditing] = useState(false)
  const canEdit = !!onEdit && !!ACTION_FIELDS[action.type]

  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
      {/* Assistant avatar */}
      <div style={{
        width: 30, height: 30, borderRadius: '50%', flexShrink: 0, marginTop: 4,
        background: 'linear-gradient(140deg, var(--brand-2), var(--brand))',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 14, color: '#fff', fontWeight: 700,
      }}>
        ✦
      </div>

      <div style={{
        flex: 1, minWidth: 0,
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        borderRadius: '18px 18px 18px 4px',
        padding: '14px 16px',
        boxShadow: 'var(--elev)',
      }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <span style={{
            fontSize: 10.5, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase',
            color: 'var(--brand-ink)', background: 'var(--brand-soft)',
            padding: '2px 8px', borderRadius: 999,
          }}>
            Action Required
          </span>
        </div>

        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)', marginBottom: 2 }}>
          {meta.title}
        </div>

        {editing && onEdit ? (
          <EditForm
            action={action}
            onBack={() => setEditing(false)}
            onDone={edited => { onEdit(edited); setEditing(false) }}
          />
        ) : (
          <ActionDetails action={action} />
        )}

        {/* Buttons */}
        {!editing && <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
          <button
            onClick={onCancel}
            disabled={loading}
            className="btn btn-secondary btn-sm"
            style={{ display: 'flex', alignItems: 'center', gap: 5 }}
          >
            <X size={13} />
            Cancel
          </button>
          {canEdit && (
            <button
              onClick={() => setEditing(true)}
              disabled={loading}
              className="btn btn-secondary btn-sm"
              style={{ display: 'flex', alignItems: 'center', gap: 5 }}
            >
              <Pencil size={13} />
              Edit
            </button>
          )}
          <button
            onClick={onConfirm}
            disabled={loading}
            className={`btn btn-sm ${meta.confirmStyle === 'danger' ? 'btn-danger' : 'btn-brand'}`}
            style={{ display: 'flex', alignItems: 'center', gap: 5, flex: 1, justifyContent: 'center' }}
          >
            {loading ? (
              <span style={{
                width: 13, height: 13, borderRadius: '50%',
                border: '2px solid currentColor', borderTopColor: 'transparent',
                animation: 'gw-spin .7s linear infinite', display: 'inline-block',
              }} />
            ) : (
              <Check size={13} />
            )}
            {loading ? 'Processing…' : meta.confirmLabel}
          </button>
        </div>}
      </div>
    </div>
  )
}
