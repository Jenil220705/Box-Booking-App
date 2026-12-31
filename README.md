# SixYard Box Cricket — Admin Panel (v5.0)

React + Capacitor application for **Android, iOS (iPhone / iPad) and the web**, converted from the original HTML project.
App version: **v5.0** (Android `versionCode 5` / `versionName "5.0"`; iOS `MARKETING_VERSION 5.0`, build `6`).

## Prerequisites
- Node.js >= 18
- Android Studio (for APK build) + Java JDK 17+
- iOS: macOS + Xcode 16 + CocoaPods (or Codemagic / GitHub Actions — see the iOS section below)

## Quick Start

```bash
npm install
npm run dev          # Start dev server at http://localhost:5173
```

## Build & Deploy to Android

```bash
npm run build        # Build React app → dist/
npx cap sync android # Sync to Android project
npx cap open android # Open in Android Studio → Build APK
```

Or use the combined script:
```bash
npm run android
```

## Build & Deploy to iOS (iPhone / iPad)

A ready-to-build iOS project is included in `ios/` (Capacitor 6, bundle id `com.hitzone.admin`,
deployment target iOS 13+, version 5.0, iPhone + iPad). A standalone copy of the complete
project with step-by-step instructions is in the sibling folder **`IOS app/`**.

The `.ipa` has to be compiled on macOS with Xcode + CocoaPods. This Windows PC can prepare and
sync the iOS project (`npm run sync:ios`), but it cannot run Xcode — the free GitHub Actions
workflow (Option B) does the compile. An **unsigned `.ipa`** has already been built this way on
branch **`ios-app`** (latest: build 6, run `52907505863`) and is attached to the
**`ios-v5.0-unsigned`** GitHub release:

https://github.com/Jenil220705/Box-Booking-App/releases/download/ios-v5.0-unsigned/SixYard-unsigned.ipa

(local copy: `IOS app/SixYard-unsigned.ipa`; install with Sideloadly / AltStore — they re-sign
it with your Apple ID).

### Option A — On a Mac (Xcode)
```bash
npm install
npm run sync:ios                 # build web app + copy into ios/ + update plugins
bash scripts/build-ios.sh        # unsigned: build/ipa/SixYard-unsigned.ipa
# signed (Apple Developer Program + Xcode signed into the account):
DEVELOPMENT_TEAM=ABCDE12345 bash scripts/build-ios.sh
# or open ios/App/App.xcworkspace in Xcode > Signing & Capabilities > Product > Archive
```

### Option B — GitHub Actions (free, unsigned IPA, no Apple account needed)
Push the project to GitHub → **Actions** → **Build iOS IPA (unsigned)** → **Run workflow**
(on branch `ios-app` it also runs automatically on every push). The workflow pins
`runs-on: macos-15-intel` (Xcode 16.4) — the plain `macos-15` label is an arm64 runner that can
sit in the queue for a long time. Download the `SixYard-unsigned-ipa` artifact and install it
on the iPhone with **Sideloadly** or **AltStore** (these re-sign the app with your Apple ID;
a free Apple ID signature lasts 7 days, a paid Developer account 1 year).

### Option C — Codemagic (signed IPA for TestFlight / App Store)
`codemagic.yaml` has two workflows: `ios-unsigned` (no Apple account) and `ios-signed`
(needs an Apple Developer Program membership + an App Store Connect integration in
Codemagic — see the comments at the top of `codemagic.yaml`).

> **Why the `.ipa` is not committed to git:** Apple's build tools only run on macOS and build
> binaries don't belong in source control. The workflow in Option B (`macos-15-intel` runner,
> Xcode 16.4) built the unsigned IPA attached to the `ios-v5.0-unsigned` release (local copy
> `IOS app/SixYard-unsigned.ipa`); for a signed TestFlight / App Store IPA use Option A on a
> Mac with your Apple Developer team or Codemagic `ios-signed`.

