import React, { useState } from 'react'
import { useApp } from '../context/AppContext'
import { timeAgo } from '../utils/helpers'

const NOTIF_IC = {
  booking: '📅',
  recurring: '🔁',
  expense: '💸',
  edit: '✏️',
  delete: '🗑️',
  login: '🔐',
  reminder: '⏰',
  conflict: '⚠️',
  info: 'ℹ️',
  success: '✅'
}
const NOTIF_BG = {
  booking: 'rgba(14,165,233,.15)',
  recurring: '#e0f2fe',
  expense: '#fee2e2',
  edit: '#fef3c7',
  delete: '#f1f5f9',
  login: '#dcfce7',
  reminder: '#fef9c3',
  conflict: '#fee2e2',
  info: '#dbeafe',
  success: '#dcfce7'
}

export default function NotificationsPage() {
  const { notifs, markNotifRead, markAllNotifsRead, clearNotifs, showToast } = useApp()
  const [filter, setFilter] = useState('all')

  const unreadCount = notifs.filter(n => !n.read).length
  const list = filter === 'unread' ? notifs.filter(n => !n.read) : notifs

  const markAllRead = async () => {
    await markAllNotifsRead()
    showToast('All notifications marked as read', 's')
  }

  const clearAll = async () => {
    if (!notifs.length) return
    if (!window.confirm('Delete all notifications for everyone?')) return
    const ok = await clearNotifs()
    showToast(ok ? 'Notifications cleared' : 'Could not clear notifications', ok ? 's' : 'e')
  }

  return (
    <div className="page">
      <div className="ph">
        <div>
          <div className="ph-title">🔔 Notifications</div>
          <div className="ph-sub">
            Bookings, recurring, expenses, edits, deletes and device logins — synced on every device
          </div>
        </div>
        <div className="ph-actions notif-actions">
          <button className="btn btn-s btn-sm" onClick={markAllRead} disabled={!unreadCount}>✅ Mark All Read</button>
          <button className="btn btn-s btn-sm" onClick={clearAll} disabled={!notifs.length}>🗑 Clear All</button>
        </div>
      </div>

      <div className="fbar">
        <button
          className={`chip${filter === 'all' ? ' active' : ''}`}
          onClick={() => setFilter('all')}
        >
          All ({notifs.length})
        </button>
        <button
          className={`chip${filter === 'unread' ? ' active' : ''}`}
          onClick={() => setFilter('unread')}
        >
          Unread ({unreadCount})
        </button>
      </div>

      <div className="nl">
        {list.length === 0 && (
          <div style={{ textAlign: 'center', color: 'var(--tx3)', padding: '40px', fontSize: '14px' }}>
            {filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
          </div>
        )}
        {list.map(n => (
          <div
            key={n.id}
            className={`ni${!n.read ? ' unread' : ''}`}
            onClick={() => markNotifRead(n.id)}
            style={{ cursor: 'pointer' }}
          >
            <div className="ni-ic" style={{ background: NOTIF_BG[n.type] || '#f1f5f9' }}>
              {NOTIF_IC[n.type] || '📌'}
            </div>
            <div className="ni-body">
              <div className="ni-title">{n.title}</div>
              <div className="ni-desc">{n.msg}</div>
              <div className="ni-time">{timeAgo(n.created_at)}</div>
            </div>
            {!n.read && (
              <div style={{ width: '8px', height: '8px', background: 'var(--blue)', borderRadius: '50%', flexShrink: 0, marginTop: '4px' }} />
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
