# Project context

GitHub is the source of truth for issue and PR status. Check the latest comments before resuming.

## Public mode

- The React redesign landed in #65. The two-language release is v1.0.0. See DESIGN.md for UI conventions.
- Public mode supports isolated host spaces (#106), browser-based Spotify access via PKCE and an SSE relay (#107), and a setup wizard (#108). Tokens stay in the host browser. Keep the personal installation compatible.
- #109 fixed startup in public mode. #110 adapts navigation to Spotify connectivity, party history and active playback.

- First end-to-end run with a real Spotify account on 2026-12-22 (#119). Spotify no longer returns `product` in GET /me, so Premium is only known from a PREMIUM_REQUIRED response. A wrong redirect URI shows a blank page with `redirect_uri: Not matching configuration` and a wrong Client ID shows `client_id: Invalid`. Neither returns to fiesta.

- #121: a party's history holds only what belongs to the party. Songs nobody requested count when they got a like or a guest did something in the last 2 hours. An open guest tab does not count as activity. Nothing is recorded without an active party. The song playing when a party ends counts like any other, if it played for over 30 seconds (#86). A new party starts with whatever is playing stripped of its requester, likes and votes.

## Decisions and next steps

The latest decision in #104 supersedes its original anonymous host proposal. Hosts need a permanent account for presets and history. Guests enter without accounts. The host opens the display from a signed-in laptop, so TV pairing was dropped at first (#114).

On 2026-12-24 the owner reversed that and asked for a TV mode of its own (#114). fiesta did not work in the browser of an LG TV that identifies as Chrome 79, and the compiled pages need roughly Chrome 111. /tv/ is therefore a separate page in old JavaScript and CSS, linked with a code typed in the panel. A linked TV gets its own reduced event stream, never the host's session.

1. #111 adds opt-in accounts in a fresh directory, SMTP verification, Google and configurable Apple access. A live SMTP provider and provider credentials are needed before rollout.
2. #113 separates the account dashboard at /panel/ from event codes and QR links. The owner chose a single code without a separate PIN in account mode. Changing it keeps existing guests connected. Guest links expire at stop.
3. #112 makes /cuenta/ the single screen to sign up or sign in. An open session goes straight to /panel/. #122 replaces its guest-only entry with the Kahoot layout the owner asked for: /inicio/ is a general front page for guests and hosts, /unirse/ holds only the code, and the TV shows the /unirse address. The front page knows whether there is a session and links to the panel.
4. #102 adds the privacy page and the anonymous daily totals. While writing it we found that deploy backups hold account data and that the proxy logs keep IPs for about 5 weeks (errors, about 11). The page discloses both. Since 2026-12-24 the proxy logs only http:// visits and blocked requests for fiesta. Oskar accepted those two, because avoiding them would turn off the visit log of the whole site. #103 applies the expiry and limits described in PRODUCT.md. Archive idle events after 12 hours, remove guest names after 90 days and delete accounts after six months (180 days) without login.

The resting colour is no longer a fixed coral: the owner asked for a random hue that turns with the mouse while no music plays (#127).

The owner chose how each control looks and moves from two working drafts (#148). What is chosen travels from one option to the next, and the tick of a party type is drawn on arrival instead of sliding. After seeing it live, the owner changed the menu and the options to the version that does not stretch (#151). The switch looks the same as before. Ending a party keeps its confirmation dialog: holding the button down was offered and not chosen.

Other open work includes reassessing design quality (#15).
