import React, { useState } from 'react'
import { supabase } from '../supabase'
import { useApp } from '../context/AppContext'
import { deviceName } from '../utils/helpers'
import logo from '../assets/sixyard-logo.png'

export default function AuthPage({ onLogin, onLoginStart, onLoginFail }) {
  const { addNotif } = useApp()
  const [email, setEmail] = useState('')
  const [pass, setPass] = useState('')
  const [err, setErr] = useState(false)
  const [busy, setBusy] = useState(false)

  const login = async () => {
  if (busy) return
  if (!email || !pass) { setErr(true); return }

  setBusy(true)
  setErr(false)
  if (onLoginStart) onLoginStart()

  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password: pass
  })

  if (error) {
    console.error(error)
    setBusy(false)
    if (onLoginFail) onLoginFail()
    setErr(true)
    return
  }

  // Let every device know who signed in and from which device/browser.
  const device = deviceName()
  const when = new Date().toLocaleString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: 'numeric', minute: '2-digit'
  })
  addNotif(
    'Login · ' + device,
    `${email.trim()} signed in at ${when}`,
    'login'
  )

  setErr(false)
  onLogin()
}

  return (
    <div className="auth">
      <div className="auth-card">
        <span className="auth-ball" aria-hidden="true" />
        <div className="auth-logo">
          <div className="auth-logo-tile"><img src={logo} alt="SixYard logo" /></div>
          <div>
            <div className="auth-h1">SixYard</div>
            <div className="auth-sub">Box Cricket · Admin Panel</div>
          </div>
        </div>
        {err && (
          <div className="auth-err" role="alert">Invalid email or password</div>
        )}
        <label className="auth-lbl" htmlFor="auth-email">Email</label>
        <input
          id="auth-email"
          className="auth-inp"
          type="email"
          placeholder="Email"
          autoComplete="username"
          value={email}
          onChange={e => setEmail(e.target.value)}
        />
        <label className="auth-lbl" htmlFor="auth-pass">Password</label>
        <input
          id="auth-pass"
          className="auth-inp"
          type="password"
          placeholder="Password"
          autoComplete="current-password"
          value={pass}
          onChange={e => setPass(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && login()}
        />
        <button className="auth-btn" onClick={login} disabled={busy}>
          {busy ? 'Signing In…' : 'Sign In to Admin Panel →'}
        </button>
        <div className="auth-hint">SixYard · Owner Access Only</div>
      </div>
    </div>
  )
}
