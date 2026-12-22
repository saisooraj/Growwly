'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { useData } from '@/hooks/useData'
import { useAppStore } from '@/store/appStore'
import { doc, getDoc, setDoc } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import LoadingScreen from '@/components/ui/LoadingScreen'
import LiveDataStatus from '@/components/ui/LiveDataStatus'
import { ConsentSheet } from '@/components/auth/AuthUI'

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  const router = useRouter()
  useData()

  const [privacyChecked, setPrivacyChecked] = useState(false)
  const [privacyAgreed, setPrivacyAgreed]   = useState(false)
  const [unreachable, setUnreachable]       = useState(false)   // the check failed for lack of a connection
  const [saving, setSaving]                 = useState(false)
  const initialized = useAppStore(s => s.initialized)

  useEffect(() => {
    if (!loading && !user) router.replace('/login')
  }, [user, loading])

  useEffect(() => {
    if (!user) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const check = () => {
      getDoc(doc(db, 'users', user.uid))
        .then(snap => {
          if (stopped) return
          setPrivacyAgreed(snap.exists() && !!snap.data()?.privacyAgreed)
          setPrivacyChecked(true)
        })
        .catch((err: { code?: string }) => {
          if (stopped) return
          // Couldn't ask: not knowing isn't the same as not agreed, so keep trying
          if (err?.code === 'unavailable') {
            setUnreachable(true)
            timer = setTimeout(check, 3000)
            return
          }
          setPrivacyAgreed(false)
          setPrivacyChecked(true)
        })
    }
    check()
    return () => { stopped = true; clearTimeout(timer) }
  }, [user?.uid])

  async function handleAgree() {
    if (!user) return
    setSaving(true)
    try {
      await setDoc(doc(db, 'users', user.uid), {
        privacyAgreed: true,
        privacyAgreedAt: new Date().toISOString(),
      }, { merge: true })
      setPrivacyAgreed(true)
    } finally {
      setSaving(false)
    }
  }

  if (loading || !user) return <LoadingScreen />
  // Offline with the data already on this device: open; the check goes on in the background
  if (!privacyChecked && !(unreachable && initialized)) return <><LoadingScreen /><LiveDataStatus /></>
  if (privacyChecked && !privacyAgreed) return <ConsentSheet onAgree={handleAgree} saving={saving} />

  return <>{children}<LiveDataStatus /></>
}
