# cloudflare-jsd

Solves Cloudflare's JavaScript Detections (JSD) without a browser, and returns a
fresh `cf_clearance` cookie for a page that carries the JSD loader.

The JSD script lists every property of a fresh iframe's `window`, `navigator`
and `document` (a *census*) and posts it. cloudflare-jsd builds the same post
from a stored census and the page's own values. The script is read, never run.

No dependencies, Node 20+, TypeScript types included.

## Install

```sh
npm install github:resolvrlabs/cloudflare-jsd
```

## Usage

```js
const { solve } = require("cloudflare-jsd");

// right after your client loads a page
const result = await solve({
    pageUrl: "https://example.com/",
    html,                                    // the page's body, as served
    identity: {
        userAgent,                           // required
        acceptLanguage: "en-GB,en;q=0.9",
        timeZone: "Europe/London",           // the exit IP's zone
        seed: "profile-1",                   // stable per browser profile
    },
    request: async ({ url, method, headers, pseudoHeaderOrder, body }) => {
        const answer = await myClient.send({ url, method, headers, pseudoHeaderOrder, body });
        return { status: answer.status, headers: answer.headers, body: answer.text };
    },
    cookies: ({ url }) => myJar.pairsFor(url),  // ["name=value", ...]
    onSetCookie: async ({ url, setCookie }) => myJar.store(url, setCookie),
});

if (result.solved) console.log(result.setCookie);
else console.log("nothing sent:", result.skipped);
```

`solve()` makes three calls on the page's origin: the loader, the versioned
script it redirects to, and the post, answered with `Set-Cookie: cf_clearance`.
It resolves `{ solved: false, skipped }` and sends nothing when the page has no
loader, its params are over an hour old, or no stored census fits the
user-agent. It rejects with a `JsdError` when a call fails.

### Requirements

- **Census:** one per platform (Windows, macOS, Android). If none matches your
  user-agent, nothing is sent.
- **TLS:** Cloudflare checks it. Use a client with the TLS fingerprint of the
  Chrome in your user-agent.
- **Client:** the same client, IP and cookie jar that loaded the page.

Every option, result and error is in [docs/api.md](docs/api.md). How the
protocol works is in [docs/protocol.md](docs/protocol.md).

## With Resolvr

Cloudflare's "Just a moment…" page is not JSD.

Solve it with [Resolvr](https://resolvr.com/?ref=github)'s
[`cloudflare_blockpage`](https://resolvr.com/docs/cloudflare?ref=github) task
(under 6 s), then call `solve()` with the user-agent it returns:

```js
const { cookies, user_agent } = task.data;               // the Resolvr task's result
await myJar.store(pageUrl, cookies);

const html = await myClient.get(pageUrl, { userAgent: user_agent });
await solve({ pageUrl, html, identity: { userAgent: user_agent, timeZone, seed }, request, cookies, onSetCookie });
```

Set the task's `user_agent` to a Chrome version listed under [Censuses](#censuses).

## With coding agents

Prompt for your coding agent ([AGENTS.md](AGENTS.md) has the steps):

```text
Add Cloudflare JSD solving to this codebase. Follow
https://raw.githubusercontent.com/resolvrlabs/cloudflare-jsd/main/AGENTS.md
and prove each step with the tests it describes.
```

## Censuses

| Browser | Platform | Serves |
| --- | --- | --- |
| Chrome 159 | Windows | Chrome 159–160 |
| Chrome 158 | Windows | Chrome 158 |
| Chrome 157 | Windows | Chrome 156–157 |
| Chrome 158 | macOS | Chrome 157–159 |
| Chrome 159 | Android phone | Chrome 159–160, with `sec-ch-ua-mobile: ?1` |
| Chrome 158 | Android phone | Chrome 157–158, with `sec-ch-ua-mobile: ?1` |

A Chrome user-agent gets the census of its own platform, at its own version or
the one next to it.

### Add a census

```sh
# 1. In the real browser (a normal window, any https page), paste tools/collect.js
#    into the DevTools console. It downloads jsd-census-chrome160-windows.json.

node bin/jsd.js census jsd-census-chrome160-windows.json            # 2. compare with the stored censuses
node bin/jsd.js census jsd-census-chrome160-windows.json --update   # 3. write census/chrome160.windows.json
#    (a new version first prints the line to add to CENSUS in src/census.js)

npm test                                                            # 4. then open a pull request
```

Full steps for Windows, macOS and Android: [docs/census.md](docs/census.md).

## Project layout

| Path | Contents |
| --- | --- |
| `src/` | The library. `solve.js` makes the three calls; `request.js` builds the post from `page.js`, `script.js`, `census.js` and `profile.js`; `payload.js` and `deflate.js` encode the body. `index.d.ts` holds the types. |
| `census/` | The stored censuses, one JSON file per browser, version and platform. |
| `cli/` | The `jsd` command (`bin/jsd.js` starts it). `cli/census/` reads collected files and captures into census files. |
| `tools/collect.js` | The script you paste into a browser's console to collect a census. |
| `docs/` | [API](docs/api.md), [command line](docs/cli.md), [censuses](docs/census.md) and [the protocol](docs/protocol.md). |
| `AGENTS.md` | Instructions for coding agents. |
| `test/` | `npm test`, offline. |

## License

[MIT](LICENSE)

## Disclaimer

Not affiliated with Cloudflare. For authorized use only.

---

Maintained by [Resolvr](https://resolvr.com/?ref=github), one task API for
captcha and browser challenges. [Docs](https://resolvr.com/docs?ref=github) ·
[Discord](https://discord.gg/resolvr) · [support@resolvr.com](mailto:support@resolvr.com)
