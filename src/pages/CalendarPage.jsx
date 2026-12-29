import React, { useState } from 'react'
import { useApp } from '../context/AppContext'
import { t12, fmtD, bc, ini, clr, MONTHS, DAYS, allSegments, segTimeLabel, segNote } from '../utils/helpers'

export default function CalendarPage({ onNewBooking, onRecurring }) {
  const { bookings, boxes, calM, calY, setCalM, setCalY } = useApp()
  const [dayDetail, setDayDetail] = useState(null) // {date, segs}

  const changeMonth = (d) => {
    let m = calM + d, y = calY
    if (m > 11) { m = 0; y++ }
    if (m < 0) { m = 11; y-- }
    setCalM(m); setCalY(y)
  }
  const goToday = () => { setCalM(new Date().getMonth()); setCalY(new Date().getFullYear()) }

  const today = new Date()
  const first = new Date(calY, calM, 1).getDay()
  const dInM = new Date(calY, calM+1, 0).getDate()
  const prevD = new Date(calY, calM, 0).getDate()

  // Day-parts of bookings for active boxes (cancelled skipped). Overnight
  // bookings are split at 12:00 AM, so the same booking shows on BOTH dates:
  // the start date (until midnight) and the next date (after midnight).
  const activeBoxIds = new Set(
    boxes.filter(box => box.active).map(box => String(box.id))
  )
  const activeSegs = allSegments(bookings).filter(s =>
    activeBoxIds.has(String(s.booking.box_id))
  )
  const segsOn = date => activeSegs
    .filter(s => s.date === date)
    .sort((a, b) => a.from.localeCompare(b.from))

  const calClick = (date) => {
    const daySegs = segsOn(date)
    if (daySegs.length) {
      setDayDetail({ date, segs: daySegs })
    } else {
      onNewBooking(null, date)
    }
  }

  const cells = []
  for (let i = first-1; i >= 0; i--)
    cells.push({ day: prevD-i, otherMonth: true })
  for (let d = 1; d <= dInM; d++) {
    const ds = `${calY}-${String(calM+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`
    const isT = d===today.getDate() && calM===today.getMonth() && calY===today.getFullYear()
    cells.push({ day: d, ds, isToday: isT, segs: segsOn(ds) })
  }

  const boxName = id => boxes.find(x => String(x.id) === String(id))?.name || 'Box'

  const groupedBookings =
    dayDetail
      ? boxes
          .filter(box => box.active)
          .map(box => ({
            ...box,
            segs: dayDetail.segs.filter(
              s => String(s.booking.box_id) === String(box.id)
            )
          }))
      : []

  const dayHours = dayDetail
    ? Math.round(dayDetail.segs.reduce((sum, s) => sum + (Number(s.hours) || 0), 0) * 10) / 10
    : 0
  const dayAmount = dayDetail
    ? dayDetail.segs.reduce((sum, s) => sum + (Number(s.amount) || 0), 0)
    : 0

  return (
    <div className="page">
      <div
  className="ph"
  style={{
    flexDirection: "column",
    alignItems: "stretch"
  }}
>
  <div>
    <div className="ph-title">📅 Calendar</div>
  </div>

  <div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}>
  <button
    className="btn btn-s btn-sm"
    onClick={onRecurring}
  >
    🔁 Recurring
  </button>

  <button
    className="btn btn-p"
    onClick={() => onNewBooking()}
  >
    ➕ New Booking
  </button>
</div>
      </div>
      <div className="card">
        <div className="cal-tb">
          <button className="cal-nav" onClick={() => changeMonth(-1)}>‹</button>
          <span className="cal-mn">{MONTHS[calM]} {calY}</span>
          <button className="cal-nav" onClick={() => changeMonth(1)}>›</button>
          <button className="cal-nav" onClick={goToday} style={{padding:'0 12px',width:'auto',fontSize:'13px',fontWeight:700}}>Today</button>
        </div>
        <div className="cal-g">
          {DAYS.map(d => <div key={d} className="cal-dh">{d}</div>)}
          {cells.map((c, i) => (
            <div key={i}
              className={`cal-day${c.otherMonth?' other-m':''}${c.isToday?' today':''}`}
              onClick={() => !c.otherMonth && calClick(c.ds)}
            >
              <div className="cal-dn">{c.day}</div>
              {(c.segs||[]).slice(0,2).map((s,j) => (
                <div key={j} className="cal-ev">
                  {boxName(s.booking.box_id)}{' '}
                  {s.carryOver ? '↳ ' : ''}{t12(s.from)}{s.continuesNext || s.carryOver ? ' 🌙' : ''}
                </div>
              ))}
              {(c.segs||[]).length > 2 && <div style={{fontSize:'9px',color:'var(--tx3)'}}>+{c.segs.length-2} more</div>}
            </div>
          ))}
        </div>
      </div>
      {dayDetail && (
        <div className="card" style={{marginTop:'14px'}}>
          <div className="ch">
            <span className="ct">📅 Bookings on {fmtD(dayDetail.date)}</span>
            <span className="cl" onClick={() => setDayDetail(null)}>Close ✕</span>
          </div>
          <div style={{
            display:'flex', flexWrap:'wrap', gap:'8px', alignItems:'center',
            marginBottom:'4px', fontSize:'13px', color:'var(--tx2)'
          }}>
            <span style={{fontWeight:700,color:'var(--blue)'}}>
              Day total: {dayHours}h · ₹{dayAmount.toLocaleString('en-IN')}
            </span>
            <span style={{fontSize:'11px',color:'var(--tx3)'}}>
              (overnight bookings are split — after 12:00 AM counts on the next date)
            </span>
          </div>
          <div>

    {groupedBookings.map(box => (
  <div key={box.id}>

    <h3
      style={{
        marginTop:'15px',
        marginBottom:'10px'
      }}
    >
      🏏 {box.name}
    </h3>

    {box.segs.length === 0 ? (

      <div
        style={{
          color:'#999',
          padding:'10px'
        }}
      >
        No bookings
      </div>

    ) : (

      box.segs.map(seg => {
        const b = seg.booking
        const note = segNote(seg)
        const rate = Math.round(Number(seg.rate) || 0)
        return (
        <div
          key={seg.date + b.id}
          className="bi"
        >
          <div
            className="av"
            style={{
              background:
                clr(b.id)+'22',
              color:clr(b.id)
            }}
          >
            {ini(b.name)}
          </div>

          <div className="bi-info">
            <div className="bi-name">
              {b.name}
            </div>
            <div className="bi-sub" style={{fontSize:'11px',color:'var(--tx3)'}}>
              {seg.hours}h · ₹{rate.toLocaleString('en-IN')}/hr · ₹{(Number(seg.amount)||0).toLocaleString('en-IN')}
            </div>
            {note && (
              <div style={{fontSize:'11px',color:'var(--pur, #6366f1)',fontWeight:600,marginTop:'2px'}}>
                {note}
              </div>
            )}
          </div>

          <div className="bi-r">
            <div className="bi-time">
              {segTimeLabel(seg)}
            </div>

            <span
              className={`badge ${bc(b.status)}`}
            >
              {b.status}
            </span>
          </div>
        </div>
        )
      })

    )}

  </div>
))}

          </div>
        </div>
      )}
    </div>
  )
}
