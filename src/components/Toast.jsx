import React from 'react'
import { useApp } from '../context/AppContext'

// The toast draws its own single status icon (check / cross / info).
// Messages passed to showToast() must not include ✅ / ❌ / ⚠️ etc. — and if
// one ever slips in (e.g. a server message), strip it here so a popup can
// never show two ticks or two crosses.
const STATUS_MARKS = /[\u2705\u274C\u2714\u2716\u2713\u2717\u2718\u2611\u26A0\u2139\uFE0F]/g
const cleanMsg = (m) => String(m || '').replace(STATUS_MARKS, '').replace(/\s+/g, ' ').trim()

const ICONS = {
  success: (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  ),
  error: (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  ),
  info: (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" aria-hidden="true">
      <path d="M12 11.5v5.5" />
      <circle cx="12" cy="7" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  )
}

export default function Toast() {
  const { toast } = useApp()
  const type = toast.type === 'e' ? 'error' : toast.type === 'i' ? 'info' : 'success'
  const msg = cleanMsg(toast.msg)

  return (
    <div
      className={`toast toast-${type}${toast.show ? ' show' : ''}`}
      role="status"
      aria-live="polite"
      data-type={type}
    >
      <span className="toast-ic">{ICONS[type]}</span>
      <span className="toast-msg">{msg}</span>
    </div>
  )
}
