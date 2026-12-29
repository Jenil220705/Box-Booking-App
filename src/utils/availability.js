import { buildTimeOptions, hhmm, toMin, calcH } from './helpers'

// All 48 half-hour times in the same order as the booking dropdowns
// (7:00 PM first, then through the day to 6:30 PM).
export const TIME_OPTIONS = buildTimeOptions()
const ALL_TIMES = TIME_OPTIONS.map(o => o.value)
const LABEL_OF = Object.fromEntries(TIME_OPTIONS.map(o => [o.value, o.label]))
export const timeLabel = (v) => LABEL_OF[v] || v

// A booking is tied to a real box unless box_id is missing / empty / "null".
export const hasBoxId = (b) =>
  b.box_id !== null && b.box_id !== undefined && b.box_id !== '' &&
  b.box_id !== 'null' && b.box_id !== 'undefined' && b.box_id !== '__nobox__'

const dayNumOf = (date) => {
  if (!date) return null
  const [y, m, d] = String(date).split('-').map(Number)
  if (!y || !m || !d) return null
  return Math.round(Date.UTC(y, m - 1, d) / 86400000)
}

// "19:00" + 60 -> "20:00" (wraps inside the day)
export const timePlus = (t, mins) => {
  const total = (((toMin(t) + mins) % 1440) + 1440) % 1440
  return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0')
}

// Build an availability checker for one date (or a list of dates for recurring).
//
//   boxId given   -> that specific box must be free (BookingModal / RecurModal).
//   boxId omitted -> at least one active box must be free (Instant Fast Booking
//                    auto-assign); with no active boxes the ground is one unit.
//
// Cancelled bookings are ignored. `excludeId` / `excludeGid` let Edit Booking /
// Edit Recurring ignore the booking(s) being edited. Overnight bookings and
// bookings on the days either side are handled with absolute minutes, so
// 11:00 PM–1:00 AM blocks the next morning too.
export const createAvailability = ({
  bookings, boxes, dates, boxId = null, excludeId = null, excludeGid = null
}) => {
  const dateList = (Array.isArray(dates) ? dates : [dates]).filter(Boolean)
  const days = [...new Set(dateList.map(dayNumOf).filter(d => d !== null))].sort((a, b) => a - b)

  const rows = []
  for (const b of (bookings || [])) {
    if (!b || b.status === 'cancelled') continue
    if (excludeId !== null && excludeId !== undefined && String(b.id) === String(excludeId)) continue
    if (excludeGid !== null && excludeGid !== undefined && String(b.recurring_group_id) === String(excludeGid)) continue
    const bDate = b.booking_date || b.date
    const bFrom = hhmm(b.start_time || b.from)
    const bTo = hhmm(b.end_time || b.to)
    const bDay = dayNumOf(bDate)
    if (bDay === null || !bFrom || !bTo) continue
    const start = bDay * 1440 + toMin(bFrom)
    let end = bDay * 1440 + toMin(bTo)
    if (bTo < bFrom) end += 1440
    rows.push({ start, end, boxId: hasBoxId(b) ? String(b.box_id) : null })
  }

  const activeBoxes = (boxes || []).filter(b => b && b.active)
  const specific = boxId !== null && boxId !== undefined && boxId !== ''

  // Does any booking in `list` overlap [from,to] on any of the selected days?
  const clashes = (list, from, to) => {
    if (!days.length) return false
    const f = toMin(from)
    const tOff = toMin(to) + (to < from ? 1440 : 0)
    for (const r of list) {
      // Candidate on day d: [d*1440 + f, d*1440 + tOff)
      // Overlap with [r.start, r.end)  <=>  r.start - tOff < d*1440 < r.end - f
      const minDay = Math.ceil((r.start - tOff + 1) / 1440)
      const maxDay = Math.floor((r.end - f - 1) / 1440)
      if (minDay > maxDay) continue
      let lo = 0, hi = days.length
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (days[mid] < minDay) lo = mid + 1
        else hi = mid
      }
      if (lo < days.length && days[lo] <= maxDay) return true
    }
    return false
  }

  return (from, to) => {
    if (!from || !to) return false
    if (!days.length) return true
    if (specific) {
      const blockers = rows.filter(r => r.boxId === null || r.boxId === String(boxId))
      return !clashes(blockers, from, to)
    }
    if (activeBoxes.length) {
      return activeBoxes.some(box => {
        const blockers = rows.filter(r => r.boxId === null || r.boxId === String(box.id))
        return !clashes(blockers, from, to)
      })
    }
    // Ground mode: any booking blocks the whole ground
    return !clashes(rows, from, to)
  }
}