### iOS-specific behaviour in the app
- **Layout:** safe areas (notch / Dynamic Island / home indicator) via `viewport-fit=cover`,
  a `100dvh` app shell, 16px inputs on iOS (stops Safari/WKWebView focus zoom) and
  landscape insets; the status bar switches between dark and light icons with the theme.
- **Send confirmation sheet:** after saving a booking on iPhone/iPad, a sheet with one-tap
  **WhatsApp** and **SMS** buttons opens the prefilled messages. iOS suspends the app while
  WhatsApp is open, so the automatic WhatsApp→SMS double jump used on Android cannot work
  there; Android keeps the automatic flow unchanged.
- **CSV export:** on iOS the report CSV is written to the app cache and opened in the native
  iOS share sheet (Save to Files, WhatsApp, Mail, AirDrop…). Android/web keep the normal
  download. The browser Print button is hidden on iOS (not supported by WKWebView).
- **Slot Status calendar:** the Dashboard calendar icon opens a built-in month picker
  modal built from normal buttons (`SlotDatePicker.jsx`). iOS WKWebView ignores a hidden
  `<input type="date">` opened by script (`showPicker()`/`.click()`), so the previous
  icon did nothing on iPhone; the modal works on iOS, Android and desktop, marks dates
  with bookings with a red dot and has a Today shortcut.
- **Everything else** (Supabase login, realtime sync, instant booking, slot status, recurring,
  customers, expenses, notifications, settings, OTP password change, cricket login animation)
  runs the same React code as Android.

## Login
Use the admin email & password configured in Supabase Authentication.
The admin account for password changes is `hitzone28@gmail.com` (see below).

## Password change — 2-step verification (OTP)
Changing the password in **Settings → Admin Account** requires an OTP:
1. Enter the new password twice and tap **Send OTP**.
2. Supabase Auth emails a 6-digit OTP to `hitzone28@gmail.com`
   (`supabase.auth.reauthenticate()`).
3. Enter the OTP and tap **Verify OTP & Update Password**. The password is updated with
   `supabase.auth.updateUser({ password, nonce })` — without a valid OTP the password is
   never changed.

