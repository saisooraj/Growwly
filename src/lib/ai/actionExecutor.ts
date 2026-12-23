import {
  addTransaction,
  updateTransaction,
  setTransactionsCategory,
  deleteTransaction,
  setBudget,
  addSavingsGoal,
  addProject,
  getUserAssets,
  updateAsset,
  addBorrowing,
  addUpcoming,
  addTask,
  getRefundsOf,
  setEmergencyFund,
  updateSavingsGoal,
} from '@/lib/firestore'
import { applyLink, removeLink, findLinkedAsset } from '@/lib/holdingLinks'
import { applyEfMove, efDiff, touchesEf } from '@/lib/efBalance'
import { useAppStore } from '@/store/appStore'
import { EF_NOT_READY, emergencyFundReady } from '@/store/liveDataStore'
import { EMERGENCY_FUND_VEHICLE } from '@/lib/utils'
import { getCategoryDisplayName } from '@/lib/categoryIcons'
import type { Transaction } from '@/types'
import type {
  PendingAction,
  AddTransactionPayload,
  UpdateTransactionPayload,
  DeleteTransactionPayload,
  SetBudgetPayload,
  CreateGoalPayload,
  CreateProjectPayload,
  AddBorrowingPayload,
  AddUpcomingPayload,
  SavingsTransferPayload,
  AddRefundPayload,
  AddTaskPayload,
} from './types'

export interface ActionResult {
  success: boolean
  message: string
  newTransactionId?: string
}

