import React, { useState, useEffect, useCallback, useRef, Suspense, lazy } from 'react'
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom'
import Layout from './components/layout/Layout'
import LockScreen from './components/auth/LockScreen'

const Today = lazy(() => import('./pages/Today'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Clients = lazy(() => import('./pages/Clients'))
const ClientDetail = lazy(() => import('./pages/ClientDetail'))
const Cases = lazy(() => import('./pages/Cases'))
const Fees = lazy(() => import('./pages/Fees'))
const OfficeExpenses = lazy(() => import('./pages/OfficeExpenses'))
const Reports = lazy(() => import('./pages/Reports'))
const Calendar = lazy(() => import('./pages/Calendar'))
const Settings = lazy(() => import('./pages/Settings'))

export const App: React.FC = () => {
  const [isLocked, setIsLocked] = useState<boolean>(false)
  const [authChecked, setAuthChecked] = useState<boolean>(false)
  const [pinEnabled, setPinEnabled] = useState<boolean>(false)
  const [autoLockMinutes, setAutoLockMinutes] = useState<number>(15)
  const inactivityTimerRef = useRef<NodeJS.Timeout | null>(null)

  const loadAuthStatus = useCallback(async () => {
    try {
      const [locked, settings] = await Promise.all([
        window.api.auth.isLocked(),
        window.api.auth.getSettings()
      ])
      setIsLocked(Boolean(locked))
      setPinEnabled(Boolean(settings?.pinEnabled))
      setAutoLockMinutes(typeof settings?.autoLockMinutes === 'number' ? settings.autoLockMinutes : 15)
    } catch (err) {
      console.error('Failed to load auth status:', err)
    } finally {
      setAuthChecked(true)
    }
  }, [])

  useEffect(() => {
    loadAuthStatus()

    const handleAuthChange = () => {
      loadAuthStatus()
    }

    const handleManualLock = () => {
      window.api.auth.lock()
      setIsLocked(true)
    }

    window.addEventListener('app-auth-changed', handleAuthChange)
    window.addEventListener('app-lock-session', handleManualLock)
    const unsubscribeSystemLock = window.api.auth.onLocked(() => setIsLocked(true))

    return () => {
      unsubscribeSystemLock()
      window.removeEventListener('app-auth-changed', handleAuthChange)
      window.removeEventListener('app-lock-session', handleManualLock)
    }
  }, [loadAuthStatus])

  // Inactivity auto-lock timer
  useEffect(() => {
    if (!pinEnabled || autoLockMinutes <= 0 || isLocked) {
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current)
        inactivityTimerRef.current = null
      }
      return
    }

    const resetInactivityTimer = () => {
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current)
      }
      inactivityTimerRef.current = setTimeout(() => {
        window.api.auth.lock()
        setIsLocked(true)
      }, autoLockMinutes * 60 * 1000)
    }

    // Set initial timer
    resetInactivityTimer()

    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart']
    events.forEach((ev) => window.addEventListener(ev, resetInactivityTimer, { passive: true }))

    return () => {
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current)
      }
      events.forEach((ev) => window.removeEventListener(ev, resetInactivityTimer))
    }
  }, [pinEnabled, autoLockMinutes, isLocked])

  if (!authChecked) {
    return <div className="h-screen w-screen bg-[#0F1B2D]" />
  }

  if (isLocked) {
    return <LockScreen onUnlock={() => setIsLocked(false)} />
  }

  return (
    <HashRouter>
      <Suspense
        fallback={
          <div className="h-screen w-screen flex items-center justify-center bg-slate-100 text-slate-500 text-sm">
            Yükleniyor...
          </div>
        }
      >
        <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<Today />} />
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="clients" element={<Clients />} />
            <Route path="clients/:id" element={<ClientDetail />} />
            <Route path="cases" element={<Cases />} />
            <Route path="fees" element={<Fees />} />
            <Route path="office-expenses" element={<OfficeExpenses />} />
            <Route path="reports" element={<Reports />} />
            <Route path="calendar" element={<Calendar />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </HashRouter>
  )
}

export default App
