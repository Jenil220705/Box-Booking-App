import React, { useState, useEffect, useMemo, useRef } from 'react'
import { useApp } from '../context/AppContext'
import {
  TODAY, toLocalISO, calcH, t12, fmtD, hhmm, fillTemplate, isSlotError,
  isOvernight, endDateOf, addDaysISO, rangesOverlap, hoursLabel, ensureTemplateHours
} from '../utils/helpers'
import { supabase } from '../supabase'
import { isInvalidStatusError } from '../utils/bookingSync'
import { waLink } from '../utils/platform'
import {
  createAvailability, getFromValues, getToValues, reconcileSlot, switchFrom,
  timePlus, timeLabel
} from '../utils/availability'

const DAY_NAMES = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
const DEFAULT_RATE = '1000'
const DEFAULT_QUICK_ADD = [1, 2, 3, 4, 5]

// All booking dates for start date + weekdays + number of weeks
const buildDates = (startStr, days, weeks) => {
  const out = []
  if (!startStr || !days || !days.length || !(weeks > 0)) return out
  for (let w = 0; w < weeks; w++) {
    for (const dayOfWeek of days) {
      const d = new Date(startStr + 'T12:00:00')
      const diff = (dayOfWeek - d.getDay() + 7) % 7
      d.setDate(d.getDate() + diff + w * 7)
      out.push(toLocalISO(d))
    }
  }
  return out.sort()
}

