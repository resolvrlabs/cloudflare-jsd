# Command line

Everything that needs no connection:

```sh
# the stored censuses, with the property count of each
node bin/jsd.js list

# the post for a saved page and the script it loaded: { url, body, census }
node bin/jsd.js build --url 'https://example.com/' --page page.html \
  --script main.js --ua '<user-agent>' --tz Europe/London

# the JSON a captured post was made from
node bin/jsd.js decode --script main.js --body body.txt

# read a collected file or a capture, and check or write its census
node bin/jsd.js census jsd-census-chrome159-windows.json --check
```

| Option | Description |
| --- | --- |
| `--url <url>` | The page that carries the loader. `build` only. |
| `--page <file>` | The page's HTML, as served. `build` only. |
| `--script <file>` | The `main.js` the page loaded. |
| `--ua <user-agent>` | The user-agent the page was loaded with. `build` only. |
| `--script-url <url>` | The versioned script's URL, read for the zone when the script does not carry it. |
| `--lang <value>` | Accept-Language. Defaults to `en-US,en;q=0.9`. |
| `--tz <zone>` | IANA time zone of the exit IP. Defaults to this machine's. |
| `--seed <text>` | Any text that stays the same for one browser profile. |
| `--platform <value>` | `navigator.platform`. Read off the user-agent when left out. |
| `--body <file>` | A captured post body. `decode` only. |
| `--check` | `census`: exit 1 if the source differs from the stored census. |
| `--update` | `census`: write the census file. |
| `--variant=<name>` | `census`: name a second machine's list. |
| `--dump` | `census`: print the census (for a capture, the decoded body) and stop. |

## From another language

The three calls are plain HTTP ([protocol](protocol.md)). Make them from your own client and let
`build` make the post:

1. `GET <origin>/cdn-cgi/challenge-platform/scripts/jsd/main.js?ray=<r>` returns a 302.
2. `GET` the `Location`, and save the body as `main.js`.
3. Run `build` with `--script main.js --script-url "<location>"`. It prints `{ url, body, census }`.
4. `POST` `body` to `url` with `content-type: text/plain;charset=UTF-8`. Expect a 200 with
   `Set-Cookie: cf_clearance`.

Send each call with the header names and order in `src/headers.js`, with no referer.
