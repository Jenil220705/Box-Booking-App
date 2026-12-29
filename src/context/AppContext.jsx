import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { isIOS, openExternal } from '../utils/platform'
import { supabase } from '../supabase'
import { TODAY, hhmm, bookingLiveStatus, endDateOf, deviceName, ensureTemplateHours } from '../utils/helpers'

// Quick-add durations shown in the booking form (hours, 1-5). Editable in Settings.
export const DEFAULT_QUICK_ADD = [1, 2, 3, 4, 5]
const QUICK_ADD_KEY = 'hz_quick_add_hours'

const cleanQuickAdd = (v) => {
  let arr = v
  if (typeof v === 'string') arr = v.split(',')
  if (!Array.isArray(arr)) return null
  const out = [...new Set(
    arr.map(n => Math.floor(Number(n))).filter(n => n >= 1 && n <= 5)
  )].sort((a, b) => a - b)
  return out.length ? out : null
}

const readLocalQuickAdd = () => {
  try { return cleanQuickAdd(JSON.parse(localStorage.getItem(QUICK_ADD_KEY) || 'null')) } catch (e) { return null }
}

const writeLocalQuickAdd = (arr) => {
  try { localStorage.setItem(QUICK_ADD_KEY, JSON.stringify(arr)) } catch (e) {}
}

// Last known expenses are cached on the device so a temporary network/Supabase
// hiccup on refresh never makes saved expenses disappear from the screen.
const EXPENSES_CACHE_KEY = 'sy_expenses_cache'
const readLocalExpenses = () => {
  try {
    const v = JSON.parse(localStorage.getItem(EXPENSES_CACHE_KEY) || 'null')
    return Array.isArray(v) ? v : null
  } catch (e) { return null }
}
const writeLocalExpenses = (arr) => {
  try { localStorage.setItem(EXPENSES_CACHE_KEY, JSON.stringify(arr || [])) } catch (e) {}
}

const DEFAULT_WA_TEMPLATE = `Hello {name},

🏏 *{ground}*

Booking Confirmed ✅

📅 Date: {date}
⏰ Time: {from} – {to}
⏱ Hours: {hours}

Please arrive 10 mins early.
📍 {address}

_{ground} Admin_`

const DEFAULT_RECUR_WA_TEMPLATE = `Hello {name},

🏏 *{ground}*

Your recurring booking is confirmed ✅

🗓 Days: {days}
🕒 Time: {from} - {to}
⏱ Hours: {hours}
📆 Weeks: {weeks}

{dates}

📍 {address}

Thank you ❤️`

const DEFAULT_SMS_TEMPLATE = `Hi {name}, {ground} booking confirmed! Date: {date}, Time: {from}-{to}. Arrive 10 mins early. {address}`

const AppContext = createContext(null)

// Keep the previous array/object when a refresh returns identical data, so
// the 15-second fallback sync does not re-render the app (or reset open forms)
// when nothing changed on the other device.
const sameJson = (a, b) => {
  try { return JSON.stringify(a) === JSON.stringify(b) } catch (e) { return false }
}
const setIfChanged = (setter, next) => setter(prev => (sameJson(prev, next) ? prev : next))

// Update booking statuses in small batches so a large .in() list never breaks.
const chunkIds = (ids, size = 100) => {
  const out = []
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size))
  return out
}

