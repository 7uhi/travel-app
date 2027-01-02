# Roam

A collaborative trip-planning app: shared trips with day-by-day itineraries,
availability polls to pick trip dates together, invite links, and
Splitwise-style group expense splitting.

Built with Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4,
Prisma 7 + PostgreSQL, and Auth.js (NextAuth v5) with Google or an
emailed code for sign-in.

## Getting started

### Prerequisites

- Node.js 22.12+ (Node 22 LTS recommended)
- PostgreSQL running locally (e.g. `brew install postgresql@17 && brew services start postgresql@17`)
- Google OAuth credentials (for sign-in)

### Setup

1. **Install dependencies** (also runs `prisma generate`):

   ```sh
   npm install
   ```

2. **Configure environment** — copy the template and fill it in:

   ```sh
   cp .env.example .env
   ```

   | Variable | How to get it |
   | --- | --- |
   | `DATABASE_URL` | Postgres connection string, e.g. `postgresql://$(whoami)@localhost:5432/travel_app` after `createdb travel_app` |
   | `AUTH_SECRET` | `npx auth secret` or `openssl rand -base64 32` |
   | `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials): create an OAuth client ID (type: Web application) with authorized redirect URI `http://localhost:3000/api/auth/callback/google` |

3. **Create the schema**:

   ```sh
   npx prisma migrate deploy
   ```

4. **Run it** (`npm test` runs the unit tests):

   ```sh
   npm run dev
   ```

   `npm run dev` only connects to a database on your own machine, so a
   production connection string left in `.env` can't change real data. If you
   do need a remote development database, set `ALLOW_REMOTE_DATABASE=1`.
   Prisma commands such as `prisma migrate` don't have this check.

   Open <http://localhost:3000>. To browse the UI without a database or
   Google credentials, visit <http://localhost:3000/preview> for a static
   demo dashboard.

### Deploying to Vercel

1. **Database.** Create a hosted Postgres database (Neon, Supabase, or a
   Postgres integration from the Vercel Marketplace) and copy two connection
   strings: the pooled one for the app, since serverless functions open many
   short-lived connections, and the direct one for migrations.

2. **Project.** Import the repository in Vercel; it detects Next.js. Add
   these environment variables to the Production environment:

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | The pooled connection string |
   | `DIRECT_DATABASE_URL` | The direct (non-pooled) connection string |
   | `AUTH_SECRET` | A new secret from `npx auth secret`; don't reuse your local one |
   | `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | The Google OAuth client (next step) |
   | `CONTACT_EMAIL` | The public address `/privacy` and `/terms` give for questions and data requests |
   | `GEOAPIFY_API_KEY` | Optional: suggests places in location and destination fields, and turns on the trip map; without it the fields are plain text boxes and there is no map |
   | `EMAIL_REMINDERS`, `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL`, `CRON_SECRET` | Optional: trip emails; see [Trip emails](#trip-emails). `RESEND_API_KEY` and `EMAIL_FROM` alone turn on [sign-in by email](#sign-in-by-email) |
   | `NEXT_PUBLIC_SENTRY_DSN` | Optional: the Sentry project's DSN; error reporting is off without it |
   | `SENTRY_AUTH_TOKEN` / `SENTRY_ORG` / `SENTRY_PROJECT` | Optional: lets the build upload source maps so Sentry shows real file names and lines |

   On Supabase, use the transaction pooler (port 6543) for `DATABASE_URL` and
   the session pooler (`…pooler.supabase.com:5432`) for `DIRECT_DATABASE_URL`:
   the `db.<ref>.supabase.co` direct host is IPv6-only on the free tier, and
   Vercel can't reach it.

   Functions run in the region `vercel.json` pins (`cle1`, next to the
   database in us-east-2); change it if the database moves, since each trip
   page makes several queries per load.

3. **Google sign-in.** Add `https://<your-domain>/api/auth/callback/google`
   to the OAuth client's authorized redirect URIs. While the OAuth consent
   screen's publishing status is *Testing*, only the test users listed there
   can sign in; switch it to *In production* to let anyone in. Google asks
   for the app's home page, privacy policy (`/privacy`), and terms of
   service (`/terms`) on the consent screen's branding page.

