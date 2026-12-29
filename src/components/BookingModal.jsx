import React, { useState, useEffect, useMemo, useRef } from 'react'
import { useApp } from '../context/AppContext'
import { supabase } from '../supabase'
import {
  TODAY, calcH, t12, fmtD, hhmm, fillTemplate, isSlotError,
  isOvernight, endDateOf, addDaysISO, rangesOverlap, hoursLabel, ensureTemplateHours,
  bookingLiveStatus
} from '../utils/helpers'
import { updateBookingRow } from '../utils/bookingSync'
import { waLink, smsLink } from '../utils/platform'
import {
  createAvailability, getFromValues, getToValues, reconcileSlot, switchFrom,
  timePlus, timeLabel
} from '../utils/availability'

const DEFAULT_RATE = 1000
const DEFAULT_QUICK_ADD = [1, 2, 3, 4, 5]

export default function BookingModal({ open, onClose, editId, prefillDate, prefillFrom }) {
  const { bookings, setBookings, customers, setCustomers, loadCustomers, boxes, cfg, addNotif, showToast, sendConfirmation, DEFAULT_WA_TEMPLATE, DEFAULT_SMS_TEMPLATE } = useApp()
  const [boxId, setBoxId] = useState('')
  const [deleting, setDeleting] = useState(false)

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [date, setDate] = useState(TODAY)
  const [from, setFrom] = useState('19:00')
  const [to, setTo] = useState('21:00')
  const [rate, setRate] = useState(DEFAULT_RATE)
  const skipReconcileRef = useRef(false)

  useEffect(() => {
    if (!open) return
    skipReconcileRef.current = true

    if (editId) {
      const b = bookings.find(x => x.id === editId)
      if (!b) return
      // Drop a booked slot (from another booking in the same box) before
      // showing the form; the booking being edited is excluded.
      const editFree = createAvailability({
        bookings, boxes, dates: b.date ? [b.date] : [],
        boxId: b.box_id || null, excludeId: editId
      })
      const slot = reconcileSlot(editFree, b.from, b.to)
      setName(b.name)
      setPhone(b.phone)
      setDate(b.date)
      setFrom(slot.from)
      setTo(slot.to)
      setBoxId(b.box_id || '')
      setRate(
        b.rate_per_hour ||
        Math.round((b.amount || 0) / (calcH(b.from, b.to) || 1))
      )
      return
    }

    const activeBoxes = boxes.filter(box => box.active)
    const nextBoxId = activeBoxes.length > 0 ? activeBoxes[0].id : ''
    const nextDate = prefillDate || TODAY
    let nextTo = '21:00'
    if (prefillFrom) {
      // default +1hr (wraps past midnight for late slots)
      const [h, m] = prefillFrom.split(':').map(Number)
      const toMins = (h * 60 + m + 60) % 1440
      nextTo = String(Math.floor(toMins / 60)).padStart(2, '0') + ':' + String(toMins % 60).padStart(2, '0')
    }
    // If the pre-filled slot is already booked in this box, start from the
    // next free time instead of offering the booked one.
    const newFree = createAvailability({
      bookings, boxes, dates: nextDate ? [nextDate] : [], boxId: nextBoxId || null
    })
    const slot = reconcileSlot(newFree, prefillFrom || '19:00', nextTo)

    setName('')
    setPhone('')
    setRate(DEFAULT_RATE)
    setDate(nextDate)
    setFrom(slot.from)
    setTo(slot.to)
    setBoxId(nextBoxId)
  }, [open, editId])

  // If boxes finish loading after the modal opened, pick the first active box
  useEffect(() => {
    if (!open) return
    const active = boxes.filter(box => box.active)
    if (active.length && !boxId) setBoxId(active[0].id)
  }, [open, boxes, boxId])

  const dur = calcH(from, to)
  const overnight = isOvernight(from, to)
  const endDate = endDateOf(date, from, to)
  const amount = Math.round(dur * Number(rate || 0))
  const rateNum = Number(rate || 0)
  const activeBoxes = boxes.filter(box => box.active)
  const showBoxField = activeBoxes.length > 1

  // Booked slots in this box + date are removed from the From / To dropdowns
  // (the booking being edited never blocks its own slot).
  const isFree = useMemo(
    () => createAvailability({
      bookings, boxes, dates: date ? [date] : [],
      boxId: boxId || null, excludeId: editId || null
    }),
    [bookings, boxes, date, boxId, editId]
  )
  const fromValues = useMemo(() => getFromValues(isFree), [isFree])
  const toValues = useMemo(() => getToValues(isFree, from), [isFree, from])

  // Keep the chosen slot valid when the date, box or bookings change.
  useEffect(() => {
    if (!open) return
    if (skipReconcileRef.current) { skipReconcileRef.current = false; return }
    const next = reconcileSlot(isFree, from, to)
    if (next.from !== from) setFrom(next.from)
    if (next.to !== to) setTo(next.to)
  }, [open, isFree, from, to])

  const quickAdd = (cfg.quickAddHours && cfg.quickAddHours.length
    ? cfg.quickAddHours
    : DEFAULT_QUICK_ADD)

  const quickTarget = (hrs) => timePlus(from, hrs * 60)
  const quickOk = (hrs) => !!from && toValues.includes(quickTarget(hrs))
  const applyQuick = (hrs) => { if (quickOk(hrs)) setTo(quickTarget(hrs)) }

  // Moving From keeps the current duration when possible, otherwise the
  // closest free end time.
  const onFromChange = (val) => {
    const next = switchFrom(isFree, from, to, val)
    setFrom(next.from)
    setTo(next.to)
  }

  const phoneAutofill = (val) => {
    const onlyNumbers = val.replace(/\D/g, '').slice(0, 10)
    setPhone(onlyNumbers)
    const match = customers.find(c => c.phone === onlyNumbers)
    if (match) setName(match.name)
  }

  // Overnight-safe message variables (shows "(next day)" for slots past midnight)
  const templateVars = (n = name) => ({
    name: n || 'Customer',
    date: fmtD(date) || date,
    from: t12(from),
    to: t12(to) + (overnight ? ' (next day)' : ''),
    hours: hoursLabel(calcH(from, to)),
    ground: cfg.ground,
    address: cfg.address,
    contact: cfg.contact
  })

  const handleSave = async () => {
    const oldBooking = bookings.find(b => b.id === editId)

    if (!name || !phone || !date || !from || !to || !boxId) {
      showToast('Fill all required fields', 'e'); return
    }
    if (phone.length !== 10) {
      showToast('Enter valid 10 digit mobile number', 'e'); return
    }
    if (from === to) {
      showToast('Start time and end time cannot be same', 'e'); return
    }
    if (calcH(from, to) < 1) {
      showToast('Minimum booking duration is 1 hour', 'e'); return
    }
    const boxLabel = boxes.find(b => String(b.id) === String(boxId))?.name || 'Box'

    // Check the start date and the days either side:
    // an overnight booking from yesterday may still be running early today,
    // and today's overnight booking may run into tomorrow morning.
    const checkDates = [addDaysISO(date, -1), date, addDaysISO(date, 1)]
    const { data: existing, error: checkError } = await supabase
      .from('bookings')
      .select('*')
      .eq('box_id', boxId)
      .in('booking_date', checkDates)

    if (checkError) {
      alert(checkError.message)
      return
    }

    const conflictB = (existing || []).find(b =>
      String(b.id) !== String(editId) &&
      b.status !== 'cancelled' &&
      rangesOverlap(
        date, from, to,
        b.booking_date, hhmm(b.start_time), hhmm(b.end_time)
      )
    )

    if (conflictB) {
      const cFrom = hhmm(conflictB.start_time), cTo = hhmm(conflictB.end_time)
      showToast(`Slot already booked (${fmtD(conflictB.booking_date)} ${t12(cFrom)}–${t12(cTo)}${isOvernight(cFrom, cTo) ? ' next day' : ''})`, 'e')
      return
    }

    const amt = Math.round(calcH(from, to) * Number(rate || 0))
    // Status is based on the booking's time: pending until the end time has
    // gone, then completed. A cancelled booking stays cancelled when edited.
    const finalStatus = editId && oldBooking?.status === 'cancelled'
      ? 'cancelled'
      : bookingLiveStatus({
          booking_date: date,
          start_time: from,
          end_time: to,
          status: 'pending'
        })

    let newBookings
    if (editId) {
      const { error } = await updateBookingRow(editId, {
        customer_name: name,
        phone: phone,
        booking_date: date,
        start_time: from,
        end_time: to,
        amount: amt,
        rate_per_hour: Number(rate),
        status: finalStatus,
        box_id: boxId
      })

      if (error) {
        console.error(error)
        if (isSlotError(error)) {
          showToast('Slot already booked', 'e')
          return
        }
        alert(error.message)
        return
      }

      newBookings = bookings.map(b =>
        b.id === editId
          ? {
              ...b,
              name,
              phone,
              date,
              from,
              to,
              status: finalStatus,
              amount: amt,
              rate_per_hour: Number(rate),
              box_id: boxId,
              end_date: endDateOf(date, from, to)
            }
          : b
      )

      setBookings(newBookings)
      const oldBoxLabel = boxes.find(b => String(b.id) === String(oldBooking?.box_id))?.name || 'Box'
      const changes = []
      if (oldBooking) {
        if (oldBooking.date !== date) changes.push(`date ${fmtD(oldBooking.date)} → ${fmtD(date)}`)
        if (oldBooking.from !== from || oldBooking.to !== to) changes.push(`time ${t12(oldBooking.from)}–${t12(oldBooking.to)} → ${t12(from)}–${t12(to)}${overnight ? ' (next day)' : ''}`)
        if (String(oldBooking.box_id) !== String(boxId)) changes.push(`box ${oldBoxLabel} → ${boxLabel}`)
        if (Number(oldBooking.amount || 0) !== amt) changes.push(`amount ₹${Number(oldBooking.amount || 0).toLocaleString('en-IN')} → ₹${amt.toLocaleString('en-IN')}`)
        if (oldBooking.name !== name) changes.push(`name ${oldBooking.name} → ${name}`)
        if (oldBooking.phone !== phone) changes.push(`phone ${oldBooking.phone} → ${phone}`)
      }
      addNotif(
        'Booking Updated – ' + name,
        changes.length
          ? changes.join(' · ')
          : `${fmtD(date)} ${t12(from)}–${t12(to)}${overnight ? ' (next day)' : ''} · ${boxLabel} · ₹${amt.toLocaleString('en-IN')}`,
        'edit'
      )
      if (oldBooking && oldBooking.phone !== phone) {
        setCustomers(prev =>
          prev.map(c => {
            if (c.phone === oldBooking.phone) {
              return { ...c, active_count: Math.max(0, (c.active_count || 0) - 1) }
            }
            if (c.phone === phone) {
              return { ...c, active_count: (c.active_count || 0) + 1 }
            }
            return c
          })
        )
      }
      showToast('Booking updated', 's')
    } else {
      const { data, error } = await supabase
        .from('bookings')
        .insert([{
          customer_name: name,
          phone: phone,
          booking_date: date,
          start_time: from,
          end_time: to,
          amount: amt,
          rate_per_hour: Number(rate),
          status: 'pending',
          box_id: boxId
        }])
        .select()

      if (error) {
        console.error(error)
        if (isSlotError(error)) {
          showToast('Slot already booked', 'e')
          return
        }
        alert(error.message)
        return
      }

      const nb = {
        id: data[0].id,
        name,
        phone,
        date,
        from,
        to,
        status: finalStatus,
        amount: amt,
        rate_per_hour: Number(rate),
        box_id: boxId,
        end_date: endDateOf(date, from, to)
      }

      newBookings = [...bookings, nb]
      setBookings(newBookings)
      addNotif(
        'New Booking – ' + name,
        `${fmtD(date)} ${t12(from)}–${t12(to)}${overnight ? ' (next day)' : ''} · ${boxLabel} · ₹${amt.toLocaleString('en-IN')}`,
        'booking'
      )

      // update customers
      const { data: existingCustomer } = await supabase
        .from('customers')
        .select('*')
        .eq('phone', phone)
        .maybeSingle()

      if (existingCustomer) {
        await supabase
          .from('customers')
          .update({
            cnt: (existingCustomer.cnt || 0) + 1,
            active_count: (existingCustomer.active_count || 0) + 1,
            last: 'Today'
          })
          .eq('id', existingCustomer.id)

        setCustomers(prev =>
          prev.map(c =>
            c.id === existingCustomer.id
              ? {
                  ...c,
                  cnt: (c.cnt || 0) + 1,
                  active_count: (c.active_count || 0) + 1,
                  last: 'Today'
                }
              : c
          )
        )
      } else {
        const { data: newCustomer } = await supabase
          .from('customers')
          .insert([{
            name,
            phone,
            notes: '',
            cnt: 1,
            active_count: 1,
            last: 'Today'
          }])
          .select()
          .single()

        if (newCustomer) {
          setCustomers(prev => [
            ...prev,
            {
              id: newCustomer.id,
              name: newCustomer.name,
              phone: newCustomer.phone,
              notes: newCustomer.notes || '',
              cnt: newCustomer.cnt || 0,
              active_count: newCustomer.active_count || 0,
              last: newCustomer.last || 'Today'
            }
          ])
        }
      }
      showToast('Booking confirmed', 's')
    }
    onClose()
    // Auto-send WA + SMS if not cancelled (Android/web opens both automatically;
    // iPhone shows the Send confirmation sheet with WhatsApp + SMS buttons)
    if (finalStatus !== 'cancelled') {
      const vars = templateVars()
      const waMsg = fillTemplate(ensureTemplateHours(cfg.waTmpl || DEFAULT_WA_TEMPLATE), vars)
      const smsMsg = fillTemplate(cfg.smsTmpl || DEFAULT_SMS_TEMPLATE, vars)
      sendConfirmation({
        name,
        waUrl: waLink(phone, waMsg),
        smsUrl: smsLink(phone, smsMsg)
      })
    }
  }

  // Delete the booking being edited right from this modal (same steps as the
  // Bookings list delete: DB row, in-memory list, notification, customer count).
  const handleDelete = async () => {
    if (!editId || deleting) return
    const oldBooking = bookings.find(b => b.id === editId)
    if (!oldBooking) return
    if (!window.confirm('Delete this booking?')) return

    setDeleting(true)
    const { error } = await supabase
      .from('bookings')
      .delete()
      .eq('id', editId)

    if (error) {
      console.error(error)
      setDeleting(false)
      showToast('Could not delete booking', 'e')
      return
    }

    setBookings(prev => prev.filter(b => b.id !== editId))
    const boxLabel = boxes.find(box => String(box.id) === String(oldBooking.box_id))?.name || 'Box'
    const ov = isOvernight(oldBooking.from, oldBooking.to) ? ' (next day)' : ''
    addNotif(
      'Booking Deleted – ' + oldBooking.name,
      `${fmtD(oldBooking.date)} ${t12(oldBooking.from)}–${t12(oldBooking.to)}${ov} · ${boxLabel} · ₹${Number(oldBooking.amount || 0).toLocaleString('en-IN')}`,
      'delete'
    )

    // Reduce the customer's lifetime count in the database
    try {
      const { data: customerData } = await supabase
        .from('customers')
        .select('*')
        .eq('phone', oldBooking.phone)
        .maybeSingle()

      if (customerData) {
        await supabase
          .from('customers')
          .update({ cnt: Math.max(0, (customerData.cnt || 0) - 1) })
          .eq('id', customerData.id)
      }
      if (loadCustomers) await loadCustomers()
    } catch (e) {
      console.error(e)
    }

    setDeleting(false)
    showToast('Booking deleted', 's')
    onClose()
  }

  if (!open) return null

  return (
    <div className="mb open" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal">
        <div className="mh">
          <span className="mt">{editId ? 'Update Booking' : 'New Booking'}</span>
          <button className="mc" onClick={onClose}>✕</button>
        </div>
        <div className="fg">
          <label className="flbl">Mobile Number *</label>
          <input
            className="fi"
            type="tel"
            value={phone}
            onChange={e => phoneAutofill(e.target.value)}
            maxLength={10}
            inputMode="numeric"
            placeholder="9876543210"
          />
        </div>
        <div className="fg">
          <label className="flbl">Customer Name *</label>
          <input
            className="fi"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="e.g. Rahul Shah"
            autoComplete="off"
          />
        </div>
        <div className="fg">
          <label className="flbl">Amount / Hour (₹) *</label>
          <input
            className="fi"
            type="number"
            min="0"
            value={rate}
            onChange={e => setRate(e.target.value)}
            placeholder="1000"
          />
        </div>
        {showBoxField && (
          <div className="fg">
            <label className="flbl">Box *</label>
            <select
              className="fs"
              value={boxId}
              onChange={e => setBoxId(e.target.value)}
            >
              {activeBoxes.map(box => (
                <option key={box.id} value={box.id}>{box.name}</option>
              ))}
            </select>
          </div>
        )}
        <div className="fg">
          <label className="flbl">Date *</label>
          <input className="fi" type="date" value={date} onChange={e => setDate(e.target.value)} />
        </div>
        <div className="fg">
          <label className="flbl">Time Slot *</label>
          <div className="tbar">
            <div className="tseg" style={{ padding: '6px 10px' }}>
              <div className="tseg-lbl">From</div>
              <select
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
            </div>
            <div className="tdiv" />
            <div className="tseg" style={{ padding: '6px 10px' }}>
              <div className="tseg-lbl">To</div>
              <select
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
            </div>
            <div className="tdur">{dur > 0 ? dur + 'h' : '–'}</div>
          </div>
          <div className="qadd-row">
            <span className="qadd-lbl">Quick Add:</span>
            <div className="qadd">
              {quickAdd.map(h => {
                const ok = quickOk(h)
                return (
                  <button
                    key={h}
                    type="button"
                    className={`qadd-btn${ok && to === quickTarget(h) ? ' active' : ''}`}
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
          {!fromValues.length && (
            <div className="min-note">⛔ No free slots for this date and box — pick another date or box.</div>
          )}
          {dur > 0 && dur < 1 && (
            <div className="min-note">⏱️ Minimum booking is 1 hour — pick an end time at least 1 hour after the start.</div>
          )}
          {overnight && (
            <div className="overnight-note">
              🌙 Overnight booking — ends next day, {fmtD(endDate)} at {t12(to)}
            </div>
          )}
        </div>
        <div className="bsum">
          <div className="bsum-line">
            <span>
              {from && to
                ? `🕒 ${t12(from)} – ${t12(to)}${overnight ? ' (next day)' : ''}`
                : '🕒 No free slot selected'}
            </span>
            <strong>{dur > 0 ? dur + ' hrs' : '—'}</strong>
          </div>
          <div className="bsum-line">
            <span>💰 ₹{rateNum.toLocaleString('en-IN')} / hr × {dur > 0 ? dur : 0} hrs</span>
            <strong style={{ color: 'var(--blue)' }}>₹{amount.toLocaleString('en-IN')}</strong>
          </div>
        </div>
        <div className={`fa${editId ? ' fa-edit' : ''}`}>
          {editId && (
            <button
              type="button"
              className="btn btn-d btn-del-booking"
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting ? 'Deleting…' : '🗑 Delete Booking'}
            </button>
          )}
          <button className="btn btn-p" onClick={handleSave}>{editId ? '✅ Update Booking' : '✅ Book'}</button>
        </div>
      </div>
    </div>
  )
}
