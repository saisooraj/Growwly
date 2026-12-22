// The editable fields of each chat action, for the Edit form on the confirm card.

import type { ActionType } from '@/lib/ai/types'

export type FieldKind = 'number' | 'text' | 'date' | 'month' | 'select' | 'checkbox'

export interface OptionLists {
  expenseCategories: string[]
  incomeCategories: string[]
  vehicles: string[]
}

export interface ActionField {
  key: string
  label: string
  kind: FieldKind
  optional?: boolean
  /** For selects: the choices, which may depend on other values in the payload */
  options?: (lists: OptionLists, payload: Record<string, unknown>) => string[]
}

const categoryFor = (lists: OptionLists, p: Record<string, unknown>) =>
  p.type === 'income' || p.flowType === 'income' ? lists.incomeCategories : lists.expenseCategories

export const ACTION_FIELDS: Partial<Record<ActionType, ActionField[]>> = {
  add_transaction: [
    { key: 'type', label: 'Type', kind: 'select', options: () => ['expense', 'income'] },
    { key: 'amount', label: 'Amount', kind: 'number' },
    { key: 'category', label: 'Category', kind: 'select', options: categoryFor },
    { key: 'date', label: 'Date', kind: 'date' },
    { key: 'notes', label: 'Notes', kind: 'text', optional: true },
  ],
  update_transaction: [
    { key: 'amount', label: 'New amount', kind: 'number', optional: true },
    { key: 'category', label: 'New category', kind: 'select', optional: true, options: l => l.expenseCategories },
    { key: 'date', label: 'New date', kind: 'date', optional: true },
    { key: 'notes', label: 'New notes', kind: 'text', optional: true },
  ],
  set_budget: [
    { key: 'category', label: 'Category', kind: 'select', options: l => l.expenseCategories },
    { key: 'amount', label: 'Budget', kind: 'number' },
    { key: 'month', label: 'Month', kind: 'month' },
  ],
  create_goal: [
    { key: 'name', label: 'Name', kind: 'text' },
    { key: 'targetAmount', label: 'Target', kind: 'number' },
    { key: 'targetDate', label: 'By', kind: 'date', optional: true },
  ],
  create_project: [
    { key: 'name', label: 'Name', kind: 'text' },
    { key: 'totalBudget', label: 'Budget', kind: 'number' },
    { key: 'endDate', label: 'Ends', kind: 'date', optional: true },
    { key: 'description', label: 'Description', kind: 'text', optional: true },
  ],
  add_borrowing: [
    { key: 'type', label: 'Type', kind: 'select', options: () => ['lent', 'borrowed'] },
    { key: 'person', label: 'Person', kind: 'text' },
    { key: 'amount', label: 'Amount', kind: 'number' },
    { key: 'date', label: 'Date', kind: 'date' },
    { key: 'dueDate', label: 'Due', kind: 'date', optional: true },
    { key: 'description', label: 'For', kind: 'text', optional: true },
  ],
  add_upcoming: [
    { key: 'flowType', label: 'Type', kind: 'select', options: () => ['expense', 'income', 'savings'] },
    { key: 'label', label: 'Label', kind: 'text' },
    { key: 'amount', label: 'Amount', kind: 'number' },
    { key: 'dueDate', label: 'Due', kind: 'date' },
    { key: 'category', label: 'Category', kind: 'select', optional: true, options: categoryFor },
    { key: 'savingsVehicle', label: 'Into (savings)', kind: 'select', optional: true, options: l => l.vehicles },
    { key: 'isRecurring', label: 'Every month', kind: 'checkbox' },
  ],
  savings_transfer: [
    { key: 'direction', label: 'Direction', kind: 'select', options: () => ['contribution', 'withdrawal'] },
    { key: 'vehicle', label: 'Into / from', kind: 'select', options: l => l.vehicles },
    { key: 'amount', label: 'Amount', kind: 'number' },
    { key: 'date', label: 'Date', kind: 'date' },
    { key: 'notes', label: 'Notes', kind: 'text', optional: true },
  ],
  add_refund: [
    { key: 'amount', label: 'Refund', kind: 'number' },
    { key: 'date', label: 'Date', kind: 'date' },
    { key: 'notes', label: 'Notes', kind: 'text', optional: true },
  ],
  add_task: [
    { key: 'title', label: 'Thought', kind: 'text' },
    { key: 'note', label: 'Note', kind: 'text', optional: true },
    { key: 'bringBackOn', label: 'Bring back on', kind: 'date', optional: true },
  ],
}

/** The first problem with a value, or null if it's fine. */
export function fieldError(field: ActionField, value: unknown): string | null {
  const empty = value === undefined || value === null || value === ''
  if (empty) return field.optional || field.kind === 'checkbox' ? null : `${field.label} is required`
  switch (field.kind) {
    case 'number': return typeof value === 'number' && value > 0 && value <= 10_000_000 ? null : `${field.label} must be a positive amount`
    case 'date': return /^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? null : `${field.label} must be a date`
    case 'month': return /^\d{4}-\d{2}$/.test(String(value)) ? null : `${field.label} must be a month`
    default: return null
  }
}