export function AppProvider({ children }) {
  const [bookings, setBookings] = useState([])
  const [customers, setCustomers] = useState([])
  const [boxes, setBoxes] = useState([])
  const [expenses, setExpenses] = useState(() => readLocalExpenses() || [])
  const [expensesError, setExpensesError] = useState('')
  const [recurGroups, setRecurGroups] = useState([])
  const [notifs, setNotifs] = useState([])
  const [slotsFilter, setSlotsFilter] = useState('all')
  const [slotsDate, setSlotsDate] = useState('')
  const [bookingsFilterDate, setBookingsFilterDate] = useState('')
  const [cfg, setCfg] = useState({
    ground: 'SixYard Box Cricket',
    address: '',
    contact: '',
    // Ground is open 24/7 (Settings shows a fixed "Open 24/7" badge)
    opens: '00:00',
    closes: '23:59',
    waTmpl: DEFAULT_WA_TEMPLATE,
    recurWaTmpl: DEFAULT_RECUR_WA_TEMPLATE,
    smsTmpl: DEFAULT_SMS_TEMPLATE,
    quickAddHours: readLocalQuickAdd() || DEFAULT_QUICK_ADD
  })
  const [dark, setDark] = useState(() => {
    try { return localStorage.getItem('hz_dark') === '1' } catch (e) { return false }
  })
  const [currentPage, setCurrentPage] = useState('dashboard')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [toast, setToast] = useState({ show: false, msg: '', type: 's' })
  const [calM, setCalM] = useState(new Date().getMonth())
  const [calY, setCalY] = useState(new Date().getFullYear())
  // iPhone/iPad: pending "send confirmation" prompt (WhatsApp / SMS) after a booking
  const [sendPrompt, setSendPrompt] = useState(null)
  const closeSendPrompt = useCallback(() => setSendPrompt(null), [])

  // Called after a booking is saved.
  //  - Android / web: opens WhatsApp, then SMS (same automatic flow as before).
  //  - iOS: shows the Send confirmation sheet (one tap for WhatsApp, one for SMS)
  //    because iOS suspends the app as soon as WhatsApp opens.
  const sendConfirmation = useCallback((payload) => {
    if (!payload) return
    if (isIOS()) {
      setSendPrompt({ name: payload.name || '', waUrl: payload.waUrl || '', smsUrl: payload.smsUrl || '' })
      return
    }
    if (payload.waUrl) setTimeout(() => openExternal(payload.waUrl), 300)
    if (payload.smsUrl) setTimeout(() => openExternal(payload.smsUrl), 900)
  }, [])

  // ---------- login state (single source of truth) ----------
  const [authed, setAuthed] = useState(false)
  const [authReady, setAuthReady] = useState(false)

  useEffect(() => {
    let alive = true
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!alive) return
      setAuthed(!!session)
      setAuthReady(true)
    })
    // only set state here - never call supabase inside this callback
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthed(!!session)
      setAuthReady(true)
    })
    return () => { alive = false; data.subscription.unsubscribe() }
  }, [])

  // ---------- loaders ----------
  // Wrapped in useCallback (they only touch stable setters + module helpers) so
  // the context value below can be memoised and children don't re-render for
  // nothing when a poll returns the same data.
  const loadBookings = useCallback(async () => {
    const { data, error } = await supabase.from('bookings').select('*')
    if (error || !data) {
      console.error('Load bookings failed', error)
      return
    }

    // Live, time-based status: pending until the booking's end time, then
    // completed (overnight bookings end on the next day, handled by
    // bookingLiveStatus). Cancelled bookings stay cancelled.
    const now = new Date()
    const live = data.map(b => ({ row: b, status: bookingLiveStatus(b, now) }))

    // Keep the database in sync with the real time:
    //  - bookings whose time is over become completed
    //  - future bookings wrongly stored as completed go back to pending
    const toCompleted = live
      .filter(x => x.status === 'completed' && x.row.status !== 'completed')
      .map(x => x.row.id)
    const toPending = live
      .filter(x => x.status === 'pending' && x.row.status === 'completed')
      .map(x => x.row.id)

    for (const ids of chunkIds(toCompleted)) {
      const { error: err } = await supabase
        .from('bookings')
        .update({ status: 'completed' })
        .in('id', ids)
      if (err) console.error('Auto-complete failed', err)
    }
    for (const ids of chunkIds(toPending)) {
      const { error: err } = await supabase
        .from('bookings')
        .update({ status: 'pending' })
        .in('id', ids)
      if (err) {
        // Older databases may only accept 'confirmed' for an upcoming booking.
        // The screen still shows pending because the status is time-based.
        const retry = await supabase
          .from('bookings')
          .update({ status: 'confirmed' })
          .in('id', ids)
        if (retry.error) console.error('Auto-pending failed', err, retry.error)
      }
    }

    setIfChanged(setBookings, live.map(({ row: b, status }) => ({
      id: b.id,
      name: b.customer_name,
      phone: b.phone,
      date: b.booking_date,
      booking_date: b.booking_date,
      from: hhmm(b.start_time),
      start_time: hhmm(b.start_time),
      to: hhmm(b.end_time),
      end_time: hhmm(b.end_time),
      end_date: endDateOf(b.booking_date, hhmm(b.start_time), hhmm(b.end_time)),
      status,
      amount: b.amount,
      rate_per_hour: b.rate_per_hour,
      box_id: String(b.box_id),
      recurring_group_id: b.recurring_group_id
    })))
    window.dispatchEvent(new Event('booking-updated'))
  }, [])

  const loadCustomers = useCallback(async () => {
    const { data, error } = await supabase.from('customers').select('*')
    const { data: bookingsData } = await supabase.from('bookings').select('phone')
    if (error || !data) {
      console.error('Load customers failed', error)
      return
    }

    const bookingCountMap = {}
    ;(bookingsData || []).forEach(b => {
      bookingCountMap[b.phone] = (bookingCountMap[b.phone] || 0) + 1
    })

    setIfChanged(setCustomers, data.map(c => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      notes: c.notes || '',
      cnt: c.cnt || 0, // lifetime
      active_count: bookingCountMap[c.phone] || 0, // current
      last: c.last || '-'
    })))
  }, [])

  const loadBoxes = useCallback(async () => {
    const { data, error } = await supabase.from('boxes').select('*').order('created_at', { ascending: true })
    if (error) { console.error('Load boxes failed', error); return }
    if (data) setIfChanged(setBoxes, data)
  }, [])

  const loadExpenses = useCallback(async () => {
    const { data, error } = await supabase
      .from('expenses')
      .select('*')
      .order('id', { ascending: true })
    if (error) {
      console.error('Load expenses failed', error)
      setExpensesError(error.message || 'Could not load expenses')
      // keep showing the device cache rather than wiping expenses to empty
      const cached = readLocalExpenses()
      if (cached && cached.length) setExpenses(cached)
      return false
    }
    setExpensesError('')
    const list = data || []
    setIfChanged(setExpenses, list)
    writeLocalExpenses(list)
    return true
  }, [])

  const loadRecurring = useCallback(async () => {
    const { data, error } = await supabase
      .from('recurring_groups')
      .select(`*, boxes(name)`)
    if (error || !data) { console.error(error); return }

    const dn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    setIfChanged(setRecurGroups, data.map(r => ({
      gid: r.id,
      name: r.customer_name,
      phone: r.phone,
      box: r.boxes?.name || '-',
      days: (r.days || []).map(d => dn[d]),
      from: hhmm(r.start_time),
      to: hhmm(r.end_time),
      weeks: r.weeks,
      rate: r.rate_per_hour,
      created: (r.days || []).length * r.weeks,
      created_at: r.created_at,
      createdOn: new Date(r.created_at).toLocaleDateString('en-IN')
    })))
  }, [])

  const loadNotifications = useCallback(async () => {
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)
    if (error || !data) { console.error('Load notifications failed', error); return }
    setIfChanged(setNotifs, data.map(n => ({
      id: n.id,
      title: n.title,
      msg: n.msg,
      type: n.type,
      read: n.is_read,
      created_at: n.created_at
    })))
  }, [])

  const loadSettings = useCallback(async () => {
    const { data, error } = await supabase
      .from('app_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle()
    if (error || !data) { if (error) console.error('Load settings failed', error); return }
    const dbQuickAdd = cleanQuickAdd(data.quick_add_hours)
    if (dbQuickAdd) writeLocalQuickAdd(dbQuickAdd)
    const quickAddHours = dbQuickAdd || readLocalQuickAdd() || DEFAULT_QUICK_ADD
    // Migrate the old default ground name saved in the database to SixYard
    const rawGround = (data.ground_name || '').trim()
    const oldBrand = /^hitzone(\s+box\s+cricket)?$/i.test(rawGround)
    const groundName = oldBrand ? 'SixYard Box Cricket' : (data.ground_name || 'SixYard Box Cricket')
    if (oldBrand) {
      supabase.from('app_settings').update({ ground_name: groundName }).eq('id', 1).then(() => {})
    }
    setCfg(prev => {
      const next = {
        ...prev,
        ground: groundName,
        address: data.address || '',
        contact: data.contact || '',
        opens: data.opens || '00:00',
        closes: data.closes || '23:59',
        // Saved templates from before v5 may not have the Hours line yet
        waTmpl: ensureTemplateHours(data.wa_tmpl || DEFAULT_WA_TEMPLATE),
        recurWaTmpl: ensureTemplateHours(data.recur_wa_tmpl || DEFAULT_RECUR_WA_TEMPLATE),
        smsTmpl: data.sms_tmpl || DEFAULT_SMS_TEMPLATE,
        quickAddHours
      }
      return sameJson(prev, next) ? prev : next
    })
  }, [])

  // load everything after login, wipe everything after logout
  useEffect(() => {
    if (!authReady) return
    if (!authed) {
      setBookings([]); setCustomers([]); setBoxes([]); setExpenses([])
      setRecurGroups([]); setNotifs([])
      return
    }
    loadBoxes()
    loadBookings()
    loadCustomers()
    loadExpenses()
    loadRecurring()
    loadNotifications()
    loadSettings()
    // tidy: drop notifications older than 90 days
    const cutoff = new Date(Date.now() - 90 * 86400000).toISOString()
    supabase.from('notifications').delete().lt('created_at', cutoff).then(() => {})
  }, [authed, authReady, loadBoxes, loadBookings, loadCustomers, loadExpenses, loadRecurring, loadNotifications, loadSettings])

  // ---------- realtime: both phones stay in sync ----------
  const timers = useRef({})
  const later = (key, fn) => {
    clearTimeout(timers.current[key])
    timers.current[key] = setTimeout(fn, 300)
  }

  useEffect(() => {
    if (!authed) return
    const ch = supabase.channel('sixyard-sync')
    const watch = (table, fn) =>
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => later(table, fn))

    watch('bookings', () => { loadBookings(); loadCustomers() })
    watch('recurring_groups', loadRecurring)
    watch('customers', loadCustomers)
    watch('expenses', loadExpenses)
    watch('boxes', loadBoxes)
    watch('notifications', loadNotifications)
    watch('app_settings', loadSettings)
    ch.subscribe()

    return () => { supabase.removeChannel(ch) }
  }, [authed])

  // Keep the device copy of expenses in sync with every change (including
  // optimistic add/edit/delete) so a refresh always shows the latest list.
  useEffect(() => {
    if (authed) writeLocalExpenses(expenses)
  }, [expenses, authed])

  // Fallback sync for every table: refresh when the app regains focus and
  // every 15 seconds, so changes made on another phone appear even if the
  // Supabase Realtime publication has not been enabled yet. Running
  // supabase-realtime-sync.sql makes these updates instant.
  useEffect(() => {
    if (!authed) return
    let stopped = false
    let syncing = false

    const refreshAll = async () => {
      if (stopped || syncing) return
      syncing = true
      try {
        await Promise.allSettled([
          loadBookings(),
          loadRecurring(),
          loadCustomers(),
          loadBoxes(),
          loadExpenses(),
          loadNotifications(),
          loadSettings()
        ])
      } finally {
        syncing = false
      }
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshAll()
    }
    // Background tabs / minimised WebViews skip the timer entirely — they were
    // waking up every 15s to refetch 7 tables while nobody was looking.
    const poll = () => { if (!document.hidden) refreshAll() }
    window.addEventListener('focus', refreshAll)
    document.addEventListener('visibilitychange', onVisible)
    const id = setInterval(poll, 15000)
    return () => {
      stopped = true
      window.removeEventListener('focus', refreshAll)
      document.removeEventListener('visibilitychange', onVisible)
      clearInterval(id)
    }
  }, [authed, loadBookings, loadRecurring, loadCustomers, loadBoxes, loadExpenses, loadNotifications, loadSettings])

  // ---------- notifications (shared through Supabase) ----------
  const addNotif = useCallback(async (title, msg, type = 'info') => {
    const device = deviceName()
    // Every action notification carries the device it came from, so the other
    // phone can see who added / edited / deleted something. Login notifications
    // already include the device name in the title and message.
    const body = type === 'login' ? msg : `${msg}${device ? ` · 📱 ${device}` : ''}`
    let { error } = await supabase.from('notifications').insert([{ title, msg: body, type }])

    // Older databases may restrict the `type` column to a few old values.
    // Retry as a generic notification instead of losing the event entirely.
    if (error) {
      const retry = await supabase
        .from('notifications')
        .insert([{ title, msg: body, type: 'info' }])
      if (retry.error) {
        console.error('Notification failed', error, retry.error)
        return false
      }
    }

    loadNotifications()
    return true
  }, [loadNotifications])

  const markNotifRead = useCallback(async (id) => {
    setNotifs(prev => prev.map(n => n.id === id ? { ...n, read: true } : n))
    const { error } = await supabase.from('notifications').update({ is_read: true }).eq('id', id)
    if (error) console.error(error)
  }, [])

  const markAllNotifsRead = useCallback(async () => {
    setNotifs(prev => prev.map(n => ({ ...n, read: true })))
    const { error } = await supabase.from('notifications').update({ is_read: true }).eq('is_read', false)
    if (error) console.error(error)
  }, [])

  const clearNotifs = useCallback(async () => {
    const { error } = await supabase.from('notifications').delete().not('id', 'is', null)
    if (error) { console.error(error); return false }
    setNotifs([])
    return true
  }, [])

  // ---------- shared settings ----------
  // patch uses the database column names, e.g. { ground_name: 'X' }
  const saveSettings = useCallback(async (patch) => {
    const dbPatch = { ...patch }
    let localQuick = null
    if ('quick_add_hours' in dbPatch) {
      localQuick = cleanQuickAdd(dbPatch.quick_add_hours) || DEFAULT_QUICK_ADD
      dbPatch.quick_add_hours = localQuick.join(',')
      writeLocalQuickAdd(localQuick)   // always keep a device copy
    }

    let { error } = await supabase
      .from('app_settings')
      .upsert({ id: 1, ...dbPatch, updated_at: new Date().toISOString() })

    if (error && localQuick) {
      const missingCol = error.code === 'PGRST204' || error.code === '42703' ||
        /quick_add_hours/i.test(error.message || '')

      // Column may exist as an array type instead of CSV text -> retry with array
      if (!missingCol) {
        const retryArr = await supabase
          .from('app_settings')
          .upsert({ id: 1, ...dbPatch, quick_add_hours: localQuick, updated_at: new Date().toISOString() })
        if (!retryArr.error) error = null
      }

      // Older databases may not have the quick_add_hours column yet:
      // save everything else and keep quick-add on this device via localStorage.
      if (error && (missingCol || error.code === '22P02')) {
        const { quick_add_hours, ...rest } = dbPatch
        const retry = await supabase
          .from('app_settings')
          .upsert({ id: 1, ...rest, updated_at: new Date().toISOString() })
        error = retry.error || null
      }
    }

    if (error) { console.error(error); return false }
    if (localQuick) setCfg(prev => ({ ...prev, quickAddHours: localQuick }))
    await loadSettings()
    return true
  }, [loadSettings])

  // ---------- misc ----------
  useEffect(() => {
    document.body.classList.toggle('dark', dark)
    try { localStorage.setItem('hz_dark', dark ? '1' : '0') } catch (e) {}
  }, [dark])

  const save = useCallback(() => {}, []) // kept so older calls keep working

  const toastTimer = useRef(null)
  const showToast = useCallback((msg, type = 's') => {
    setToast({ show: true, msg, type })
    // Restart the hide timer on every toast so a second popup is never cut
    // short by the first one's timeout.
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(t => ({ ...t, show: false })), 3200)
  }, [])

  const go = useCallback((page) => {
    setCurrentPage(page)
    setSidebarOpen(false)
  }, [])

  // Memoised context value: keeps the same object identity while nothing in
  // it changed instead of handing every consumer a brand-new object per render.
  const ctxValue = useMemo(() => ({
    authed, authReady,
    bookings, setBookings, loadBookings,
    customers, setCustomers, loadCustomers,
    expenses, setExpenses, loadExpenses, expensesError,
    slotsFilter, setSlotsFilter, slotsDate, setSlotsDate,
    bookingsFilterDate, setBookingsFilterDate,
    boxes, setBoxes, loadBoxes,
    recurGroups, setRecurGroups,
    loadRecurring,
    notifs, setNotifs, addNotif, markNotifRead, markAllNotifsRead, clearNotifs,
    cfg, setCfg, saveSettings,
    dark, setDark,
    currentPage, go,
    sidebarOpen, setSidebarOpen,
    toast, showToast,
    calM, setCalM,
    calY, setCalY,
    save,
    sendPrompt, sendConfirmation, closeSendPrompt,
    DEFAULT_WA_TEMPLATE, DEFAULT_SMS_TEMPLATE, DEFAULT_RECUR_WA_TEMPLATE
  }), [
    authed, authReady,
    bookings, loadBookings,
    customers, loadCustomers,
    expenses, loadExpenses, expensesError,
    slotsFilter, slotsDate, bookingsFilterDate,
    boxes, loadBoxes,
    recurGroups, loadRecurring,
    notifs, addNotif, markNotifRead, markAllNotifsRead, clearNotifs,
    cfg, saveSettings,
    dark,
    currentPage, go,
    sidebarOpen,
    toast, showToast,
    calM, calY, save,
    sendPrompt, sendConfirmation, closeSendPrompt
  ])

  return (
    <AppContext.Provider value={ctxValue}>
      {children}
    </AppContext.Provider>
  )
}

export const useApp = () => useContext(AppContext)
export { TODAY, DEFAULT_WA_TEMPLATE, DEFAULT_SMS_TEMPLATE, DEFAULT_RECUR_WA_TEMPLATE }