Supabase setup (recommended for server-side enforcement):
- Sign in with the `hitzone28@gmail.com` admin account (the OTP is sent to the signed-in
  account's email, so the app only allows OTP requests from that account).
- Dashboard → Authentication → Providers → Email: enable **Secure password change**, so
  the server also rejects any password update that does not include a valid OTP nonce.
- Keep the **Reauthentication** email template containing `{{ .Token }}` (the default
  template is "`{{ .Token }}` is your verification code").
- Supabase's built-in email service is rate-limited; configure custom SMTP for reliable
  delivery.

## Features
- SixYard logo branding on the app icon, splash screen, login, sidebar and account avatar
  (the account profile picture in the top bar and sidebar is the SixYard logo)
- Short cricket "SIX!" animation after a successful login (ball, bat swing, six and
  follow-through), then the Dashboard — no Skip button; never replays on refresh or a restored session
- Login screen and login animation share the app's blue/white theme
- Dashboard with a small date-only header (no greeting), **⚡ Instant Fast Booking**,
  quick actions (Calendar View + New Booking) and **Slot Status** for Today / Tomorrow
  or any custom date picked from the calendar (the full slot status day view and
  Reports live in the sidebar menu only)
- **⚡ Instant Fast Booking** (top of the Dashboard): mobile number first (a known
  number auto-fills the name), customer name, a compact date box with the **Rate / hr**
  box right beside it (default ₹1,000/hr), **From / To** time selects (both start at
  7:00 PM peak hours), **Quick Add** blocks side by side for 1–5 hours, a live
  **Total** line and one **✓ Confirm Booking** button. The rate is **per hour** and
  the total is always **hourly rate × hours** — e.g. ₹1,000/hr × 4 hrs = **₹4,000**,
  ₹1,500/hr × 2 hrs = **₹3,000**. The saved booking stores that full total in
  `amount` and the hourly rate in `rate_per_hour`, so Bookings, Customers and Reports
  revenue all count the complete amount (never just one hour's rate).
  It saves a **normal pending booking in the same Supabase `bookings` table** as every other
  booking (no separate booking type, table or flag; it becomes **completed**
  automatically once its end time has passed), auto-assigns the first free active
  box for the chosen date/time, updates the customer and adds a "New Booking"
  notification. After saving it opens WhatsApp with the filled confirmation message
  and fires the matching SMS — the same auto-send flow as New Booking. The box is
  re-checked live before saving, already-passed times are blocked, and the form keeps
  the date and moves to the next free time (same duration) when the slot just booked
  is taken, so the next walk-in can be added quickly.
- **Slot Status** (Dashboard): only **booked (red)** blocks are listed, with **Today /
  Tomorrow** tabs and a small **calendar icon button** right beside Tomorrow (same row,
  on desktop and phones alike). Tapping the calendar icon opens a built-in month-calendar
  picker (`SlotDatePicker.jsx` — plain buttons, no native `showPicker()`, so it works in
  iPhone WKWebView as well as Android and desktop): dates with bookings show a red dot,
  arrows change the month, and a **Today** shortcut jumps back. Picking a date shows
  that date's bookings right on the Dashboard; the icon turns blue while a custom date
  is active (no "Full slot status" link — that view stays in the sidebar). Each booking
  is **one block** with that customer's own full timing (e.g. a 9–11 PM booking shows as
  a single `9:00 – 11:00 PM` block, never split into hourly 9–10 / 10–11 rows); free
  hours are not shown, cancelled bookings are skipped, blocks are sorted by start time,
  and overnight bookings also appear after midnight with an Overnight tag. The block's
  box name (`Box 1 · 2 hrs`) is only shown when **more than one box is enabled** — with
  just one active box the redundant box name is removed and only the duration (`2 hrs`)
  or `started 10:00 PM` is shown. Tap a block to open **Update Booking**, which has a
  **🗑 Delete Booking** button side by side with **✅ Update Booking** (Delete on the
  left, Update on the right — on desktop and phones alike) so a booking can be
  deleted straight from the Dashboard.
- All booking time selects (New Booking, Recurring, Instant Fast Booking) start at
  **7:00 PM** and continue through the rest of the day, so peak hours are at the top
  of the list.
- **Booked times are removed from the From / To dropdowns**: if a slot is already
  booked (e.g. 7–8 PM or 8:30–9:30 PM), every start/end time that would overlap it
  disappears from the selector (New Booking / Edit Booking check the chosen box,
  Recurring checks the box on all selected days, Instant Fast Booking keeps a time
  while at least one active box is free), and times are re-checked live as bookings
  change. Quick-add hour buttons that would cross a booked slot are disabled. If the
  selected slot gets taken, the form automatically moves to the next free time
  (keeping the same duration when possible).
- Dashboard quick actions: Calendar View + New Booking (Recurring Booking lives in the
  sidebar menu only)
- Calendar view (monthly) and Slot Status day view (Yesterday / Today / Tomorrow)
- Booking management (add / edit / delete / WhatsApp / SMS), minimum 1 hour;
  the Update Booking modal (also opened by tapping a Slot Status block) has a
  **🗑 Delete Booking** button side by side with **✅ Update Booking** (Delete left,
  Update right) on every screen size;
  status is based on the booking's time — **pending** until its end time has gone,
  then **completed** (a future booking is never shown as completed, even if an
  older row was saved wrongly; the app repairs it automatically), cancelled stays
  cancelled, and the edit form has no Status field
- Recurring bookings (weekly repeat, multiple days, from the sidebar / Recurring page)
  with live status: shows the time still left (e.g. **2 weeks pending**,
  **3 days pending**, **today pending**), counts down as sessions finish, and shows
  **completed** only after the last session's time is over
- Customer management
- Expenses tracker with timestamps/dates and cross-device sync
- Reports & analytics: Today, This Week, This Month, This Year, All Time with
  full money-flow ledger (credit from bookings + debit from expenses), CSV export
- Notifications for bookings, recurring, expenses, edits, deletes and logins
  (with device name)
- Android back button: first goes back to the Dashboard, then asks "Exit app?"
  with **No, stay** and **Yes, exit** side by side
- Realtime updates on every device (plus 15-second/focus fallback sync)
- Settings (ground details with fixed 24/7 ground hours, templates, quick-add hours,
  dark mode, 2-step OTP-verified admin password change)
- Conflict detection and overnight booking support

## Database setup
Run these once in Supabase → SQL Editor:
- `supabase-v5-migration.sql` — schema updates required by v5 (quick-add column
  and overnight booking overlap rule; safe to re-run if you already ran the older v4
  script). It also adds a `bookings.paid` column from the removed Paid/Unpaid switch;
  the app no longer reads or writes that column (new rows just take the DB default).
- `supabase-realtime-sync.sql` — optional, makes updates instant across devices
  (without it, the app still refreshes every 15 seconds and on focus)

Instant Fast Booking and Dashboard Slot Status need **no new table or booking type**: an
instant booking is a normal row in `public.bookings` with `status = 'pending'`
(automatically updated to `'completed'` once its end time passes), the chosen
`booking_date` and `start_time`/`end_time` (1 hour minimum).

## Project Structure
```
src/
  App.jsx                  # Root shell + modal orchestration
  main.jsx                 # Entry point
  context/
    AppContext.jsx          # Global state (bookings, customers, notifications)
  components/
    AuthPage.jsx            # Login screen
    LoginCricketAnim.jsx    # Post-login "SIX!" cricket intro (no logo, no Skip)
    ExitModal.jsx           # Android "Exit app?" confirmation
    Sidebar.jsx             # Navigation sidebar
    Navbar.jsx              # Top header bar
    Toast.jsx               # Toast notifications
    BookingModal.jsx        # Add/edit booking modal
    InstantBookingCard.jsx  # Dashboard ⚡ Instant Fast Booking card
    SlotStatusCard.jsx      # Dashboard Slot Status widget (Today / Tomorrow + calendar icon)
    SlotDatePicker.jsx      # Month-calendar modal for Slot Status (works on iOS WKWebView)
    RecurModal.jsx          # Recurring booking modal
    CustModal.jsx           # Customer add/edit modal
  pages/
    Dashboard.jsx           # Main dashboard
    CalendarPage.jsx        # Monthly calendar
    BookingsPage.jsx        # All bookings table
    RecurringPage.jsx       # Recurring groups
    CustomersPage.jsx       # Customer cards
    ReportsPage.jsx         # Analytics
    NotificationsPage.jsx   # Notification list
    SettingsPage.jsx        # App settings
  styles/
    global.css              # All styles (pixel-perfect match to original HTML)
    login-cricket.css       # Post-login cricket intro animation (shared blue/white theme)
  assets/
    sixyard-logo.png        # SixYard logo used inside the app
  utils/
    helpers.js              # Shared utility functions
    availability.js         # Free-slot filtering for the From / To time dropdowns
    slots.js                # Dashboard Slot Status booked-block builder + range labels
    bookingSync.js          # Shared booking insert/update (status fallback)
public/
  favicon.png               # Browser tab icon
android/                    # Capacitor Android project (APK-ready)
ios/                        # Capacitor iOS project (Xcode workspace: ios/App/App.xcworkspace)
scripts/build-ios.sh        # macOS: build signed or unsigned .ipa
codemagic.yaml              # Codemagic CI: ios-unsigned + ios-signed workflows
.github/workflows/ios-unsigned-ipa.yml  # GitHub Actions: unsigned IPA artifact
```

Inside `src/` the iOS helpers are `utils/platform.js` (WhatsApp/SMS/external links),
`utils/files.js` (native share-sheet CSV export) and `components/SendConfirmModal.jsx`
(iPhone WhatsApp/SMS confirmation sheet).
