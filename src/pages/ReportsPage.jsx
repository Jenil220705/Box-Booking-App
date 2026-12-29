import React, { useState } from 'react'
import { useApp } from '../context/AppContext'
import {
  TODAY, toLocalISO, addDaysISO, t12, fmtD, bc, calcH, isOvernight,
  allSegments, segTimeLabel, segNote, expenseDate
} from '../utils/helpers'
import ReportCard from '../components/ReportCard'
import { saveTextFile } from '../utils/files'
import { isIOS } from '../utils/platform'

const PERIODS = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This Week' },
  { key: 'month', label: 'This Month' },
  { key: 'year', label: 'This Year' },
  { key: 'all', label: 'All Time' }
]

const money = n => {
  const v = Number(n) || 0
  return (v < 0 ? '−₹' : '₹') + Math.abs(v).toLocaleString('en-IN')
}

export default function ReportsPage() {
  const { bookings, expenses, boxes, go, showToast } = useApp()
  const [period, setPeriod] = useState('month')
  const [flowType, setFlowType] = useState('all')

  const now = new Date()
  const monthKey = TODAY.slice(0, 7)
  const yearKey = TODAY.slice(0, 4)

  // Calendar week: Monday → Sunday
  const startOfWeek = (() => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const offset = (d.getDay() + 6) % 7
    d.setDate(d.getDate() - offset)
    return toLocalISO(d)
  })()
  const endOfWeek = addDaysISO(startOfWeek, 6)
  const monthLabel = new Date(TODAY + 'T12:00:00').toLocaleDateString('en-IN', {
    month: 'long', year: 'numeric'
  })

  const rangeLabel = {
    today: fmtD(TODAY),
    week: `${fmtD(startOfWeek)} – ${fmtD(endOfWeek)}`,
    month: monthLabel,
    year: yearKey,
    all: 'All recorded data'
  }

  const inPeriod = (date, key = period) => {
    if (!date) return false
    if (key === 'today') return date === TODAY
    if (key === 'week') return date >= startOfWeek && date <= endOfWeek
    if (key === 'month') return date.startsWith(monthKey)
    if (key === 'year') return date.startsWith(yearKey)
    return true
  }

  // Overnight bookings are split at 12:00 AM for today/week/month/year:
  // the part before midnight counts on the start date and the part after
  // midnight counts on the next date. All-time uses full bookings.
  const allSegs = allSegments(bookings)
  const safeExpenses = expenses.filter(Boolean)

  const dataFor = (key) => {
    const isAll = key === 'all'
    const raw = isAll
      ? bookings.filter(b => b && b.status !== 'cancelled')
      : allSegs.filter(s => inPeriod(s.date, key))

    const active = isAll
      ? raw.slice().sort((a, b) =>
          (b.date || '').localeCompare(a.date || '') ||
          (b.from || '').localeCompare(a.from || '')
        )
      : raw
          .map(s => ({ ...s.booking, _seg: s }))
          .sort((a, b) =>
            b._seg.date.localeCompare(a._seg.date) ||
            a._seg.from.localeCompare(b._seg.from)
          )

    const credit = raw.reduce((sum, x) => sum + (Number(x.amount) || 0), 0)
    const hours = Math.round(raw.reduce((sum, x) =>
      sum + (isAll ? calcH(x.from, x.to) : (Number(x.hours) || 0)), 0
    ) * 10) / 10

    const periodExpenses = safeExpenses
      .filter(e => isAll || inPeriod(expenseDate(e), key))
      .slice()
      .sort((a, b) => expenseDate(b).localeCompare(expenseDate(a)))

    const debit = periodExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0)
    const ids = new Set(active.map(r => r.id))

    return {
      key,
      isAll,
      raw,
      active,
      periodExpenses,
      credit,
      debit,
      net: credit - debit,
      hours,
      totalBookings: ids.size
    }
  }

  const currentPeriod = PERIODS.find(p => p.key === period) || PERIODS[2]
  const current = { ...currentPeriod, ...dataFor(currentPeriod.key) }
  const {
    isAll, raw, active, periodExpenses,
    credit, debit, net, hours, totalBookings
  } = current
  const periodLabel = current.label

  const categoryTotals = Object.entries(
    periodExpenses.reduce((acc, e) => {
      const cat = e.category || 'Other'
      acc[cat] = (acc[cat] || 0) + Number(e.amount || 0)
      return acc
    }, {})
  ).sort((a, b) => b[1] - a[1])
  const maxCat = Math.max(1, ...categoryTotals.map(x => x[1]))

  const boxName = id => boxes.find(b => String(b.id) === String(id))?.name || ''

  // ---------- Combined money flow ledger: credits (+) and debits (−) ----------
  const flow = []
  raw.forEach(x => {
    const b = isAll ? x : x.booking
    const seg = isAll ? null : x
    const date = seg ? seg.date : b.date
    const amount = Number(seg ? seg.amount : b.amount) || 0
    const timeLabel = seg
      ? segTimeLabel(seg)
      : `${t12(b.from)} – ${t12(b.to)}${isOvernight(b.from, b.to) ? ' (+1 day)' : ''}`
    const dayNote = seg
      ? (seg.carryOver ? ' · carry-over' : seg.continuesNext ? ' · continues next day' : '')
      : (isOvernight(b.from, b.to) ? ' · overnight' : '')
    flow.push({
      key: 'credit-' + b.id + '-' + date,
      type: 'credit',
      date,
      sortTime: seg ? seg.from : b.from,
      title: 'Booking · ' + b.name,
      meta: [
        fmtD(date),
        timeLabel + dayNote,
        (seg ? seg.hours : calcH(b.from, b.to)) + 'h',
        boxName(b.box_id),
        b.status
      ].filter(Boolean).join(' · '),
      amount
    })
  })
  periodExpenses.forEach(e => {
    const date = expenseDate(e)
    flow.push({
      key: 'debit-' + e.id,
      type: 'debit',
      date,
      sortTime: '',
      title: 'Expense · ' + (e.title || 'Expense'),
      meta: [fmtD(date), e.category || 'Other', e.note].filter(Boolean).join(' · '),
      amount: Number(e.amount) || 0
    })
  })
  flow.sort((a, b) =>
    (b.date || '').localeCompare(a.date || '') ||
    (b.sortTime || '').localeCompare(a.sortTime || '')
  )
  const flowRows = flow.filter(x => flowType === 'all' || x.type === flowType)

  // ---------- Peak hours ----------
  const fromOfRow = r => r._seg ? r._seg.from : r.from
  const hc = {}
  active.forEach(r => { const h = parseInt(fromOfRow(r)); if (!isNaN(h)) hc[h] = (hc[h] || 0) + 1 })
  const ph = Object.entries(hc).sort((a, b) => b[1] - a[1])[0]

  const fmtH = h => { const hh = ((h % 24) + 24) % 24; return `${hh % 12 || 12} ${hh >= 12 ? 'PM' : 'AM'}` }
  const bucketCount = {}
  active.forEach(r => {
    const h = parseInt(fromOfRow(r))
    if (isNaN(h)) return
    const start = h - (h % 2)
    bucketCount[start] = (bucketCount[start] || 0) + 1
  })
  const maxBucket = Math.max(1, ...Object.values(bucketCount))
  const peakBuckets = Object.entries(bucketCount)
    .map(([start, count]) => ({
      start: Number(start),
      count,
      label: `${fmtH(Number(start))} – ${fmtH(Number(start) + 2)}`,
      pct: Math.round(count / maxBucket * 100),
      color: count === maxBucket ? 'var(--red)' : 'var(--blue)'
    }))
    .sort((a, b) => a.start - b.start)

  const rateOf = (b) => {
    const hrs = calcH(b.from, b.to)
    return Number(b.rate_per_hour) || (hrs ? Math.round((b.amount || 0) / hrs) : 0)
  }
  const rateOfRow = (r) => r._seg
    ? (Math.round(Number(r._seg.rate) || 0) || (r._seg.hours ? Math.round((r._seg.amount || 0) / r._seg.hours) : 0))
    : rateOf(r)
  const hrsOfRow = (r) => r._seg ? r._seg.hours : calcH(r.from, r.to)
  const amtOfRow = (r) => r._seg ? (Number(r._seg.amount) || 0) : (Number(r.amount) || 0)

  // ---------- CSV: selected period, credit + debit money flow + details ----------
  const exportCSV = async () => {
    const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`
    const rows = []
    rows.push(['SixYard Report'])
    rows.push(['Period', periodLabel, rangeLabel[period]])
    rows.push(['Generated', new Date().toLocaleString('en-IN')])
    rows.push([])
    rows.push(['SUMMARY'])
    rows.push(['Total Bookings', totalBookings])
    rows.push(['Credit (Revenue)', credit])
    rows.push(['Debit (Expenses)', -debit])
    rows.push(['Net Profit', net])
    rows.push(['Hours Booked', hours])
    rows.push([])
    rows.push(['MONEY FLOW'])
    rows.push(['Date', 'Type', 'Details', 'Credit', 'Debit'])
    flow.forEach(x => rows.push([
      x.date,
      x.type === 'credit' ? 'Credit' : 'Debit',
      x.title + ' — ' + x.meta,
      x.type === 'credit' ? x.amount : '',
      x.type === 'debit' ? -x.amount : ''
    ]))
    rows.push([])
    rows.push(['BOOKINGS'])
    rows.push(['Name', 'Phone', 'Date', 'From', 'To', 'Hours', 'Rate/hr', 'Amount', 'Status'])
    active.forEach(r => {
      const seg = r._seg
      rows.push([
        r.name,
        r.phone,
        seg ? seg.date : r.date,
        seg ? seg.from : r.from,
        (seg ? seg.to : r.to) + ((seg ? seg.continuesNext : isOvernight(r.from, r.to)) ? ' (+1 day)' : ''),
        hrsOfRow(r),
        rateOfRow(r),
        amtOfRow(r),
        r.status
      ])
    })
    rows.push([])
    rows.push(['EXPENSES (DEBITED)'])
    rows.push(['Date', 'Title', 'Category', 'Note', 'Amount (Debited)'])
    periodExpenses.forEach(e => rows.push([
      expenseDate(e), e.title, e.category || 'Other', e.note || '', -(Number(e.amount) || 0)
    ]))
    const csv = rows.map(r => r.map(esc).join(',')).join('\n')
    try {
      const res = await saveTextFile({ filename: `sixyard-report-${period}-${TODAY}.csv`, content: csv })
      if (res === 'cancelled') return
      showToast(res === 'shared' ? 'CSV ready — save or share it' : 'CSV exported', 's')
    } catch (e) {
      console.error('CSV export failed', e)
      showToast('Could not export CSV', 'e')
    }
  }

  return (
    <div className="page">
      <div className="ph">
        <div>
          <div className="ph-title">Reports & Analytics</div>
          <div className="ph-sub">Every money flow — credit from bookings and debit from expenses</div>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button className="btn btn-s btn-sm" onClick={exportCSV}>📊 CSV</button>
          {!isIOS() && (
            <button className="btn btn-s btn-sm" onClick={() => window.print()}>🖨️ Print</button>
          )}
        </div>
      </div>

      {/* Clean premium period filter — Today / This Week / This Month / This Year / All Time */}
      <div className="rep-filter">
        <div className="rep-filter-main">
          <label className="rep-filter-lbl" htmlFor="rep-period">Report Period</label>
          <div className="rep-select-wrap">
            <select
              id="rep-period"
              className="rep-select"
              value={period}
              onChange={e => setPeriod(e.target.value)}
              aria-label="Report period"
            >
              {PERIODS.map(p => (
                <option key={p.key} value={p.key}>{p.label}</option>
              ))}
            </select>
            <span className="rep-select-caret" aria-hidden="true">▾</span>
          </div>
        </div>
        <div className="rep-filter-info">
          <div className="rep-filter-range">📅 {rangeLabel[period]}</div>
          <div className="rep-filter-stats">
            <span className="rep-filter-chip rep-filter-credit">Credit +₹{credit.toLocaleString('en-IN')}</span>
            <span className="rep-filter-chip rep-filter-debit">Debit −₹{debit.toLocaleString('en-IN')}</span>
            <span className={`rep-filter-chip rep-filter-net${net < 0 ? ' is-neg' : ''}`}>Net {money(net)}</span>
          </div>
        </div>
      </div>

      {!isAll && (
        <div className="day-split-note">
          🌙 Overnight bookings are split at 12:00 AM — the part before midnight counts on the start date, the part after midnight (hours &amp; amount) counts on the next date.
        </div>
      )}

      <div className="rg rep-summary">
        <div className="rc">
          <div className="rv" style={{ color: 'var(--blue)' }}>{totalBookings}</div>
          <div className="rl2">Total Bookings</div>
          <div className="rc-sub">{periodLabel}</div>
        </div>
        <div className="rc">
          <div className="rv" style={{ color: 'var(--grn)' }}>₹{credit.toLocaleString('en-IN')}</div>
          <div className="rl2">Revenue <span className="credit-word">(Credit)</span></div>
        </div>
        <div className="rc">
          <div className="rv" style={{ color: 'var(--red)' }}>−₹{debit.toLocaleString('en-IN')}</div>
          <div className="rl2">Expenses <span className="debit-word">(Debited)</span></div>
        </div>
        <div className="rc">
          <div className="rv" style={{ color: net < 0 ? 'var(--red)' : 'var(--grn)' }}>{money(net)}</div>
          <div className="rl2">Net Profit</div>
        </div>
        <div className="rc"><div className="rv" style={{ color: 'var(--pur)' }}>{hours}h</div><div className="rl2">Hours Booked</div></div>
        <div className="rc"><div className="rv" style={{ color: 'var(--red)' }}>{ph ? t12(String(ph[0]).padStart(2, '0') + ':00') : '—'}</div><div className="rl2">Peak Hour</div></div>
      </div>

      {/* MONEY FLOW — every credit and debit for the selected period */}
      <div className="card flow-card">
        <div className="ch">
          <span className="ct">💳 Money Flow · {periodLabel}</span>
          <span style={{ fontSize: '12px', color: 'var(--tx3)' }}>{flow.length} transactions</span>
        </div>
        <div className="flow-summary">
          <div className="flow-sum-item">
            <span>Credit <span className="credit-word">(Money In)</span></span>
            <strong className="flow-credit">+₹{credit.toLocaleString('en-IN')}</strong>
          </div>
          <div className="flow-sum-item">
            <span>Debit <span className="debit-word">(Money Out)</span></span>
            <strong className="flow-debit">−₹{debit.toLocaleString('en-IN')}</strong>
          </div>
          <div className="flow-sum-item">
            <span>Net</span>
            <strong className={net < 0 ? 'flow-debit' : 'flow-credit'}>{money(net)}</strong>
          </div>
        </div>
        <div className="fbar" style={{ marginBottom: '8px' }}>
          {[['all', 'All'], ['credit', '🟢 Credit'], ['debit', '🔴 Debit']].map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`chip${flowType === key ? ' active' : ''}`}
              onClick={() => setFlowType(key)}
            >
              {label}
            </button>
          ))}
        </div>
        {flowRows.length ? (
          <div className="flow-scroll">
            {flowRows.map(x => (
              <div key={x.key} className="flow-row">
                <div className={`flow-ic ${x.type}`}>{x.type === 'credit' ? '↓' : '↑'}</div>
                <div className="flow-main">
                  <div className="flow-title">{x.title}</div>
                  <div className="flow-meta">{x.meta}</div>
                </div>
                <div className={`flow-amt ${x.type === 'credit' ? 'flow-credit' : 'flow-debit'}`}>
                  {x.type === 'credit' ? '+' : '−'}₹{x.amount.toLocaleString('en-IN')}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flow-empty">
            {flow.length ? `No ${flowType} transactions in this period` : 'No money flow in this period'}
          </div>
        )}
      </div>

      <div className="dg2b" style={{ marginTop: '14px' }}>
        <div className="card">
          <div className="ch"><span className="ct">⏱ Peak Hours · {periodLabel}</span></div>
          <div className="bw">
            {peakBuckets.length ? peakBuckets.map(({ label, count, pct, color }) => (
              <div key={label} className="br">
                <span className="bl2">{label}</span>
                <div className="bt"><div className="bf" style={{ width: pct + '%', background: color }} /></div>
                <span className="bv">{count}</span>
              </div>
            )) : (
              <div style={{ textAlign: 'center', color: 'var(--tx3)', padding: '16px', fontSize: '13px' }}>No bookings in this period</div>
            )}
          </div>
        </div>

        <div className="card">
          <div className="ch">
            <span className="ct">📊 Expense Categories · {periodLabel}</span>
            <span className="cl" onClick={() => go('expenses')}>Manage →</span>
          </div>
          {categoryTotals.length ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {categoryTotals.map(([cat, total]) => (
                <div key={cat}>
                  <div className="exp-cat-head">
                    <span>📂 {cat}</span>
                    <b className="exp-amt">−₹{Number(total).toLocaleString('en-IN')}</b>
                  </div>
                  <div className="exp-bar">
                    <div style={{ width: Math.round(total / maxCat * 100) + '%' }} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="exp-empty">No expenses in this period</div>
          )}
        </div>
      </div>

      {/* EXPENSES — debited from revenue, shown for the selected period */}
      <div className="card" style={{ marginTop: '14px' }}>
        <div className="ch">
          <span className="ct">🧾 Expenses · {periodLabel} <span className="debit-word">(Debited)</span></span>
          <span className="cl" onClick={() => go('expenses')}>Manage →</span>
        </div>
        <div className="exp-total-line">
          <span>Total expenses ({periodExpenses.length} {periodExpenses.length === 1 ? 'entry' : 'entries'})</span>
          <strong className="exp-amt">−₹{debit.toLocaleString('en-IN')}</strong>
        </div>
        {categoryTotals.length > 0 && (
          <div className="exp-cat-chips">
            {categoryTotals.map(([cat, total]) => (
              <span key={cat} className="exp-cat-chip">
                {cat} <b className="exp-amt">−₹{Number(total).toLocaleString('en-IN')}</b>
              </span>
            ))}
          </div>
        )}
        {periodExpenses.length ? (
          <div className="exp-list">
            {periodExpenses.map(e => (
              <div key={e.id} className="exp-row">
                <div className="exp-main">
                  <div className="exp-title">
                    {e.title} <span className="exp-cat">{e.category || 'Other'}</span>
                  </div>
                  <div className="exp-meta">
                    📅 {fmtD(expenseDate(e))}{e.note ? ` · 📝 ${e.note}` : ''}
                  </div>
                </div>
                <div className="exp-amt">−₹{Number(e.amount || 0).toLocaleString('en-IN')}</div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ textAlign: 'center', color: 'var(--tx3)', padding: '16px', fontSize: '13px' }}>No expenses in this period</div>
        )}
      </div>

      <div className="card" style={{ marginTop: '14px' }}>
        <div className="ch">
          <span className="ct">Booking List · {periodLabel}</span>
          <span style={{ fontSize: '12px', color: 'var(--tx3)' }}>{totalBookings} bookings</span>
        </div>
        {/* Desktop */}
        <div className="tw reports-table">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Date</th>
                <th>Time</th>
                <th>Hrs</th>
                <th>Rate/hr</th>
                <th>Status</th>
                <th>Amount</th>
              </tr>
            </thead>

            <tbody>
              {active.map(r => {
                const seg = r._seg
                const note = seg ? segNote(seg) : ''
                return (
                  <tr key={r.id + (seg ? '-' + seg.date : '')}>
                    <td>
                      <div style={{ fontWeight: 700 }}>
                        {r.name}
                      </div>

                      <div
                        style={{
                          fontSize: '11px',
                          color: 'var(--tx3)'
                        }}
                      >
                        {r.phone}
                      </div>
                    </td>

                    <td>{fmtD(seg ? seg.date : r.date)}</td>

                    <td style={{ whiteSpace: seg ? 'normal' : 'nowrap' }}>
                      {seg ? segTimeLabel(seg) : <>{t12(r.from)} – {t12(r.to)}{isOvernight(r.from, r.to) ? ' (+1 day)' : ''}</>}
                      {note && <div className="seg-note-inline">{note}</div>}
                    </td>

                    <td style={{ whiteSpace: 'nowrap' }}>{hrsOfRow(r)}h</td>

                    <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>₹{rateOfRow(r).toLocaleString('en-IN')}</td>

                    <td>
                      <span className={`badge ${bc(r.status)}`}>
                        {r.status}
                      </span>
                    </td>

                    <td
                      style={{
                        fontWeight: 700,
                        color: 'var(--blue)',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      ₹{amtOfRow(r).toLocaleString('en-IN')}
                    </td>
                  </tr>
                )
              })}
              {!active.length && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '24px', color: 'var(--tx3)' }}>
                    No bookings in this period
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile */}
        <div className="reports-cards">
          {active.map(r => (
            <ReportCard
              key={r.id + (r._seg ? '-' + r._seg.date : '')}
              booking={r}
              seg={r._seg}
            />
          ))}
          {!active.length && (
            <div style={{ textAlign: 'center', color: 'var(--tx3)', padding: '16px', fontSize: '13px' }}>
              No bookings in this period
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
