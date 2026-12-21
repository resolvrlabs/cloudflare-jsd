# Censuses

A census is the list JSD posts: every property name of a fresh iframe's
`window`, `navigator` and `document`, grouped by type or value, in the engine's
own order. It differs by browser, major version and platform, so one is stored
for each. A census file holds names and constants only. The machine's values
(window, cores, memory, user-agent, languages, clock) are filled in for each
solve.

## Stored

| Census | File | Serves |
| --- | --- | --- |
| Chrome 159, Windows | `chrome159.windows.json` | Chrome 159–160 on Windows |
| Chrome 158, Windows | `chrome158.windows.json` | Chrome 158 on Windows |
| Chrome 157, Windows | `chrome157.windows.json` | Chrome 156–157 on Windows |
| Chrome 158, macOS | `chrome158.macos.json` | Chrome 157–159 on macOS |
| Chrome 159, Android phone | `chrome159.android.json` | Chrome 159–160 on an Android phone, with `sec-ch-ua-mobile: ?1` |
| Chrome 158, Android phone | `chrome158.android.json` | Chrome 157–158 on an Android phone, with `sec-ch-ua-mobile: ?1` |

- A user-agent gets the census of its own platform, never another's.
- With no census for its exact version, Chrome uses the nearest within one
  version (`MAJOR_REACH` in `src/census.js`).
- With no census, `solve()` resolves `skipped` and sends nothing. That covers
  Linux, iPhone and iPad, Android tablets and WebViews, and every browser that
  is not Chrome (Firefox, Safari, Edge, Opera, Samsung Internet).

## Taking a census

You need the real browser, in the version and on the platform you want to add.

1. In a regular browser window (not maximized, ideally with no extensions),
   open any `https` page. Plain `http` and `file` pages hide some APIs, so the
   census would be incomplete.
2. Paste [`tools/collect.js`](../tools/collect.js) into the DevTools console.
   It downloads `jsd-census-<browser><major>-<platform>.json` and makes no
   request. If no download starts, `copy(__jsdCensus)` puts the text on the
   clipboard.
3. Run `node bin/jsd.js census <file.json>` to see what differs from the stored
   censuses, and add `--update` to write
   `census/<browser><major>.<platform>.json`. A new browser, version or
   platform needs its line in `CENSUS` in `src/census.js` first; the tool prints
   the line to add.
4. Run `npm test` and open a pull request with the new `census/*.json` and the
   `CENSUS` line.

**Android phone:** connect the phone over USB with USB debugging on, open
`chrome://inspect` in desktop Chrome, inspect a tab on the phone, and run step 2
in that console.

A second machine of the same browser, version and platform whose list differs is
a variant: `--variant=<name>` writes `census/<...>.<name>.json`, and the seed
then keeps one of the two per profile.

A capture (`.har`) holding both the script's body and the post works too:
`node bin/jsd.js census capture.har`. Record it with the cache
disabled. A capture also proves the encoder, because the census has to give the
captured body back byte for byte.

The collected file holds the machine's user-agent, languages, core count,
memory, screen and window size. The census written from it holds none of them.
Keep collected files out of the repository; `.gitignore` excludes
`jsd-census-*.json`.

## What was observed

Which posts were followed by normal pages, and which by a block page:

- **A Chrome census one version off works like the right version's.** The 157
  census under a 158 user-agent, and the reverse, both set a clearance that the
  following pages were served on (`MAJOR_REACH` in `src/census.js`).
- **Another engine's census is refused.** A census of another browser engine
  under a Chrome user-agent is answered 200 like every post, but every page
  after it was the site's block page.
- **The machine tier follows the core count.** `navigator.cpuPerformance` was 3
  on machines with 4 and 8 cores, and 4 on those with 12, 16 and 32
  (`CORES_FOR_HIGH_TIER` in `src/profile.js`).
