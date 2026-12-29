import React from 'react'
import { useApp } from '../context/AppContext'
import { openExternal } from '../utils/platform'

// Shown on iPhone/iPad after a booking is saved. iOS only lets the app hand off
// to one other app at a time (and kills timers while WhatsApp is in front), so
// instead of firing WhatsApp + SMS blindly the owner gets both prefilled
// messages one tap away. Android keeps its automatic WhatsApp -> SMS flow.
export default function SendConfirmModal() {
  const { sendPrompt, closeSendPrompt } = useApp()
  if (!sendPrompt) return null

  const { name, waUrl, smsUrl } = sendPrompt

  return (
    <div className="mb open send-mb" onClick={e => { if (e.target === e.currentTarget) closeSendPrompt() }}>
      <div className="modal send-modal" role="dialog" aria-modal="true" aria-labelledby="send-title">
        <div className="mh">
          <span className="mt" id="send-title">Send confirmation</span>
          <button type="button" className="mc" onClick={closeSendPrompt} aria-label="Close">✕</button>
        </div>
        <div className="send-desc">
          Booking saved{name ? <> for <b>{name}</b></> : ''}. Choose how to send the confirmation message:
        </div>
        <div className="send-actions">
          {waUrl && (
            <button type="button" className="btn btn-wa send-btn" onClick={() => openExternal(waUrl)}>
              💬 WhatsApp
            </button>
          )}
          {smsUrl && (
            <button type="button" className="btn btn-p send-btn" onClick={() => openExternal(smsUrl)}>
              ✉️ SMS
            </button>
          )}
        </div>
        <div className="send-hint">Both messages are already filled in. After sending one, come back here for the other.</div>
        <div className="fa send-foot">
          <button type="button" className="btn btn-s" onClick={closeSendPrompt}>Done</button>
        </div>
      </div>
    </div>
  )
}
