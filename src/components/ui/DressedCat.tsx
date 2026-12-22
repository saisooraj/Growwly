'use client'

import toast from 'react-hot-toast'
import { useAuth } from '@/context/AuthContext'
import { useAppStore } from '@/store/appStore'
import { setUserSettings } from '@/lib/firestore'
import { OUTFITS, OUTFITS_READY } from '@/lib/catOutfits'
import Cat, { type CatProps } from './Cat'

/** The cat in the outfit the user picked, or its usual self when none is worn */
export default function DressedCat(props: CatProps) {
  const worn = useAppStore(s => s.settings?.catOutfit)
  const outfit = OUTFITS_READY && OUTFITS.some(o => o.id === worn) ? worn : undefined
  return <Cat {...props} outfit={outfit} />
}

/** Wear an outfit ('' takes it off). Shows at once, and goes back if it can't be saved. */
export function useWearOutfit() {
  const { user } = useAuth()
  return async (id: string) => {
    const { settings, setSettings } = useAppStore.getState()
    if (!user || !settings) return
    const before = settings.catOutfit ?? ''
    if (before === id) return
    setSettings({ ...settings, catOutfit: id })
    try {
      await setUserSettings(user.uid, { catOutfit: id })
    } catch {
      const now = useAppStore.getState().settings
      // Only undo our own change: another outfit may have been picked meanwhile
      if (now?.catOutfit === id) setSettings({ ...now, catOutfit: before })
      toast.error('Couldn’t save the outfit')
    }
  }
}
