# API

`solve()` takes the page (`pageUrl`, `html`), an `identity` and three client callbacks. Every export is
listed at the end. Types are in `src/index.d.ts`.

Call it right after each page load, before the next request to that site. A page without the loader
resolves `skipped`, so no check is needed first.

## The client

The calls have to leave from the client that loaded the page: the TLS and HTTP/2 fingerprint of the
browser the user-agent names, the same exit IP and the same cookie jar. This package includes no client.

| Parameter | Description |
| --- | --- |
| `request` | Sends one call. `headers` are ordered `[name, value]` pairs: send them in that order and add none. `pseudoHeaderOrder` is Chrome's HTTP/2 pseudo-header order. Do not follow redirects. Return `{ status, headers, body }`, with `set-cookie` as an array or a string and `body` as text or bytes. |
| `cookies` | Returns the jar's cookies for a URL, as `"name=value"` pairs. Read again before each call, so the cookies one answer set reach the next call. |
| `onSetCookie` | Stores the cookies an answer set. Awaited before the next call. |

## The identity

Take every value from the page load you are solving.

| Field | Description |
| --- | --- |
| `userAgent` | The page load's User-Agent. Required. |
| `acceptLanguage` | The page load's Accept-Language. Becomes `navigator.languages`. Defaults to `en-US,en;q=0.9`. |
| `secUa`, `secPlatform` | The page load's `sec-ch-ua` and `sec-ch-ua-platform`. Built from the user-agent when left out; pass the browser's own, since the brand list changes every version. |
| `secUaMobile` | The page load's `sec-ch-ua-mobile`: `?1` on a phone, `?0` on a desktop. It has to agree with the user-agent, or nothing is sent. |
| `navigatorPlatform` | `navigator.platform` (`Win32`, `MacIntel`, `Linux armv81`). Read off the user-agent when left out. |
| `timeZone` | IANA zone of the exit IP. `document.lastModified` shows the browser's clock, so without it the census carries your server's zone. |
| `seed` | Any text that stays the same for one browser profile, such as a profile or session ID. Picks the window geometry and the core count, and keeps them across solves. Never random per call. |

## Results

| Result | Meaning |
| --- | --- |
| `{ solved: true, build, zone, census, setCookie }` | The post was answered with a `cf_clearance`, already passed to `onSetCookie`. `census` is `{ browser, major }` of the list that was sent. |
| `{ solved: false, skipped }` | Nothing was sent: the page has no loader, its params are over an hour old, or no stored census stands for the identity. `skipped` says why. Do not change the user-agent to fit a census. |

## Errors

`solve()` rejects with a `JsdError` (exported), an `Error` whose `jsd` is `true`. An error your `request`,
`cookies` or `onSetCookie` throws passes through unchanged.

| Error | Cause | Retry? |
| --- | --- | --- |
| `error.shape === true` | The served script is not the program this encoder was written for. Nothing was posted. | No, update this package |
| `error.transport === true` | Your `request` returned nothing. | Yes |
| neither flag | The loader did not redirect, or redirected off the page's origin; the script was not 200; the post was not 2xx, or set no `cf_clearance`. | Yes |

## Every export

| Export | Description |
| --- | --- |
| `solve(options)` | The three calls through your client, above. |
| `readPageParams({ html })` | The page's `__CF$cv$params`, or `null` when it sets none a post needs. |
| `readScript({ script, scriptUrl })` | `{ alphabet, build, token, zone }` of a served `main.js`. Throws `JsdError` with `shape: true` for another program. `scriptUrl` supplies the zone when the script does not carry it. |
| `buildRequest({ pageUrl, html, params, script, identity })` | The post alone, `{ url, body, census }`, for a page and script you already have. No client needed. |
| `encodePayload({ text, alphabet })` | A JSON text to a request body, as the script encodes it. |
| `decodePayload({ body, alphabet })` | A captured body back to `{ text, compressed }`. |
| `censusList` | The stored censuses: `{ browser, major, platform, variant, file }`. |
| `JsdError` | The class of every error this package throws. |
