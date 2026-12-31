import React, { useMemo, useState } from 'react'
import { DAYS, MONTHS, TODAY } from '../utils/helpers'
import { buildBookedBlocks } from '../utils/slots'

const pad2 = n => String(n).padStart(2, '0')

// Custom month calendar used by the Dashboard Slot Status card.
// Built from ordinary React buttons (no <input type="date"> / showPicker() /
// programmatic click) because iOS WKWebView does not open the native date
// picker from a hidden input or a script-triggered click — the user must tap
// the input itself. Plain buttons work everywhere (iOS, Android, desktop).
export default function SlotDatePicker({ value, bookings, onPick, onClose }) {
  const start = value || TODAY
  const [viewY, setViewY] = useState(() => Number(start.slice(0, 4)))
  const [viewM, setViewM] = useState(() => Number(start.slice(5, 7)) - 1)

  const cells = useMemo(() => {
    const first = new Date(viewY, viewM, 1).getDay()
    const count = new Date(viewY, viewM + 1, 0).getDate()
    const out = []
    for (let i = 0; i < first; i++) out.push(null)
    for (let d = 1; d <= count; d++) {
      const iso = `${viewY}-${pad2(viewM + 1)}-${pad2(d)}`
      const dt = new Date(viewY, viewM, d, 12)
      out.push({
        day: d,
        iso,
        isToday: iso === TODAY,
        isSel: iso === value,
        has: buildBookedBlocks(bookings, iso).length > 0,
        label: dt.toLocaleDateString('en-IN', {
          weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
        })
      })
    }
    return out
  }, [viewY, viewM, value, bookings])

  const shift = delta => {
    let m = viewM + delta
    let y = viewY
    if (m > 11) { m = 0; y += 1 }
    if (m < 0) { m = 11; y -= 1 }
    setViewM(m)
    setViewY(y)
  }

  const choose = iso => {
    onPick(iso)
    onClose()
  }

  return (
    <div
      className="mb open dp-mb"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="modal dp-modal" role="dialog" aria-modal="true" aria-labelledby="dp-title">
        <div className="mh">
          <span className="mt" id="dp-title">Pick a date</span>
          <button type="button" className="mc" onClick={onClose} aria-label="Close calendar">✕</button>
        </div>

        <div className="dp-bar">
          <button type="button" className="dp-nav" onClick={() => shift(-1)} aria-label="Previous month">‹</button>
          <div className="dp-month" aria-live="polite">{MONTHS[viewM]} {viewY}</div>
          <button type="button" className="dp-nav" onClick={() => shift(1)} aria-label="Next month">›</button>
        </div>

        <div className="dp-grid">
          {DAYS.map(d => <div key={d} className="dp-dow">{d}</div>)}
          {cells.map((c, i) => c ? (
            <button
              key={c.iso}
              type="button"
              className={`dp-day${c.isToday ? ' today' : ''}${c.isSel ? ' sel' : ''}`}
              onClick={() => choose(c.iso)}
              aria-label={`${c.label}${c.has ? ', has bookings' : ''}`}
              aria-pressed={c.isSel}
            >
              <span className="dp-num">{c.day}</span>
              {c.has && <span className="dp-dot" aria-hidden="true" />}
            </button>
          ) : (
            <div key={`empty-${i}`} className="dp-empty" aria-hidden="true" />
          ))}
        </div>

        <div className="dp-foot">
          <span className="dp-legend"><span className="dp-dot" aria-hidden="true" /> Has bookings</span>
          <button type="button" className="btn btn-s btn-sm dp-today-btn" onClick={() => choose(TODAY)}>
            Today
          </button>
        </div>
      </div>
    </div>
  )
}
