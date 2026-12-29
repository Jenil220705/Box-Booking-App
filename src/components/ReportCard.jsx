import React from 'react'
import { fmtD, t12, bc, calcH, isOvernight, segTimeLabel, segNote, t12s } from '../utils/helpers'

export default function ReportCard({ booking, seg }) {
  const fullHrs = calcH(booking.from, booking.to)
  const overnight = isOvernight(booking.from, booking.to)

  // In month/week reports an overnight booking is shown as its day-parts;
  // `seg` carries the part for one date (hours/amount/date/time).
  const hrs = seg ? seg.hours : fullHrs
  const amount = seg ? (Number(seg.amount) || 0) : (booking.amount || 0)
  const rate = seg
    ? (Math.round(Number(seg.rate) || 0) || (hrs ? Math.round(amount / hrs) : 0))
    : (Number(booking.rate_per_hour) || (hrs ? Math.round(amount / hrs) : 0))
  const dateShown = seg ? seg.date : booking.date
  const note = seg ? segNote(seg) : ''

  return (
    <div className="cc">

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: "12px"
        }}
      >
        <div>
          <div className="cc-name">
            {booking.name}
          </div>

          <div
            style={{
              fontSize: "13px",
              color: "var(--tx2)",
              marginTop: "4px"
            }}
          >
            📱 {booking.phone}
          </div>
        </div>

        <span className={`badge ${bc(booking.status)}`}>
          {booking.status}
        </span>
      </div>

      <div className="cc-stats">

        <div className="cs">
          <div className="csv">
            {fmtD(dateShown)}
          </div>
          <div className="csl">
            Date
          </div>
        </div>

        <div className="cs">
          <div className="csv">
            {seg ? t12s(seg.from) : t12(booking.from)}
          </div>
          <div className="csl">
            From
          </div>
        </div>

        <div className="cs">
          <div className="csv">
            {seg ? t12s(seg.to) : <>{t12(booking.to)}{overnight ? ' (+1d)' : ''}</>}
          </div>
          <div className="csl">
            To
          </div>
        </div>

        <div className="cs">
          <div className="csv">
            {hrs}h
          </div>
          <div className="csl">
            Hours
          </div>
        </div>

        <div className="cs">
          <div className="csv">
            ₹{rate.toLocaleString("en-IN")}
          </div>
          <div className="csl">
            Rate / hr
          </div>
        </div>

        <div className="cs">
          <div
            className="csv"
            style={{
              color: "var(--blue)"
            }}
          >
            ₹{amount.toLocaleString("en-IN")}
          </div>

          <div className="csl">
            Amount
          </div>
        </div>

      </div>

      {note && <div className="seg-note" style={{marginTop:'10px'}}>{note}</div>}

    </div>
  )
}
