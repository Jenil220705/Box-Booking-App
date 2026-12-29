import React from 'react'
import { supabase } from '../supabase'
import { useApp } from '../context/AppContext'
import { useIsListCard, useNow } from '../utils/hooks'
import { t12, isOvernight, bc, recurringStatusInfo } from '../utils/helpers'
import RecurringCard from "../components/RecurringCard";

export default function RecurringPage({

  onRecurring

}) {
  const {
  recurGroups,
  setRecurGroups,
  bookings,
  showToast,
  loadCustomers,
  addNotif,
  boxes
} = useApp()
  const isCardList = useIsListCard()

  // Refresh every 30s so the remaining-weeks/days countdown and the switch
  // to "completed" happen automatically as the sessions finish.
  const now = useNow(30000)
  const statusOf = (r) => recurringStatusInfo(r, bookings, now)

  const delRecur = async (group) => {

    if (!window.confirm("Delete this recurring booking?\nAll its bookings will be deleted too.")) return

    const { error: bErr } = await supabase
      .from("bookings")
      .delete()
      .eq("recurring_group_id", group.gid)

    if (bErr) {
      showToast(bErr.message, "e")
      return
    }

    const { error: gErr } = await supabase
      .from("recurring_groups")
      .delete()
      .eq("id", group.gid)

    if (gErr) {
      showToast(gErr.message, "e")
      return
    }

    setRecurGroups(recurGroups.filter(x => x.gid !== group.gid))
    addNotif(
      'Recurring Deleted – ' + group.name,
      `${(group.days || []).join(', ')} · ${t12(group.from)}–${t12(group.to)}${isOvernight(group.from, group.to) ? ' (next day)' : ''} · ${group.weeks} weeks · ${group.created} bookings removed · ${group.box || 'Box'}`,
      'delete'
    )
    await loadCustomers()
    showToast("Recurring deleted", "s")
  }

const activeBoxes = boxes.filter(box => box.active)
const showBoxColumn = activeBoxes.length > 1

  return (
    
    <div className="page">
      <div className="ph">
        <div>
          <div className="ph-title">🔁 Recurring Bookings</div>
          <div className="ph-sub">Manage all recurring booking groups</div>
        </div>
        <button
  className="btn btn-p"
  onClick={() => onRecurring(null)}
>
  ➕ Create Recurring
</button>
      </div>

      <div style={{background:'var(--bl)',border:'1.5px solid var(--blue)',borderRadius:'var(--rl)',padding:'16px 20px',marginBottom:'20px',display:'flex',gap:'14px',alignItems:'flex-start'}}>
        <span style={{fontSize:'22px',flexShrink:0}}>ℹ️</span>
        <div>
          <div style={{fontWeight:700,fontSize:'14px',color:'var(--bd)',marginBottom:'4px'}}>How Recurring Bookings Work</div>
          <div style={{fontSize:'13px',color:'var(--bd)',lineHeight:1.6}}>
            Select customer name, time slot, which days (Mon/Tue/Wed etc), and how many weeks.
            System automatically creates all bookings. Example: Select <strong>Mon + Wed</strong> for <strong>4 weeks</strong> → 8 bookings created instantly.
            <br />
            Status updates by itself: pending with the remaining weeks/days (e.g. <strong>2 weeks pending</strong>, <strong>3 days pending</strong>) and becomes <strong>completed</strong> only after the last session's time is over.
          </div>
        </div>
      </div>

      {isCardList ? (
<div className="booking-mobile-list">

  {recurGroups.length ? (

    recurGroups.map(r => (

      <RecurringCard
        key={r.gid}
        recurring={r}
        statusInfo={statusOf(r)}
        onEdit={onRecurring}
        onDelete={delRecur}
      />

    ))

  ) : (

    <div
      style={{
        textAlign:"center",
        padding:"40px",
        color:"var(--tx3)"
      }}
    >
      No recurring bookings yet.
    </div>

  )}

</div>

      ) : (
      <div className="desktop-booking-table">
<div className="tw">
        <table className="list-table recurring-list-table">
          <thead>
            <tr>
<th className="col-cust">Customer</th>
<th className="col-days">Days</th>
<th className="col-time">Time</th>
<th className="col-weeks">Weeks</th>
<th className="col-bookings">Bookings</th>
<th className="col-rstatus">Status</th>

{showBoxColumn && <th className="col-box">Box</th>}

<th className="col-opt">Created</th>
<th className="col-acts">Actions</th>
</tr>
          </thead>
          <tbody>
            {recurGroups.length ? recurGroups.map((r) => {
              const st = statusOf(r)
              return (
              <tr key={r.gid}>
                <td className="col-cust">
                  <div style={{fontWeight:700}}>{r.name}</div>
                  <div style={{fontSize:'12px',color:'var(--tx3)'}}>📱 {r.phone||'—'}</div>
                </td>
                
                <td className="col-days"><span style={{background:'var(--bl)',color:'var(--blue)',padding:'3px 10px',borderRadius:'99px',fontSize:'12px',fontWeight:700}}>{r.days.join(', ')}</span></td>
                <td className="col-time" style={{fontFamily:"'Space Grotesk',sans-serif",fontWeight:700,whiteSpace:'nowrap'}}>{t12(r.from)}–{t12(r.to)}{isOvernight(r.from, r.to) ? ' (+1 day)' : ''}</td>
                <td className="col-weeks" style={{fontWeight:600}}>{r.weeks} weeks</td>
                <td className="col-bookings"><span style={{background:'#dcfce7',color:'#16a34a',padding:'3px 10px',borderRadius:'99px',fontSize:'12px',fontWeight:700}}>{r.created} bookings</span></td>
                <td className="col-rstatus">
                  <span className={`badge ${bc(st.status)}`}>{st.label}</span>
                </td>
                {showBoxColumn && (
  <td className="col-box">{r.box || '-'}</td>
)}
                <td className="col-opt" style={{fontSize:'13px',color:'var(--tx2)'}}>{r.createdOn||'—'}</td>
                <td className="col-acts">

  <div className="acts">

    <button

      className="ab"

      title="Edit"

      onClick={() => {

  

  onRecurring(r)

}}

    >

      ✏️

    </button>

    <button

      className="ab del"

      title="Delete"

      onClick={() => delRecur(r)}

    >

      🗑️

    </button>

  </div>

</td>
              </tr>
              )
            }) : (
              <tr><td colSpan={showBoxColumn ? 9 : 8} style={{textAlign:'center',padding:'30px',color:'var(--tx3)'}}>No recurring bookings yet. Click "Create Recurring" to start.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      </div>


      )}
    </div>
  )
}
