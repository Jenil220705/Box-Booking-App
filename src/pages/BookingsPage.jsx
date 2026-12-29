import React, { useState, useEffect } from 'react'
import { useApp } from '../context/AppContext'
import { useIsListCard } from '../utils/hooks'
import { t12, fmtD, bc, calcH, isOvernight, segmentOnDate, segTimeLabel, segNote, TODAY } from '../utils/helpers'
import { supabase } from '../supabase'
import { waLink, openExternal } from '../utils/platform'
import BookingCard from "../components/BookingCard";

export default function BookingsPage({ onNewBooking, onRecurring }) {
  const {
  bookings,
  setBookings,
  loadCustomers,
  boxes,
  cfg,
  showToast,
  addNotif,
  bookingsFilterDate,
  setBookingsFilterDate
} = useApp()
  const isCardList = useIsListCard()
  const [dateFilter, setDateFilter] = useState(bookingsFilterDate || '')

  // Date requested by a Dashboard card (e.g. Today's Bookings)
  useEffect(() => {
    if (bookingsFilterDate) {
      setDateFilter(bookingsFilterDate)
      setBookingsFilterDate('')
    }
  }, [bookingsFilterDate])



  const delB = async (id) => {

    if (!window.confirm('Delete this booking?')) return

    const deletedBooking = bookings.find(b => b.id === id)
    if (!deletedBooking) return

    const { error } = await supabase
      .from('bookings')
      .delete()
      .eq('id', id)

    if (error) {
      console.error(error)
      showToast('Could not delete booking', 'e')
      return
    }

    setBookings(bookings.filter(b => b.id !== id))

    const boxLabel = boxes.find(box => String(box.id) === String(deletedBooking.box_id))?.name || 'Box'
    addNotif(
      'Booking Deleted – ' + deletedBooking.name,
      `${fmtD(deletedBooking.date)} ${t12(deletedBooking.from)}–${t12(deletedBooking.to)}${isOvernight(deletedBooking.from, deletedBooking.to) ? ' (next day)' : ''} · ${boxLabel} · ₹${Number(deletedBooking.amount || 0).toLocaleString('en-IN')}`,
      'delete'
    )

    // Reduce the customer's lifetime count in the database
    try {
      const { data: customerData } = await supabase
        .from('customers')
        .select('*')
        .eq('phone', deletedBooking.phone)
        .maybeSingle()

      if (customerData) {
        await supabase
          .from('customers')
          .update({ cnt: Math.max(0, (customerData.cnt || 0) - 1) })
          .eq('id', customerData.id)
      }
      await loadCustomers()
    } catch (e) {
      console.error(e)
    }

    showToast('Booking deleted', 's')
  }

  const waQ = (id) => {
    const b = bookings.find(x => x.id === id)
    if (!b) return
    const nextDay = isOvernight(b.from, b.to) ? ' (next day)' : ''
    const msg = `Hello ${b.name},\n\n🏏 *${cfg.ground}*\n\n📅 Date: ${fmtD(b.date)}\n⏰ ${t12(b.from)} – ${t12(b.to)}${nextDay}\n\nSee you at ${cfg.ground}! 🏟️`
    openExternal(waLink(b.phone, msg))
  }

  const rateOf = (b) => {
    const hrs = calcH(b.from, b.to)
    return Number(b.rate_per_hour) || (hrs ? Math.round((b.amount || 0) / hrs) : 0)
  }
  const rateOfSeg = (seg) => Math.round(Number(seg.rate) || 0)

  let list = []
  if (dateFilter) {
    // Selected date view: show the part of each booking that falls on this
    // date. Overnight bookings are split at 12:00 AM, so 10 PM–1 AM appears:
    //   22 Dec -> 10:00 PM – 12:00 AM (2h, its share) "continues 23 Dec until 1 AM"
    //   23 Dec -> 12:00 AM – 1:00 AM  (1h, its share) "started 22 Dec at 10 PM"
    bookings.forEach(b => {
      const seg = segmentOnDate(b, dateFilter)
      if (!seg) return
      if (seg.carryOver && b.status === 'cancelled') return
      list.push({ ...b, _seg: seg })
    })
    list.sort((a,b) => a._seg.from.localeCompare(b._seg.from) || (a.name||'').localeCompare(b.name||''))
  } else {
    list = [...bookings]
    list.sort((a,b) => b.date.localeCompare(a.date) || a.from.localeCompare(b.from))
  }
const activeBoxes = boxes.filter(box => box.active)
const showBoxColumn = activeBoxes.length > 1

  return (
    <div className="page">
      <div
  className="ph"
  style={{
    gap:"12px",
    alignItems:"flex-start"
  }}
>
        <div>
          <div className="ph-title">
            {dateFilter === TODAY ? "Today's Bookings" : 'All Bookings'}
          </div>
          {dateFilter === TODAY && (
            <div className="ph-sub">All of today's bookings with status (including overnight carry-over)</div>
          )}
        </div>
        <div className="ph-actions">
          <button className="btn btn-s btn-sm" onClick={onRecurring}>🔁 Recurring</button>
          <button className="btn btn-p" onClick={() => onNewBooking()}>➕ New Booking</button>
        </div>
      </div>
      <div
  className="fbar"
  style={{
    gap:'10px',
    alignItems:'center'
  }}
>
        <input type="date" className="fi" aria-label="Filter bookings by date" style={{
marginLeft:'auto',
width:'100%',
maxWidth:'180px',
padding:'6px 12px',
fontSize:'13px',
borderRadius:'99px',
minWidth:0
}}
          value={dateFilter} onChange={e => setDateFilter(e.target.value)}/>
      </div>
      {dateFilter && (
        <div className="day-split-note">
          📅 Showing <strong>{fmtD(dateFilter)}</strong> — overnight bookings are split at 12:00 AM: the part after midnight (hours &amp; amount) counts on the next date.
        </div>
      )}
      {isCardList ? (
      <div className="booking-mobile-list" style={{display:'flex'}}>

{list.length ? list.map((b,i)=>(

<BookingCard
key={b.id + (b._seg ? '-' + b._seg.date : '')}
booking={b}
seg={b._seg}
index={i}
boxName={showBoxColumn ? boxes.find(box => String(box.id) === String(b.box_id))?.name : undefined}
onEdit={() => onNewBooking(b.id)}
onWhatsApp={() => waQ(b.id)}
onDelete={() => delB(b.id)}
/>

)) : (

<div className="card" style={{textAlign:'center'}}>
No bookings found
</div>

)}

</div>


      ) : (
      <div className="tw desktop-booking-table">
       



        <table className="list-table booking-list-table">
          
          <thead>
<tr>
<th className="col-opt">#</th>
<th className="col-cust">Customer</th>
<th className="col-rate">Rate/hr</th>
<th className="col-hrs">Hrs</th>
<th className="col-amt">Amount</th>
<th className="col-date">Date</th>
<th className="col-time">Time</th>
{showBoxColumn && <th className="col-box">Box</th>}
<th className="col-status">Status</th>
<th className="col-acts">Actions</th>
</tr>
</thead>
          <tbody>
            {list.length ? list.map((b,i) => {
              const seg = b._seg
              const hrs = seg ? seg.hours : calcH(b.from, b.to)
              const amt = seg ? (Number(seg.amount) || 0) : (b.amount || 0)
              const rate = seg ? rateOfSeg(seg) : rateOf(b)
              const note = seg ? segNote(seg) : ''
              return (
              <tr key={b.id + (seg ? '-' + seg.date : '')}>
                <td className="col-opt" style={{color:'var(--tx3)',fontSize:'12px'}}>{i+1}</td>
                <td className="col-cust"><div style={{fontWeight:700}}>{b.name}</div><div style={{fontSize:'12px',color:'var(--tx3)'}}>📱 {b.phone}</div></td>
                <td className="col-rate" style={{fontWeight:600,whiteSpace:'nowrap'}}>₹{rate.toLocaleString('en-IN')}</td>
                <td className="col-hrs" style={{fontWeight:600,whiteSpace:'nowrap'}}>{hrs}h</td>
              <td className="col-amt" style={{fontWeight:700,whiteSpace:'nowrap'}}>₹{amt.toLocaleString('en-IN')}</td>
                <td className="col-date" style={{fontWeight:600}}>{fmtD(seg ? seg.date : b.date)}</td>
                <td
                  className="col-time"
                  style={{
                    fontFamily:"'Space Grotesk',sans-serif",
                    fontWeight:700,
                    whiteSpace: seg ? 'normal' : 'nowrap'
                  }}
                >{seg ? segTimeLabel(seg) : <>{t12(b.from)}–{t12(b.to)}{isOvernight(b.from, b.to) ? ' (+1 day)' : ''}</>}
{note && <div className="seg-note-inline">{note}</div>}
</td>
                

{showBoxColumn && (
  <td className="col-box">
    {boxes.find(box => String(box.id) === String(b.box_id))?.name}
  </td>
)}

<td className="col-status">

  <span className={`badge ${bc(b.status)}`}>
    {b.status}
  </span>
</td>
                <td className="col-acts">
                  <div className="acts" style={{flexWrap:'nowrap'}}>
                    <button className="ab edit" onClick={() => onNewBooking(b.id)} title="Edit">✏️</button>
                    <button className="ab wa" onClick={() => waQ(b.id)} title="WhatsApp">💬</button>
                    <button className="ab del" onClick={() => delB(b.id)} title="Delete">🗑️</button>
                  </div>
                </td>
              </tr>
              )
            }) : (
              <tr><td colSpan={showBoxColumn ? 10 : 9} style={{textAlign:'center',padding:'28px',color:'var(--tx3)'}}>No bookings found</td></tr>
            )}
          </tbody>
        </table>
       
      </div>

      )}
    </div>
  )
}
