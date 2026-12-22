'use client'

import { Toaster } from 'react-hot-toast'
import Cat, { useIsCat } from './Cat'

export default function AppToaster() {
  const cat = useIsCat()
  return (
    <Toaster
      position="top-right"
      containerStyle={{ top: 'calc(16px + env(safe-area-inset-top, 0px))' }}
      toastOptions={{
        duration: 2000,
        style: {
          borderRadius: '10px',
          background: 'var(--surface)',
          color: 'var(--text)',
          fontSize: '13px',
          border: '1px solid var(--border)',
          boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
        },
        success: { iconTheme: { primary: '#16a34a', secondary: '#fff' }, ...(cat && { icon: <Cat mood="head" size={26} /> }) },
        error:   { duration: 3500, iconTheme: { primary: '#dc2626', secondary: '#fff' }, ...(cat && { icon: <Cat mood="oops" size={30} /> }) },
      }}
    />
  )
}
