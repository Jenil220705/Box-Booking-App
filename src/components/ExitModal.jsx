import React from 'react'

// Shown when the Android back button is pressed while already on the Dashboard.
// The user must choose "No, stay" or "Yes, exit" — the app never closes silently.
export default function ExitModal({ open, onCancel, onExit }) {
  if (!open) return null

  return (
    <div className="mb open" onClick={e => { if (e.target === e.currentTarget) onCancel() }}>
      <div className="modal exit-modal" role="dialog" aria-modal="true" aria-labelledby="exit-title">
        <div className="mh">
          <span className="mt" id="exit-title">Exit app?</span>
          <button className="mc" onClick={onCancel} aria-label="Close">✕</button>
        </div>
        <div className="exit-body">
          <div className="exit-ic" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
              <path d="M10 17l5-5-5-5" />
              <path d="M15 12H3" />
            </svg>
          </div>
          <div className="exit-title">Do you want to close SixYard Admin?</div>
          <div className="exit-desc">Your bookings and expenses are already saved. You can reopen the app anytime.</div>
        </div>
        <div className="exit-actions">
          <button className="btn btn-s" onClick={onCancel}>No, stay</button>
          <button className="btn btn-danger" onClick={onExit}>Yes, exit</button>
        </div>
      </div>
    </div>
  )
}
