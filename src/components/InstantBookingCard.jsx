import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../context/AppContext'
import { supabase } from '../supabase'
import {
  TODAY, t12, fmtD, hhmm, isOvernight, isSlotError, addDaysISO, rangesOverlap, endDateOf,
  calcH, fillTemplate, hoursLabel, ensureTemplateHours, bookingLiveStatus, bookingEnd
} from '../utils/helpers'
import { insertBookingRow, bumpCustomerAfterBooking } from '../utils/bookingSync'
import { waLink, smsLink } from '../utils/platform'
import {
  createAvailability, getFromValues, getToValues, reconcileSlot, switchFrom,
  timePlus, timeLabel, hasBoxId
} from '../utils/availability'

const RATE_KEY = 'sy_instant_rate'
const LEGACY_AMOUNT_KEY = 'sy_instant_amount'
const QUICK_HOURS = [1, 2, 3, 4, 5]

// Box names already look like "Box A" — don't render "Box Box A (auto)".
const boxAutoLabel = (box) => {
  const n = String((box && box.name) || '').trim() || 'Box'
  return /^box\b/i.test(n) ? n : `Box ${n}`
}

// The rate box is the HOURLY rate (default ₹1,000/hr). Total = rate × hours
// (e.g. ₹1,000/hr × 4 hrs = ₹4,000; ₹1,500/hr × 2 hrs = ₹3,000).
const readLastRate = () => {
  try {
    const raw = localStorage.getItem(RATE_KEY) ?? localStorage.getItem(LEGACY_AMOUNT_KEY)
    const v = Number(raw)
    return Number.isFinite(v) && v > 0 ? String(v) : '1000'
  } catch (e) { return '1000' }
}

// "19:00" + 2 -> "21:00" (wraps past midnight)
const timeAfter = (start, hrs) => {
  const [h, m] = (start || '00:00').split(':').map(Number)
  const total = (((h * 60 + m + hrs * 60) % 1440) + 1440) % 1440
  return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0')
}

// Smart first choice: 7:00 PM–9:00 PM (peak hours), or the next half-hour slot
// (2 hrs) if the evening has already started; rolls to tomorrow after 11:30 PM.
const initialSlot = () => {
  const now = new Date()
  let startMin = now.getHours() * 60 + now.getMinutes()
  if (startMin < 19 * 60) startMin = 19 * 60
  else startMin = Math.ceil(startMin / 30) * 30
  let d = TODAY
  if (startMin >= 1440) { startMin = 0; d = addDaysISO(TODAY, 1) }
  const f = String(Math.floor(startMin / 60)).padStart(2, '0') + ':' + String(startMin % 60).padStart(2, '0')
  return { date: d, from: f, to: timeAfter(f, 2) }
}

// First free box for a date + from/to range (or null when every box is busy).
// Same rules as the rest of the app: cancelled bookings are ignored, a booking
// without a box blocks every box, and a ground-only setup (no active boxes)
// counts as one unit.
const findFreeBox = (bookings, boxes, date, from, to) => {
  const busy = (bookings || []).filter(b =>
    b && b.status !== 'cancelled' &&
    rangesOverlap(
      date, from, to,
      b.booking_date || b.date,
      hhmm(b.start_time || b.from),
      hhmm(b.end_time || b.to)
    )
  )
  const active = (boxes || []).filter(b => b && b.active)
  if (active.length) {
    return active.find(box => !busy.some(b =>
      !hasBoxId(b) || String(b.box_id) === String(box.id)
    )) || null
  }
  if (busy.length) return null
  const first = (boxes || [])[0]
  return first ? { id: first.id ?? null, name: first.name || 'Ground' } : { id: null, name: 'Ground' }
}