export async function executeAction(
  action: PendingAction,
  userId: string
): Promise<ActionResult> {
  switch (action.type) {
    case 'add_transaction': {
      const p = action.payload as AddTransactionPayload
      const id = await addTransaction(userId, {
        type: p.type,
        amount: p.amount,
        category: p.category,
        date: p.date,
        notes: p.notes ?? '',
      })
      return {
        success: true,
        message: `Added ${p.type} of ₹${p.amount.toLocaleString()} (${getCategoryDisplayName(p.category)}) on ${formatDate(p.date)}.`,
        newTransactionId: id,
      }
    }

    case 'update_transaction': {
      const p = action.payload as UpdateTransactionPayload
      const { id, description: _desc, ...fields } = p
      // An Emergency Fund transaction's amount lives in the fund's balance too
      const before = useAppStore.getState().transactions.find(t => t.id === id)
      const after = before ? { ...before, ...fields } as Transaction : null
      const efEdit = touchesEf(before) || touchesEf(after)
      if (efEdit && !emergencyFundReady()) return { success: false, message: EF_NOT_READY }
      await updateTransaction(id, fields)
      // Its refunds follow it to the new category, or they'd keep reducing the old one's total
      const strays = fields.category
        ? (await getRefundsOf(userId, id)).filter(r => r.type === 'refund' && r.category !== fields.category)
        : []
      if (fields.category && strays.length) await setTransactionsCategory(strays.map(r => r.id), fields.category)
      if (efEdit) {
        const { emergencyFund, settings } = useAppStore.getState()
        await applyEfMove(userId, emergencyFund, settings?.emergencyFundTarget ?? 0, efDiff(before, after))
      }
      // A linked transaction's amount lives inside its holding too (gold is tracked in grams, so skip it)
      const newAmount = (fields as { amount?: number }).amount
      if (typeof newAmount === 'number' && newAmount > 0) {
        const asset = findLinkedAsset(await getUserAssets(userId), id)
        const removed = asset && asset.kind !== 'gold_grams' ? removeLink(asset, id) : null
        if (asset && removed) {
          const result = applyLink({ ...asset, ...removed.patch }, { ...removed.restore, amount: newAmount }, removed.mode)
          if ('patch' in result) await updateAsset(asset.id, { ...removed.patch, ...result.patch })
        }
      }
      return { success: true, message: `Transaction updated successfully.${strays.length ? ` Its refund${strays.length > 1 ? 's' : ''} moved with it.` : ''}` }
    }

    case 'delete_transaction': {
      const p = action.payload as DeleteTransactionPayload
      // Deleting an Emergency Fund transaction moves the fund's balance back
      const doomed = useAppStore.getState().transactions.find(t => t.id === p.id)
      const efDel = touchesEf(doomed)
      if (efDel && !emergencyFundReady()) return { success: false, message: EF_NOT_READY }
      const asset = findLinkedAsset(await getUserAssets(userId), p.id)
      const removed = asset ? removeLink(asset, p.id) : null
      if (asset && removed) await updateAsset(asset.id, removed.patch)
      await deleteTransaction(p.id)
      if (efDel) {
        const { emergencyFund, settings } = useAppStore.getState()
        await applyEfMove(userId, emergencyFund, settings?.emergencyFundTarget ?? 0, efDiff(doomed, null))
      }
      return { success: true, message: `Deleted: ${p.description}` }
    }

    case 'set_budget': {
      const p = action.payload as SetBudgetPayload
      await setBudget(userId, p.month, p.category, p.amount)
      return {
        success: true,
        message: `Budget set: ${p.category} → ₹${p.amount.toLocaleString()} for ${p.month}.`,
      }
    }

    case 'create_goal': {
      const p = action.payload as CreateGoalPayload
      await addSavingsGoal(userId, {
        name: p.name,
        emoji: '🎯',
        targetAmount: p.targetAmount,
        currentAmount: 0,
        ...(p.targetDate ? { targetDate: p.targetDate } : {}),
      })
      return {
        success: true,
        message: `Goal "${p.name}" created — target ₹${p.targetAmount.toLocaleString()}.`,
      }
    }

    case 'create_project': {
      const p = action.payload as CreateProjectPayload
      await addProject(userId, {
        name: p.name,
        description: p.description ?? '',
        totalBudget: p.totalBudget,
        paid: 0,
        status: 'active',
        startDate: new Date().toISOString().slice(0, 10),
        ...(p.endDate ? { endDate: p.endDate } : {}),
      })
      return {
        success: true,
        message: `Project "${p.name}" created with ₹${p.totalBudget.toLocaleString()} budget.`,
      }
    }

    case 'add_borrowing': {
      const p = action.payload as AddBorrowingPayload
      await addBorrowing(userId, {
        type: p.type,
        person: p.person,
        amount: p.amount,
        description: p.description,
        date: p.date,
        repaidAmount: 0,
        status: 'pending',
        ...(p.dueDate ? { dueDate: p.dueDate } : {}),
      })
      return {
        success: true,
        message: `${p.type === 'lent' ? `Lent to ${p.person}` : `Borrowed from ${p.person}`}: ₹${p.amount.toLocaleString()}.`,
      }
    }

    case 'add_upcoming': {
      const p = action.payload as AddUpcomingPayload
      await addUpcoming(userId, {
        flowType: p.flowType,
        label: p.label,
        amount: p.amount,
        dueDate: p.dueDate,
        isRecurring: p.isRecurring,
        ...(p.flowType === 'savings'
          ? (p.savingsVehicle ? { savingsVehicle: p.savingsVehicle } : {})
          : (p.category ? { category: p.category } : {})),
      })
      return { success: true, message: `${p.label} (₹${p.amount.toLocaleString()}) added to Upcoming for ${formatDate(p.dueDate)}.` }
    }

    case 'savings_transfer': {
      // Same bookkeeping as the Savings tab of the add form: the transfer, then the emergency
      // fund balance and any goal named after the vehicle. Holding links stay a manual step.
      const p = action.payload as SavingsTransferPayload
      // Before anything is saved, so the transfer is never logged without the balance changing
      if (p.vehicle === EMERGENCY_FUND_VEHICLE && !emergencyFundReady()) return { success: false, message: EF_NOT_READY }
      const kind = p.direction === 'contribution' ? 'savings_contribution' : 'savings_withdrawal'
      const id = await addTransaction(userId, {
        type: 'transfer',
        transferKind: kind,
        savingsVehicle: p.vehicle,
        category: 'Other',
        amount: p.amount,
        date: p.date,
        notes: p.notes ?? '',
        tags: [],
        isRecurring: false,
      })
      const { emergencyFund, settings, savingsGoals } = useAppStore.getState()
      if (p.vehicle === EMERGENCY_FUND_VEHICLE) {
        const balance = emergencyFund?.currentBalance ?? 0
        const used = emergencyFund?.usedAmount ?? 0
        await setEmergencyFund(userId, {
          targetAmount: emergencyFund?.targetAmount ?? settings?.emergencyFundTarget ?? 0,
          currentBalance: p.direction === 'contribution' ? balance + p.amount : Math.max(0, balance - p.amount),
          usedAmount: p.direction === 'contribution' ? used : used + Math.min(p.amount, balance),
          lastUpdated: new Date().toISOString(),
        })
      }
      const goal = savingsGoals.find(g => g.name.trim().toLowerCase() === p.vehicle.trim().toLowerCase())
      if (goal) {
        const delta = p.direction === 'contribution' ? p.amount : -p.amount
        await updateSavingsGoal(goal.id, { currentAmount: Math.max(0, goal.currentAmount + delta) })
      }
      return {
        success: true,
        message: `${p.direction === 'contribution' ? 'Moved' : 'Took'} ₹${p.amount.toLocaleString()} ${p.direction === 'contribution' ? 'into' : 'out of'} ${p.vehicle}.`,
        newTransactionId: id,
      }
    }

    case 'add_refund': {
      // Same checks as logging a refund on the expense itself: never more than what's left
      const p = action.payload as AddRefundPayload
      const expense = useAppStore.getState().transactions.find(t => t.id === p.expenseId)
      if (!expense || expense.type !== 'expense') return { success: false, message: 'That expense was not found.' }
      const refunded = (await getRefundsOf(userId, expense.id)).reduce((s, t) => s + (t.type === 'refund' ? t.amount : 0), 0)
      const remaining = expense.amount - refunded
      if (p.amount > remaining) return { success: false, message: `Only ₹${Math.max(0, remaining).toLocaleString()} of that expense is left to refund.` }
      const id = await addTransaction(userId, {
        type: 'refund',
        refundOf: expense.id,
        category: expense.category,
        amount: p.amount,
        date: p.date,
        notes: p.notes ?? '',
        tags: [],
        isRecurring: false,
        ...(expense.projectId ? { projectId: expense.projectId } : {}),
      } as Omit<Transaction, 'id' | 'userId' | 'createdAt'>)
      return { success: true, message: `Refund of ₹${p.amount.toLocaleString()} logged against ${expense.category}.`, newTransactionId: id }
    }

    case 'add_task': {
      const p = action.payload as AddTaskPayload
      const now = new Date().toISOString()
      await addTask(userId, {
        title: p.title,
        kind: 'thought',
        stage: 'thinking',
        status: 'pending',
        tags: [],
        subtasks: [],
        stageAt: now.slice(0, 10),
        touchedAt: now,
        history: [{ at: now.slice(0, 10), text: 'Noted from AI chat' }],
        ...(p.note ? { note: p.note } : {}),
        ...(p.bringBackOn ? { revisitOn: p.bringBackOn } : {}),
      })
      return { success: true, message: `Noted in Plans: ${p.title}.` }
    }

    default:
      return { success: false, message: 'Unknown action type.' }
  }
}

function formatDate(dateStr: string): string {
  try {
    return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-IN', {
      day: 'numeric', month: 'short', year: 'numeric',
    })
  } catch {
    return dateStr
  }
}
