// Local-date (not UTC) helpers so "today" is correct in India after midnight
export const toLocalISO = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`

// Add (or subtract) days to a YYYY-MM-DD date string without timezone surprises
export const addDaysISO = (iso, n = 0) => {
  if (!iso) return ''
  const [y, m, d] = iso.split('-').map(Number)
  return toLocalISO(new Date(y, m - 1, d + n, 12))
}

export const TODAY = toLocalISO()
export const TMR = addDaysISO(TODAY, 1)
export const YST = addDaysISO(TODAY, -1)

// Postgres "time" columns come back as HH:MM:SS - keep HH:MM everywhere
export const hhmm = t => (t || '').slice(0,5)

export const CLRS = ['#0EA5E9','#6366f1','#8b5cf6','#f59e0b','#0891B2','#06b6d4','#14b8a6','#3b82f6']

export const ini = n => (n||'?').split(' ').map(x=>x[0]).join('').slice(0,2).toUpperCase()
export const clr = i => {
  // ids are UUID strings, so hash them (a plain number % n gave NaN -> no colour)
  const str = String(i ?? '')
  let h = 0
  for (let k = 0; k < str.length; k++) h = (h * 31 + str.charCodeAt(k)) | 0
  return CLRS[Math.abs(h) % CLRS.length]
}

export const fmtD = s => {
  if (!s) return ''
  return new Date(s+'T00:00:00').toLocaleDateString('en-IN', {day:'numeric', month:'short', year:'numeric'})
}

export const t12 = t => {
  if (!t) return ''
  const [h, m] = t.split(':').map(Number)
  return `${h%12||12}:${String(m).padStart(2,'0')} ${h>=12?'PM':'AM'}`
}

export const bc = s => s==='confirmed'?'bc':s==='pending'?'bp':s==='completed'?'bco':'bx'

// A slot whose end time is earlier than (or equal to) its start time crosses
// midnight and ends on the next day. e.g. 21:00 -> 02:00 is an overnight slot.
export const isOvernight = (f, t) => !!f && !!t && t < f

export const calcH = (f, t) => {
  if (!f || !t) return 0
  const [fh,fm] = f.split(':').map(Number)
  const [th,tm] = t.split(':').map(Number)
  let diff = (th*60+tm) - (fh*60+fm)
  if (diff < 0) diff += 24*60          // overnight: ends on the next date
  return Math.round(diff/60*10)/10
}

// Booked duration shown in WhatsApp messages, e.g. "2 hrs" / "1 hr" / "1.5 hrs"
export const hoursLabel = h => {
  const n = Math.round((Number(h) || 0) * 10) / 10
  return `${n} ${n === 1 ? 'hr' : 'hrs'}`
}

// Date (YYYY-MM-DD) on which a booking ends - next day for overnight slots
export const endDateOf = (date, from, to) =>
  date ? addDaysISO(date, isOvernight(from, to) ? 1 : 0) : ''

// Real Date object for when a booking ends (used for auto-complete checks)
export const bookingEnd = (date, from, to) => {
  if (!date || !to) return null
  const [y, m, d] = date.split('-').map(Number)
  const [th, tm] = to.split(':').map(Number)
  return new Date(y, m - 1, d + (isOvernight(from, to) ? 1 : 0), th, tm, 0, 0)
}

// Real, time-based status of one booking:
//   - cancelled stays cancelled
//   - completed only once the booking's end time has gone
//   - pending until then (even if an older row was wrongly saved as completed)
export const bookingLiveStatus = (b, now = new Date()) => {
  if (!b) return 'pending'
  const raw = String(b.status || '').toLowerCase()
  if (raw === 'cancelled') return 'cancelled'
  const date = b.booking_date || b.date
  const from = hhmm(b.from || b.start_time)
  const to = hhmm(b.to || b.end_time)
  const end = bookingEnd(date, from, to)
  const nowMs = now instanceof Date ? now.getTime() : Number(now)
  if (end && end.getTime() <= nowMs) return 'completed'
  return 'pending'
}

const DAY_MS = 24 * 60 * 60 * 1000

// Real, time-based status of a recurring group. It counts down the time left
// until the group's last session ends:
//   - more than a week left  -> "2 weeks pending"
//   - less than a week left  -> "3 days pending" / "1 day pending" / "Today pending"
//   - everything is over     -> "completed"
// The group's own bookings are the source of truth; if they are not loaded yet
// the finish is estimated from the group's created date + number of weeks.
export const recurringStatusInfo = (group, bookings, now = new Date()) => {
  const nowDate = now instanceof Date ? now : new Date(now)
  const nowMs = nowDate.getTime()
  const gid = String((group && (group.gid ?? group.id)) ?? '')
  const rows = (bookings || []).filter(b =>
    b && gid && String(b.recurring_group_id ?? '') === gid
  )

  let lastEnd = null
  let total = 0
  let done = 0

  rows.forEach(b => {
    if (b.status === 'cancelled') return
    const end = bookingEnd(
      b.date || b.booking_date,
      hhmm(b.from || b.start_time),
      hhmm(b.to || b.end_time)
    )
    if (!end) return
    const ms = end.getTime()
    total++
    if (ms <= nowMs) done++
    if (lastEnd === null || ms > lastEnd) lastEnd = ms
  })

  // Fallback while bookings are still loading (or missing for an old group)
  if (lastEnd === null && group) {
    const start = group.created_at ? new Date(group.created_at) : null
    const weeks = Number(group.weeks) || 0
    if (start && !Number.isNaN(start.getTime()) && weeks > 0) {
      const [th, tm] = hhmm(group.to || '23:59').split(':').map(Number)
      const end = new Date(
        start.getFullYear(), start.getMonth(), start.getDate() + weeks * 7,
        th || 0, tm || 0, 0, 0
      )
      lastEnd = end.getTime()
    }
  }

  if (lastEnd === null) {
    return { status: 'pending', label: 'pending', remainingMs: 0, total, done }
  }

  const remainingMs = lastEnd - nowMs
  if (remainingMs <= 0) {
    return { status: 'completed', label: 'completed', remainingMs: 0, total, done }
  }

  // Calendar days left (today = 0) so "4 days pending" really means the last
  // session is 4 days from today, regardless of the hour of the day.
  const end = new Date(lastEnd)
  const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime()
  const today = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime()
  const days = Math.round((endDay - today) / DAY_MS)

  let label
  if (days <= 0) {
    label = 'today pending'
  } else if (days >= 7) {
    const weeks = Math.ceil(days / 7)
    label = `${weeks} week${weeks === 1 ? '' : 's'} pending`
  } else {
    label = `${days} day${days === 1 ? '' : 's'} pending`
  }
  return { status: 'pending', label, remainingMs, total, done }
}

// --- absolute-minute helpers (safe across midnight and date boundaries) ---
const dateDays = date => {
  if (!date) return 0
  const [y, m, d] = date.split('-').map(Number)
  return Math.round(Date.UTC(y, m - 1, d) / 60000)
}
export const dtMin = (date, time) => {
  const [h, m] = (time || '00:00').split(':').map(Number)
  return dateDays(date) + h * 60 + m
}
// [startMin, endMin) for a booking; overnight slots end on the next day
export const rangeMin = (date, from, to) => {
  const s = dtMin(date, from)
  let e = dtMin(date, to)
  if (to < from) e += 1440
  return [s, e]
}
export const rangesOverlap = (dateA, fromA, toA, dateB, fromB, toB) => {
  const [as, ae] = rangeMin(dateA, fromA, toA)
  const [bs, be] = rangeMin(dateB, fromB, toB)
  return as < be && bs < ae
}
// Does booking b (start date/from/to) cover the 30-min slot on `date` at `time`?
export const coversSlot = (b, date, time) => {
  if (!b || !b.date || !b.from || !b.to) return false
  const [s, e] = rangeMin(b.date, b.from, b.to)
  const p = dtMin(date, time)
  return s <= p && p < e
}

export const toMin = t => {
  const [h, m] = (t || '00:00').split(':').map(Number)
  return h * 60 + m
}

// --- day-by-day split of bookings (so overnight bookings show on BOTH dates) ---
// An overnight booking (e.g. 22:00 -> 01:00) is cut at midnight:
//   day 1 (start date): 22:00 -> 24:00 = 2 hrs, amount share
//   day 2 (next date):  00:00 -> 01:00 = 1 hr,  amount share
// The parts always add up to the booking's full hours and full amount,
// so totals never double-count.
export const bookingSegments = (b) => {
  if (!b) return []
  const date = b.date || b.booking_date
  const from = hhmm(b.from || b.start_time)
  const to = hhmm(b.to || b.end_time)
  if (!date || !from || !to) return []
  const totalHrs = calcH(from, to)
  const totalAmt = Number(b.amount || 0)
  const rate = Number(b.rate_per_hour) || (totalHrs ? totalAmt / totalHrs : 0)

  if (!isOvernight(from, to)) {
    return [{
      date, from, to, hours: totalHrs, amount: totalAmt, rate,
      carryOver: false, continuesNext: false, booking: b
    }]
  }

  const firstHrs = (1440 - toMin(from)) / 60   // from start until midnight
  const secondHrs = toMin(to) / 60             // after midnight (0 if ends 00:00)
  // prorate the amount by hours; second part takes the rounding remainder
  const firstAmt = secondHrs > 0
    ? Math.round(totalAmt * (firstHrs / (firstHrs + secondHrs)))
    : totalAmt
  const secondAmt = totalAmt - firstAmt

  const segs = [{
    date, from, to: secondHrs > 0 ? '24:00' : to, hours: firstHrs, amount: firstAmt, rate,
    carryOver: false, continuesNext: secondHrs > 0, booking: b
  }]
  if (secondHrs > 0) {
    segs.push({
      date: addDaysISO(date, 1), from: '00:00', to, hours: secondHrs, amount: secondAmt, rate,
      carryOver: true, continuesNext: false, booking: b
    })
  }
  return segs
}

// 12-hour time that also understands the segment marker "24:00" (midnight)
export const t12s = t => (t === '24:00' ? '12:00 AM' : t12(t))

// Time label for one day-part, e.g. "10:00 PM – 12:00 AM" / "12:00 AM – 1:00 AM"
export const segTimeLabel = seg => (seg ? `${t12s(seg.from)} – ${t12s(seg.to)}` : '')

// Explanation shown under a split day-part (empty for normal same-day bookings)
export const segNote = seg => {
  const b = seg && (seg.booking || seg._seg?.booking)
  if (!b) return ''
  const overnight = isOvernight(b.from, b.to)
  const full = `${t12(b.from)}–${t12(b.to)}${overnight ? ' next day' : ''}, ${calcH(b.from, b.to)}h, ₹${Number(b.amount || 0).toLocaleString('en-IN')}`
  if (seg.carryOver) {
    return `↳ Overnight carry-over — started ${fmtD(b.date)} at ${t12(b.from)} (full booking: ${full})`
  }
  if (seg.continuesNext) {
    return `🌙 Overnight — continues ${fmtD(addDaysISO(seg.date, 1))} until ${t12(b.to)} (full booking: ${full})`
  }
  if (overnight) {
    return `🌙 Overnight — ends 12:00 AM on ${fmtD(addDaysISO(seg.date, 1))} (full booking: ${full})`
  }
  return ''
}

// All booking day-parts (excludes cancelled bookings by default)
export const allSegments = (bookings, { includeCancelled = false } = {}) =>
  (bookings || [])
    .filter(b => b && (includeCancelled || b.status !== 'cancelled'))
    .flatMap(b => bookingSegments(b))

// Day-parts that fall on one specific date (start + overnight carry-over)
export const segmentsOnDate = (bookings, date, opts) =>
  allSegments(bookings, opts).filter(s => s.date === date)

// The day-part of one booking on a specific date (or null)
export const segmentOnDate = (b, date) =>
  bookingSegments(b).find(s => s.date === date) || null

// Unique bookings visible on a date: starting that day OR carried over after midnight
export const bookingsOnDate = (bookings, date, opts) =>
  segmentsOnDate(bookings, date, opts).map(s => s.booking)

// Money earned on one date (overnight amounts are split at midnight)
export const revenueOnDate = (bookings, date, opts) =>
  segmentsOnDate(bookings, date, opts)
    .reduce((sum, s) => sum + (Number(s.amount) || 0), 0)

// Date (YYYY-MM-DD) an expense belongs to; falls back to created_at for old rows
export const expenseDate = e =>
  (e && (e.expense_date || (e.created_at ? String(e.created_at).slice(0, 10) : ''))) || ''

// --- Day schedule helpers for Slot Status (bookings are 1 hour minimum) ---
// Every booking is at least 1 hour long (e.g. 9:00–10:00 or 9:30–10:30), so
// the Slot Status page no longer lists 48 half-hour rows. Instead it shows,
// per box, the actual booked blocks and the free gaps between them.
export const MIN_SLOT_MIN = 60

export const minToHHMM = m => {
  const v = Math.max(0, Math.min(1440, Math.round(Number(m) || 0)))
  return String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0')
}

// "1h 30m" / "2h" / "30m"
export const fmtDur = mins => {
  const m = Math.max(0, Math.round(Number(mins) || 0))
  const h = Math.floor(m / 60), r = m % 60
  if (h && r) return `${h}h ${r}m`
  if (h) return `${h}h`
  return `${r}m`
}

// Schedule for one box on one date (00:00 – 24:00):
// ordered booked blocks + free gaps. Gaps shorter than 1 hour are 'gap'
// (not bookable because bookings have a 1 hour minimum).
export const boxSchedule = (bookings, date, box) => {
  const groundMode = !box || box.id === '__ground__'
  const noBoxMode = !groundMode && box.id === '__nobox__'
  const segs = (bookings || [])
    .filter(b => b && b.status !== 'cancelled')
    .filter(b => {
      if (groundMode) return true
      if (noBoxMode) return !b.box_id
      return String(b.box_id) === String(box.id)
    })
    .map(b => ({ b, seg: segmentOnDate(b, date) }))
    .filter(x => x.seg && Number(x.seg.hours) > 0)
    .map(({ b, seg }) => {
      // start + hours is overnight/segment safe (e.g. 22:00 for 2h -> 24:00)
      const start = Math.min(1440, Math.max(0, toMin(seg.from)))
      const end = Math.min(1440, start + Math.round(Number(seg.hours) * 60))
      return { booking: b, seg, start, end }
    })
    .filter(x => x.end > x.start)
    .sort((a, b) => a.start - b.start || a.end - b.end)

  const addGap = (fromMin, toMin_) => {
    const mins = toMin_ - fromMin
    if (mins <= 0) return
    return {
      type: mins >= MIN_SLOT_MIN ? 'free' : 'gap',
      from: minToHHMM(fromMin),
      to: minToHHMM(toMin_),
      minutes: mins
    }
  }

  const items = []
  let cursor = 0
  let bookedMinutes = 0
  segs.forEach(x => {
    if (x.start > cursor) {
      const gap = addGap(cursor, x.start)
      if (gap) items.push(gap)
      cursor = x.start
    }
    if (x.end > cursor) {
      bookedMinutes += x.end - cursor
      cursor = x.end
    }
    items.push({
      type: 'booked',
      from: minToHHMM(x.start),
      to: minToHHMM(x.end),
      minutes: x.end - x.start,
      booking: x.booking,
      seg: x.seg
    })
  })
  if (cursor < 1440) {
    const gap = addGap(cursor, 1440)
    if (gap) items.push(gap)
  }

  return {
    items,
    bookedMinutes,
    freeMinutes: 1440 - bookedMinutes,
    bookableMinutes: items.filter(i => i.type === 'free').reduce((s, g) => s + g.minutes, 0),
    bookedCount: segs.length,
    bookings: segs.map(x => x.booking)
  }
}

// Whole-day schedule for every active box. With no active boxes the ground is
// treated as one unit; inactive boxes that still have bookings on the date are
// included too so nothing is hidden from Slot Status.
export const dayScheduleSummary = (bookings, date, boxes) => {
  const all = boxes || []
  const active = all.filter(box => box.active)
  const dateBookings = (bookings || []).filter(b =>
    b && b.status !== 'cancelled' && segmentOnDate(b, date)
  )
  const units = active.length ? [...active] : [{ id: '__ground__', name: 'Ground' }]

  if (active.length) {
    dateBookings.forEach(b => {
      const id = String(b.box_id ?? '')
      const known = all.find(x => String(x.id) === id)
      if (known) {
        if (!units.some(u => String(u.id) === String(known.id))) units.push(known)
      } else {
        const pid = id || '__nobox__'
        if (!units.some(u => String(u.id) === pid)) units.push({ id: pid, name: 'Other box' })
      }
    })
  }

  const schedules = units.map(box => ({ box, ...boxSchedule(bookings, date, box) }))
  const bookedMinutes = schedules.reduce((s, x) => s + x.bookedMinutes, 0)
  const capacityMinutes = 1440 * units.length
  const ids = new Set()
  schedules.forEach(x => x.bookings.forEach(b => ids.add(b.id)))
  return {
    boxCount: units.length,
    bookingsCount: ids.size,
    bookedMinutes,
    freeMinutes: Math.max(0, capacityMinutes - bookedMinutes),
    occupancy: capacityMinutes ? Math.round(bookedMinutes / capacityMinutes * 100) : 0,
    schedules
  }
}

// Booking time dropdown options. Peak hours come first so the user does not
// have to scroll far: 7:00 PM → 11:30 PM, then 12:00 AM → 6:30 PM.
export const buildTimeOptions = () => {
  const opts = []
  for (let i=0; i<48; i++) {
    const mins = (19*60 + i*30) % 1440
    const val = String(Math.floor(mins/60)).padStart(2,'0')+':'+String(mins%60).padStart(2,'0')
    opts.push({ value: val, label: t12(val) })
  }
  return opts
}

export const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December']
export const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']

// Friendly name of the device/browser an action came from, e.g.
// "Windows PC · Edge", "Android phone · Chrome", "iPhone/iPad · Safari".
// Used in login notifications so every device can see where a login happened.
export const deviceName = () => {
  if (typeof navigator === 'undefined') return 'Unknown device'
  const ua = navigator.userAgent || ''
  const platform =
    /Windows/i.test(ua) ? 'Windows' :
    /Android/i.test(ua) ? 'Android' :
    /iPhone|iPad|iPod/i.test(ua) ? 'iPhone/iPad' :
    /Macintosh|Mac OS X/i.test(ua) ? 'Mac' :
    /Linux/i.test(ua) ? 'Linux' : 'Device'
  const form =
    /Android|iPhone|iPad|iPod/i.test(ua) ? 'phone' :
    /Windows|Macintosh|Linux/i.test(ua) ? 'PC' : ''
  const browser =
    /Edg\//i.test(ua) ? 'Edge' :
    /OPR\//i.test(ua) ? 'Opera' :
    /Chrome|CriOS/i.test(ua) ? 'Chrome' :
    /Firefox|FxiOS/i.test(ua) ? 'Firefox' :
    /Safari/i.test(ua) ? 'Safari' : 'Browser'
  return `${platform}${form ? ' ' + form : ''} · ${browser}`
}

// "5 min ago", "2 hr ago", "Yesterday" ...
export const timeAgo = iso => {
  if (!iso) return ''
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'Just now'
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} hr ago`
  const d = Math.floor(h / 24)
  if (d === 1) return 'Yesterday'
  if (d < 30) return `${d} days ago`
  return new Date(iso).toLocaleDateString('en-IN')
}

