import React, { useEffect, useRef, useState } from 'react'
import '../styles/login-cricket.css'

// Short cricket "SIX!" intro shown only after a fresh login. The Dashboard is
// already loaded underneath and is revealed when this overlay fades away.
//
// Shot sequence (all timings are mirrored in login-cricket.css):
//   • the batter is already in his backlift, bat raised up-left behind him
//   • the ball comes in from the bowler on the right and reaches the bat at
//     exactly 0.78s, as the bat swings down through the line of the ball
//   • bat and ball meet at (194,193); an impact flash fires on contact and the
//     bat follows through up and to the right
//   • the ball rockets up and away to the top-right with a trail, and "SIX!"
//     pops up before the overlay fades to the Dashboard
export default function LoginCricketAnim({ onDone }) {
  const [leaving, setLeaving] = useState(false)
  const doneRef = useRef(onDone)
  doneRef.current = onDone

  const finishRef = useRef(() => {})
  finishRef.current = () => {
    if (finishRef.done) return
    finishRef.done = true
    if (doneRef.current) doneRef.current()
  }

  useEffect(() => {
    const root = document.documentElement
    root.classList.add('login-anim-open')

    const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    // Snappy but readable: the shot ends around 1.33s, the overlay starts
    // fading at 1.52s and is gone by ~1.82s.
    const leaveAt = reduced ? 600 : 1520
    const fadeMs = reduced ? 0 : 300
    const t1 = setTimeout(() => setLeaving(true), leaveAt)
    const t2 = setTimeout(() => finishRef.current(), leaveAt + fadeMs)

    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
      root.classList.remove('login-anim-open')
    }
  }, [])

  return (
    <div
      className={`login-anim${leaving ? ' is-leaving' : ''}`}
      role="status"
      aria-live="polite"
      aria-label="Login successful. Taking you to your dashboard."
      data-phase={leaving ? 'leaving' : 'playing'}
    >
      <div className="la-flash" aria-hidden="true" />
      <div className="la-stage">
        <div className="la-field" aria-hidden="true">
          <div className="la-six">SIX!</div>
          <svg viewBox="0 0 420 260" focusable="false" aria-hidden="true">
            <defs>
              <radialGradient id="laGround" cx=".5" cy=".5" r=".5">
                <stop offset="0" stopColor="#38bdf8" stopOpacity=".35" />
                <stop offset=".62" stopColor="#7dd3fc" stopOpacity=".2" />
                <stop offset="1" stopColor="#bae6fd" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="laPitch" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#7dd3fc" stopOpacity="0" />
                <stop offset=".5" stopColor="#38bdf8" stopOpacity=".55" />
                <stop offset="1" stopColor="#7dd3fc" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="laBat" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#ffffff" />
                <stop offset=".55" stopColor="#e0f2fe" />
                <stop offset="1" stopColor="#7dd3fc" />
              </linearGradient>
              <linearGradient id="laKit" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#ffffff" />
                <stop offset="1" stopColor="#dbeafe" />
              </linearGradient>
              <linearGradient id="laTrailIn" x1="1" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#0ea5e9" stopOpacity="0" />
                <stop offset=".5" stopColor="#7dd3fc" stopOpacity=".65" />
                <stop offset="1" stopColor="#ffffff" stopOpacity="1" />
              </linearGradient>
              <linearGradient id="laTrailOut" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0" stopColor="#38bdf8" stopOpacity="0" />
                <stop offset=".45" stopColor="#7dd3fc" stopOpacity=".7" />
                <stop offset="1" stopColor="#ffffff" stopOpacity="1" />
              </linearGradient>
              <radialGradient id="laBall" cx=".34" cy=".28" r=".82">
                <stop offset="0" stopColor="#bae6fd" />
                <stop offset=".4" stopColor="#0ea5e9" />
                <stop offset="1" stopColor="#075985" />
              </radialGradient>
            </defs>

            {/* ground + pitch */}
            <ellipse cx="210" cy="228" rx="200" ry="27" fill="url(#laGround)" />
            <path d="M 14 233 L 406 233" stroke="url(#laPitch)" strokeWidth="10" strokeLinecap="round" fill="none" />
            <path d="M 26 209 Q 210 238 394 209" fill="none" stroke="rgba(14,165,233,.2)" strokeWidth="1.4" strokeLinecap="round" />

            {/* stumps behind the batter */}
            <g className="la-stumps">
              <ellipse cx="90" cy="225" rx="28" ry="4.5" fill="rgba(3,105,161,.2)" />
              <rect x="79" y="168" width="5.6" height="56" rx="2.8" fill="#0ea5e9" />
              <rect x="87.2" y="168" width="5.6" height="56" rx="2.8" fill="#0ea5e9" />
              <rect x="95.4" y="168" width="5.6" height="56" rx="2.8" fill="#0ea5e9" />
              <rect x="80" y="162.5" width="10" height="4.4" rx="2.2" fill="#0284c7" />
              <rect x="89" y="162.5" width="10" height="4.4" rx="2.2" fill="#0284c7" />
            </g>

            {/* batter (white/blue kit, blue helmet) — hands rest on the bat pivot (142,122) */}
            <g className="la-batsman">
              <ellipse cx="146" cy="225" rx="48" ry="6" fill="rgba(3,105,161,.2)" />

              {/* back leg + shoe */}
              <path d="M 132 136 L 122 174 L 116 212" fill="none" stroke="#7dd3fc" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
              <rect x="101" y="211" width="27" height="11" rx="5.5" fill="#0c4a6e" />

              {/* front leg + pad + shoe */}
              <path d="M 149 136 L 158 175 L 160 210" fill="none" stroke="url(#laKit)" strokeWidth="14.5" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M 150.5 170 Q 158 174.5 166 171" fill="none" stroke="#0284c7" strokeWidth="3.4" strokeLinecap="round" />
              <path d="M 151.5 186 Q 158.5 190 166 186.5" fill="none" stroke="#0ea5e9" strokeWidth="2.4" strokeLinecap="round" opacity=".8" />
              <rect x="148" y="211" width="31" height="11" rx="5.5" fill="#0c4a6e" />
              <path d="M 151 220.5 L 176 220.5" stroke="#e0f2fe" strokeWidth="1.6" strokeLinecap="round" opacity=".6" />

              {/* neck */}
              <rect x="145.5" y="80" width="8" height="10" rx="3" fill="#e5bd98" />

              {/* torso / jersey */}
              <path d="M 134 87 Q 147 81 162 87 L 160 122 Q 158 137 146 140 Q 134 137 131 123 Z" fill="url(#laKit)" />
              <path d="M 137 89 Q 147 96 159 89" fill="none" stroke="#0ea5e9" strokeWidth="3.6" strokeLinecap="round" />
              <path d="M 133.5 98 Q 130.5 116 135 132" fill="none" stroke="#0284c7" strokeWidth="3" strokeLinecap="round" opacity=".85" />

              {/* arms reaching to the bat handle */}
              <path d="M 137 97 Q 132 112 140 122" fill="none" stroke="#d9c5a0" strokeWidth="10" strokeLinecap="round" />
              <path d="M 157 97 Q 156 110 146 121" fill="none" stroke="#f1e4ca" strokeWidth="10.5" strokeLinecap="round" />

              {/* head + blue helmet */}
              <circle cx="150" cy="72" r="12.5" fill="#edc39c" />
              <path d="M 136 72 A 14 14 0 0 1 164 72 Z" fill="#0ea5e9" />
              <path d="M 136 72 L 136 78 Q 142 82 148 80 L 148 72 Z" fill="#0284c7" />
              <path d="M 140 65 A 11 11 0 0 1 155 58.5" fill="none" stroke="rgba(255,255,255,.4)" strokeWidth="1.6" strokeLinecap="round" />
              <path d="M 160 65.5 L 177 69.5 L 161 71.5 Z" fill="#0369a1" />
              <path d="M 157.5 71.5 L 163.5 79.5 M 154.5 73.5 L 160 81.5 M 151.5 75.5 L 156 82.5" fill="none" stroke="#f8fafc" strokeWidth="1.5" strokeLinecap="round" />
            </g>

            {/* bat: pivot is the hands at (142,122); backlift up-left, swings down
                through the ball at (194,193), follows through up-right */}
            <g className="la-bat">
              <rect x="137.8" y="122" width="8.4" height="33" rx="4" fill="#0f172a" />
              <rect x="137.8" y="125" width="8.4" height="3" rx="1.5" fill="#0ea5e9" />
              <rect x="137.8" y="132" width="8.4" height="1.8" rx=".9" fill="#64748b" />
              <rect x="137.8" y="139" width="8.4" height="1.8" rx=".9" fill="#64748b" />
              <rect x="137.8" y="146" width="8.4" height="1.8" rx=".9" fill="#64748b" />
              <rect x="130" y="152" width="24" height="69" rx="8" fill="url(#laBat)" />
              <path d="M 134 153 Q 142 158 150 153" fill="none" stroke="#38bdf8" strokeWidth="2" opacity=".7" />
              <rect x="133.5" y="158" width="4" height="54" rx="2" fill="#ffffff" opacity=".5" />
              <path d="M 131.5 190 L 142 199 L 152.5 190" fill="none" stroke="#0ea5e9" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" opacity=".92" />
              <rect x="130.5" y="212" width="23" height="6.5" rx="3.2" fill="#0ea5e9" opacity=".92" />
            </g>

            {/* gloves gripping the handle */}
            <g className="la-gloves">
              <circle cx="140.5" cy="124" r="5.6" fill="#ffffff" stroke="#0ea5e9" strokeWidth="1.6" />
              <circle cx="144.5" cy="127" r="5.2" fill="#ffffff" stroke="#0ea5e9" strokeWidth="1.6" />
            </g>

            {/* incoming ball trail: bowler (right) -> bat (contact at 194,193) */}
            <path className="la-trail la-trail-in" d="M 424 86 Q 322 150 194 193" pathLength="1" stroke="url(#laTrailIn)" />

            {/* ball flung for six: contact (194,193) -> up and away to top-right */}
            <path className="la-trail la-trail-out" d="M 194 193 Q 268 132 406 6" pathLength="1" stroke="url(#laTrailOut)" />

            {/* incoming ball */}
            <g className="la-ball-in">
              <g className="la-ball-spin">
                <circle r="10.2" fill="url(#laBall)" />
                <path d="M -6.8 -7.5 Q -1.4 0 -6.8 7.5" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="2.2 2" opacity=".92" />
                <path d="M 6.8 -7.5 Q 1.4 0 6.8 7.5" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="2.2 2" opacity=".55" />
                <circle cx="-3.4" cy="-3.8" r="2" fill="#ffffff" opacity=".33" />
              </g>
            </g>

            {/* outgoing ball */}
            <g className="la-ball-out">
              <g className="la-ball-spin">
                <circle r="10.2" fill="url(#laBall)" />
                <path d="M -6.8 -7.5 Q -1.4 0 -6.8 7.5" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="2.2 2" opacity=".92" />
                <path d="M 6.8 -7.5 Q 1.4 0 6.8 7.5" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="2.2 2" opacity=".55" />
                <circle cx="-3.4" cy="-3.8" r="2" fill="#ffffff" opacity=".33" />
              </g>
            </g>

            {/* bat-ball impact burst at the exact contact point (194,193) */}
            <g className="la-impact">
              <circle cx="194" cy="193" r="17" fill="none" stroke="#38bdf8" strokeWidth="2" opacity=".9" />
              <g stroke="#0ea5e9" strokeWidth="3" strokeLinecap="round">
                <path d="M 206 185 L 224 173" />
                <path d="M 201 178 L 211 159" />
                <path d="M 195 175 L 196 154" />
                <path d="M 213 197 L 233 197" />
                <path d="M 208 205 L 222 219" />
              </g>
              <circle cx="194" cy="193" r="5" fill="#ffffff" stroke="#0ea5e9" strokeWidth="1.6" />
            </g>
          </svg>
        </div>

        <div className="la-copy">
          <div className="la-welcome">Welcome back, Admin</div>
          <div className="la-sub">Taking you to your dashboard<span className="la-dots"><i>.</i><i>.</i><i>.</i></span></div>
        </div>
        <div className="la-progress" aria-hidden="true"><span /></div>
      </div>
    </div>
  )
}
