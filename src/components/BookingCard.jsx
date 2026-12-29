import React from 'react'
import { t12, fmtD, bc, calcH, isOvernight, segTimeLabel, segNote } from '../utils/helpers'

export default function BookingCard({
  booking,
  seg,
  index,
  boxName,
  onEdit,
  onWhatsApp,
  onDelete
}) {
  const fullHrs = calcH(booking.from, booking.to)
  const overnight = isOvernight(booking.from, booking.to)

  // When a date filter is active, `seg` is the part of an overnight booking
  // that falls on the selected date (before or after midnight).
  const hrs = seg ? seg.hours : fullHrs
  const amount = seg ? (Number(seg.amount) || 0) : (booking.amount || 0)
  const rate = seg
    ? (Math.round(Number(seg.rate) || 0) || (hrs ? Math.round(amount / hrs) : 0))
    : (Number(booking.rate_per_hour) || (hrs ? Math.round(amount / hrs) : 0))
  const dateShown = seg ? seg.date : booking.date
  const timeShown = seg
    ? segTimeLabel(seg)
    : `${t12(booking.from)} - ${t12(booking.to)}${overnight ? ' (+1 day)' : ''}`
  const note = seg ? segNote(seg) : ''
  const durationNote = seg
    ? (seg.carryOver ? ' · Carry-over' : seg.continuesNext ? ' · Overnight (day 1)' : overnight ? ' · Overnight' : '')
    : (overnight ? ' · Overnight' : '')

  return (
    <div className="booking-card">

      <div className="booking-card-head">

        <div className="booking-user">

          <div className="booking-index">
            #{index + 1}
          </div>

          <div>

            <div className="booking-name">
              {booking.name}
            </div>

            <div className="booking-phone">
              📱 {booking.phone}
            </div>

          </div>

        </div>

        <div className="booking-card-badges">
          <span className={`badge ${bc(booking.status)}`}>
            {booking.status}
          </span>
        </div>

      </div>

      <div className="booking-grid">

        <div>
          <small>{seg ? 'Amount (this day)' : 'Amount'}</small>
          <strong>
            ₹{amount.toLocaleString("en-IN")}
          </strong>
        </div>

        <div>
          <small>Rate / Hour</small>
          <strong>
            ₹{rate.toLocaleString("en-IN")}
          </strong>
        </div>

        <div>
          <small>Date</small>
          <strong>{fmtD(dateShown)}</strong>
        </div>

        <div>
          <small>Time</small>
          <strong>
            {timeShown}
          </strong>
        </div>

        <div>
          <small>{seg ? 'Hours (this day)' : 'Duration'}</small>
          <strong>{hrs}h{durationNote}</strong>
        </div>

        {boxName && (
          <div>
            <small>Box</small>
            <strong>{boxName}</strong>
          </div>
        )}

      </div>

      {note && <div className="seg-note">{note}</div>}

      <div className="booking-actions">

        <button className="ab edit" onClick={onEdit}>✏️</button>
        <button className="ab wa" onClick={onWhatsApp}>💬</button>
        <button className="ab del" onClick={onDelete}>🗑️</button>

      </div>

    </div>
  )
}
