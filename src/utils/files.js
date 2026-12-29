import { isIOS } from './platform'

// Save / share a generated text file (CSV reports).
//  - iPhone / iPad (Capacitor WKWebView): the browser "download" attribute is
//    ignored by iOS, so the file is written to the app cache and handed to the
//    native iOS share sheet (Save to Files, WhatsApp, Mail, AirDrop ...).
//  - Android / web: normal browser download, exactly as before.
// Returns 'shared' | 'downloaded' | 'cancelled'.
export async function saveTextFile({ filename, content, mime = 'text/csv' }) {
  // UTF-8 BOM keeps ₹ / emoji readable when the CSV is opened in Excel
  const text = '\ufeff' + String(content ?? '')

  if (isIOS()) {
    try {
      const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
      const { Share } = await import('@capacitor/share')
      const written = await Filesystem.writeFile({
        path: filename,
        data: text,
        directory: Directory.Cache,
        encoding: Encoding.UTF8
      })
      await Share.share({
        title: filename,
        url: written.uri,
        dialogTitle: 'Save or share ' + filename
      })
      return 'shared'
    } catch (e) {
      // User closed the share sheet / plugin not available -> fall through to
      // the browser download so the export is never lost.
      if (e && /cancel/i.test(String(e.message || ''))) return 'cancelled'
      console.warn('Native share failed, falling back to download', e)
    }
  }

  const blob = new Blob([text], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
  return 'downloaded'
}