4. **Deploy.** `vercel.json` runs `vercel-build.sh` as the build command.
   On production deployments it applies pending migrations with
   `prisma migrate deploy` over `DIRECT_DATABASE_URL` before `next build`,
   and fails the build if that variable or `CONTACT_EMAIL` is missing. Preview deployments only
   build.

Google accepts only redirect URIs that are listed exactly, so sign-in doesn't
work on Vercel's per-deployment preview URLs, and previews build without any of
these variables. Keep the database variables on Production only, so a preview
can never write to the production database.

## How it works

There is no REST API layer — all reads and mutations go through React Server
Actions in `actions/`. The only route handlers are Auth.js, the trip's
calendar download (`app/trips/[id]/calendar/route.ts`), place suggestions
(`app/api/places/route.ts`), and [trip emails](#trip-emails)' daily run and
one-click unsubscribe.

```
auth.ts / auth.config.ts / proxy.ts        Auth wiring (see below)
prisma/schema.prisma                       Data model + migrations
prisma.config.ts                           CLI datasource + migration configuration
generated/prisma/                          Generated client (gitignored)
actions/                                   Server actions — the "backend"
  trip-map.ts    spots for the trip map, looked up as needed
  trip.ts        trips, days, activities, trip header, edit/reschedule/delete/hide
  members.ts     member list, leaving, removal, roles, ownership transfer
  availability.ts  date poll: free days, confirming the trip's dates
  activity-ideas.ts  ideas, votes, moving an idea onto the itinerary
  comments.ts    comments on activities and ideas
  poll-guest.ts  voting through a poll's link, without an account
  polls.ts       polls: questions with options, a deadline, and votes
  bookings.ts    flights, stays, and other reservations
  packing.ts, packing-templates.ts  shared and personal lists, templates
  expense.ts     expenses, splits, settlements, balances
  invite.ts      invite links (create, list, revoke, accept)
  preferences.ts travel profiles + per-trip preference answers
  ai-suggestions.ts, ai-settings.ts  mock AI suggestions + per-trip consent
  account.ts     account deletion
lib/
  split.ts     pure expense-splitting math (integer cents)
  preferences.ts       pure group-consensus math + LLM prompt context
  preference-questions.ts  the question banks, as code data
  prisma.ts    PrismaClient singleton
  session.ts   currentUserId() helper
  action-result.ts  ActionResult<T> union returned by every action
types/index.ts                             JSON-safe types crossing to the client
app/
  /                landing + sign-in
  /vote/[token]    one shared poll, for people without an account
  /signin          branded sign-in; returns to the page or invite you came from
  /onboarding      the account-level travel profile deck (first sign-in)
  /trips           your trips → /trips/[id] itinerary, with /ideas, /bookings,
                   /expenses, /packing, and /preferences (+ /onboarding, the trip deck)
  /profile         the travel profile read back; each answer links to its question
  /account         sign out, light or dark, trip emails, account deletion
  /privacy, /terms legal pages
  /invite/[token]  accept an invite, then redirect to the trip
  /preview         demo dashboard (no DB required)
  /offline         saved trips, shown by public/sw.js when a page can't load
components/                                UI (server + client components)
```

### Domain model

- **Trip → TripDay → Activity.** One `TripDay` per calendar day is
  pre-generated when a trip is created with fixed dates. Activities hold
  title, time, location, and optional cost. A location links to a Google Maps
  search (`lib/maps.ts`), and *Add to calendar* downloads the trip as an `.ics`
  file (`lib/calendar.ts`): a one-time copy, with times left without a timezone
  because Roam doesn't know the destination's.
- **Activity types.** An activity's type is one of the interests people love or
  skip in their preferences, or `OTHER`. It is saved once someone picks one, or
  picks a place that has one; until then `lib/activity-types.ts` guesses from the
  title. When a member would skip that type, the form and the plan say who
  (`skipNotes` in `lib/preference-summary.ts`); nothing is blocked. Food gets no
  note, since everyone has to eat.
- **Availability poll.** A trip can instead be created with a candidate
  window + desired length; members mark free days (`AvailabilityDay`, one row
  per member-day) on a heatmap calendar by tapping the first and last day of
  each range, and the owner confirms dates from
  ranked suggestions (`lib/availability.ts`) — which generates the `TripDay`
  rows and unlocks the itinerary.
- **Polls.** A `TripPoll` is a question with 2 to 10 options on the Ideas tab.
  Owners and editors start and manage them; everyone votes, on one option or
  several (`multiple`), and can change their vote while the poll is open. Voting
  is open until `closesAt`, with no job behind it: closing a poll early sets it
  to now, and a later deadline reopens the poll. A deadline is picked as a day
  and means the end of that day where its author is. With `closesWhenAllVoted`
  the last missing vote sets `closesAt` instead, as does the removal of the last
  member who hadn't voted (`closePollsAllVoted` in `lib/membership.ts`).
- **Comments.** Everyone on a trip, viewers included, can comment on activities
  and ideas (`actions/comments.ts`); people delete their own and the owner
  deletes any. A `Conversation` holds the comments, so an idea added to the plan
  shares its comments with the new activity. `ConversationRead` is how far each
  person has read; opening the comments moves it.
- **Voting without an account.** Owners and editors can turn on a link for a
  single poll (`TripPoll.shareToken`, `/vote/<token>`, `actions/poll-guest.ts`).
  A guest gives a name and sees the options and counts, never who voted or the
  rest of the trip. A key in a cookie lets them change or remove their vote, and
  editors can remove guests. Guests count toward the result but not toward
  "everyone has voted". A trip member who opens the link goes to the trip.
- **The map.** `/trips/[id]/map` shows activities and bookings that have a
  location, on OpenFreeMap tiles drawn by MapLibre. The map page looks up
  locations it hasn't seen, a few at a time (`actions/trip-map.ts`), and stores
  the spot with the text it searched for (`mapQuery`). When the location or
  the trip's destination changes, the text no longer matches and the spot is
  looked up again. A `mapQuery` without a spot means nothing was found. Flights
  and trains are left out.
- **Bookings.** A `Booking` is a reservation with an optional confirmation code.
  Owners and editors manage shared ones; any member can keep private ones
  (`ownerId` set), which nobody else sees and which go when they leave. Dates
  and times are stored as printed on the booking, with no time zone. Each end,
  such as check-in and check-out, shows on its itinerary day and in the calendar
  file (`bookingMoments` in `lib/bookings.ts`). Rescheduling the trip leaves
  them alone: the airline doesn't move with the plan.
- **Without internet.** Each trip page saves the trip's plan and bookings in the
  browser's Cache Storage (`lib/saved-trips.ts`, from `/api/trips/[id]/saved`).
  When a page can't load, or takes over 10 seconds, `public/sw.js` shows
  `/offline` at the same address, which reads that copy. It's read-only. The
  worker saves the offline page once per release and nothing else. It also shows
  notifications. Production builds set it up by themselves; elsewhere, turning
  notifications on does. Signing out deletes the copies, and so does another
  account using the browser; the trip list drops trips that are gone.
- **Live updates.** An open trip page asks `/api/trips/[id]/version` every 10
  seconds (less often once it's left alone, and at once when someone comes back)
  and refreshes itself when the answer changes (`LiveUpdates`). The version is a
  hash of the `xmin` of the trip's rows (`lib/trip-version.ts`), so actions don't
  have to report changes, but a new table has to be added there. An open dialog
  holds the refresh up; open comments reload on their own.
- **While it opens.** Each signed-in page has a `loading.tsx` that shows its
  outline at once, and `TripLoading` keeps the trip's name in place between
  sections. An installed iPhone app opens on a startup image
  (`lib/startup-images.ts`), which needs one picture per screen size: add a line
  there when Apple ships a new one.
- **Light and dark.** Roam follows the device unless someone picks one on the
  Account page, which stays on that device. A script in `<head>`
  (`lib/theme.ts`) sets `data-theme` on `<html>` before the page is drawn, and
  the colors go by that, not by `prefers-color-scheme`.
- **Budget.** Planned is what the activities and shared bookings cost; spent is
  the expenses. They overlap, so `BudgetPanel` shows both and never adds them up.
  *Add to Expenses* on a booking links the two (`Expense.bookingId`, one per
  booking), and planned then counts the larger amount, once (`itineraryTotals` in
  `lib/trip-header.ts`). Deleting either one leaves the other. A private booking's
  cost isn't counted. Planned costs are estimates, so they can have cents in any
  currency.
- **Membership & roles.** `TripMember` links users to trips with a role:
  `OWNER`, `EDITOR`, or `VIEWER`. Viewers can't edit the itinerary,
  shared bookings, expenses, or shared packing list; they can still vote on
  ideas and polls, answer the group questions, mark their own availability, keep
  private bookings and a personal packing list, and record repayments they made or received. Owners and editors can edit
  the trip's title and destination; only the owner reschedules it, deletes it
  (by typing its title), or manages members — changing roles between
  `EDITOR` and `VIEWER`, removing people, and handing over ownership (the
  old owner stays on as an editor, so there's always exactly one `OWNER`).
  Anyone except the owner can leave. Leaving or being removed is refused while
  that member's balance isn't zero, so nobody walks away from a debt the
  ledger still shows; their past expenses and repayments stay on the trip.
- **Rescheduling keeps day N as day N.** Moving the dates shifts every
  `TripDay` (and its activities) by the same offset. Shortening drops days
  off the end, and is refused while any of those days still has activities.
- **Hiding is per member.** `TripMember.archivedAt` moves a trip into a
  collapsed "Archived" section of *your* trip list without touching anyone
  else's.
- **Invites.** `Invite` tokens are multi-use, expire after 7 days, and grant
  `EDITOR` or `VIEWER` — never `OWNER`. Only the owner creates them and
  sees the trip's active links; a link can be revoked by the owner or whoever
  created it (a former owner keeps that for links they sent). Revoking
  sets `Invite.revokedAt` rather than deleting the row, so opening a
  revoked link says it was revoked instead of looking like a mistyped URL.
  Opening an invite link only shows a preview; joining is an explicit POST
  from its Join button.
- **Expenses.** `Expense` → `ExpenseSplit` (one share per participant) plus
  `Settlement` for recorded repayments. All money is stored as **integer
  cents** (hundredths of the major unit, whatever the currency), and an
  expense's shares always sum to its amount. Any member, viewers included,
  can open an expense to see who paid and each person's share. A repayment
  can't exceed what the balances support, records who entered it, and can be
  removed by the people involved, its recorder, or the owner.
- **One currency per trip.** It's picked when the trip is created, and every
  total, share, and balance is in it. An expense can be paid in another one:
  `amountCents` then holds what it came to in the trip's currency, and
  `paidCents`/`paidCurrency` what was paid. That day's rate from
  [Frankfurter](https://frankfurter.dev) (`lib/exchange-rates.ts`, no key)
  only suggests the converted total, which people can overwrite with what their
  card charged. Since the total is saved, balances never move with the rate. Each currency has a *unit* in those hundredths
  (`lib/currencies.ts`, derived from `Intl`): 1 for cent currencies, 100 for
  zero-decimal ones like JPY, KRW, and VND. Expense amounts, shares,
  repayments, and the budget must be whole units, and splits hand out whole
  units — ¥1000 three ways is ¥334 + ¥333 + ¥333, never ¥333.33s. Balances
  are rounded to whole units (sum-preserving) before settling up, which only
  matters for fractional shares stored before this rule. Changing the
  currency *relabels* amounts instead of converting them: that's silent only
  while the trip holds no amounts; otherwise the owner confirms an example and
  `updateTripCurrency` requires `relabel: true`. Switching to a zero-decimal
  currency is refused while any amount has cents, and any switch while an
  expense was converted from another currency.
- **Preferences, in two layers, asked at two moments.** `TravelProfile` is one
  row per *user* — durable taste (pace, budget tier, rhythm, lodging) that
  outlives any single trip. It's collected by the account-level deck at
  `/onboarding` just after first sign-in (skippable; the trip banner nudges
  anyone who skips). `TripPreference` is one row per *(user, trip)*, collected
  when they create or join a trip. Interest weights hang off each layer as
  child rows scored −2…+2 (`TravelInterest`, `TripInterest`), so they're
  SQL-aggregatable and a future swipe UI can write the same shape.
- **Trip answers are overrides, never deltas.** A trip question that also
  exists on the profile opens pre-filled with the member's usual answer —
  continuing accepts it, changing it applies to that trip only. Nothing in the
  trip deck ever writes back to the durable profile, which is what keeps
  "museums in Rome" from permanently rewriting someone's general taste and what
  makes an answer readable back out again. Always read the pair through
  `resolveEffectiveProfile`; either layer alone is the wrong answer whenever a
  member has said this trip is different.
- Which trip bank a member gets depends on whether `Trip.destination` is set
  yet — nullable for exactly that reason, mirroring the nullable `startDate`
  used by the date poll. The banks live in code (`lib/preference-questions.ts`).
- **Hard constraints are unioned, not averaged.** Dietary and accessibility
  notes are free text and every one of them is carried into the group view and
  the prompt context. Budget and travel-time take the *strictest* answer, and
  region/climate *intersect* — they're constraints, not tastes. Only interest
  weights are averaged, and even then ranked by `(mean + min) / 2` so one hard
  "no" outweighs several mild "yes"es. Note these notes sit on the user-level
  profile, so they're visible to every trip that member belongs to; the deck
  says so at the point of entry.

### Conventions

- **Server actions follow one template**: resolve the session → validate
  input → run an authorization gate query → mutate → `revalidatePath()` →
  return a serialized `ActionResult<T>` (never throw to the client).
- **Authorization never leaks existence**: non-members get the same
  "not found" error as genuinely missing records, so ids can't be probed.
- **Serialization boundary**: Prisma `Date`/`Decimal` values never cross to
  the client; actions map rows to the JSON-safe shapes in `types/index.ts`.
- **Money math is pure**: `lib/split.ts` has no I/O. Splits always sum
  exactly to the total (largest-remainder rounding), and
  `simplifyDebts` produces at most n−1 suggested payments.
- **Group consensus is pure too**: `lib/preferences.ts` has no I/O and is
  deterministic regardless of member order. It's the single seam any future AI
  feature should call — `profileToPromptContext` renders the group as one
  stable text block (no `Intl`, no `Date.now()`) so every feature describes the
  group identically instead of re-deriving it. Disagreeing region/climate
  answers are reported by `findTripConflicts` and stated explicitly in both
  the UI and the prompt context — an empty intersection never silently means
  "nobody answered".

### Auth architecture

The Auth.js config is split across three files so the route gate never needs
the database:

- `auth.config.ts` — adapter-free config: Google provider + JWT sessions (no
  Prisma).
- `proxy.ts` — adapter-less NextAuth instance that gates `/trips/*` and
  `/account` by verifying the session cookie without a database round-trip. (Next.js 16
  renamed the `middleware` file convention to `proxy`.)
- `auth.ts` — spreads the same config and adds the `PrismaAdapter` for the
  Node runtime (sign-in persists users to Postgres), plus a `jwt` callback
  that ends the session of a user who no longer exists or deleted their
  account (`lib/account.ts` → `activeUser`, memoized per request), and the
  emailed-code provider, which needs the database.

### Sign-in by email

`/signin` also emails a 6-digit code when `RESEND_API_KEY` and `EMAIL_FROM` are
set (`lib/sign-in-code.ts`, `actions/sign-in.ts`).

- A code works for 10 minutes, once, for five tries, and only in the browser
  that asked for it. Only a keyed hash of it is stored.
- Sending is limited per address, per network, and to 50 a day for all of Roam,
  since Resend's free plan allows 100 a day and trip emails need the rest. Raise
  both constants together on a paid plan.
- Accounts are matched by address, so Google and email lead to the same one.
- A code brings no name, so `/account/name` asks for it before anything else.
- Browser tests send to a stand-in for Resend (`e2e/mailbox.mjs`).

### Account deletion

`/account` → *Delete account* (`actions/account.ts`). The same rules as
leaving a trip, applied to every trip at once:

- Refused while the person owns a trip other people are on, or has an
  unsettled balance on any trip; the page lists what to resolve.
- Trips only they are on are deleted; every other trip they leave through
  `leaveTrip`'s cleanup (`lib/membership.ts` → `removeFromTrip`).
- The `User` row is kept, anonymized as "Former member" with `deletedAt`
  set: expenses, splits, and repayments reference it, and deleting it would
  cascade them away and rewrite everyone else's balances. Name, email (freed,
  so the person can sign up again), photo, Google link, sessions, and travel
  profile are erased.
- Writes that create rows for a user (`acceptInvite`, `createTrip`,
  `saveMyProfile`) take a share lock on the user row and refuse once the
  account is deleted, so a request racing the deletion can't attach new data
  to it.

### Trip emails

Once a day `vercel.json`'s cron calls `/api/cron/reminders`, which sends each
person at most one email (50 people a day at most) holding everything they should hear: a trip that
starts within three days, dates, a destination, or a poll the group just
settled, comments they haven't read, a poll about to close without their vote (once), and answers their
group is waiting for (at most three times, a week apart).

- **Off by default.** Sending needs `RESEND_API_KEY`, `EMAIL_FROM` (on a domain
  verified in Resend), `APP_URL`, `CRON_SECRET`, and `EMAIL_REMINDERS`. Set the
  last to one address to try the emails on that person only, then to
  `everyone`.
- **Who hears what** is decided in `lib/reminders/plan.ts`, which is pure.
  `lib/reminders/send.ts` claims a person for the day (`User.lastTripEmailOn`)
  and records what they're told (`TripEmailItem`) before sending, so a repeated
  run can't email anyone twice. A refused email releases the claim.
- **Turning them off** works from the account page, the link in every email
  (`/unsubscribe`, no sign-in needed), and the mail app's own button
  (`/api/unsubscribe`). Links are signed with `AUTH_SECRET`, so rotating it
  invalidates old ones.
- **The logo** on top of every email is `public/icons/icon-192.png`, loaded from
  `APP_URL`. Keep that file's address working: emails already sent point to it.

### Notifications

People can turn on notifications per device, on the account page or next to a
trip's polls. They go through the browsers' own push services (Web Push), so
there is no account or key to set up: `lib/push/send.ts` makes its key pair from
`AUTH_SECRET`. Rotating that secret means turning notifications on again. They
need `APP_URL`, and are off without it.

- **News right away.** An action that settles or adds something calls
  `notifyGroup` (`lib/reminders/push.ts`), which tells the trip's other members
  once the response is out: a new poll, a poll that closed, comments, dates, or a
  destination. The daily cron run sends the reminders, and results of polls that
  reached their deadline.
- **Who hears what** is decided in `lib/reminders/plan.ts`, as for the emails.
  Each thing is recorded (`TripEmailItem`, with its channel) before it's sent, so
  nobody hears it twice on one channel. Emails and notifications don't affect
  each other.
- **Devices** are in `PushDevice`. One goes when its owner turns it off, when
  they delete their account, or when its push service says it's gone, which
  happens after signing out there. Only the known push services are accepted as
  addresses, so the server can't be made to call anything else.
- **On an iPhone or iPad** notifications only work once Roam is on the Home
  Screen (iOS 16.4 or later); the account page says so.
- Browser tests send to a stand-in (`PUSH_STAND_IN_URL`, `e2e/mailbox.mjs`).

### Error reporting

Errors go to Sentry when `NEXT_PUBLIC_SENTRY_DSN` is set; without it the SDK
is disabled (locally, in tests, and in previews unless you add it there).
Only errors are sent: no tracing, Session Replay, logs, or session pings.

- **Server:** `instrumentation.ts` reports every uncaught render, route, and
  action error. Server actions that catch an error and return a friendly
  message call `reportError` (`lib/report-error.ts`) instead.
- **Browser:** `instrumentation-client.ts` catches uncaught errors; the error
  boundaries report errors without a digest (ones with a digest came from the
  server and were already reported).
- **Privacy** (`lib/sentry.ts`): user info, cookies, headers, request bodies,
  query strings, database query data, and stack-frame variables are never
  collected, console breadcrumbs are dropped, and `scrubEvent` removes invite
  tokens from every URL, message, and context before sending. The privacy
  policy relies on this, so keep it in sync if you widen collection.
- The browser posts to the DSN's host, which `next.config.ts` adds to the
  CSP's `connect-src`.

## Testing

There are three layers, and CI (`.github/workflows/ci.yml`) runs all of them
on every pull request and push to `main`:

| Layer | Command | Covers |
| --- | --- | --- |
| Unit | `npm test` | Pure logic in `lib/*.test.ts` (split math, consensus, …). No I/O. |
| Integration | `npm run test:integration` | Server actions in `actions/` against a real Postgres, with the session and `next/cache`, `next/headers`, and `next/navigation` mocked (`tests/integration/`). Includes concurrent-request tests for the row-locking fixes. |
| End-to-end | `npm run test:e2e` | The production build in Chromium, desktop and a 375×667 mobile viewport, signed in as seeded users (`e2e/`). |

The integration race tests for leaving a trip, rescheduling, and switching
currency don't leave the interleaving to chance: `holdOpen` in
`tests/integration/helpers.ts` keeps a competing transaction open, and
`untilBlocked` waits until an action is parked on its lock, so the risky
ordering happens on every run. Each of them fails when the lock it guards is
removed.

`npm run typecheck` runs the TypeScript compiler. CI also runs
`npm audit --omit=dev --audit-level=critical`, so a critical advisory in a
production dependency fails the build.

Prisma 7 uses `prisma.config.ts` for the CLI database URL and loads `.env`
explicitly with `dotenv`. The schema generates the client into
`generated/prisma/`; `npm ci` regenerates it. The application and test clients
use `@prisma/adapter-pg` with `DATABASE_URL`. Production migrations still use
`DIRECT_DATABASE_URL` through `vercel-build.sh`. Generation and preview builds
work without a database URL; migrations and runtime queries need one.

The integration and e2e suites **wipe every table**, so they need a
disposable database. They read `DATABASE_URL` (default
`postgresql://postgres@localhost:5432/travel_test`), apply migrations
themselves, and refuse to run unless the database name contains `test`.
The quickest throwaway Postgres is a container:

```sh
docker run -d --name travel-test-db -e POSTGRES_HOST_AUTH_METHOD=trust \
  -e POSTGRES_DB=travel_test -p 127.0.0.1:5432:5432 postgres:17
npm run test:integration
npx playwright install chromium   # once per machine
npm run test:e2e
docker rm -f travel-test-db
```

If a local Postgres already holds port 5432, map the container to another
port (`-p 127.0.0.1:5433:5432`) and export
`DATABASE_URL=postgresql://postgres@localhost:5433/travel_test`.

Notes on the e2e suite:

- Locally it runs `npm run build && npm start` on port 3100 (`E2E_PORT`
  overrides), or reuses a server already listening there. With `CI` set it
  only runs `npm start`, because CI builds in an earlier step.
- Global setup seeds an owner, editor, viewer, and non-member plus one trip
  (`e2e/seed.ts`), and mints Auth.js session cookies for them, so no Google
  credentials are needed. `test.use({ signedInAs: "viewer" })` from
  `e2e/fixtures.ts` signs a test in.
- Tests that change data (joining via an invite, sharing or revoking a link,
  changing a member's role, recording a repayment) create their own users or
  trip through the `db` fixture and sign in with `signIn(user)`, so they
  don't disturb the shared seed, the other viewport, or a retry.
  `seedSharedDinner(db)` in `e2e/seed.ts` creates such a trip, where the
  editor and the viewer each owe the owner $10.
- Failures leave traces and screenshots in `playwright-report/`
  (`npx playwright show-report`).

## AI suggestions (preview, off by default)

The Ideas tab can show activity suggestions for review. It is disabled unless
`AI_SUGGESTIONS_ENABLED=1` and then runs on a built-in mock, with no API keys
and no network calls:

```sh
AI_SUGGESTIONS_ENABLED=1 npm run dev
```

The trip's owner then turns suggestions on under Preferences. Any trip member
may generate them; applying one calls the existing `addIdea` action, so only
owners and editors can add, and every field is validated as usual.

A connection to Claude on Amazon Bedrock exists but is refused in production
builds until the privacy policy covers it. How it works, the spending limits,
the privacy rules, and what's left: `docs/ai-readiness.md`.
