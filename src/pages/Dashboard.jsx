import React from 'react'
import { useApp } from '../context/AppContext'
import InstantBookingCard from '../components/InstantBookingCard'
import SlotStatusCard from '../components/SlotStatusCard'

// Dashboard stays lean — date → Instant Fast Booking → quick actions →
// Slot Status (Today / Tomorrow or any custom date — booked blocks only).
export default function Dashboard({ onNewBooking }) {
  const { go } = useApp()
  const todayDate = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  })

  // A booked block in Slot Status opens that booking in the Update Booking modal.
  const editBookingFromSlots = (id) => {
    if (id) onNewBooking(id)
  }

  return (
    <div className="page">
      <div className="ph dash-ph">
        <div className="dash-head">
          <div className="dash-date">📅 {todayDate}</div>
        </div>
      </div>

      {/* ⚡ Instant Fast Booking — directly under the date */}
      <InstantBookingCard />

      {/* Quick actions — Calendar View + New Booking (side by side, even on phones) */}
      <div className="qa-grid">
        <div className="qa-card" onClick={() => go('calendar')}>
          <span className="qa-icon">📅</span>
          <div className="qa-label">Calendar View</div>
          <div className="qa-sub">Month overview</div>
        </div>

        <div className="qa-card primary" onClick={() => onNewBooking()}>
          <span className="qa-icon">➕</span>
          <div className="qa-label">New Booking</div>
          <div className="qa-sub">Add single booking</div>
        </div>
      </div>

      {/* Slot Status — booked blocks only (Today / Tomorrow / custom date picked
          from the calendar); tap a block to update or delete that booking */}
      <SlotStatusCard onEditBooking={editBookingFromSlots} />
    </div>
  )
}