export default function RecurModal({ open, onClose, editData }) {
  const {
    cfg,
    addNotif,
    showToast,
    bookings,
    boxes,
    loadCustomers,
    loadRecurring,
    loadBookings,
    sendConfirmation,
    DEFAULT_RECUR_WA_TEMPLATE
  } = useApp()

  const [rName, setRName] = useState('')
  const [rPhone, setRPhone] = useState('')
  const [rDate, setRDate] = useState(TODAY)
  const [rFrom, setRFrom] = useState('19:00')
  const [rTo, setRTo] = useState('21:00')
  const [rWeeks, setRWeeks] = useState(4)
  const [rRate, setRRate] = useState(DEFAULT_RATE)
  const [rBoxId, setRBoxId] = useState('')
  const [selDays, setSelDays] = useState([1]) // Mon default
  const [saving, setSaving] = useState(false)
  const skipReconcileRef = useRef(false)
  const activeBoxes = boxes.filter(box => box.active)
  const showBoxField = activeBoxes.length > 1
  const editGid = editData && editData.gid ? editData.gid : null

  // Dates the recurring booking will create, used to hide any start/end time
  // that is already booked on one of those days in this box.
  const parsedWeeks = parseInt(rWeeks, 10)
  const availWeeks = parsedWeeks > 0 ? Math.min(parsedWeeks, 52) : 0
  const recurDates = useMemo(
    () => buildDates(rDate, selDays, availWeeks),
    [rDate, selDays, availWeeks]
  )
  const isFree = useMemo(
    () => createAvailability({
      bookings, boxes, dates: recurDates, boxId: rBoxId || null, excludeGid: editGid
    }),
    [bookings, boxes, recurDates, rBoxId, editGid]
  )
  const fromValues = useMemo(() => getFromValues(isFree), [isFree])
  const toValues = useMemo(() => getToValues(isFree, rFrom), [isFree, rFrom])

  // Reset / prefill the form every time the modal is opened
  useEffect(() => {
    if (!open) return
    skipReconcileRef.current = true

    const firstBox = boxes.filter(b => b.active)[0] || boxes[0]

    if (!editData) {
      const initDays = [1]
      const initFree = createAvailability({
        bookings, boxes, dates: buildDates(TODAY, initDays, 4),
        boxId: firstBox ? firstBox.id : null
      })
      const slot = reconcileSlot(initFree, '19:00', '21:00')
      setRName('')
      setRPhone('')
      setRDate(TODAY)
      setRFrom(slot.from)
      setRTo(slot.to)
      setRWeeks(4)
      setRRate(DEFAULT_RATE)
      setSelDays(initDays)
      setRBoxId(firstBox ? firstBox.id : '')
      return
    }

    const editDays = (editData.days || []).map(day => DAY_NAMES.indexOf(day)).filter(d => d >= 0)
    const editFrom = editData.from || '19:00'
    const editTo = editData.to || '21:00'
    const editWeeks = editData.weeks || 4
    const selectedBox = boxes.find(b => b.name === editData.box)
    const editBoxId = selectedBox ? selectedBox.id : (firstBox ? firstBox.id : '')
    const editFree = createAvailability({
      bookings, boxes,
      dates: buildDates(TODAY, editDays, Math.min(parseInt(editWeeks, 10) || 0, 52)),
      boxId: editBoxId || null, excludeGid: editData.gid || null
    })
    const slot = reconcileSlot(editFree, editFrom, editTo)

    setRName(editData.name || '')
    setRPhone(editData.phone || '')
    setRDate(TODAY)
    setRFrom(slot.from)
    setRTo(slot.to)
    setRWeeks(editWeeks)
    setRRate(editData.rate || DEFAULT_RATE)
    setSelDays(editDays)
    setRBoxId(editBoxId || '')
  }, [open, editData, boxes])

  // Keep the chosen time valid when the box, start date, weekdays or weeks
  // change, or when another booking takes the slot.
  useEffect(() => {
    if (!open) return
    if (skipReconcileRef.current) { skipReconcileRef.current = false; return }
    const next = reconcileSlot(isFree, rFrom, rTo)
    if (next.from !== rFrom) setRFrom(next.from)
    if (next.to !== rTo) setRTo(next.to)
  }, [open, isFree, rFrom, rTo])

  const toggleDay = (d) => {
    setSelDays(prev => prev.includes(d) ? prev.filter(x => x !== d) : [...prev, d])
  }

  const overnight = isOvernight(rFrom, rTo)
  const recurDur = calcH(rFrom, rTo)
  const recurAmount = Math.round(recurDur * (parseFloat(rRate) || 0))
  const quickAdd = (cfg.quickAddHours && cfg.quickAddHours.length
    ? cfg.quickAddHours
    : DEFAULT_QUICK_ADD)

  const quickTarget = (hrs) => timePlus(rFrom, hrs * 60)
  const quickOk = (hrs) => !!rFrom && toValues.includes(quickTarget(hrs))
  const applyQuick = (hrs) => { if (quickOk(hrs)) setRTo(quickTarget(hrs)) }

  // Moving From keeps the current duration when possible, otherwise the
  // closest free end time.
  const onFromChange = (val) => {
    const next = switchFrom(isFree, rFrom, rTo, val)
    setRFrom(next.from)
    setRTo(next.to)
  }

  const preview = () => {
    const names = selDays.map(d => DAY_NAMES[d]).join(' + ')
    const total = selDays.length * (parseInt(rWeeks) || 0)
    const boxName = boxes.find(b => String(b.id) === String(rBoxId))?.name || ''
    return `${rName || 'Customer'} · ${boxName} · ${names} · ${rWeeks} weeks → ${total} bookings will be created`
  }

  // Returns the first clashing booking (or null). Bookings of excludeGid are ignored.
  // Also checks the day before/after each date so overnight slots are handled.
  const findConflict = async (dates, excludeGid) => {
    const checkDates = new Set()
    dates.forEach(d => {
      checkDates.add(addDaysISO(d, -1))
      checkDates.add(d)
      checkDates.add(addDaysISO(d, 1))
    })

    const { data, error } = await supabase
      .from('bookings')
      .select('*')
      .eq('box_id', rBoxId)
      .in('booking_date', [...checkDates])

    if (error) return { error }

    const clash = (data || []).find(b => {
      if (b.status === 'cancelled') return false
      if (excludeGid && String(b.recurring_group_id) === String(excludeGid)) return false
      const bf = hhmm(b.start_time), bt = hhmm(b.end_time)
      return dates.some(d => rangesOverlap(d, rFrom, rTo, b.booking_date, bf, bt))
    })
    return { clash }
  }

  const sendRecurWA = (dates, weeks) => {
    const ph = rPhone.replace(/\D/g, '')
    if (!ph) return
    const datesText = dates.map(d => '📅 ' + fmtD(d)).join('\n')
    const tmpl = ensureTemplateHours(cfg.recurWaTmpl || DEFAULT_RECUR_WA_TEMPLATE)
    const msg = fillTemplate(tmpl, {
      name: rName,
      date: fmtD(dates[0]),
      from: t12(rFrom),
      to: t12(rTo) + (isOvernight(rFrom, rTo) ? ' (next day)' : ''),
      hours: hoursLabel(calcH(rFrom, rTo)),
      days: selDays.map(d => DAY_NAMES[d]).join(', '),
      weeks: String(weeks),
      dates: datesText,
      ground: cfg.ground,
      address: cfg.address,
      contact: cfg.contact
    })

    // Android/web opens WhatsApp automatically; iPhone shows the Send
    // confirmation sheet with a one-tap WhatsApp button.
    sendConfirmation({ name: rName, waUrl: waLink(rPhone, msg) })
  }

  const validate = () => {
    if (!rName.trim() || !rDate || !rFrom || !rTo || !rBoxId || !rRate) {
      showToast('Fill required fields', 'e')
      return false
    }
    if (rPhone.length !== 10) {
      showToast('Enter valid 10 digit mobile number', 'e')
      return false
    }
    if (rFrom === rTo) {
      showToast('Start time and end time cannot be same', 'e')
      return false
    }
    if (calcH(rFrom, rTo) < 1) {
      showToast('Minimum booking duration is 1 hour', 'e')
      return false
    }
    if (parseFloat(rRate) <= 0) {
      showToast('Rate must be greater than 0', 'e')
      return false
    }
    if (!selDays.length) {
      showToast('Select at least one day', 'e')
      return false
    }
    const w = parseInt(rWeeks)
    if (!w || w < 1 || w > 52) {
      showToast('Weeks must be between 1 and 52', 'e')
      return false
    }
    return true
  }

  const saveRecur = async () => {
    if (saving) return
    if (editData && !editData.gid) {
      showToast('Recurring id missing', 'e')
      return
    }
    if (!validate()) return

    setSaving(true)
    try {
      if (editData) await updateRecurring()
      else await createRecurring()
    } finally {
      setSaving(false)
    }
  }

  const rowFor = (dateStr, gid) => ({
    customer_name: rName.trim(),
    phone: rPhone,
    booking_date: dateStr,
    start_time: rFrom,
    end_time: rTo,
    // Generated sessions start as pending; loadBookings marks each one
    // completed as soon as its own end time has gone.
    status: 'pending',
    amount: Math.round(calcH(rFrom, rTo) * (parseFloat(rRate) || 0)),
    rate_per_hour: parseFloat(rRate) || 0,
    box_id: rBoxId,
    recurring_group_id: gid
  })

  const groupPayload = (weeks) => ({
    customer_name: rName.trim(),
    phone: rPhone,
    box_id: rBoxId,
    days: selDays,
    start_time: rFrom,
    end_time: rTo,
    weeks,
    rate_per_hour: parseFloat(rRate) || 0
  })

  // ---------------- EDIT ----------------
  const updateRecurring = async () => {
    const gid = editData.gid
    const weeks = parseInt(rWeeks)
    const dates = buildDates(rDate, selDays, weeks)

    // 1. check for clashes BEFORE touching anything
    const { clash, error: chkErr } = await findConflict(dates, gid)
    if (chkErr) { showToast(chkErr.message, 'e'); return }
    if (clash) {
      showToast(`${fmtD(clash.booking_date)} ${t12(rFrom)}–${t12(rTo)}${overnight ? ' (next day)' : ''} already booked`, 'e')
      return
    }

    // 2. update the group
    const { error: grpErr } = await supabase
      .from('recurring_groups')
      .update(groupPayload(weeks))
      .eq('id', gid)
    if (grpErr) { showToast(grpErr.message, 'e'); return }

    // 3. back up + remove this group's bookings from the start date onward
    //    (older bookings stay untouched as history)
    const { data: oldRows, error: oldErr } = await supabase
      .from('bookings')
      .select('*')
      .eq('recurring_group_id', gid)
      .gte('booking_date', rDate)
    if (oldErr) { showToast(oldErr.message, 'e'); return }

    const { error: delErr } = await supabase
      .from('bookings')
      .delete()
      .eq('recurring_group_id', gid)
      .gte('booking_date', rDate)
    if (delErr) { showToast(delErr.message, 'e'); return }

    // 4. create the new bookings; restore the old ones if this fails
    let { error: insErr } = await supabase
      .from('bookings')
      .insert(dates.map(d => rowFor(d, gid)))

    // Older schemas that only accept 'confirmed': retry (status is time-based)
    if (insErr && isInvalidStatusError(insErr)) {
      const retry = await supabase
        .from('bookings')
        .insert(dates.map(d => ({ ...rowFor(d, gid), status: 'confirmed' })))
      insErr = retry.error || null
    }

    if (insErr) {
      console.error(insErr)
      if (oldRows && oldRows.length) {
        const restore = oldRows.map(({ id, created_at, ...rest }) => rest)
        await supabase.from('bookings').insert(restore)
      }
      showToast(isSlotError(insErr) ? 'Slot already booked' : insErr.message, 'e')
      await loadBookings()
      return
    }

    await loadRecurring()
    await loadBookings()
    await loadCustomers()
    const boxLabel = boxes.find(b => String(b.id) === String(rBoxId))?.name || 'Box'
    addNotif(
      'Recurring Updated – ' + rName.trim(),
      `${selDays.map(d => DAY_NAMES[d]).join(' + ')} · ${weeks} weeks · ${dates.length} bookings · ${t12(rFrom)}–${t12(rTo)}${overnight ? ' (next day)' : ''} · ${boxLabel} · ₹${recurAmount.toLocaleString('en-IN')} per booking`,
      'edit'
    )
    showToast('Recurring updated', 's')
    onClose()
    sendRecurWA(dates, weeks)
  }

  // ---------------- CREATE ----------------
  const createRecurring = async () => {
    const weeks = parseInt(rWeeks)
    const dates = buildDates(rDate, selDays, weeks)

    // 1. check for clashes BEFORE creating anything
    const { clash, error: chkErr } = await findConflict(dates, null)
    if (chkErr) { showToast(chkErr.message, 'e'); return }
    if (clash) {
      showToast(`${fmtD(clash.booking_date)} ${t12(rFrom)}–${t12(rTo)}${overnight ? ' (next day)' : ''} already booked`, 'e')
      return
    }

    // 2. group
    const { data: groupData, error: groupError } = await supabase
      .from('recurring_groups')
      .insert(groupPayload(weeks))
      .select()
      .single()
    if (groupError) { showToast(groupError.message, 'e'); return }

    const gid = groupData.id

    // 3. bookings (remove the empty group again if this fails)
    let { error } = await supabase
      .from('bookings')
      .insert(dates.map(d => rowFor(d, gid)))

    // Older schemas that only accept 'confirmed': retry (status is time-based)
    if (error && isInvalidStatusError(error)) {
      const retry = await supabase
        .from('bookings')
        .insert(dates.map(d => ({ ...rowFor(d, gid), status: 'confirmed' })))
      error = retry.error || null
    }

    if (error) {
      console.error(error)
      await supabase.from('recurring_groups').delete().eq('id', gid)
      showToast(isSlotError(error) ? 'Slot already booked' : error.message, 'e')
      return
    }

    const created = dates.length
    const boxLabel = boxes.find(b => String(b.id) === String(rBoxId))?.name || 'Box'
    addNotif(
      'Recurring Created – ' + rName.trim(),
      `${selDays.map(d => DAY_NAMES[d]).join(' + ')} · ${weeks} weeks · ${created} bookings · ${t12(rFrom)}–${t12(rTo)}${overnight ? ' (next day)' : ''} · ${boxLabel} · ₹${recurAmount.toLocaleString('en-IN')} per booking`,
      'recurring'
    )

    // 4. customer record
    const { data: existingCustomer } = await supabase
      .from('customers')
      .select('*')
      .eq('phone', rPhone)
      .maybeSingle()

    if (existingCustomer) {
      await supabase
        .from('customers')
        .update({
          cnt: (existingCustomer.cnt || 0) + created,
          last: 'Today'
        })
        .eq('id', existingCustomer.id)
    } else {
      await supabase
        .from('customers')
        .insert([{ name: rName.trim(), phone: rPhone, notes: '', cnt: created, last: 'Today' }])
    }

    await loadRecurring()
    await loadBookings()
    await loadCustomers()
    showToast('Booking confirmed', 's')
    onClose()
    sendRecurWA(dates, weeks)
  }

  if (!open) return null

  return (
    <div className="mb open" onClick={e => { if(e.target===e.currentTarget) onClose() }}>
      <div className="modal">
        <div className="mh">
          <span className="mt">🔁 Recurring Booking</span>
          <button className="mc" onClick={onClose}>✕</button>
        </div>
       
        <div className="fg">
  <label className="flbl">Mobile Number *</label>

  <input
    className="fi"
    type="tel"
    value={rPhone}
    onChange={e =>
      setRPhone(
        e.target.value
          .replace(/\D/g, "")
          .slice(0,10)
      )
    }
    maxLength={10}
    inputMode="numeric"
    placeholder="9876543210"
  />
</div>
         <div className="fg">
          <label className="flbl">Customer Name *</label>
          <input className="fi" value={rName} onChange={e => setRName(e.target.value)} placeholder="e.g. Rahul Shah"/>
        </div>
        <div className="fg">
  <label className="flbl">Amount / Hour (₹) *</label>
  <input
    className="fi"
    type="number"
    value={rRate}
    onChange={e => setRRate(e.target.value)}
    placeholder="1000"
    min="1"
  />
</div>
        <div className="fg">
          <label className="flbl">Start Date *</label>
          <input className="fi" type="date" value={rDate} onChange={e => setRDate(e.target.value)}/>
          {editData && (
            <div style={{fontSize:'12px',color:'var(--tx3)',marginTop:'6px'}}>
              Bookings from this date onward will be replaced. Earlier bookings are kept.
            </div>
          )}
        </div>
        {showBoxField && (
  <div className="fg">

    <label className="flbl">Ground / Box *</label>

    <select
      className="fi"
      value={rBoxId}
      onChange={e => setRBoxId(e.target.value)}
    >
      {activeBoxes.map(box => (
        <option
          key={box.id}
          value={box.id}
        >
          {box.name}
        </option>
      ))}
    </select>

  </div>
)}
        <div className="fg">
          <label className="flbl">Time Slot *</label>
          <div className="tbar">
            <div className="tseg" style={{padding:'6px 10px'}}>
              <div className="tseg-lbl">From</div>
              <select
                value={fromValues.includes(rFrom) ? rFrom : ''}
                onChange={e => onFromChange(e.target.value)}
                disabled={!fromValues.length}
              >
                {!fromValues.includes(rFrom) && (
                  <option value="">{fromValues.length ? 'Select time' : 'No free slots'}</option>
                )}
                {fromValues.map(v => (
                  <option key={v} value={v}>{timeLabel(v)}</option>
                ))}
              </select>
            </div>
            <div className="tdiv"/>
            <div className="tseg" style={{padding:'6px 10px'}}>
              <div className="tseg-lbl">To</div>
              <select
                value={toValues.includes(rTo) ? rTo : ''}
                onChange={e => setRTo(e.target.value)}
                disabled={!rFrom || !toValues.length}
              >
                {!toValues.includes(rTo) && (
                  <option value="">{toValues.length ? 'Select end time' : '—'}</option>
                )}
                {toValues.map(v => (
                  <option key={v} value={v}>{timeLabel(v)}</option>
                ))}
              </select>
            </div>
            <div className="tdur">{recurDur > 0 ? recurDur+'h' : '–'}</div>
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
                    className={`qadd-btn${ok && rTo === quickTarget(h) ? ' active' : ''}`}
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
          {recurDates.length > 0 && !fromValues.length && (
            <div className="min-note">⛔ No free slots for the selected days and box — change the days, date or box.</div>
          )}
          {overnight && (
            <div className="overnight-note">
              🌙 Overnight booking — ends next day ({fmtD(endDateOf(rDate, rFrom, rTo))}) at {t12(rTo)}
            </div>
          )}
        </div>
        <div className="bsum">
          <div className="bsum-line">
            <span>
              {rFrom && rTo
                ? `🕒 ${t12(rFrom)} – ${t12(rTo)}${overnight ? ' (next day)' : ''}`
                : '🕒 No free slot selected'}
            </span>
            <strong>{recurDur > 0 ? recurDur + ' hrs' : '—'}</strong>
          </div>
          <div className="bsum-line">
            <span>💰 ₹{(parseFloat(rRate) || 0).toLocaleString('en-IN')} / hr × {recurDur > 0 ? recurDur : 0} hrs</span>
            <strong style={{color:'var(--blue)'}}>₹{recurAmount.toLocaleString('en-IN')}</strong>
          </div>
        </div>
        <div className="fg">
          <label className="flbl">Repeat on Days *</label>
          <div className="dp">
            {DAY_NAMES.map((d, i) => (
              <button key={i} type="button" className={`db${selDays.includes(i)?' sel':''}`}
                onClick={() => toggleDay(i)}>{d}</button>
            ))}
          </div>
        </div>
        <div className="fg">
          <label className="flbl">Number of Weeks *</label>
          <input className="fi" type="number" value={rWeeks} onChange={e => setRWeeks(e.target.value)} min="1" max="52"/>
        </div>
        
        <div style={{background:'var(--bl)',borderRadius:'var(--r)',padding:'12px 14px',fontSize:'13px',color:'var(--bd)',marginBottom:'4px',lineHeight:'1.6'}}>
          ℹ️ <strong>{preview()}</strong>
        </div>
        <div className="fa">
        
          <button className="btn btn-p" onClick={saveRecur} disabled={saving}>{saving ? "Saving..." : 

editData

?

"💾 Save Changes"

:

"🔁 Create Bookings"

}</button>
        </div>
      </div>
    </div>
  )
}
