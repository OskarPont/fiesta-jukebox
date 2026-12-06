<div align="center">

# fiesta<span>.</span>

**A self-hosted party jukebox for Spotify.**<br>
Your guests scan a QR code and add songs to *your* Spotify from their phones: no app, no account, no passing your phone around.

[![CI](https://github.com/OskarPont/fiesta-jukebox/actions/workflows/ci.yml/badge.svg)](https://github.com/OskarPont/fiesta-jukebox/actions/workflows/ci.yml)
![Node 26](https://img.shields.io/badge/node-26-3c873a)
![Self-hosted](https://img.shields.io/badge/self--hosted-Docker-2496ed)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**English** · [Español](README.es.md)

<br>

<img src="docs/screenshots/en/hero.png" alt="fiesta on a TV showing the song playing, the queue and a QR code to join, next to a guest's phone with the queue and votes" width="100%">

</div>

---

## Why does this exist if Spotify already has Jam?

[Spotify Jam](https://support.spotify.com/us/article/jam/) is great when everyone at the party uses Spotify and trusts each other with the remote. A real party is messier: some guests use another app, some won't log in to anything, and one person always tries to skip every song they don't like.

fiesta is built for that party:

| | Spotify Jam | fiesta |
|---|---|---|
| **To join, guests need** | the Spotify app and a Spotify account (a free account works in person) | a phone browser: scan the QR, type the 4-digit PIN and a name |
| **What gets played next** | the order songs were added in, which the host can rearrange | **guests vote**, so the songs people want go first. The host can also switch to first-come, first-served |
| **Skipping** | anyone can skip, or only the host | anyone, **by vote** (a share or a fixed number of guests), or only the host |
| **Keeping it fair** | — | a **limit per guest**, cooldowns between requests, no repeats for N minutes, a maximum song length, explicit songs on or off |
| **The room sees** | what's playing on the speaker | a **TV screen** with what's playing, what's coming up and the QR to join |
| **The host can** | remove people, allow or block playback control | everything Jam does, plus pin a song as next, reorder, remove, ban, change the PIN, close the queue and save rule presets |
| **After the party** | — | a **summary of the night** (song of the night, DJ of the night, top songs) and a Spotify **playlist** of what worked |
| **Runs on** | Spotify's servers | **your own server**, with your data in one folder |

What's the same: you still need **Spotify Premium** on the host account, because Spotify only lets Premium accounts control playback.

<sub>Jam facts are from Spotify's [support page](https://support.spotify.com/us/article/jam/) and [launch announcement](https://newsroom.spotify.com/2023-09-26/spotify-jam-personalized-collaborative-listening-session-free-premium-users/), checked in December 2026. If something changed, a PR is welcome.</sub>

## How it works

1. **You** open the host panel, connect your Spotify Premium account and start a party.
2. **The TV** shows what's playing, the queue and a QR code with a 4-digit PIN.
3. **Your guests** scan it, type a name, and can now search songs, vote for what plays next and like what's on.

Everything updates live on every phone, on the TV and in your panel.

## Screenshots

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/en/guest-party.png" alt="Guest view on a phone: now playing, likes and the queue with votes"><br><sub><b>The party</b><br>Now playing, the queue and your votes</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/en/guest-your-song.png" alt="The guest's song is playing, with live likes"><br><sub><b>Your song is playing!</b><br>Your moment, with live likes</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/en/guest-search.png" alt="Searching for a song on the phone"><br><sub><b>Search and add</b><br>One hand, keyboard open</sub></td>
  </tr>
</table>

<p align="center"><img src="docs/screenshots/en/tv.jpg" alt="The TV screen: now playing, up next, the QR code and the PIN" width="100%"><br><sub><b>On the TV</b>: readable from across the room, and it takes its colours from the album cover.</sub></p>

<p align="center"><img src="docs/screenshots/en/host-live.png" alt="The host panel on a laptop: playback, the queue, the PIN and the guests" width="100%"><br><sub><b>Your panel</b>: playback, the queue, guests and the party rules.</sub></p>

<details>
<summary><b>More screenshots</b>: guest on a laptop, the host panel on a phone and the farewell card</summary>
<br>
<p align="center"><img src="docs/screenshots/en/guest-desktop.png" alt="Guest view on a laptop, in two columns" width="100%"></p>
<p align="center">
  <img src="docs/screenshots/en/host-mobile.png" alt="The host panel on a phone" width="300">
  &nbsp;
  <img src="docs/screenshots/en/farewell.png" alt="The farewell card with the summary of the night" width="300">
</p>
</details>

## Features

**For guests**
- Join with a QR code and a PIN. No app, no account.
- Search songs and add them to the queue, up to the limit you set.
- **Vote ↑** to move a song up, and **like ♥** what's playing.
- See where your song is in the queue, and get a **"Your song is playing!"** moment when it's on.
- Skip or pause, if you allow it: directly, by vote, or host only.
- A "How it works" sheet with your party's actual rules. When the party ends, a **farewell card** with the summary of the night.
- English and Spanish, picked from the browser language, with a switch.

**On the TV**
- Now playing, up next, the QR code and the PIN, readable from a few metres away.
- The screen takes its colours from the album cover.
- Optional: a **summary of the night** strip with the song of the night, the DJ of the night and the top 3.

**For you, the host**
- A live view with playback and the queue on top, and every rule one tap away.
- **Presets** for different kinds of party (a house party, a big party, a quiet dinner…): edit them, add your own, or restore the defaults.
- Pin a song as next (everyone sees the pin), reorder the queue by dragging or with the keyboard, remove songs or clear the queue.
- Guests: search, kick, ban and unban. Change the PIN, and sign everyone out if you need to.
- **Past parties** with their summary, and **"Create playlist"** on Spotify with what worked best.
- Keyboard shortcuts (press <kbd>?</kbd> in the panel).

## Try it locally (no Spotify needed)

With [Node 26](https://nodejs.org/):

```bash
git clone https://github.com/OskarPont/fiesta-jukebox.git
cd fiesta-jukebox
npm ci
npm run demo
```

This starts a demo party with a **simulated Spotify** and a few fake guests who add, vote and like songs on their own. The terminal prints the links for the guest view, the host panel (with its key) and the TV screen.

## Self-host it

You need a **Spotify Premium** account, a server with **Docker**, and a domain with **HTTPS** in front (Caddy, Nginx, Traefik…).

1. **Download and configure**

   ```bash
   git clone https://github.com/OskarPont/fiesta-jukebox.git
   cd fiesta-jukebox
   cp .env.example .env
   ```

   In `.env`:
   - Set `ADMIN_KEY` and `COOKIE_SECRET` to two different values from `openssl rand -base64 32`.
   - Set `PUBLIC_URL`, for example `https://your-domain.com/fiesta`.

   The server refuses to start if something is missing or a key is too short.

2. **Start it**

   ```bash
   docker compose up -d --build
   ```

   The container only listens on `127.0.0.1:3000`, so it isn't exposed to the internet.

3. **Put HTTPS in front.** With Caddy, which gets the certificate by itself:

   ```
   your-domain.com {
       reverse_proxy /fiesta* 127.0.0.1:3000
   }
   ```

   With Nginx:
   - turn off buffering so live updates work (`proxy_buffering off;`);
   - pass `X-Forwarded-For`;
   - if your proxy is not on the same machine or a private network, put its IP in `TRUST_PROXY`.

   If you use your own Docker network, for example Nginx Proxy Manager's, create a `docker-compose.override.yml` (it's in `.gitignore`):

   ```yaml
   services:
     fiesta:
       ports: !reset []
       networks: [proxy]
   networks:
     proxy: { external: true, name: nginx-proxy-manager_default }
   ```

4. **Connect Spotify**
   - In the [Spotify developer dashboard](https://developer.spotify.com/dashboard), create an app with your Premium account.
   - Add exactly `<PUBLIC_URL>/api/spotify/callback` as a *Redirect URI*.
   - In the host panel (`/fiesta/admin/`), paste the *Client ID* and *Client Secret* and press "Connect Spotify".

   Credentials and tokens are stored in the data volume with `600` permissions, never in the repository.

5. **Party**
   - Open Spotify on the speaker or computer for the party, and pick it as the device in the panel.
   - Start a party.
   - Open `/fiesta/pantalla/` on the TV so everyone can see the QR code.

| Part | Path |
|---|---|
| Guests | `/fiesta/` |
| Host panel | `/fiesta/admin/` |
| TV screen | `/fiesta/pantalla/` |

## Security

- **Host panel:** protected by `ADMIN_KEY`, with rate limiting and a signed `HttpOnly` cookie that lasts 30 days. To sign out every host session, change `COOKIE_SECRET`.
- **Guests:**
  - They join with a 4-digit PIN that changes every party.
  - There are per-IP attempt limits and a global lockout after repeated failures.
  - If something looks wrong, generate a new PIN from the panel.
- **Bans:** banning someone ends their session, but with the PIN they could join again under another name. Change the PIN after a ban.
- **Requests:**
  - Requests that change something are only accepted as JSON and from your own origin.
  - There is a strict CSP, and no HTML is built from user data.
- **Container:** runs as non-root, with a read-only filesystem (except `data/`) and no extra capabilities.
- **Backups:** everything (parties, history, settings and the Spotify connection) lives in the `fiesta-data` volume. To back it up, run `docker compose cp fiesta:/app/data ./fiesta-backup` and keep the copy somewhere private.

To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Under the hood

- **Server:** Node 26 and Fastify.
- **Live updates:** Server-Sent Events, so phones, the TV and the panel hear about every change at once.
- **Storage:** state is saved as JSON in `data/`. There is no database to run.
- **Web app:** React, Vite, Tailwind and Radix, accessible with the keyboard and screen readers. Every view is checked with axe in the end-to-end tests.
- **Docs:** the design system is in [DESIGN.md](DESIGN.md) and the product notes are in [PRODUCT.md](PRODUCT.md).

## Development

```bash
npm test                      # unit tests (no network)
npm run typecheck && npm run build
npx playwright install chromium
npm run e2e                   # browser tests with accessibility checks and a simulated Spotify
npm run screenshots           # regenerate the screenshots in docs/screenshots
```

Issues and pull requests are welcome.

## License

[MIT](LICENSE)
