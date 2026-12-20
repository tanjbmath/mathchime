# Cross Link co-op preview
In Cross Link, choose the **two-person icon** next to **Start** (labelled **Play with a friend**). Host creates a private invite code. Guest selects **Join a friend**, pastes the invite and privately returns its reply code. The host pastes the reply and connects. Keep both tabs open.
- Use the same Wi-Fi first. If you’re on different networks, both players can opt into public STUN (Google); it tries to find a direct connection without relaying moves. No TURN relay is configured, so some mobile, school, guest, or corporate networks won’t connect. Share codes only with your friend. The setup code contains connection details, not an account or game save.
- Take turns forming an equation from three touching tiles. Invalid and duplicate links don't consume the turn. Pass if you want your friend to try. Lit tiles are reusable. Light every tile together to win. There’s no timer, bonus round, ranked score, or account.
- Connection loss pauses the shared board; leaving or a terminal failure ends the room. Sessions are temporary and aren’t recovered after reload. Solo modes, existing saves and leaderboards are unchanged.
- Signaling is exchanged manually and game moves use a reliable ordered WebRTC data channel. See [MDN: data channels](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Using_data_channels) and [MDN: WebRTC connectivity](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Connectivity).

## Optional short room codes (staging)

A six-character code needs a small HTTPS pairing service. The service exchanges temporary WebRTC setup messages, not game moves. Codes expire after five minutes; an unused guest seat expires after 50 seconds. A host token is separate from the room code. The service leaves no database, player accounts or permanent records. There is no TURN relay in this change.

**Local preview** (Node 24):

```sh
npm ci
VITE_TIDE_SIGNAL_URL=same-origin npm run build
TIDE_SERVE_GAME=1 npm run coop:serve
```

Open `http://127.0.0.1:8787/?mode=cross&coop=1`. For real two-device tests, use one trusted HTTPS staging host: HTTP is permitted only for loopback development. Use the same Wi-Fi first; test separate networks independently. The manual invite flow remains available.

**Split deployment:** run `npm run coop:serve` as a single Node process behind HTTPS, set `TIDE_SIGNAL_HOST=0.0.0.0` (port configurable with `PORT`), and explicitly set `TIDE_SIGNAL_ORIGINS=https://tanjbmath.github.io`. Configure `TIDE_TRUST_PROXY=1` only if the Node process cannot be reached except through a trusted proxy that supplies the real client IP in the rightmost `X-Forwarded-For` field. Set upstream body, concurrency and abuse limits before exposing publicly. Build the website with `VITE_TIDE_SIGNAL_URL=https://YOUR-SIGNALING-HOST`. Do not place keys or credentials in `VITE_` variables. Without this setting the website continues to offer manual invites only. The in-memory rooms are intentionally lost on restart and must not be placed behind load balancing that routes each request to a different instance.

Run the pairing-service tests with `node --test scripts/coop-signaling.test.mjs`.
