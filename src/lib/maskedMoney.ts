import { formatCurrency, formatCurrencyFull } from '@/lib/utils'
import { usePrivacy } from '@/store/privacyStore'

export const MONEY_MASK = '₹ ••••'

const hidden = () => usePrivacy.getState().masked

// Drop-in versions of formatCurrencyFull / formatCurrency that show "₹ ••••" while the app-wide
// "Hide amounts" switch is on. They read the switch when called, so the screen using them must
// subscribe to it (usePrivacy(s => s.masked)) to redraw when it flips.
export const formatCurrencyFullOrMask = (amount: number, currency?: string) =>
  hidden() ? MONEY_MASK : formatCurrencyFull(amount, currency)

export const formatCurrencyOrMask = (amount: number, currency?: string) =>
  hidden() ? MONEY_MASK : formatCurrency(amount, currency)