// ⚡ Instant Fast Booking
// One-tap walk-in booking. It does NOT create a special booking type: it saves
// a normal row into the same Supabase `bookings` table (status = pending until
// its end time passes, then completed) that New Booking / Recurring / Edit
// Booking use — for any date, time and duration.
export default function InstantBookingCard({ onSaved }) {
  const {
    bookings, setBookings, boxes, customers, setCustomers, loadBookings,
    addNotif, showToast, cfg, sendConfirmation, DEFAULT_WA_TEMPLATE, DEFAULT_SMS_TEMPLATE
  } = useApp()

  const [initial] = useState(initialSlot)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [date, setDate] = useState(initial.date)
  const [from, setFrom] = useState(initial.from)
  const [to, setTo] = useState(initial.to)
  const [rate, setRate] = useState(readLastRate)
  const [saving, setSaving] = useState(false)
  const [nowTick, setNowTick] = useState(() => Date.now())

  const phoneRef = useRef(null)
  const cardRef = useRef(null)

  // keep "now" fresh so a time that has already passed is flagged without a reload
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 30000)
    return () => clearInterval(id)
  }, [])

  const dur = calcH(from, to)
  const overnight = isOvernight(from, to)
  const badDuration = !(dur >= 1)
  // Hourly rate × duration = total amount charged and saved as `amount`.
  const rateNum = Math.round(Number(rate))
  const rateOk = Number.isFinite(rateNum) && rateNum > 0
  const totalAmount = rateOk && !badDuration ? Math.round(rateNum * dur) : 0
  const totalOk = rateOk && !badDuration
  const endAt = bookingEnd(date, from, to)
  const isPast = !endAt || endAt.getTime() <= nowTick
  // Booked slots are removed from the From / To dropdowns. Instant Fast
  // Booking auto-assigns a box, so a time stays available while at least one
  // active box is free for it.
  const isFree = useMemo(
    () => createAvailability({ bookings, boxes, dates: date ? [date] : [] }),
    [bookings, boxes, date]
  )
  const fromValues = useMemo(() => getFromValues(isFree), [isFree])
  const toValues = useMemo(() => getToValues(isFree, from), [isFree, from])

  const freeBox = useMemo(
    () => (!date || badDuration ? null : findFreeBox(bookings, boxes, date, from, to)),
    [bookings, boxes, date, from, to, badDuration]
  )
  const canBook = !!date && !!from && !!to && !badDuration && !isPast && !!freeBox

  // If the selected slot gets booked (or the date changes), move to the next
  // free start and keep the same duration when possible.
  useEffect(() => {
    const next = reconcileSlot(isFree, from, to)
    if (next.from !== from) setFrom(next.from)
    if (next.to !== to) setTo(next.to)
  }, [isFree, from, to])

  const onPhoneChange = (val) => {
    const digits = String(val || '').replace(/\D/g, '').slice(0, 10)
    setPhone(digits)
    if (digits.length === 10) {
      const match = customers.find(c => c.phone === digits)
      if (match) setName(match.name)
    }
  }

  // Moving "From" keeps the same duration (e.g. 2 hrs) so the end time follows,
  // or takes the closest free end time when that duration is blocked.
  const onFromChange = (val) => {
    const next = switchFrom(isFree, from, to, val)
    setFrom(next.from)
    setTo(next.to)
  }

  const quickTarget = (hrs) => timePlus(from, hrs * 60)
  const quickOk = (hrs) => !!from && toValues.includes(quickTarget(hrs))
  const applyQuick = (hrs) => { if (quickOk(hrs)) setTo(quickTarget(hrs)) }

  const handleConfirm = async () => {
    if (saving) return
    if (!date) { showToast('Pick a date', 'e'); return }
    if (!from || !to) {
      showToast(fromValues.length ? 'Pick a start and end time' : 'No free slots left on this date', 'e')
      return
    }
    if (phone.length !== 10) { showToast('Enter valid 10 digit mobile number', 'e'); return }
    const nm = name.trim()
    if (!nm) { showToast('Enter customer name', 'e'); return }
    const hourly = Math.round(Number(rate))
    if (!Number.isFinite(hourly) || hourly <= 0) { showToast('Enter a valid hourly rate', 'e'); return }
    if (badDuration) { showToast('Minimum booking duration is 1 hour', 'e'); return }

    const liveEnd = bookingEnd(date, from, to)
    if (!liveEnd || liveEnd.getTime() <= Date.now()) {
      showToast('That time has already passed — pick an upcoming time', 'e')
      return
    }

    const hrs = calcH(from, to)
    const amt = Math.round(hourly * hrs)
    const overnightNow = isOvernight(from, to)
    let box = findFreeBox(bookings, boxes, date, from, to)
    if (!box) { showToast('No box is free for this time', 'e'); return }

    setSaving(true)
    try {
      // Final live check so two phones can never take the same box + time.
      const { data: fresh } = await supabase
        .from('bookings')
        .select('*')
        .in('booking_date', [addDaysISO(date, -1), date, addDaysISO(date, 1)])

      if (fresh) {
        const liveFree = findFreeBox(fresh, boxes, date, from, to)
        if (!liveFree) {
          showToast('Slot just got booked — pick another time', 'e')
          loadBookings()
          return
        }
        box = liveFree
      }

      // A NORMAL booking row in the same `bookings` table as every other booking.
      // `amount` = total for the full duration (hourly rate × hours);
      // `rate_per_hour` = the hourly rate entered in the Rate / hr box.
      const payload = {
        customer_name: nm,
        phone,
        booking_date: date,
        start_time: from,
        end_time: to,
        amount: amt,
        rate_per_hour: hourly,
        status: 'pending',
        box_id: box.id
      }
      const { data, error } = await insertBookingRow(payload)
      if (error) {
        console.error(error)
        if (isSlotError(error)) {
          showToast('Slot already booked — pick another time', 'e')
          loadBookings()
        } else {
          showToast('Could not save booking: ' + (error.message || 'try again'), 'e')
        }
        return
      }

      const row = (data && data[0]) || {}
      const nb = {
        id: row.id || ('local-' + Date.now()),
        name: nm,
        phone,
        date,
        booking_date: date,
        from,
        to,
        start_time: from,
        end_time: to,
        end_date: endDateOf(date, from, to),
        status: bookingLiveStatus({ booking_date: date, start_time: from, end_time: to }),
        amount: amt,
        rate_per_hour: hourly,
        box_id: box.id !== null && box.id !== undefined ? String(box.id) : 'null',
        recurring_group_id: row.recurring_group_id ?? null
      }
      setBookings([...bookings, nb])
      try {
        localStorage.setItem(RATE_KEY, String(hourly))
        localStorage.removeItem(LEGACY_AMOUNT_KEY)
      } catch (e) {}

      const boxLabel = box.name || 'Box'
      addNotif(
        'New Booking – ' + nm,
        `${fmtD(date)} ${t12(from)}–${t12(to)}${overnightNow ? ' (next day)' : ''} · ${boxLabel} · ₹${amt.toLocaleString('en-IN')} · ⚡ Instant`,
        'booking'
      )
      try {
        await bumpCustomerAfterBooking({ phone, name: nm, setCustomers })
      } catch (e) { console.error(e) }

      // Ready for the next walk-in: clear customer, keep the hourly rate + chosen date/time.
      setName('')
      setPhone('')
      if (onSaved) onSaved(nb)

      showToast('Booking confirmed', 's')

      // Same confirmation flow as New Booking / Edit Booking.
      const vars = {
        name: nm,
        date: fmtD(date) || date,
        from: t12(from),
        to: t12(to) + (overnightNow ? ' (next day)' : ''),
        hours: hoursLabel(hrs),
        ground: cfg.ground,
        address: cfg.address,
        contact: cfg.contact
      }
      const waMsg = fillTemplate(ensureTemplateHours(cfg.waTmpl || DEFAULT_WA_TEMPLATE), vars)
      const smsMsg = fillTemplate(cfg.smsTmpl || DEFAULT_SMS_TEMPLATE, vars)
      // Android/web: opens WhatsApp then SMS automatically.
      // iPhone: opens the Send confirmation sheet (WhatsApp / SMS buttons).
      sendConfirmation({
        name: nm,
        waUrl: waLink(phone, waMsg),
        smsUrl: smsLink(phone, smsMsg)
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="card inst-card" ref={cardRef}>
      <div className="inst-head">
        <div className="inst-title"><span className="inst-bolt" aria-hidden="true">⚡</span> Instant Fast Booking</div>
      </div>

      <div className="inst-grid">
        {/* Mobile number comes first — a known number auto-fills the customer name */}
        <div className="inst-fg inst-fg-phone">
          <label className="inst-lbl" htmlFor="inst-phone">Mobile Number</label>
          <input
            id="inst-phone"
            ref={phoneRef}
            className="inst-inp"
            type="tel"
            inputMode="numeric"
            maxLength={10}
            value={phone}
            onChange={e => onPhoneChange(e.target.value)}
            placeholder="10-digit mobile"
            autoComplete="off"
          />
        </div>

        <div className="inst-fg inst-fg-name">
          <label className="inst-lbl" htmlFor="inst-name">Customer Name</label>
          <input
            id="inst-name"
            className="inst-inp"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="e.g. Rahul"
            autoComplete="off"
          />
        </div>

        <div className="inst-fg inst-fg-date">
          <label className="inst-lbl" htmlFor="inst-date">Date</label>
          <input
            id="inst-date"
            className="inst-inp inst-date"
            type="date"
            value={date}
            min={TODAY}
            onChange={e => setDate(e.target.value)}
          />
        </div>

        <div className="inst-fg inst-fg-from">
          <label className="inst-lbl" htmlFor="inst-from">From</label>
          <div className="inst-sel-wrap">
            <select
              id="inst-from"
              className="inst-inp inst-sel"
              value={fromValues.includes(from) ? from : ''}
              onChange={e => onFromChange(e.target.value)}
              disabled={!fromValues.length}
            >
              {!fromValues.includes(from) && (
                <option value="">{fromValues.length ? 'Select time' : 'No free slots'}</option>
              )}
              {fromValues.map(v => (
                <option key={v} value={v}>{timeLabel(v)}</option>
              ))}
            </select>
            <span className="inst-sel-caret" aria-hidden="true">▾</span>
          </div>
        </div>

        <div className="inst-fg inst-fg-to">
          <label className="inst-lbl" htmlFor="inst-to">To</label>
          <div className="inst-sel-wrap">
            <select
              id="inst-to"
              className="inst-inp inst-sel"
              value={toValues.includes(to) ? to : ''}
              onChange={e => setTo(e.target.value)}
              disabled={!from || !toValues.length}
            >
              {!toValues.includes(to) && (
                <option value="">{toValues.length ? 'Select end time' : '—'}</option>
              )}
              {toValues.map(v => (
                <option key={v} value={v}>{timeLabel(v)}</option>
              ))}
            </select>
            <span className="inst-sel-caret" aria-hidden="true">▾</span>
          </div>
        </div>

        <div className="inst-fg inst-fg-amt">
          <label className="inst-lbl" htmlFor="inst-amount">Rate / hr</label>
          <div className="inst-amt-box">
            <span className="inst-rupee" aria-hidden="true">₹</span>
            <input
              id="inst-amount"
              className="inst-amt-inp"
              type="number"
              inputMode="numeric"
              min="0"
              step="50"
              value={rate}
              onChange={e => setRate(e.target.value)}
              placeholder="1000"
              aria-describedby="inst-total-val"
            />
            <span className="inst-perhr" aria-hidden="true">/hr</span>
          </div>
        </div>
      </div>

      <div className="inst-quick">
        <span className="inst-lbl inst-quick-lbl">Quick Add</span>
        <div className="inst-qadd" role="group" aria-label="Quick add hours">
          {QUICK_HOURS.map(h => {
            const ok = quickOk(h)
            return (
              <button
                key={h}
                type="button"
                className={`inst-qbtn${ok && to === quickTarget(h) ? ' active' : ''}`}
                onClick={() => applyQuick(h)}
                disabled={!ok}
                title={ok ? undefined : 'Not available — overlaps a booked slot'}
              >
                +{h} hr{h > 1 ? 's' : ''}
              </button>
            )
          })}
        </div>
      </div>

      {/* Live total: hourly rate × duration (e.g. ₹1,000/hr × 4 hrs = ₹4,000) */}
      <div className={`inst-total${totalOk ? '' : ' is-empty'}`} aria-live="polite">
        <div className="inst-total-info">
          <span className="inst-total-lbl">Total</span>
          <span className="inst-total-calc">
            ₹{rateOk ? rateNum.toLocaleString('en-IN') : 0}/hr × {badDuration ? 0 : dur} {dur === 1 ? 'hr' : 'hrs'}
          </span>
        </div>
        <span className="inst-total-val" id="inst-total-val">
          {totalOk ? `₹${totalAmount.toLocaleString('en-IN')}` : '—'}
        </span>
      </div>

      <button
        type="button"
        className="inst-confirm"
        onClick={handleConfirm}
        disabled={saving || !canBook}
      >
        {saving ? 'Saving…' : '✓ Confirm Booking'}
      </button>

      <div className="inst-foot">
        {!date ? (
          <>Pick a date first.</>
        ) : !fromValues.length ? (
          <>No free slots left on this date — pick another date.</>
        ) : !from || !to ? (
          <>Pick a start time and end time.</>
        ) : badDuration ? (
          <>⏱️ Minimum booking is 1 hour — pick an end time at least 1 hour after the start.</>
        ) : isPast ? (
          <>That time has already passed — pick an upcoming time.</>
        ) : freeBox ? (
          <>
            <span className="inst-foot-dot" aria-hidden="true" />
            <strong>{fmtD(date)}</strong> · <strong>{t12(from)} – {t12(to)}</strong>
            {overnight ? ' (next day)' : ''} · <strong>{boxAutoLabel(freeBox)}</strong> (auto)
            {' '}· {hoursLabel(dur)} · Status <strong>Pending</strong>
          </>
        ) : (
          <>No box is free for this time — pick another time.</>
        )}
      </div>
    </div>
  )
}
