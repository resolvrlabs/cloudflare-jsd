# Protocol

## The page

The loader snippet runs in a hidden `about:blank` iframe:

```js
window.__CF$cv$params = { r: "<ray>", t: "<base64 of the issue time in seconds>" }
```

`api`, `u`, `ut` and `i` appear only on pages that drive the script through its
API. The script gives up once `t` is an hour old (`MAX_PARAMS_AGE_S`). A
`<base href>` becomes the census's `document.baseURI`.

## The three calls

1. `GET /cdn-cgi/challenge-platform/scripts/jsd/main.js?ray=<r>` → 302 to the versioned script.
2. `GET /cdn-cgi/challenge-platform/h/<zone>/scripts/jsd/<build>/main.js?ray=<r>` → the script.
3. `POST /cdn-cgi/challenge-platform/h/<zone>/jsd/oneshot/<build>/<token>/<r>` → 200, empty body, `Set-Cookie: cf_clearance`.

No referer on any call; no priority header on the script loads. Chrome's
calls carry `sec-ch-ua-mobile`: `?1` on a phone, `?0` on a desktop. Header lists
are in `src/headers.js`.

## The script

Every copy is obfuscated anew. Four values are read from it:

| Value | Lifetime |
| --- | --- |
| alphabet: 65 printable characters (first 64 = base64 digits, all 65 key the mask) | about an hour, same in every copy |
| request token (`<token>`) | same as the alphabet |
| build (`<build>`) | while the program is unchanged |
| zone (`window._cf_chl_opt`'s one field, also in the URL) | the site's |

The string table is base64 entries XORed with a 2-byte key; a decoded 255 means
a 16-bit code unit follows. The key is found by decoding the entry whose length
matches `/cdn-cgi/challenge-platform/h/`. The copy must then contain six known
strings, exactly one alphabet and a well-formed oneshot path, or it is refused
with `shape: true` and nothing is posted.

## The body

```json
{ "t": 1796390953, "lhr": "about:blank", "api": false, "c": false, "payload": { "<group>": ["<path>", ...] }, "u": "...", "ut": "..." }
```

`u`/`ut` only when the params carry them. `c` is true when `i` ≥ 30 and `api`
is false. `payload` maps a group key (a type code, or a number, string or array
value) to its property paths in engine order.

The JSON becomes the body in four layers (`src/payload.js`):

1. UTF-8 as the script writes it: a lone surrogate is 3 bytes, not U+FFFD.
2. DEFLATE from 128 bytes up, only if shorter: one fixed-Huffman block from the script's own compressor (3-byte hash, 2 candidates, no lazy matching). Not zlib's bytes.
3. Frame: `253, 1, <0|1 compressed>` before the data.
4. Mask: xorshift32 seeded with FNV-1a of the alphabet, the high byte of each step XORed with the code of alphabet[i mod 64]; then unpadded base64 in the alphabet's first 64 characters.

`decodePayload` reverses it. The encoder is proven when a stored census
reproduces a captured body byte for byte (`node bin/jsd.js census capture.har`).
