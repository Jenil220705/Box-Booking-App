import { Capacitor } from '@capacitor/core'

// Small helpers that keep platform differences (Android / iOS / web) in one
// place so every screen opens WhatsApp, SMS and external links the same way.

export const isNative = () => Capacitor.isNativePlatform()
export const isIOS = () => Capacitor.getPlatform() === 'ios'
export const isAndroid = () => Capacitor.getPlatform() === 'android'

// 10-digit Indian mobile number -> digits only (strips a leading 91 / 0 if present)
const cleanPhone = (phone) => {
  let ph = String(phone || '').replace(/\D/g, '')
  if (ph.length === 12 && ph.startsWith('91')) ph = ph.slice(2)
  if (ph.length === 11 && ph.startsWith('0')) ph = ph.slice(1)
  return ph
}

// WhatsApp click-to-chat link. Works on Android, iOS and the web: it opens the
// WhatsApp app when installed (universal link), otherwise WhatsApp Web / Safari.
export const waLink = (phone, msg = '') =>
  `https://wa.me/91${cleanPhone(phone)}?text=${encodeURIComponent(msg)}`

// SMS composer link with a prefilled body.
// iOS wants "sms:<number>&body=...", Android and browsers accept "?body=...".
export const smsLink = (phone, msg = '') => {
  const ph = cleanPhone(phone)
  const body = encodeURIComponent(msg)
  return isIOS() ? `sms:${ph}&body=${body}` : `sms:${ph}?body=${body}`
}

// Open a link outside the app (WhatsApp, Messages, phone dialer, browser...).
// On Capacitor iOS every window.open() is handed to UIApplication.open(), which
// launches the matching native app. On Android/web the old tab flow is kept.
export const openExternal = (url) => {
  if (!url) return
  if (isIOS()) {
    window.open(url, '_system')
    return
  }
  window.open(url, '_blank')
}
