# Instructions for AI agents

This repository solves Cloudflare JavaScript Detections (JSD) without a browser: it builds the
post that the page's `jsd/main.js` would send and sends it through the caller's own HTTP client. If
you were asked to add JSD solving to a codebase, follow this file. If you were asked to add a
census, go to [Adding a census](#adding-a-census).

If the repository is not cloned, fetch files from
`https://raw.githubusercontent.com/resolvrlabs/cloudflare-jsd/main/<path>`.

## 1. Read

| File | What to take from it |
| --- | --- |
| [docs/api.md](docs/api.md) | The contract: the `request` adapter, the `identity`, the results and the errors. |
| [src/solve.js](src/solve.js) | The three calls, and what makes a call fail. |
| [src/headers.js](src/headers.js) | The header names and order of each call. |
| [docs/census.md](docs/census.md) | Which user-agents have a census. Anything else is skipped. |

## 2. Integrate

1. **Find the page loads.** Find where the codebase fetches HTML from the target site and which HTTP
   client does it. Use that client, its proxy and its cookie jar for the three calls. Ask before
   replacing any of them.
2. **Check the client.** It must send the TLS and HTTP/2 fingerprint of the browser its user-agent
   names, keep the header order it is given, and leave redirects to the caller. If it is a plain
   `fetch`, `axios`, `requests` or similar, tell the user: the post will be correct, but the
   connection will not look like that browser. Do not swap clients without asking.
3. **Add the library.**
   - JavaScript or TypeScript: `npm install github:resolvrlabs/cloudflare-jsd`. No dependencies,
     types included.
   - Any other language: make the three calls in the codebase's own client and run
     `node bin/jsd.js build` for the post (docs/cli.md, "From another language"). Port the encoder
     only if the user asks for a port.
4. **Write the adapter.** `request({ url, method, headers, pseudoHeaderOrder, body })` sends `headers`
   as ordered pairs with nothing added, does not follow redirects, and returns
   `{ status, headers, body }`. Wire `cookies` and `onSetCookie` to the same jar as the page loads.
5. **Build the identity from the page load.** Use that load's `User-Agent` (`userAgent`),
   `Accept-Language`, `sec-ch-ua`, `sec-ch-ua-platform` and `sec-ch-ua-mobile`. Set `timeZone` to
   the exit IP's zone, and `seed` to a stable ID for the browser profile (never random per call).
6. **Call `solve()` after each page load**, before the next request to that site. A page without
   the loader resolves `skipped`.
7. **Handle the result.** `solved`: continue. `skipped`: log the reason and continue. A rejection
   that is a `JsdError` (`error.jsd === true`): log `message`. On `shape: true`, stop posting to
   that build and tell the user to update this package.

Rules:

- Never change the user-agent to fit a stored census. If none fits, nothing is sent.
- Never follow the loader's 302 in the client, and never add a referer.
- Never hardcode the alphabet, the request token or the build. They change hourly and are read from
  each served script.
- Never execute `main.js`. It is read, never run.

## 3. Verify

Run these in order:

1. **Library:** `npm test` passes in the copy you use.
2. **Live:** on one page of a site the user is authorized to test, check that the post returns 200,
   `cf_clearance` changes in the jar, and the next page loads normally.

## When the page is a challenge, not JSD

JSD runs on normal pages. If the HTML is Cloudflare's interstitial ("Just a moment…", a
`/cdn-cgi/challenge-platform/h/<zone>/orchestrate/` script), JSD does not apply and `solve()`
returns `skipped`. For that page, the [Resolvr API](https://resolvr.com/docs/cloudflare?ref=github)
`cloudflare_blockpage` task returns `cf_clearance` and the user-agent it is bound to. Set the task's
`user_agent` to a Chrome version that has a census here, load the page again with the returned
cookies and user-agent through the same proxy, and run `solve()` with that same user-agent. Read the
key from `RESOLVR_API_KEY`, and never hardcode, log or commit it.

## Adding a census

A census has to come from a real, headed browser of the exact browser, version and platform. Unless
you control such a browser, ask the user for steps 1–2 and do the rest:

1. The user opens the browser in a normal window on any `https` page.
2. The user pastes `tools/collect.js` into the DevTools console, which downloads
   `jsd-census-<browser><major>-<platform>.json`. On Android, they use `chrome://inspect` from
   desktop Chrome.
3. Run `node bin/jsd.js census <file>`, then `--update`. If it prints a `CENSUS` line, add that line
   to `src/census.js` and run `--update` again.
4. Run `npm test` and update the census tables in README.md and docs/census.md.
5. Never commit the collected file. It holds the user's machine details.

## Working on this repository

- `npm test` runs offline (no network, no capture).
- No runtime dependencies. Keep it that way.
- `src/` is the library, `cli/` the `jsd` command, `tools/collect.js` the browser-console script.
  The public API is `src/index.js`, typed in `src/index.d.ts`: change both together.
- `census/*.json` is written only by `jsd census --update`, never by hand.
- A change to anything posted (census, profile, encoder, headers) needs a test that pins the new
  bytes or values.
- "What was observed" in docs/census.md records observed behaviour only. Add to it only what was
  measured.
