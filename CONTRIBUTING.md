# Contributing to fiesta

Thanks for your interest! Bug reports, ideas and pull requests are all welcome.

## Before you start

- **Bugs and ideas:** open an [issue](https://github.com/OskarPont/fiesta-jukebox/issues/new/choose) first, so we can agree on the approach before you write code.
- **Security issues:** don't open a public issue. See [SECURITY.md](SECURITY.md).
- **Small fixes** (typos, docs, an obvious bug) can go straight to a pull request.

## Set up

You need [Node 26](https://nodejs.org/). You don't need Spotify: there is a simulated Spotify for development.

```bash
npm ci
npm run demo        # a demo party with fake guests: http://127.0.0.1:3100/fiesta/
```

## Project layout

- `src/` is the server: Node, Fastify, live updates over SSE, and state saved as JSON.
- `web/src/` is the web app: React, Vite, Tailwind and Radix.
  - `guest/` is the guest view, `admin/` the host panel and `tv/` the TV screen.
- `web/src/lib/i18n-dict.ts` holds every text in the UI, in English and Spanish. Add new texts in **both** languages.
- `test/unit/` holds unit tests (`node:test`). `test/rediseno.mjs` holds the end-to-end tests (Playwright and axe, with the simulated Spotify).

## Before opening a pull request

```bash
npm test
npm run typecheck
npm run build
npx playwright install chromium   # first time only
npm run e2e
```

- Keep changes focused: one fix or feature per pull request.
- Follow the style of the surrounding code.
- New UI must work with the keyboard and keep 44 px touch targets. The e2e suite runs axe on every view.
- If you change something visible, run `npm run screenshots` and include the updated images that matter.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