// Fill {placeholders} in a message template.
// A line whose placeholder is empty (e.g. no address saved yet) is dropped,
// so messages never contain a lonely "📍" with nothing after it.
export const fillTemplate = (tmpl, vars = {}) =>
  String(tmpl || '')
    .split('\n')
    .map(line => {
      let blank = false
      const out = line.replace(/\{(\w+)\}/g, (m, k) => {
        if (!(k in vars)) return m
        const v = vars[k]
        if (v === undefined || v === null || String(v).trim() === '') { blank = true; return '' }
        return String(v)
      })
      return blank ? null : out
    })
    .filter(l => l !== null)
    .join('\n')

// Older saved WhatsApp templates do not have the booked-hours line yet.
// Add "⏱ Hours: {hours}" directly under the Time line once, so every message
// shows how many hours were booked without the user re-saving the template.
export const ensureTemplateHours = (tmpl) => {
  const s = String(tmpl || '')
  if (!s.trim() || /\{(hours|hrs|duration)\}/i.test(s)) return s
  const lines = s.split('\n')
  let idx = lines.findIndex(l => /\btime\b/i.test(l) || /\{from\}/.test(l) || /\{to\}/.test(l))
  if (idx < 0) idx = 0
  lines.splice(idx + 1, 0, '⏱ Hours: {hours}')
  return lines.join('\n')
}

// 23P01 = overlap rule in the database, 23505 = identical slot / duplicate
export const isSlotError = e => !!e && (e.code === '23P01' || e.code === '23505')
