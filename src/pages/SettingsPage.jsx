import React, { useState, useEffect } from 'react'
import { useApp } from '../context/AppContext'
import { supabase } from '../supabase'

// The ground stays open 24/7 — Settings shows a fixed badge instead of
// Opens/Closes pickers, and saving Ground Details keeps these values in sync.
const GROUND_OPENS = '00:00'
const GROUND_CLOSES = '23:59'

// 2-step password change: the OTP is emailed to this admin address by
// Supabase Auth (auth.reauthenticate) and must be entered before updateUser.
const OTP_EMAIL = 'hitzone28@gmail.com'
const OTP_RESEND_SECS = 30

export default function SettingsPage() {
  const {
    cfg, saveSettings, dark, setDark, showToast, loadBoxes
  } = useApp()

  const [gn, setGn] = useState(cfg.ground || '')
  const [addr, setAddr] = useState(cfg.address || '')
  const [ph, setPh] = useState(cfg.contact || '')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [otp, setOtp] = useState('')
  const [otpSent, setOtpSent] = useState(false)
  const [otpBusy, setOtpBusy] = useState(false)
  const [otpCooldown, setOtpCooldown] = useState(0)
  const [waMsg, setWaMsg] = useState(cfg.waTmpl || '')
  const [recurWaMsg, setRecurWaMsg] = useState(cfg.recurWaTmpl || '')
  const [boxCount, setBoxCount] = useState(0)
  const [email, setEmail] = useState('')
  const [quickAdd, setQuickAdd] = useState(cfg.quickAddHours || [1, 2, 3, 4, 5])
  const quickAddKey = (cfg.quickAddHours || [1, 2, 3, 4, 5]).join(',')
  const emailMismatch = !!email && email.trim().toLowerCase() !== OTP_EMAIL
  const cooling = otpCooldown > 0

  useEffect(() => {
    setQuickAdd(cfg.quickAddHours || [1, 2, 3, 4, 5])
  }, [quickAddKey])

  // OTP resend countdown
  useEffect(() => {
    if (!cooling) return
    const id = setInterval(() => {
      setOtpCooldown(s => (s <= 1 ? 0 : s - 1))
    }, 1000)
    return () => clearInterval(id)
  }, [cooling])

  // ground details + templates are shared (saved in Supabase)
  useEffect(() => {
    setGn(cfg.ground || '')
    setAddr(cfg.address || '')
    setPh(cfg.contact || '')
  }, [cfg.ground, cfg.address, cfg.contact])

  useEffect(() => {
    setWaMsg(cfg.waTmpl || '')
    setRecurWaMsg(cfg.recurWaTmpl || '')
  }, [cfg.waTmpl, cfg.recurWaTmpl])

  useEffect(() => {
    loadBoxCount()
    supabase.auth.getUser().then(({ data }) => setEmail(data?.user?.email || ''))
  }, [])

const loadBoxCount = async () => {

  const { count, error } =
    await supabase
      .from('boxes')
      .select('*', {
        count: 'exact',
        head: true
      })
      .eq('active', true)

  
  

  setBoxCount(count || 0)

}

const saveBoxCount = async () => {

  const wanted = Math.floor(Number(boxCount))

  if (!wanted || wanted < 1) {
    showToast('At least 1 box is required', 'e')
    return
  }

  const { data: existing, error: loadErr } =
    await supabase
      .from('boxes')
      .select('*')
      .order('created_at', { ascending: true })

  if (loadErr || !existing) {
    console.error(loadErr)
    showToast('Could not load boxes', 'e')
    return
  }

  const active = existing.filter(b => b.active)
  const current = active.length

  if (wanted === current) {
    showToast('No changes detected', 'i')
    return
  }

  // ---- increase: re-enable old boxes first, then create new ones ----
  if (wanted > current) {

    let need = wanted - current

    const inactive = existing.filter(b => !b.active)
    const reuse = inactive.slice(0, need).map(b => b.id)

    if (reuse.length) {
      const { error } = await supabase
        .from('boxes')
        .update({ active: true })
        .in('id', reuse)

      if (error) {
        console.error(error)
        showToast('Could not enable boxes', 'e')
        return
      }
      need -= reuse.length
    }

    if (need > 0) {
      const rows = Array.from({ length: need }, (_, i) => ({
        name: `Box ${existing.length + i + 1}`,
        active: true
      }))

      const { error } = await supabase
        .from('boxes')
        .insert(rows)

      if (error) {
        console.error(error)
        showToast('Box creation failed', 'e')
        return
      }
    }

    showToast(`Boxes updated · ${wanted} active`, 's')
  }

  // ---- decrease: keep the first `wanted` active boxes, disable the rest ----
  if (wanted < current) {

    const ids = active.slice(wanted).map(b => b.id)

    const { error } = await supabase
      .from('boxes')
      .update({ active: false })
      .in('id', ids)

    if (error) {
      console.error(error)
      showToast('Disable failed', 'e')
      return
    }

    showToast(`Boxes updated · ${wanted} active`, 's')
  }

  await loadBoxCount()
  await loadBoxes()   // refresh boxes everywhere in the app
}

  const saveGround = async () => {
    if (!gn.trim()) { showToast('Ground name is required', 'e'); return }
    const ok = await saveSettings({
      ground_name: gn.trim(),
      address: addr.trim(),
      contact: ph.trim(),
      // Ground hours are fixed to 24/7
      opens: GROUND_OPENS,
      closes: GROUND_CLOSES
    })
    showToast(ok ? 'Ground details saved' : 'Could not save', ok ? 's' : 'e')
  }

  const saveWA = async () => {
    const ok = await saveSettings({ wa_tmpl: waMsg })
    showToast(ok ? 'WhatsApp template saved' : 'Could not save', ok ? 's' : 'e')
  }

  const saveRecurWA = async () => {
    const ok = await saveSettings({ recur_wa_tmpl: recurWaMsg })
    showToast(ok ? 'Recurring WhatsApp template saved' : 'Could not save', ok ? 's' : 'e')
  }

  const toggleQuickAdd = (h) => {
    const has = quickAdd.includes(h)
    if (has && quickAdd.length === 1) {
      showToast('Keep at least one quick add option', 'e')
      return
    }
    setQuickAdd(
      has
        ? quickAdd.filter(x => x !== h)
        : [...quickAdd, h].sort((a, b) => a - b)
    )
  }

  const saveQuickAdd = async () => {
    if (!quickAdd.length) {
      showToast('Select at least one quick add option', 'e')
      return
    }
    const ok = await saveSettings({ quick_add_hours: quickAdd })
    showToast(ok ? 'Quick Add settings saved' : 'Could not save', ok ? 's' : 'e')
  }
const logout = async () => {
  await supabase.auth.signOut()
}

const validateNewPassword = () => {
  if (!newPassword) {
    showToast('Enter new password', 'e')
    return false
  }
  if (newPassword.length < 6) {
    showToast('Password must be at least 6 characters', 'e')
    return false
  }
  if (confirmPassword !== newPassword) {
    showToast('Passwords do not match', 'e')
    return false
  }
  return true
}

// 2-step verification, step 1 — email a one-time code to the admin address
// (hitzone28@gmail.com) through Supabase Auth reauthentication.
const sendOtp = async () => {
  if (otpBusy) return
  if (!validateNewPassword()) return

  setOtpBusy(true)
  try {
    // The OTP can only reach hitzone28@gmail.com if that is the signed-in admin account.
    const { data: userData } = await supabase.auth.getUser()
    const signedInEmail = (userData?.user?.email || email || '').trim()
    if (signedInEmail && signedInEmail.toLowerCase() !== OTP_EMAIL) {
      showToast(`OTP can only be sent to ${OTP_EMAIL}. Sign in with that admin account.`, 'e')
      return
    }

    const { error } = await supabase.auth.reauthenticate()
    if (error) {
      console.error(error)
      showToast(error.message || 'Could not send OTP. Please try again.', 'e')
      return
    }

    setOtp('')
    setOtpSent(true)
    setOtpCooldown(OTP_RESEND_SECS)
    showToast(`OTP sent to ${OTP_EMAIL}`, 's')
  } catch (e) {
    console.error(e)
    showToast('Could not send OTP. Please try again.', 'e')
  } finally {
    setOtpBusy(false)
  }
}

// 2-step verification, step 2 — the password is updated only after the OTP
// email has been requested and the entered code is sent as the nonce.
const updatePassword = async () => {
  if (otpBusy) return
  if (!validateNewPassword()) return
  if (!otpSent) {
    showToast(`Send an OTP to ${OTP_EMAIL} first`, 'e')
    return
  }
  const code = otp.trim()
  if (!/^\d{6}$/.test(code)) {
    showToast(`Enter the 6-digit OTP sent to ${OTP_EMAIL}`, 'e')
    return
  }

  setOtpBusy(true)
  try {
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
      nonce: code
    })

    if (error) {
      console.error(error)
      const errCode = String(error.code || error.error_code || '')
      const errMsg = String(error.message || '')
      if (errCode === 'reauthentication_not_valid' || /nonce|otp|verification code/i.test(errMsg)) {
        showToast('Invalid or expired OTP. Enter the latest OTP or resend it.', 'e')
      } else if (errCode === 'reauthentication_needed') {
        showToast(`Send an OTP to ${OTP_EMAIL} and enter it before changing the password`, 'e')
      } else {
        showToast(errMsg || 'Could not update password', 'e')
      }
      return
    }

    setNewPassword('')
    setConfirmPassword('')
    setOtp('')
    setOtpSent(false)
    setOtpCooldown(0)
    showToast('Password updated', 's')
  } catch (e) {
    console.error(e)
    showToast('Could not update password', 'e')
  } finally {
    setOtpBusy(false)
  }
}
  return (
    <div className="page">
      <div className="ph"><div><div className="ph-title">⚙️ Settings</div><div className="ph-sub">SixYard Admin · Version 5.0</div></div></div>
      <div className="set-g">
        {/* Ground */}
        <div className="set-s">
          <div className="set-t">🏟️ Ground</div>
          <div className="fg"><label className="flbl">Ground Name</label><input className="fi" value={gn} onChange={e=>setGn(e.target.value)}/></div>
          <div className="fg"><label className="flbl">Address</label><input className="fi" value={addr} onChange={e=>setAddr(e.target.value)}/></div>
          <div className="fg"><label className="flbl">Contact</label><input className="fi" value={ph} onChange={e=>setPh(e.target.value)}/></div>
          <div className="fg">
            <label className="flbl">Ground Hours</label>
            <div className="hours-247" id="ground-hours-247" title="The ground is open 24 hours a day, 7 days a week">
              <span className="hours-247-ic">🕒</span>
              <span className="hours-247-txt">
                <strong>Open 24/7</strong>
                <small>All day · every day</small>
              </span>
              <span className="hours-247-pill">24 × 7</span>
            </div>
          </div>
          <div className="fa" style={{justifyContent:'flex-start',margin:'4px 0 14px'}}>
            <button className="btn btn-p btn-sm" onClick={saveGround}>💾 Save Ground Details</button>
          </div>

         

<div className="fg">

  <label className="flbl">
    Number Of Boxes
  </label>

  <input
    className="fi"
    type="number"
    min="1"
    value={boxCount}
    onChange={e =>
      setBoxCount(
        Number(e.target.value)
      )
    }
  />

</div>
          <div
  className="fa"
  style={{
    justifyContent: 'flex-start',
    marginTop: '10px'
  }}
>
  <button
    className="btn btn-s btn-sm"
    onClick={saveBoxCount}
  >
    🏏 Update Boxes
  </button>
</div>
        </div>
        {/* Preferences */}
        <div className="set-s">
          <div className="set-t">⚙️ Preferences</div>
          <div className="trow">
            <div><div className="tlbl">Dark Mode</div></div>
            <label className="toggle">
              <input type="checkbox" checked={dark} onChange={e => setDark(e.target.checked)}/>
              <div className="ttrack"/><div className="tthumb"/>
            </label>
          </div>
          <div style={{paddingTop:'14px'}}>
            <div className="tlbl">⚡ Quick Add Buttons (Booking Form)</div>
            <div className="tdesc" style={{marginBottom:'10px'}}>
              Choose which quick-duration buttons appear in the booking form (up to 5 hrs).
            </div>
            <div className="qadd">
              {[1, 2, 3, 4, 5].map(h => (
                <button
                  key={h}
                  type="button"
                  className={`qadd-btn${quickAdd.includes(h) ? ' active' : ''}`}
                  onClick={() => toggleQuickAdd(h)}
                >
                  +{h} hr{h > 1 ? 's' : ''}
                </button>
              ))}
            </div>
            <div className="fa" style={{justifyContent:'flex-start',marginTop:'12px'}}>
              <button className="btn btn-p btn-sm" onClick={saveQuickAdd}>💾 Save Quick Add</button>
            </div>
          </div>
        </div>
        {/* WA Template */}
        <div className="set-s" style={{gridColumn:'1/-1'}}>
          <div className="set-t">💬 WhatsApp Message Template</div>
          <div style={{fontSize:'12px',color:'var(--tx2)',marginBottom:'10px',lineHeight:1.6}}>
            Customize the booking confirmation message sent via WhatsApp.<br/>
            <strong>Variables:</strong>{' '}
            <code style={{background:'var(--bg)',padding:'1px 6px',borderRadius:'4px',fontSize:'11px'}}>{'{name}'}</code> Customer name &nbsp;·&nbsp;
            <code style={{background:'var(--bg)',padding:'1px 6px',borderRadius:'4px',fontSize:'11px'}}>{'{date}'}</code> Booking date &nbsp;·&nbsp;
            <code style={{background:'var(--bg)',padding:'1px 6px',borderRadius:'4px',fontSize:'11px'}}>{'{from}'}</code> Start time &nbsp;·&nbsp;
            <code style={{background:'var(--bg)',padding:'1px 6px',borderRadius:'4px',fontSize:'11px'}}>{'{to}'}</code> End time &nbsp;·&nbsp;
            <code style={{background:'var(--bg)',padding:'1px 6px',borderRadius:'4px',fontSize:'11px'}}>{'{hours}'}</code> Booked hours<br/>
            <strong>From Ground settings:</strong>{' '}
            <code>{'{ground}'}</code> <code>{'{address}'}</code> <code>{'{contact}'}</code> (a line with an empty value is skipped). Saved for every device.
          </div>
          <textarea className="fta" rows={7} style={{fontSize:'13px',lineHeight:1.7,fontFamily:'monospace'}}
            value={waMsg} onChange={e => setWaMsg(e.target.value)}/>
          <button className="btn btn-p btn-sm" style={{marginTop:'10px'}} onClick={saveWA}>💾 Save WhatsApp Template</button>
        </div>
        <div
  className="set-s"
  style={{gridColumn:'1/-1'}}
>

  <div className="set-t">
    🔁 Recurring WhatsApp Template
  </div>

  <div
    style={{
      fontSize:'12px',
      color:'var(--tx2)',
      marginBottom:'10px',
      lineHeight:1.6
    }}
  >

    Message sent after recurring booking creation.

    <br/>

    Variables :

    <code>{'{name}'}</code>{' '}
    <code>{'{date}'}</code>{' '}
    <code>{'{days}'}</code>{' '}
    <code>{'{from}'}</code>{' '}
    <code>{'{to}'}</code>{' '}
    <code>{'{hours}'}</code>{' '}
    <code>{'{weeks}'}</code>{' '}
    <code>{'{dates}'}</code>{' '}
    <code>{'{ground}'}</code>{' '}
    <code>{'{address}'}</code>{' '}
    <code>{'{contact}'}</code>

  </div>

  <textarea
    className="fta"
    rows={7}
    style={{
      fontFamily:'monospace'
    }}
    value={recurWaMsg}
    onChange={e =>
      setRecurWaMsg(e.target.value)
    }
  />

  <button
    className="btn btn-p btn-sm"
    style={{marginTop:'10px'}}
    onClick={saveRecurWA}
  >
    💾 Save Recurring Template
  </button>

</div>
        {/* Admin Account */}
        <div className="set-s" style={{gridColumn:'1/-1'}}>
          <div className="set-t">🔐 Admin Account</div>
          <div className="fg" style={{maxWidth:'320px'}}><label className="flbl">Logged in as</label><input className="fi" value={email} readOnly/></div>
          <div className="frow" style={{maxWidth:'650px'}}>
            <div className="fg">
              <label className="flbl" htmlFor="pw-new">New Password</label>
              <input
                id="pw-new"
                className="fi"
                type="password"
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                placeholder="New Password"
                autoComplete="new-password"
              />
            </div>
            <div className="fg">
              <label className="flbl" htmlFor="pw-confirm">Confirm New Password</label>
              <input
                id="pw-confirm"
                className="fi"
                type="password"
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                autoComplete="new-password"
              />
            </div>
          </div>

          {emailMismatch ? (
            <div className="otp-note otp-warn">
              ⚠️ Signed in as <strong>{email}</strong>. The password-change OTP can only be sent to <strong>{OTP_EMAIL}</strong> — sign in with that admin account to change the password.
            </div>
          ) : !otpSent ? (
            <div className="otp-note">
              🛡️ 2-step verification: a 6-digit OTP will be sent to <strong>{OTP_EMAIL}</strong>. Your password changes only after you enter that OTP.
            </div>
          ) : (
            <div className="otp-note otp-sent">
              ✅ OTP sent to <strong>{OTP_EMAIL}</strong>. Enter the 6-digit code below to change your password.
            </div>
          )}

          {otpSent && !emailMismatch && (
            <div className="fg" style={{maxWidth:'320px'}}>
              <label className="flbl" htmlFor="pw-otp">Enter OTP</label>
              <input
                id="pw-otp"
                className="fi otp-inp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={otp}
                onChange={e => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="6-digit OTP"
              />
            </div>
          )}

          <div className="fa" style={{justifyContent:'flex-start',marginTop:'10px'}}>
            {!otpSent ? (
              <button
                className="btn btn-p btn-sm"
                onClick={sendOtp}
                disabled={otpBusy || emailMismatch}
              >
                {otpBusy ? 'Sending OTP…' : '📧 Send OTP'}
              </button>
            ) : (
              <>
                <button
                  className="btn btn-p btn-sm"
                  onClick={updatePassword}
                  disabled={otpBusy || emailMismatch}
                >
                  {otpBusy ? 'Verifying…' : '🔐 Verify OTP & Update Password'}
                </button>
                <button
                  className="btn btn-s btn-sm"
                  onClick={sendOtp}
                  disabled={otpBusy || cooling || emailMismatch}
                >
                  {cooling ? `📧 Resend OTP (${otpCooldown}s)` : '📧 Resend OTP'}
                </button>
              </>
            )}
            <button
              className="btn btn-s btn-sm"
              onClick={logout}
            >
              🚪 Logout
            </button>
          </div>

          {otpSent && !emailMismatch && (
            <div className="otp-help">
              Didn't get the email? Check Spam/Promotions or resend after the timer. The OTP expires shortly and can be used only once.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}