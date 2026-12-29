import { useState, useEffect } from 'react'

// true while the screen matches the CSS media query, updates on rotate / resize
export function useMediaQuery(query) {
  const get = () =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia(query).matches
      : false

  const [matches, setMatches] = useState(get)

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia(query)
    const onChange = () => setMatches(mq.matches)
    onChange()
    if (mq.addEventListener) mq.addEventListener('change', onChange)
    else mq.addListener(onChange)
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange)
      else mq.removeListener(onChange)
    }
  }, [query])

  return matches
}

// A "now" value that refreshes on an interval, so time-based labels
// (pending weeks/days, completed) update on their own without a reload.
export function useNow(intervalMs = 30000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}

// phones get card "blocks", tablets and bigger get tables
export const useIsPhone = () => useMediaQuery('(max-width: 767px)')

// Bookings / Recurring lists: phones and folded fold-phone screens get card
// blocks; unfolded fold phones, tablets and laptops (640px+) are wide enough
// for the compact table (so Delete stays inside the frame).
export const useIsListCard = () => useMediaQuery('(max-width: 639px)')
