import React, { useMemo, useRef, useState } from 'react'
import { useApp } from '../context/AppContext'
import { TODAY, TMR, fmtD, hoursLabel, t12 } from '../utils/helpers'
import { buildBookedBlocks } from '../utils/slots'

const DAY_TABS = [
  { key: 'today', label: 'Today', date: TODAY, empty: 'No bookings today' },
  { key: 'tomorrow', label: 'Tomorrow', date: TMR, empty: 'No bookings tomorrow' }
]
const shortDate = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', {
  weekday: 'short', day: 'numeric', month: 'short'
})
const fullDate = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
})
const pickedDate = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', {
  day: '2-digit', month: 'short', year: 'numeric'
})

// Dashboard Slot Status — booked blocks only for Today / Tomorrow or any
// custom date picked from the calendar. One block per booking with that
// customer's own full timing (e.g. a 9–11 PM booking is a single
// "9:00 – 11:00 PM" block, not hourly rows). Tap a block to open Update
// Booking (where Delete sits beside it).
export default function SlotStatusCard({ onEditBooking }) {
  const { bookings, boxes } = useApp()
  // 'today' | 'tomorrow' | 'custom'
  const [dayKey, setDayKey] = useState('today')
  const [customDate, setCustomDate] = useState('')
  const dateInpRef = useRef(null)

  const custom = dayKey === 'custom' && !!customDate
  const tab = DAY_TABS.find(t => t.key === dayKey) || DAY_TABS[0]
  const activeDate = custom ? customDate : tab.date

  const blocks = useMemo(() => buildBookedBlocks(bookings, activeDate), [bookings, activeDate])
  const activeBoxes = (boxes || []).filter(b => b && b.active)
  // Same rule as Bookings / Recurring / Calendar: the box name is only shown
  // when more than one box is enabled. With a single box (e.g. only Box 1)
  // the block just shows the duration ("2 hrs"), no redundant "Box 1".
  const showBox = activeBoxes.length > 1

  const boxName = (boxId) => {
    const found = (boxes || []).find(b => String(b.id) === String(boxId))
    if (found) return found.name
    return activeBoxes.length ? 'Box' : 'Ground'
  }

  const metaOf = (slot) => {
    const extra = slot.carryOver
      ? `started ${t12(slot.from)}`
      : hoursLabel(slot.fullHours)
    return showBox ? `${boxName(slot.box_id)} · ${extra}` : extra
  }

  // Tabs switch between Today / Tomorrow and clear the custom date cell.
  const pickTab = (key) => {
    setDayKey(key)
    setCustomDate('')
  }

  // Picking a date from the calendar shows that date's bookings; today's and
  // tomorrow's dates simply highlight their matching tab.
  const pickDate = (val) => {
    setCustomDate(val || '')
    if (!val) {
      setDayKey(k => (k === 'custom' ? 'today' : k))
      return
    }
    if (val === TODAY) { setDayKey('today'); return }
    if (val === TMR) { setDayKey('tomorrow'); return }
    setDayKey('custom')
  }

  // Clicking the small calendar icon opens the full calendar picker
  // (showPicker). Browsers without showPicker fall back to revealing the
  // native date input over the tabs row.
  const openCalendar = () => {
    const inp = dateInpRef.current
    if (!inp) return
    if (typeof inp.showPicker === 'function') {
      try { inp.showPicker(); return } catch {}
    }
    inp.classList.add('is-native')
    try { inp.focus(); inp.click() } catch {}
  }

  const heading = custom ? fullDate(activeDate) : `${tab.label} · ${fmtD(tab.date)}`
  const emptyText = custom ? `No bookings on ${fmtD(activeDate)}` : tab.empty

  return (
    <div className="card tsl-card">
      <div className="tsl-head">
        <div className="tsl-head-txt">
          <div className="tsl-title">Slot Status</div>
          <div className="tsl-date">
            {heading} · {blocks.length} {blocks.length === 1 ? 'booking' : 'bookings'}
          </div>
        </div>
      </div>

      <div className="tsl-tabs" role="group" aria-label="Slot status day">
        {DAY_TABS.map(t => (
          <button
            key={t.key}
            type="button"
            aria-pressed={dayKey === t.key}
            className={`tsl-tab tsl-tab-${t.key}${dayKey === t.key ? ' active' : ''}`}
            onClick={() => pickTab(t.key)}
          >
            <span className="tsl-tab-lbl">{t.label}</span>
            <span className="tsl-tab-date">{shortDate(t.date)}</span>
          </button>
        ))}

        <button
          type="button"
          className={`tsl-cal-btn${custom ? ' active' : ''}`}
          onClick={openCalendar}
          aria-label={customDate ? `Pick another date (currently ${pickedDate(customDate)})` : 'Pick another date from the calendar'}
          aria-pressed={custom}
          title={customDate ? `Pick another date · ${pickedDate(customDate)}` : 'Pick another date'}
        >
          <svg className="tsl-cal-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <rect x="3" y="4.5" width="18" height="16.5" rx="3" />
            <path d="M3 9.5h18" />
            <path d="M8 2.5v4M16 2.5v4" />
            <circle cx="8.3" cy="14.2" r="1.1" fill="currentColor" stroke="none" />
            <circle cx="12" cy="14.2" r="1.1" fill="currentColor" stroke="none" />
            <circle cx="15.7" cy="14.2" r="1.1" fill="currentColor" stroke="none" />
          </svg>
        </button>
        <input
          ref={dateInpRef}
          type="date"
          className="tsl-date-inp"
          value={customDate}
          onChange={e => { e.target.classList.remove('is-native'); pickDate(e.target.value) }}
          onBlur={e => e.target.classList.remove('is-native')}
          tabIndex={-1}
          aria-hidden="true"
        />
      </div>

      <div className="tsl-grid">
        {blocks.length ? blocks.map(slot => (
          <button
            key={slot.key}
            type="button"
            className="tsl-slot is-booked"
            onClick={() => onEditBooking && onEditBooking(slot.id)}
            title="Edit this booking"
          >
            <span className="tsl-slot-top">
              <span className="tsl-time">{slot.label}</span>
              {slot.tag && <span className="tsl-tag">{slot.tag}</span>}
            </span>
            <span className="tsl-status">👤 {slot.name}</span>
            <span className="tsl-meta">{metaOf(slot)}</span>
          </button>
        )) : (
          <div className="tsl-empty">{emptyText}</div>
        )}
      </div>
    </div>
  )
}
