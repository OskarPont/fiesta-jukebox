# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Guests:**
  - People at a party, phone in hand, at night, often in low light and noise.
  - Guests enter a party code or scan the QR, then pick a name. They need no app or account. Personal and legacy installations use a PIN.
  - Their jobs: find a song and add it to the queue, vote for other people's songs and like what's playing. If the host allows it, they can also pause or skip.
- **Host:**
  - The person throwing the party, who connects their Spotify Premium account.
  - They use the panel (laptop or phone) to:
    - start and end the party;
    - pick the device;
    - set the rules;
    - reorder the queue in first-come mode;
    - kick or ban guests.
  - They're at the party too: they can't spend the night watching the panel.
- **TV screen:**
  - A TV or projector in the room showing what's playing, what's next, the QR and entry code and, at the end, the summary of the night.
  - It's seen from a distance, with no interaction.

Both settings matter equally:
- house parties with friends (10–40 people);
- events and venues (bars, weddings) with more people.

## Product Purpose

Make the party's music everyone's, without the host losing control.

Success means:
- anyone adds their song in seconds;
- the queue feels fair;
- the host stays in charge without watching their phone all night.

## Positioning

A collaborative jukebox on top of the host's own Spotify:
- guests install nothing and need no account;
- the queue is fiesta's own: votes, per-guest limits, cooldowns and skip by vote;
- only one song at a time is handed to Spotify, so the host keeps the fine control that Spotify's shared queue doesn't give.

## Operating Context

- **Guests:** a phone browser (often an iPhone), low brightness, in a hurry and distracted. The session lasts all night.
- **Host:** the panel on a laptop or phone, checked now and then during the party. The rest of the time they're with people.
- **TV:**
  - several metres away, 1080p or more, always on;
  - hence the slight anti-burn-in motion of the QR code;
  - either a laptop on a cable or projector, or the TV's own browser, which is often years old.
- **Live updates over SSE:** what one guest does, everyone else sees at once.

## Capabilities and Constraints

- **Spotify:** requires Spotify Premium. With an iPhone as the speaker, Apple doesn't let anyone change the volume or let guests pause.
- **Features:**
  - joining with a party code or QR in account mode and a 4-digit PIN in personal and legacy modes;
  - Spotify search;
  - a queue ordered by votes or first-come;
  - per-guest limits and cooldowns;
  - likes for what's playing and votes for songs in the queue;
  - pause and skip (directly, by vote or host only);
  - kick and ban;
  - history and the summary of the night;
  - party playlists;
  - rule presets.
- **Three surfaces:** `/` (guests), `/admin/` (host) and `/pantalla/` (TV). Public mode adds a general front page at `/inicio/` and the code entry at `/unirse/`. With accounts, `/tv/` is the display for a TV's own browser.
- **Open source and self-hosted (MIT):** everyone runs it on their own server with their own Spotify.
- **Build:** Vite builds the React and Tailwind frontend. The Node + Fastify server serves `dist`.

## Brand Commitments

- **Language:**
  - English by default, and Spanish when the browser is in Spanish, with a switch.
  - Both are friendly and informal ("you"), with short, casual copy, never corporate.
- The name "fiesta." isn't fixed and may change.

## Evidence on Hand

- There are no testimonials, customers, usage numbers or press. Don't invent them.
- Covers and song names come from Spotify in real time. In simulated mode (`SPOTIFY_MOCK=1`), the catalogue is made up.

## Product Principles

1. Joining and adding a song must take seconds, with one hand.
2. The queue has to feel fair: nobody hogs it, and everyone can push what they like.
3. The host is in charge, with rules that run on their own.
4. What's playing is what matters: the interface doesn't compete with the music.

## Accessibility & Inclusion

- **Night use in low light:** enough contrast to read at a glance, and large touch targets.
- **The TV screen:** readable from several metres away.

## Public host accounts

