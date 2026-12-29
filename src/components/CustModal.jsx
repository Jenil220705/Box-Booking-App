import React, { useState, useEffect } from 'react'
import { useApp } from '../context/AppContext'
import { supabase } from '../supabase'


export default function CustModal({ open, onClose, editId }) {
const {
  customers,
  loadCustomers,
  showToast
} = useApp()
  const [cName, setCName] = useState('')
  const [cPhone, setCPhone] = useState('')
  const [cNotes, setCNotes] = useState('')

  useEffect(() => {
    if (!open) return
    if (editId) {
      const c = customers.find(x => x.id === editId)
      if (c) { setCName(c.name); setCPhone(c.phone); setCNotes(c.notes || '') }
    } else {
      setCName(''); setCPhone(''); setCNotes('')
    }
  }, [open, editId])

 const handleSave = async () => {

  const phone = cPhone.replace(/\D/g, '').slice(0, 10)
  const name = cName.trim()

  if (!name || !phone) {
    showToast('Name and phone required', 'e')
    return
  }
  if (phone.length !== 10) {
    showToast('Enter valid 10 digit mobile number', 'e')
    return
  }

  // Prevent duplicate customers with the same number
  const duplicate = customers.find(
    c => c.phone === phone && c.id !== editId
  )
  if (duplicate) {
    showToast(`${duplicate.name} already has this number`, 'e')
    return
  }

  if (editId) {

    const { error } = await supabase
      .from('customers')
      .update({ name, phone, notes: cNotes })
      .eq('id', editId)

    if (error) {
      console.error(error)
      showToast('Could not update customer', 'e')
      return
    }

    await loadCustomers()
    showToast('Customer updated', 's')
    onClose()
    return
  }

  const { data, error } = await supabase
    .from('customers')
    .insert([{ name, phone, notes: cNotes, cnt: 0, last: 'Never' }])
    .select()

  if (error) {
    console.error(error)
    showToast('Could not add customer', 'e')
    return
  }

  await loadCustomers()
  showToast('Customer added', 's')
  onClose()
}

  if (!open) return null

  return (
    <div className="mb open" onClick={e => { if(e.target===e.currentTarget) onClose() }}>
      <div className="modal" style={{maxWidth:'400px'}}>
        <div className="mh">
          <span className="mt">{editId ? 'Edit Customer' : 'Add Customer'}</span>
          <button className="mc" onClick={onClose}>✕</button>
        </div>
        <div className="fg">
          <label className="flbl">Full Name *</label>
          <input className="fi" value={cName} onChange={e => setCName(e.target.value)} placeholder="Customer name"/>
        </div>
        <div className="fg">
          <label className="flbl">Mobile *</label>
          <input className="fi" type="tel" inputMode="numeric" maxLength={10} value={cPhone} onChange={e => setCPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="9876543210"/>
        </div>
        <div className="fg">
          <label className="flbl">Notes</label>
          <textarea className="fta" value={cNotes} onChange={e => setCNotes(e.target.value)} placeholder="Any notes..."/>
        </div>
        <div className="fa">
          <button className="btn btn-s" onClick={onClose}>Cancel</button>
          <button className="btn btn-p" onClick={handleSave}>✅ Save</button>
        </div>
      </div>
    </div>
  )
}
