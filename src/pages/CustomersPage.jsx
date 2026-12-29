import React, { useState } from 'react'
import { useApp } from '../context/AppContext'
import {
  ini,
  clr,
  fmtD,
  t12,
  bc,
  calcH,
  isOvernight,
  endDateOf
} from '../utils/helpers'
import { supabase } from '../supabase'
import { useIsPhone } from '../utils/hooks'
import { waLink, openExternal } from '../utils/platform'

export default function CustomersPage({ onAddCust, onEditCust }) {
const {
  customers,
  bookings,
  boxes,
  setCustomers,
  cfg,
  showToast
} = useApp()
const isPhone = useIsPhone()
  const [search, setSearch] = useState('')
  const [selectedCustomer, setSelectedCustomer] =
  useState(null)

 const list = customers
  .filter(
    c =>
      c.name
        .toLowerCase()
        .includes(search.toLowerCase()) ||
      (c.phone || '').includes(search)
  )
  .sort((a, b) => b.cnt - a.cnt)

const customerBookings = selectedCustomer
  ? bookings
      .filter(
        b => b.phone === selectedCustomer.phone
      )
      .sort(
        (a,b)=>
          b.date.localeCompare(a.date)
      )
  : []

// Revenue & hours only count real (non-cancelled) bookings; each booking's
// `amount` is already the full total (hourly rate × hours), so adding it up
// gives the customer's true total spend.
const billableBookings = customerBookings.filter(
  b => b.status !== 'cancelled'
)

const revenue = billableBookings.reduce(
  (sum, b) => sum + (Number(b.amount) || 0),
  0
)

const totalHours = Math.round(
  billableBookings.reduce(
    (sum, b) => sum + calcH(b.from, b.to),
    0
  ) * 10
) / 10

// Charged rate per hour for a booking (falls back to amount ÷ hours for old rows)
const rateOf = (b) => {
  const hrs = calcH(b.from, b.to)
  return Number(b.rate_per_hour) || (hrs ? Math.round((b.amount || 0) / hrs) : 0)
}
const boxCount = {}

customerBookings.forEach(b => {
  boxCount[b.box_id] =
    (boxCount[b.box_id] || 0) + 1
})

const favBoxId =
  Object.keys(boxCount).sort(
    (a, b) => boxCount[b] - boxCount[a]
  )[0]

  const isVip =
  selectedCustomer?.cnt >= 10

  const waCust = (id) => {
    const c = customers.find(x => x.id === id)
    if (!c) return
    const msg = `Hello ${c.name},\n\n🏏 This is ${cfg.ground}.\n\nThank you!${cfg.contact ? `\n\nFor bookings: ${cfg.contact}` : ''}\n\n_${cfg.ground} Admin_`
    openExternal(waLink(c.phone, msg))
  }

  const delCust = async (id) => {
    const cust = customers.find(
  c => c.id === id
)

const bookingCount = bookings.filter(
  b => b.phone === cust.phone
).length

if (bookingCount > 0) {

  showToast(
    `Customer has ${bookingCount} bookings. Delete bookings first.`,
    'e'
  )

  return
}

  if (!window.confirm('Delete this customer?')) return

  const { error } = await supabase
    .from('customers')
    .delete()
    .eq('id', id)

  if (error) {
    console.error(error)
    showToast('Could not delete customer', 'e')
    return
  }

  const updated = customers.filter(c => c.id !== id)

  setCustomers(updated)

  showToast('Customer deleted', 's')
}

  return (
    <div className="page">
      <div className="ph">
        <div><div className="ph-title">Customers</div></div>
       <div className="ph-actions">
  <button
    className="btn btn-p"
    onClick={onAddCust}
  >
    👤 Add Customer
  </button>
</div>
      </div>
      <div className="fbar">
        <div style={{display:'flex',alignItems:'center',gap:'8px',background:'var(--bg)',border:'1.5px solid var(--bdr)',borderRadius:'var(--r)',padding:'8px 14px',width:'100%',maxWidth:'380px',flex:1,minWidth:0,boxSizing:'border-box'}}>
          <span style={{color:'var(--tx3)'}}>🔍</span>
          <input type="text" placeholder="Search name or phone..." value={search} onChange={e => setSearch(e.target.value)}
            style={{border:'none',background:'none',outline:'none',fontSize:'14px',color:'var(--tx)',width:'100%',fontFamily:"'Outfit',sans-serif"}}/>
        </div>
      </div>
      {isPhone ? (
        <div className="cg">
          {list.length ? list.map(c => (
            <div
              key={c.id}
              className="cc"
              onClick={() => setSelectedCustomer(c)}
              style={{ cursor: 'pointer' }}
            >
              <div className="av" style={{background:clr(c.id)+'22',color:clr(c.id),width:'44px',height:'44px',fontSize:'14px',borderRadius:'50%',marginBottom:'10px'}}>{ini(c.name)}</div>
              <div className="cc-name">{c.name}</div>
              <div style={{fontSize:'13px',color:'var(--tx2)',marginTop:'5px'}}>📱 {c.phone}</div>
              {c.notes && <div style={{fontSize:'12px',color:'var(--tx3)',marginTop:'4px'}}>📝 {c.notes}</div>}

              <div className="cc-stats">
                <div className="cs">
                  <div className="csv" style={{color:'var(--blue)'}}>{c.cnt}</div>
                  <div className="csl">Lifetime</div>
                </div>
                <div className="cs">
                  <div className="csv" style={{color:'green'}}>{c.active_count}</div>
                  <div className="csl">Active</div>
                </div>
                <div className="cs">
                  <div className="csv" style={{fontSize:'12px'}}>{c.last}</div>
                  <div className="csl">Last Visit</div>
                </div>
              </div>

              <div className="cc-actions">
                <button className="ab wa" onClick={(e) => { e.stopPropagation(); waCust(c.id) }}>💬</button>
                <button className="ab edit" onClick={(e) => { e.stopPropagation(); onEditCust(c.id) }}>✏️</button>
                <button className="ab del" onClick={(e) => { e.stopPropagation(); delCust(c.id) }}>🗑️</button>
              </div>
            </div>
          )) : <div style={{textAlign:'center',color:'var(--tx3)',padding:'40px',gridColumn:'1/-1',fontSize:'14px'}}>No customers found</div>}
        </div>
      ) : (
        <div className="tw">
          <table className="list-table">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Phone</th>
                <th>Lifetime</th>
                <th>Active</th>
                <th>Last Visit</th>
                <th className="col-opt">Notes</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {list.length ? list.map(c => (
                <tr key={c.id} onClick={() => setSelectedCustomer(c)} style={{cursor:'pointer'}}>
                  <td>
                    <div style={{display:'flex',alignItems:'center',gap:'10px'}}>
                      <div className="av" style={{background:clr(c.id)+'22',color:clr(c.id),width:'36px',height:'36px',fontSize:'12px',borderRadius:'50%',flexShrink:0}}>{ini(c.name)}</div>
                      <div style={{fontWeight:700}}>{c.name}</div>
                    </div>
                  </td>
                  <td style={{whiteSpace:'nowrap'}}>📱 {c.phone}</td>
                  <td style={{fontWeight:700,color:'var(--blue)'}}>{c.cnt}</td>
                  <td style={{fontWeight:700,color:'green'}}>{c.active_count}</td>
                  <td style={{whiteSpace:'nowrap'}}>{c.last}</td>
                  <td className="col-opt" style={{color:'var(--tx3)',fontSize:'13px',maxWidth:'220px'}}>{c.notes || '—'}</td>
                  <td>
                    <div className="acts" style={{flexWrap:'nowrap'}}>
                      <button className="ab wa" title="WhatsApp" onClick={(e) => { e.stopPropagation(); waCust(c.id) }}>💬</button>
                      <button className="ab edit" title="Edit" onClick={(e) => { e.stopPropagation(); onEditCust(c.id) }}>✏️</button>
                      <button className="ab del" title="Delete" onClick={(e) => { e.stopPropagation(); delCust(c.id) }}>🗑️</button>
                    </div>
                  </td>
                </tr>
              )) : (
                <tr><td colSpan={7} style={{textAlign:'center',padding:'28px',color:'var(--tx3)'}}>No customers found</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {selectedCustomer && (

<div
  className="mb open"
  onClick={() => setSelectedCustomer(null)}
>

<div
  className="modal"
  onClick={e => e.stopPropagation()}
>

<div className="mh">

<span className="mt">
Customer Profile
</span>

<button
  className="mc"
  onClick={() =>
    setSelectedCustomer(null)
  }
>
✕
</button>

</div>

<h2>
  {selectedCustomer.name}

  {isVip && (
    <span
      style={{
        color: 'gold',
        marginLeft: '10px',
        fontSize: '18px'
      }}
    >
      👑 VIP
    </span>
  )}
</h2>

<p>
📱 {selectedCustomer.phone}
</p>

<p>
🏏 Lifetime Bookings:
{' '}
{selectedCustomer.cnt}
</p>

<p>
✅ Active Bookings:
{' '}
{selectedCustomer.active_count}
</p>

<p>
💰 Total Amount:
{' '}
₹{revenue.toLocaleString('en-IN')}
</p>

<p>
⏱ Total Hours Booked:
{' '}
{totalHours} hrs
</p>

<p>
📊 Avg Rate / Hour:
{' '}
₹{(totalHours ? Math.round(revenue / totalHours) : 0).toLocaleString('en-IN')}/hr
</p>

<p>
🥇 Favourite Box:
{
boxes.find(
  b => String(b.id) === String(favBoxId)
)?.name || '-'
}
</p>

<hr />

<h3>
Booking History
</h3>

{customerBookings.map(b => (

<div
  key={b.id}
  className="bi"
>

<div className="bi-info">

<div className="bi-name">
{fmtD(b.date)}{isOvernight(b.from, b.to) ? ' → ' + fmtD(endDateOf(b.date, b.from, b.to)) : ''}
</div>

<div className="bi-sub">

{
boxes.find(
x => String(x.id) === String(b.box_id)
)?.name
}

{' • '}

{t12(b.from)}
-
{t12(b.to)}
{isOvernight(b.from, b.to) ? ' (+1 day)' : ''}
{' • '}
{calcH(b.from, b.to)}h

</div>

</div>

<div style={{textAlign:'right',flexShrink:0,marginRight:'6px'}}>
  <div style={{fontWeight:700,fontSize:'13px'}}>
    ₹{(b.amount || 0).toLocaleString('en-IN')}
  </div>
  <div style={{fontSize:'11px',color:'var(--tx3)',whiteSpace:'nowrap'}}>
    ₹{rateOf(b).toLocaleString('en-IN')}/hr × {calcH(b.from, b.to)}h
  </div>
</div>

<span
className={`badge ${bc(b.status)}`}
>
{b.status}
</span>

</div>

))}

</div>

</div>

)}
    </div>
  )
}