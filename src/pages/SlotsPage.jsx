import React, { useEffect, useState } from 'react'
import { useApp } from '../context/AppContext'
import {
  TODAY, YST, TMR, dayScheduleSummary, fmtD, fmtDur,
  t12, t12s, bc, isOvernight, endDateOf
} from '../utils/helpers'

const DAY_TABS = [
  { key: 'yesterday', label: 'Yesterday', date: YST },
  { key: 'today', label: 'Today', date: TODAY },
  { key: 'tomorrow', label: 'Tomorrow', date: TMR }
]

const shortDate = iso => {
  if (!iso) return ''
  return new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short'
  })
}

const fmtHours = mins => {
  const h = Math.round(((Number(mins) || 0) / 60) * 10) / 10
  return `${h}h`
}

export default function SlotsPage({ onNewBooking }) {
  const {
    bookings, boxes, go,
    slotsFilter, setSlotsFilter,
    slotsDate, setSlotsDate,
    setBookingsFilterDate
  } = useApp()

  const [date, setDate] = useState(slotsDate || TODAY)
  const [filter, setFilter] = useState(slotsFilter || 'all')

  // Optional one-shot intent from other pages
  useEffect(() => {
    if (slotsDate) { setDate(slotsDate); setSlotsDate('') }
  }, [slotsDate])
  useEffect(() => {
    if (slotsFilter) { setFilter(slotsFilter); setSlotsFilter('') }
  }, [slotsFilter])

  const summary = dayScheduleSummary(bookings, date, boxes)
  const dayLabel = date === TODAY ? 'Today' : date === YST ? 'Yesterday' : date === TMR ? 'Tomorrow' : 'Selected day'

  const openDayBookings = () => {
    setBookingsFilterDate(date)
    go('bookings')
  }

  const renderItem = (it, idx) => {
    const key = it.type + '-' + it.from + '-' + idx

    if (it.type === 'booked') {
      const b = it.booking
      const seg = it.seg
      const hrs = Number(seg.hours) || 0
      const share = Math.round(Number(seg.amount) || 0)
      const rate = Math.round(Number(seg.rate) || (hrs ? share / hrs : 0))
      const overnight = isOvernight(b.from, b.to)
      const endDate = endDateOf(b.date, b.from, b.to)
      const splitNote = seg.carryOver
        ? ` · ↳ started ${fmtD(b.date)} at ${t12(b.from)}`
        : seg.continuesNext
          ? ` · 🌙 continues after midnight until ${t12(b.to)}${overnight ? ' (' + fmtD(endDate) + ')' : ''}`
          : overnight
            ? ` · 🌙 ends 12:00 AM (${fmtD(endDate)})`
            : ''
      return (
        <button
          key={key}
          className="sched-item sched-booked"
          onClick={() => onNewBooking(b.id)}
          title="Edit booking"
        >
          <div className="sched-main">
            <div className="sched-top">
              <strong className="sched-name">🔴 {b.name}</strong>
              <span className={`badge ${bc(b.status)}`}>{b.status}</span>
            </div>
            <div className="sched-time">{t12s(it.from)} – {t12s(it.to)} · {hrs}h</div>
            <div className="sched-meta">
              ₹{share.toLocaleString('en-IN')} · ₹{rate.toLocaleString('en-IN')}/hr{splitNote}
            </div>
          </div>
          <span className="sched-cta">✏️ Edit</span>
        </button>
      )
    }

    if (it.type === 'gap') {
      return (
        <div key={key} className="sched-item sched-short">
          <div className="sched-main">
            <div className="sched-time">{t12s(it.from)} – {t12s(it.to)} · {fmtDur(it.minutes)}</div>
            <div className="sched-meta">Not bookable — under the 1 hour minimum</div>
          </div>
        </div>
      )
    }

    // free gap of 1 hour or more — tap to start a 1-hour booking
    const allDay = it.from === '00:00' && it.to === '24:00'
    return (
      <button
        key={key}
        className="sched-item sched-free"
        onClick={() => onNewBooking(null, date, it.from)}
        title={`Book from ${t12s(it.from)}`}
      >
        <div className="sched-main">
          <div className="sched-top">
            <strong className="sched-name">🟢 Available</strong>
          </div>
          <div className="sched-time">
            {allDay ? 'Full day · 24 hours' : `${t12s(it.from)} – ${t12s(it.to)}`}
          </div>
          <div className="sched-meta">
            {fmtDur(it.minutes)} free · tap to book 1 hr from {t12s(it.from)}
          </div>
        </div>
        <span className="sched-cta">Book →</span>
      </button>
    )
  }

  return (
    <div className="page">
      <div className="ph" style={{ gap: '12px', alignItems: 'flex-start' }}>
        <div>
          <div className="ph-title">🕒 Slot Status</div>
          <div className="ph-sub">Simple day view per box · bookings are 1 hour minimum</div>
        </div>
        <div className="ph-actions">
          <button className="btn btn-s btn-sm" onClick={openDayBookings}>📋 Bookings</button>
          <button className="btn btn-p" onClick={() => onNewBooking(null, date)}>➕ New Booking</button>
        </div>
      </div>

      {/* Quick day switch: Yesterday / Today / Tomorrow + any other date */}
      <div className="slot-days">
        {DAY_TABS.map(t => (
          <button
            key={t.key}
            className={`slot-day${date === t.date ? ' active' : ''}`}
            onClick={() => setDate(t.date)}
          >
            <span className="slot-day-lbl">{t.label}</span>
            <span className="slot-day-date">{shortDate(t.date)}</span>
          </button>
        ))}
        <label className="slot-day-pick">
          <span className="slot-day-lbl">📅 Other date</span>
          <input
            type="date"
            className="fi"
            value={date}
            onChange={e => setDate(e.target.value || TODAY)}
          />
        </label>
      </div>

      <div className="fbar">
        {[['all', 'All'], ['available', '🟢 Available'], ['booked', '🔴 Booked']].map(([key, label]) => (
          <button
            key={key}
            className={`chip${filter === key ? ' active' : ''}`}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
        <span className="slot-showing">
          Showing {dayLabel === 'Selected day' ? '' : dayLabel + ' · '}{fmtD(date)}
        </span>
      </div>

      <div className="rg">
        <div className="rc">
          <div className="rv" style={{ color: 'var(--blue)' }}>{summary.bookingsCount}</div>
          <div className="rl2">{summary.bookingsCount === 1 ? 'Booking' : 'Bookings'}</div>
          <div className="rc-sub">{dayLabel}</div>
        </div>
        <div className="rc">
          <div className="rv" style={{ color: 'var(--red)' }}>{fmtHours(summary.bookedMinutes)}</div>
          <div className="rl2">Booked Time</div>
          <div className="rc-sub">across {summary.boxCount} box{summary.boxCount > 1 ? 'es' : ''}</div>
        </div>
        <div className="rc">
          <div className="rv" style={{ color: 'var(--grn)' }}>{fmtHours(summary.freeMinutes)}</div>
          <div className="rl2">Free Time</div>
          <div className="rc-sub">outside booked blocks</div>
        </div>
        <div className="rc">
          <div className="rv" style={{ color: 'var(--pur)' }}>{summary.occupancy}%</div>
          <div className="rl2">Occupancy</div>
          <div className="obar" style={{ marginTop: '7px' }}>
            <div className="ofill" style={{ width: summary.occupancy + '%' }} />
          </div>
        </div>
      </div>

      <div className="slot-boxes">
        {summary.schedules.map(sch => {
          const items = sch.items.filter(it =>
            filter === 'available' ? it.type === 'free'
              : filter === 'booked' ? it.type === 'booked'
              : true
          )
          return (
            <div key={sch.box.id} className="card slot-box-card">
              <div className="ch">
                <span className="ct">🏟️ {sch.box.name}</span>
                <span className="slot-box-meta">
                  {sch.bookedCount} booking{sch.bookedCount === 1 ? '' : 's'} · {fmtHours(sch.bookedMinutes)} booked
                </span>
              </div>
              {items.length ? (
                <div className="sched-list">
                  {items.map(renderItem)}
                </div>
              ) : (
                <div className="slot-empty">
                  {filter === 'booked'
                    ? 'No bookings for this date.'
                    : filter === 'available'
                      ? 'No free time of 1 hour or more on this date.'
                      : 'Nothing scheduled for this date.'}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
