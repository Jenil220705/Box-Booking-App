import React, { useEffect, useRef, useState } from 'react'
import { AppProvider, useApp } from './context/AppContext'
import AuthPage from './components/AuthPage'
import Sidebar from './components/Sidebar'
import Navbar from './components/Navbar'
import Toast from './components/Toast'
import ExitModal from './components/ExitModal'
import SendConfirmModal from './components/SendConfirmModal'
import LoginCricketAnim from './components/LoginCricketAnim'
import BookingModal from './components/BookingModal'
import RecurModal from './components/RecurModal'
import CustModal from './components/CustModal'

import Dashboard from './pages/Dashboard'
import CalendarPage from './pages/CalendarPage'
import SlotsPage from './pages/SlotsPage'
import BookingsPage from './pages/BookingsPage'
import RecurringPage from './pages/RecurringPage'
import CustomersPage from './pages/CustomersPage'
import ReportsPage from './pages/ReportsPage'
import NotificationsPage from './pages/NotificationsPage'
import SettingsPage from './pages/SettingsPage'
import { supabase } from './supabase'
import { isIOS } from './utils/platform'
import ExpensesPage from './pages/ExpensesPage'

function AppShell() {
  const { currentPage, go, authed, authReady, sidebarOpen, setSidebarOpen, dark } = useApp()

  // Booking modal state
  const [bookingOpen, setBookingOpen] = useState(false)
  const [bookingEditId, setBookingEditId] = useState(null)
  const [bookingPrefillDate, setBookingPrefillDate] = useState(null)
  const [bookingPrefillFrom, setBookingPrefillFrom] = useState(null)

  // Recur modal state
  const [recurOpen, setRecurOpen] = useState(false)
  

const [recurEditData, setRecurEditData] = useState(null)

  // Customer modal state
  const [custOpen, setCustOpen] = useState(false)
  const [custEditId, setCustEditId] = useState(null)

  // Exit confirmation (Android back button while on the Dashboard)
  const [exitOpen, setExitOpen] = useState(false)

  // Cricket intro overlay: only after a fresh successful login (never on a
  // restored session / page refresh). The Dashboard loads underneath it.
  const [loginAnim, setLoginAnim] = useState(false)

  // Android hardware / gesture back:
  // - login animation → skip it
  // - any open modal → close it
  // - any other page → Dashboard
  // - Dashboard → ask "Exit app?" instead of closing instantly
  const backRef = useRef(null)
  backRef.current = () => {
    if (loginAnim) { setLoginAnim(false); return }
    if (exitOpen) { setExitOpen(false); return }
    if (bookingOpen) { setBookingOpen(false); return }
    if (recurOpen) { setRecurOpen(false); setRecurEditData(null); return }
    if (custOpen) { setCustOpen(false); return }
    if (sidebarOpen) { setSidebarOpen(false); return }
    if (currentPage !== 'dashboard') { go('dashboard'); return }
    setExitOpen(true)
  }

  // Mobile sidebar drawer: while open, freeze the page behind it so ONLY the
  // sidebar menu scrolls. Restored on close / logout / unmount, and closed
  // automatically if the window grows into the desktop layout.
  useEffect(() => {
    if (!sidebarOpen || !authed) return
    const html = document.documentElement
    const body = document.body
    html.classList.add('sb-lock')
    body.classList.add('sb-lock')
    const onResize = () => { if (window.innerWidth > 960) setSidebarOpen(false) }
    window.addEventListener('resize', onResize)
    return () => {
      html.classList.remove('sb-lock')
      body.classList.remove('sb-lock')
      window.removeEventListener('resize', onResize)
    }
  }, [sidebarOpen, authed, setSidebarOpen])

  useEffect(() => {
    let disposed = false
    let removeNative = null

    // Capacitor Android back button (hardware button / back gesture).
    // NOTE: the Android plugin also fires a DOM "backbutton" event on document
    // (which bubbles to window), so we deliberately listen on a different
    // event name for browser/test use to avoid handling one press twice.
    import('@capacitor/app')
      .then(({ App: CapApp }) => {
        if (disposed) return
        CapApp.addListener('backButton', () => backRef.current())
          .then(handle => {
            if (disposed) handle.remove()
            else removeNative = () => handle.remove()
          })
          .catch(() => {})
      })
      .catch(() => {})

    const onBack = () => backRef.current()
    window.addEventListener('sixyard-back', onBack)
    return () => {
      disposed = true
      window.removeEventListener('sixyard-back', onBack)
      if (removeNative) removeNative()
    }
  }, [])

  // iPhone/iPad status bar: dark icons on the light theme, light icons in dark
  // mode (the login screen is always the light blue/white theme). Web and
  // Android are intentionally untouched.
  useEffect(() => {
    if (!isIOS()) return
    let cancelled = false
    import('@capacitor/status-bar')
      .then(({ StatusBar, Style }) => {
        if (cancelled) return
        // Capacitor naming: Style.Dark = light text (for dark backgrounds),
        // Style.Light = dark text (for light backgrounds).
        const forDarkBackground = authed && dark
        StatusBar.setStyle({ style: forDarkBackground ? Style.Dark : Style.Light }).catch(() => {})
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [authed, dark])

  const exitApp = async () => {
    setExitOpen(false)
    try {
      const { App: CapApp } = await import('@capacitor/app')
      await CapApp.exitApp()
    } catch (e) {
      try { window.close() } catch (e2) {}
    }
  }

  // login state comes from the context (Supabase session)
  // Start the cricket intro as soon as Sign In is pressed; cancel it if the
  // credentials are rejected, and keep it for the Dashboard once auth succeeds.
  const handleLoginStart = () => { go('dashboard'); setLoginAnim(true) }
  const handleLoginFail = () => setLoginAnim(false)
  const handleLogin = () => setLoginAnim(true)
  const handleLogout = async () => {
    setLoginAnim(false)
    setSidebarOpen(false)
    await supabase.auth.signOut()
  }

  // Open booking modal: id=edit, date+from=prefill for quick book
  const openBookingModal = (id = null, date = null, from = null) => {
    setBookingEditId(id)
    setBookingPrefillDate(date)
    setBookingPrefillFrom(from)
    setBookingOpen(true)
  }

  const openRecurModal = (group = null) => {

  if (
    group &&
    group.gid
  ) {

    setRecurEditData(group)

  } else {

    setRecurEditData(null)

  }

  setRecurOpen(true)

}
  const openCustModal = () => { setCustEditId(null); setCustOpen(true) }
  const openEditCust = (id) => { setCustEditId(id); setCustOpen(true) }

  if (!authReady) {
    return (
      <>
        <div style={{display:'flex',alignItems:'center',justifyContent:'center',height:'100vh',color:'var(--tx3)',fontSize:'14px'}}>
          Loading…
        </div>
        <ExitModal open={exitOpen} onCancel={() => setExitOpen(false)} onExit={exitApp} />
      </>
    )
  }

  if (!authed) {
    return (
      <>
        <AuthPage onLogin={handleLogin} onLoginStart={handleLoginStart} onLoginFail={handleLoginFail} />
        <ExitModal open={exitOpen} onCancel={() => setExitOpen(false)} onExit={exitApp} />
      </>
    )
  }

  return (
    <>
      <div className="app">
  <Sidebar onLogout={handleLogout} />

  <div className="main">
    <Navbar />

    

      {currentPage === 'dashboard' && (
        <Dashboard
            onNewBooking={(id, date, from) => openBookingModal(id, date, from)}
          />
        
      )}

      {currentPage === 'calendar' && (
  <CalendarPage
      onNewBooking={(id, date) => openBookingModal(id, date)}
      onRecurring={openRecurModal}
    />
  
)}

      {currentPage === 'slots' && (
  <SlotsPage
      onNewBooking={(id, date, from) => openBookingModal(id, date, from)}
    />
)}

      {currentPage === 'bookings' && (
  <BookingsPage
      onNewBooking={(id) => openBookingModal(id)}
      onRecurring={openRecurModal}
    />
  
)}

      {currentPage === 'recurring' && (
  <RecurringPage
      onRecurring={openRecurModal}
    />
  
)}
      {currentPage === 'customers' && (
  <CustomersPage
      onAddCust={openCustModal}
      onEditCust={openEditCust}
    />
  
)}

      {currentPage === 'reports' && (
  <ReportsPage />
  
)}
      {currentPage === 'notifications' && (
  <NotificationsPage />
  
)}
      {currentPage === 'settings' && (
  <SettingsPage />
  
)}
      {currentPage === 'expenses' && (
  <ExpensesPage />
  
)}

    

  </div>
</div>

      <BookingModal
        open={bookingOpen}
        onClose={() => setBookingOpen(false)}
        editId={bookingEditId}
        prefillDate={bookingPrefillDate}
        prefillFrom={bookingPrefillFrom}
      />
      <RecurModal
  open={recurOpen}
  onClose={() => {

    setRecurOpen(false)

    setRecurEditData(null)

  }}

  editData={recurEditData}
/>
      <CustModal
        open={custOpen}
        onClose={() => setCustOpen(false)}
        editId={custEditId}
      />
      <ExitModal
        open={exitOpen}
        onCancel={() => setExitOpen(false)}
        onExit={exitApp}
      />
      <SendConfirmModal />
      <Toast />
      {loginAnim && <LoginCricketAnim onDone={() => setLoginAnim(false)} />}
    </>
  )
}

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  )
}
