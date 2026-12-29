import { calcH, hhmm, segmentOnDate, toMin } from './helpers'

// Parse "HH:MM" (or "24:00") to a clock position inside one day (0–1439).
const clockOf = (v) => {
  const [h, m] = String(v || '00:00').split(':').map(Number)
  const total = ((((h || 0) * 60 + (m || 0)) % 1440) + 1440) % 1440
  return { h24: Math.floor(total / 60), mm: total % 60 }
}

// Compact label for one booking's full range, e.g. "9:00 – 11:00 PM" when
// both times share AM/PM, else "9:00 PM – 12:00 AM" / "10:00 PM – 1:00 AM".
export const timeRangeLabel = (from, to) => {
  const s = clockOf(from)
  const e = clockOf(to)
  const h12 = h => h % 12 || 12
  const mm = n => String(n).padStart(2, '0')
  const ap = h => (h >= 12 ? 'PM' : 'AM')
  if (ap(s.h24) === ap(e.h24)) {
    return `${h12(s.h24)}:${mm(s.mm)} – ${h12(e.h24)}:${mm(e.mm)} ${ap(e.h24)}`
  }
  return `${h12(s.h24)}:${mm(s.mm)} ${ap(s.h24)} – ${h12(e.h24)}:${mm(e.mm)} ${ap(e.h24)}`
}

// Dashboard Slot Status: ONE block per booking active on `date` (cancelled
// bookings are skipped). A 9–11 PM booking is a single "9:00 – 11:00 PM" block
// (never split into hourly blocks); each customer keeps their own timing.
// Overnight bookings show on their start day with the full range and a
// "Next day" tag, and on the next day as the after-midnight part with an
// "Overnight" tag. Blocks are sorted by start time.
export const buildBookedBlocks = (bookings, date) => {
  const blocks = []
  const list = Array.isArray(bookings) ? bookings : []
  list.forEach((b, idx) => {
    if (!b || b.status === 'cancelled') return
    const seg = segmentOnDate(b, date)
    if (!seg || !(Number(seg.hours) > 0)) return
    const from = hhmm(b.from || b.start_time)
    const to = hhmm(b.to || b.end_time)
    if (!from || !to) return
    const startMin = Math.min(1440, Math.max(0, toMin(seg.from)))
    const endMin = seg.to === '24:00' ? 1440 : Math.min(1440, Math.max(0, toMin(seg.to)))
    const fullHours = calcH(from, to)
    let label, tag = ''
    if (seg.carryOver) {
      label = timeRangeLabel('00:00', to)
      tag = 'Overnight'
    } else {
      label = timeRangeLabel(from, to)
      if (seg.continuesNext) tag = 'Next day'
    }
    blocks.push({
      key: `${b.id ?? 'row'}-${idx}`,
      id: b.id,
      booking: b,
      name: String(b.name || 'Customer').trim() || 'Customer',
      box_id: b.box_id,
      from,
      to,
      label,
      tag,
      fullHours,
      startMin,
      endMin,
      carryOver: !!seg.carryOver
    })
  })
  blocks.sort((a, b) =>
    a.startMin - b.startMin || a.endMin - b.endMin || a.name.localeCompare(b.name)
  )
  return blocks
}