// From-dropdown times: a start is offered only if at least the 1-hour minimum
// booking fits there (so 7:00–8:00 booked removes 7:00 and 7:30, etc.).
export const getFromValues = (isFree) =>
  ALL_TIMES.filter(t => isFree(t, timePlus(t, 60)))

// To-dropdown times for the chosen start: at least 1 hour long, no clash with
// existing bookings, ordered from the shortest duration upward.
export const getToValues = (isFree, from) => {
  if (!from) return []
  return ALL_TIMES
    .filter(t => calcH(from, t) >= 1 && isFree(from, t))
    .sort((a, b) => calcH(from, a) - calcH(from, b))
}

// When the current start is no longer available: next free start in the
// dropdown order (7:00 PM first), else the first free one.
export const pickFrom = (values, preferred) => {
  if (!values || !values.length) return ''
  if (!preferred) return values[0]
  const start = ALL_TIMES.indexOf(preferred)
  if (start === -1) return values[0]
  for (let i = start; i < ALL_TIMES.length; i++) {
    if (values.includes(ALL_TIMES[i])) return ALL_TIMES[i]
  }
  return values[0]
}

// When the current end is no longer available: keep the closest duration to
// the preferred one (e.g. the old 2-hour booking) among the free end times.
export const pickTo = (values, from, preferred) => {
  if (!values || !values.length) return ''
  if (!from) return values[0]
  if (preferred && values.includes(preferred)) return preferred
  const prefDur = preferred ? calcH(from, preferred) : 0
  if (!(prefDur >= 1)) return values[0]
  let best = values[0]
  let bestDiff = Infinity
  for (const v of values) {
    const diff = Math.abs(calcH(from, v) - prefDur)
    if (diff < bestDiff) { best = v; bestDiff = diff }
  }
  return best
}

// Keep a chosen (from, to) valid for the current availability.
//  - start still free  -> keep it; keep the end if free, else the closest
//    free end to the same duration.
//  - start now booked  -> jump to the next free start and keep the same
//    duration (or the closest free one).
//  - nothing free      -> { from: '', to: '' }.
export const reconcileSlot = (isFree, from, to, fallbackHours = 2) => {
  const fromValues = getFromValues(isFree)
  const keep = calcH(from, to) >= 1 ? calcH(from, to) : fallbackHours

  if (fromValues.includes(from)) {
    const toValues = getToValues(isFree, from)
    if (toValues.includes(to)) return { from, to }
    const want = timePlus(from, keep * 60)
    return { from, to: pickTo(toValues, from, want) }
  }

  const nextFrom = pickFrom(fromValues, from)
  if (!nextFrom) return { from: '', to: '' }
  const toValues = getToValues(isFree, nextFrom)
  const want = timePlus(nextFrom, keep * 60)
  return {
    from: nextFrom,
    to: toValues.includes(want) ? want : pickTo(toValues, nextFrom, want)
  }
}

// Moving the From dropdown keeps the current duration when possible (e.g.
// 7:00–9:00 -> 8:00–10:00), otherwise the closest free end time.
export const switchFrom = (isFree, prevFrom, prevTo, newFrom, fallbackHours = 2) => {
  if (!newFrom) return { from: '', to: '' }
  const toValues = getToValues(isFree, newFrom)
  if (!toValues.length) return { from: newFrom, to: '' }
  const keep = calcH(prevFrom, prevTo) >= 1 ? calcH(prevFrom, prevTo) : fallbackHours
  const want = timePlus(newFrom, keep * 60)
  return {
    from: newFrom,
    to: toValues.includes(want) ? want : pickTo(toValues, newFrom, want)
  }
}