With FIESTA_MODE=public and FIESTA_ACCOUNTS=1, hosts sign in at /cuenta/ with verified email and password, Google or Apple. Guests still join without accounts. Account data, linked provider subjects, sessions and single-use email links use Node SQLite. Workspace data uses JSON. The host's Spotify Client ID belongs to their workspace. Spotify tokens stay in the browser.

Enable this mode only behind HTTPS with authenticated SMTP (STARTTLS on port 587 or TLS on port 465). Configure SPF and DKIM for the sending domain. Each social provider appears when its client ID and secret are configured. See .env.example for redirect paths. Keep the instance on one process and persist the entire data volume. Exclude credentials, callback queries and account payloads from proxy logs.

This is a fresh start in data/accounts-v1. Existing host-key spaces stay on disk outside this mode. Disabling accounts switches back to them. Back up the entire volume before switching. The account dashboard stays at /panel/. Its private API, Spotify relay and TV use a session-bound workspace path under /w/. A host who previously connected Spotify on an account workspace may need to reconnect once.

Each event gets one six-character code. The QR and copy action link to /p/{code}/. The host can replace the code. The old URL stops admitting new guests. Existing guests keep their session on that URL, including on reload and restart. Treat invite URLs as private and omit them from proxy logs. Ending an event archives it, sends the farewell and closes its guest streams. Expired links return HTTP 410 with a link to the code entry at /unirse/. SQLite retains code reservations without owner details to prevent reuse, including after deletion. Personal mode remains available separately.

## Linking a TV

With accounts, a TV opens /tv/ and shows a six-digit code. The host types it in the panel, under "Show on a TV", while a party is on. TV browsers that open the front page go to /tv/ on their own.

A linked TV only watches. It gets the party name, what is playing, the queue, the guest code and the recap, and has no access to the panel, the account or Spotify. Codes work once, last 10 minutes and are never written to disk. A link lasts 30 days from the last use. The host removes it from the account page. Closing all sessions, changing the password or email, or deleting the account removes every linked TV.

The music still runs from the host's browser, so the panel has to stay open on a phone or laptop.

## Privacy and usage totals

/privacidad/ states what public mode stores, where, for how long and who sees it. It is written from the code. Its limits live in web/src/privacy/facts.ts, and test/unit/privacy.test.mjs compares them with the server and fails when a new field or cookie is stored. Update the page in the same change that stores something new.

The page can't know three things about an installation, so they are settings. PRIVACY_NO_VISIT_LOGS=1 says that the reverse proxy doesn't log normal visits, and keeps an IP address only for http:// visits and requests it blocks. In nginx, access_log off inside the /fiesta location does that. Redirects to https and blocked requests are answered before the location applies. PRIVACY_CONTACT is who to write to. PRIVACY_RETENTION_DAYS is the longest time that proxy logs and backups are kept. Set it only if they really are deleted by then. Without it, the page tells people to ask.

Public mode counts parties started, guests who join and songs added, as three numbers per day in stats.json. Days follow TZ. Nothing else about a person or party is written there. /estadisticas/ shows the totals to whoever has ADMIN_KEY. The page and its data return 401 without it. Changing ADMIN_KEY signs that page out.

## Expiry and limits

Public mode applies these when it starts and every ten minutes. The personal installation never expires anything.

- A party with no activity for 12 hours closes and goes to the host's history, ending at its last activity. Activity is a guest or the host doing something, or a party song playing. An open panel doesn't count, and neither does the host's own music.
- 90 days after a party ends, who requested each song is forgotten. Songs and totals stay.
- An account nobody signs in to for 180 days is deleted with everything in it. There is no email warning.

Limits answer 429 with a message in the visitor's language: MAX_PARTIES running at once, MAX_HOSTS host spaces (about 1 MB of memory each), 200 songs in a queue, 10 new party codes per host in 10 minutes, and 40 guests per minute from one IP address. IP addresses stay in memory only.
