import { supabase } from '../supabase'

// True when the database rejects a status value (older check constraint / enum).
export const isInvalidStatusError = (error) => {
  if (!error) return false
  const code = error.code || ''
  const msg = String(error.message || '')
  if (code === '23514' || code === '22P02') {
    return /status|pending|confirmed|completed/i.test(msg)
  }
  return false
}

// Insert a normal row into public.bookings. Instant Fast Booking is NOT a
// separate booking type - it uses this same table and shape as New Booking.
// Returns { data, error }.
export async function insertBookingRow(payload) {
  let row = payload
  let res = await supabase.from('bookings').insert([row]).select()

  // Older schemas that only accept 'confirmed' for a new booking: retry with
  // it. The screen still shows Pending because status is based on the time.
  if (res.error && row.status === 'pending' && isInvalidStatusError(res.error)) {
    row = { ...row, status: 'confirmed' }
    res = await supabase.from('bookings').insert([row]).select()
  }

  return { data: res.data, error: res.error }
}

// Update a booking row. Returns { data, error }.
export async function updateBookingRow(id, patch) {
  let fields = patch
  let res = await supabase.from('bookings').update(fields).eq('id', id).select()

  if (res.error && fields.status === 'pending' && isInvalidStatusError(res.error)) {
    fields = { ...fields, status: 'confirmed' }
    res = await supabase.from('bookings').update(fields).eq('id', id).select()
  }

  return { data: res.data, error: res.error }
}

// After a new booking is saved, update the customer's lifetime/active counts
// (or add a new customer) in Supabase and in the in-memory list.
export async function bumpCustomerAfterBooking({ phone, name, setCustomers }) {
  const { data: existingCustomer } = await supabase
    .from('customers')
    .select('*')
    .eq('phone', phone)
    .maybeSingle()

  if (existingCustomer) {
    const next = {
      cnt: (existingCustomer.cnt || 0) + 1,
      active_count: (existingCustomer.active_count || 0) + 1,
      last: 'Today'
    }
    await supabase.from('customers').update(next).eq('id', existingCustomer.id)
    setCustomers(prev => prev.map(c =>
      c.id === existingCustomer.id ? { ...c, ...next } : c
    ))
    return existingCustomer.id
  }

  const { data: newCustomer } = await supabase
    .from('customers')
    .insert([{ name, phone, notes: '', cnt: 1, active_count: 1, last: 'Today' }])
    .select()
    .single()

  if (newCustomer) {
    setCustomers(prev => [
      ...prev,
      {
        id: newCustomer.id,
        name: newCustomer.name,
        phone: newCustomer.phone,
        notes: newCustomer.notes || '',
        cnt: newCustomer.cnt || 0,
        active_count: newCustomer.active_count || 0,
        last: newCustomer.last || 'Today'
      }
    ])
  }
  return newCustomer ? newCustomer.id : null
}
