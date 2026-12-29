import { useState } from 'react'
import { useApp } from '../context/AppContext'
import { supabase } from '../supabase'
import { toLocalISO, fmtD, expenseDate } from '../utils/helpers'

const CATEGORIES = ['Ground', 'Electricity', 'Water', 'Salary', 'Maintenance', 'Marketing', 'Other']
const sum = arr => arr.reduce((s, e) => s + Number(e.amount || 0), 0)

export default function ExpensesPage() {
  const { expenses, setExpenses, loadExpenses, expensesError, addNotif, showToast } = useApp()

  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('Ground')
  const [note, setNote] = useState('')
  const [expenseDateVal, setExpenseDateVal] = useState(toLocalISO())
  const [editingId, setEditingId] = useState(null)
  const [saving, setSaving] = useState(false)

  const [dateFilter, setDateFilter] = useState('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')

  const today = toLocalISO()
  const now = new Date()
  const monthKey = today.slice(0, 7)
  const yearKey = today.slice(0, 4)
  const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7))
  const endOfWeek = new Date(startOfWeek.getFullYear(), startOfWeek.getMonth(), startOfWeek.getDate() + 6)
  const weekStart = toLocalISO(startOfWeek)
  const weekEnd = toLocalISO(endOfWeek)

  const safeExpenses = expenses.filter(Boolean)

  const matchesDate = exp => {
    const d = expenseDate(exp)
    if (!d) return dateFilter === 'all' || dateFilter === 'custom'
    if (dateFilter === 'today') return d === today
    if (dateFilter === 'week') return d >= weekStart && d <= weekEnd
    if (dateFilter === 'month') return d.startsWith(monthKey)
    if (dateFilter === 'year') return d.startsWith(yearKey)
    if (dateFilter === 'custom') {
      if (fromDate && toDate) return d >= fromDate && d <= toDate
      if (fromDate) return d >= fromDate
      if (toDate) return d <= toDate
      return true
    }
    return true
  }

  const filteredExpenses = safeExpenses
    .filter(exp => matchesDate(exp) && (categoryFilter === 'all' || exp.category === categoryFilter))
    .slice()
    .sort((a, b) => expenseDate(b).localeCompare(expenseDate(a)) || String(b.id).localeCompare(String(a.id)))

  const filteredTotal = sum(filteredExpenses)
  const totalAll = sum(safeExpenses)
  const todayTotal = sum(safeExpenses.filter(e => expenseDate(e) === today))
  const monthTotal = sum(safeExpenses.filter(e => expenseDate(e).startsWith(monthKey)))
  const yearTotal = sum(safeExpenses.filter(e => expenseDate(e).startsWith(yearKey)))

  const categoryTotals = CATEGORIES
    .map(cat => ({ cat, total: sum(safeExpenses.filter(e => (e.category || 'Other') === cat)) }))
    .filter(x => x.total > 0)
    .sort((a, b) => b.total - a.total)
  // include any unknown category so nothing is hidden from the summary
  safeExpenses.forEach(e => {
    const cat = e.category || 'Other'
    if (!CATEGORIES.includes(cat) && !categoryTotals.some(x => x.cat === cat)) {
      const total = sum(safeExpenses.filter(x => (x.category || 'Other') === cat))
      if (total > 0) categoryTotals.push({ cat, total })
    }
  })
  categoryTotals.sort((a, b) => b.total - a.total)
  const maxCat = Math.max(1, ...categoryTotals.map(x => x.total))
  const topCategory = categoryTotals[0] ? `${categoryTotals[0].cat} (−₹${categoryTotals[0].total.toLocaleString('en-IN')})` : 'No Data'

  const resetForm = () => {
    setEditingId(null)
    setTitle('')
    setAmount('')
    setCategory('Ground')
    setNote('')
    setExpenseDateVal(today)
  }

  const addExpense = async () => {
    if (saving) return
    if (!title.trim() || !amount) {
      showToast('Enter expense name and amount', 'e')
      return
    }
    const amt = Number(amount)
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('Amount must be greater than 0', 'e')
      return
    }

    const payload = {
      title: title.trim(),
      amount: amt,
      category,
      note: note.trim(),
      expense_date: expenseDateVal || today
    }

    setSaving(true)

    if (editingId !== null) {
      const { error } = await supabase
        .from('expenses')
        .update(payload)
        .eq('id', editingId)

      if (error) {
        console.error('Update expense failed', error)
        showToast('Update failed: ' + (error.message || 'Unknown error'), 'e')
        setSaving(false)
        return
      }

      setExpenses(prev => prev.map(e => e.id === editingId ? { ...e, ...payload } : e))
      addNotif(
        'Expense Updated – ' + payload.title,
        `−₹${amt.toLocaleString('en-IN')} · ${payload.category} · ${fmtD(payload.expense_date)}`,
        'expense'
      )
      resetForm()
      showToast('Expense updated', 's')
    } else {
      const { data, error } = await supabase
        .from('expenses')
        .insert([payload])
        .select()

      if (error) {
        console.error('Add expense failed', error)
        showToast('Could not add expense: ' + (error.message || 'Unknown error'), 'e')
        setSaving(false)
        return
      }

      if (data && data[0]) {
        setExpenses(prev => [data[0], ...prev.filter(e => e.id !== data[0].id)])
      }
      addNotif(
        'Expense Added – ' + payload.title,
        `−₹${amt.toLocaleString('en-IN')} · ${payload.category} · ${fmtD(payload.expense_date)}`,
        'expense'
      )
      resetForm()
      showToast('Expense added', 's')
    }

    // Reload from Supabase so the list is always in sync on every device
    await loadExpenses()
    setSaving(false)
  }

  const deleteExpense = async (id) => {
    if (!window.confirm('Are you sure you want to delete this expense?')) return
    const deleted = safeExpenses.find(e => e.id === id)
    const { error } = await supabase
      .from('expenses')
      .delete()
      .eq('id', id)

    if (error) {
      console.error('Delete expense failed', error)
      showToast('Delete failed', 'e')
      return
    }

    setExpenses(prev => prev.filter(e => e.id !== id))
    if (deleted) {
      addNotif(
        'Expense Deleted – ' + (deleted.title || 'Expense'),
        `−₹${Number(deleted.amount || 0).toLocaleString('en-IN')} · ${deleted.category || 'Other'} · ${fmtD(expenseDate(deleted))}`,
        'delete'
      )
    }
    showToast('Expense deleted', 's')
    await loadExpenses()
  }

  const startEdit = (exp) => {
    setEditingId(exp.id)
    setTitle(exp.title || '')
    setAmount(exp.amount ?? '')
    setCategory(exp.category || 'Ground')
    setNote(exp.note || '')
    setExpenseDateVal(expenseDate(exp) || today)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="page">
      <div className="ph">
        <div>
          <div className="ph-title">💸 Expense Tracker</div>
          <div className="ph-sub">Expenses are debited from revenue · synced live across devices</div>
        </div>
        <div className="ph-actions">
          <button className="btn btn-s btn-sm" onClick={() => loadExpenses()}>🔄 Refresh</button>
        </div>
      </div>

      {expensesError && (
        <div className="exp-alert">
          <span>⚠️ Could not load expenses from cloud ({expensesError}). Showing the last saved copy on this device.</span>
          <button className="btn btn-s btn-sm" onClick={() => loadExpenses()}>Retry</button>
        </div>
      )}

      {/* Debited totals: all time, today, this month, this year */}
      <div className="rg">
        <div className="rc">
          <div className="rv" style={{ color: 'var(--red)' }}>−₹{totalAll.toLocaleString('en-IN')}</div>
          <div className="rl2">Total Expenses <span className="debit-word">(Debited)</span></div>
          <div style={{ fontSize: '11px', color: 'var(--tx3)', marginTop: '3px' }}>{safeExpenses.length} entries</div>
        </div>
        <div className="rc">
          <div className="rv" style={{ color: 'var(--red)' }}>−₹{todayTotal.toLocaleString('en-IN')}</div>
          <div className="rl2">Today <span className="debit-word">(Debited)</span></div>
        </div>
        <div className="rc">
          <div className="rv" style={{ color: 'var(--red)' }}>−₹{monthTotal.toLocaleString('en-IN')}</div>
          <div className="rl2">This Month <span className="debit-word">(Debited)</span></div>
        </div>
        <div className="rc">
          <div className="rv" style={{ color: 'var(--red)' }}>−₹{yearTotal.toLocaleString('en-IN')}</div>
          <div className="rl2">This Year <span className="debit-word">(Debited)</span></div>
        </div>
      </div>

      <div className="exp-two">
        {/* Add / edit form */}
        <div className="card">
          <div className="ch">
            <span className="ct">{editingId !== null ? '✏️ Edit Expense' : '➕ Add Expense'}</span>
          </div>

          <div className="exp-form">
            <div className="fg">
              <label className="flbl">Expense Name</label>
              <input
                className="fi"
                placeholder="e.g. Ground rent, Electricity bill"
                value={title}
                onChange={e => setTitle(e.target.value)}
              />
            </div>
            <div className="fg">
              <label className="flbl">Amount (₹)</label>
              <input
                className="fi"
                type="number"
                min="0"
                placeholder="Amount"
                value={amount}
                onChange={e => setAmount(e.target.value)}
              />
            </div>
            <div className="fg">
              <label className="flbl">Category</label>
              <select className="fs" value={category} onChange={e => setCategory(e.target.value)}>
                {CATEGORIES.map(c => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div className="fg">
              <label className="flbl">Expense Date</label>
              <input
                className="fi"
                type="date"
                value={expenseDateVal}
                onChange={e => setExpenseDateVal(e.target.value)}
              />
            </div>
            <div className="fg" style={{ gridColumn: '1 / -1' }}>
              <label className="flbl">Note</label>
              <textarea
                className="fta"
                placeholder="Optional note"
                value={note}
                onChange={e => setNote(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
            <button className="btn btn-p" onClick={addExpense} disabled={saving}>
              {saving ? 'Saving…' : editingId !== null ? '💾 Update Expense' : '➕ Add Expense'}
            </button>
            {editingId !== null && (
              <button className="btn btn-s" onClick={resetForm} disabled={saving}>Cancel</button>
            )}
          </div>
        </div>

        {/* Category summary */}
        <div className="card">
          <div className="ch">
            <span className="ct">📊 Category Summary</span>
            <span style={{ fontSize: '12px', color: 'var(--tx3)' }}>Top: {topCategory}</span>
          </div>
          {categoryTotals.length ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {categoryTotals.map(({ cat, total }) => (
                <div key={cat}>
                  <div className="exp-cat-head">
                    <span>📂 {cat}</span>
                    <b className="exp-amt">−₹{total.toLocaleString('en-IN')}</b>
                  </div>
                  <div className="exp-bar">
                    <div style={{ width: Math.round(total / maxCat * 100) + '%' }} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="exp-empty">No expenses recorded yet</div>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="card" style={{ marginTop: '14px' }}>
        <div className="ch">
          <span className="ct">🔎 Filters</span>
          <span style={{ fontSize: '12px', color: 'var(--tx3)' }}>
            {filteredExpenses.length} entries · <b className="exp-amt">−₹{filteredTotal.toLocaleString('en-IN')}</b>
          </span>
        </div>
        <div className="fbar" style={{ marginBottom: '10px' }}>
          {[['all', 'All'], ['today', 'Today'], ['week', 'This Week'], ['month', 'This Month'], ['year', 'This Year'], ['custom', 'Custom Range']].map(([key, label]) => (
            <button
              key={key}
              className={`chip${dateFilter === key ? ' active' : ''}`}
              onClick={() => setDateFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          {dateFilter === 'custom' && (
            <>
              <input
                className="fi"
                style={{ maxWidth: '180px' }}
                type="date"
                value={fromDate}
                onChange={e => setFromDate(e.target.value)}
              />
              <span style={{ color: 'var(--tx3)', fontSize: '13px' }}>to</span>
              <input
                className="fi"
                style={{ maxWidth: '180px' }}
                type="date"
                value={toDate}
                onChange={e => setToDate(e.target.value)}
              />
            </>
          )}
          <select
            className="fs"
            style={{ maxWidth: '210px' }}
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value)}
          >
            <option value="all">All Categories</option>
            {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      </div>

      {/* Expense list */}
      <div className="card" style={{ marginTop: '14px' }}>
        <div className="ch">
          <span className="ct">🧾 Expense List</span>
          <span style={{ fontSize: '12px', color: 'var(--tx3)' }}>
            Total debited <b className="exp-amt">−₹{filteredTotal.toLocaleString('en-IN')}</b>
          </span>
        </div>

        {filteredExpenses.length ? (
          <div className="exp-list">
            {filteredExpenses.map(exp => (
              <div key={exp.id} className="exp-row">
                <div className="exp-main">
                  <div className="exp-title">
                    {exp.title} <span className="exp-cat">{exp.category || 'Other'}</span>
                  </div>
                  <div className="exp-meta">
                    📅 {fmtD(expenseDate(exp))}{exp.note ? ` · 📝 ${exp.note}` : ''}
                  </div>
                </div>
                <div className="exp-amt">−₹{Number(exp.amount || 0).toLocaleString('en-IN')}</div>
                <div className="exp-actions">
                  <button className="btn btn-s btn-sm" onClick={() => startEdit(exp)}>✏️ Edit</button>
                  <button className="btn btn-d btn-sm" onClick={() => deleteExpense(exp.id)}>🗑 Delete</button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="exp-empty">No expenses found</div>
        )}
      </div>
    </div>
  )
}
