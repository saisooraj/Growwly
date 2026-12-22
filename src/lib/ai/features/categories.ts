import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '@/lib/utils'

/** The category names Claude may pick from when it reads a sentence or a receipt. */
export function categoryLists(customCategories?: string[]) {
  return {
    categories: Array.from(new Set([...EXPENSE_CATEGORIES, ...(customCategories ?? [])])),
    incomeCategories: [...INCOME_CATEGORIES],
  }
}
