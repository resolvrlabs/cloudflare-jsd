// Reads what a post needs from a served main.js. Everything comes from the script's string table,
// never from its obfuscated code (docs/protocol.md, "The script").

const { failure } = require("./failure.js");

const PLATFORM_PREFIX = "/cdn-cgi/challenge-platform/h/";
const MAX_SCRIPT_CHARACTERS = 1024 * 1024;

// Strings every known build's table contains. If one is missing, the script is a different program.
const REQUIRED_STRINGS = [PLATFORM_PREFIX, "lhr", "payload", "d.cookie", "[native code]", "display: none"];

const BASE64_LITERAL = /(["'`])([A-Za-z0-9+/]{2,}={0,2})\1/g;
const ONESHOT_PATH = /^\/jsd\/oneshot\/([0-9a-f]{6,32})\/([^/]+)\/$/;
const REQUEST_TOKEN = /^\d+(?:\.\d+)?:\d{9,11}:[\w-]{20,}$/;
// The script's first statement sets window._cf_chl_opt to a one-field object holding the zone
const ZONE_IN_SCRIPT = /_cf_chl_opt\s*=\s*\{\s*[\w$]+\s*:\s*["']([\w-]{1,16})["']\s*\}/;
const ZONE_IN_URL = /\/cdn-cgi\/challenge-platform\/h\/([\w-]{1,16})\/scripts\/jsd\//;
// The alphabet: 65 distinct printable characters. The first 64 are the body's base64 digits.
const ALPHABET_LENGTH = 65;
const PRINTABLE = /^[\x21-\x7e]+$/;

// Decodes one string-table entry: its bytes XORed with the two key bytes in turn, where 255 means
// a 16-bit code unit follows in the next two bytes. Null when an entry ends mid-unit.
function decodeTableEntry({ bytes, key }) {
    let text = "";

    for (let i = 0; i < bytes.length;) {
        let unit = bytes[i] ^ key[i & 1];
        i++;

        if (unit === 255) {
            if (i + 1 >= bytes.length) return null;

            unit = (bytes[i] ^ key[i & 1]) | ((bytes[i + 1] ^ key[(i + 1) & 1]) << 8);
            i += 2;
        }

        text += String.fromCharCode(unit);
    }

    return text;
}

// Finds the XOR key without reading the obfuscated decoder: every build's table contains the
// platform path, so the entry of that length which decodes to it reveals the key.
function findTableKey({ entries }) {
    for (const bytes of entries) {
        if (bytes.length !== PLATFORM_PREFIX.length) continue;

        const key = [bytes[0] ^ PLATFORM_PREFIX.charCodeAt(0), bytes[1] ^ PLATFORM_PREFIX.charCodeAt(1)];
        if (decodeTableEntry({ bytes, key }) === PLATFORM_PREFIX) return key;
    }

    return null;
}

function readTableEntries({ script }) {
    const entries = [];
    const seen = new Set();

    for (const [, , encoded] of script.matchAll(BASE64_LITERAL)) {
        if (encoded.length % 4 !== 0 || seen.has(encoded)) continue;

        seen.add(encoded);
        entries.push(Buffer.from(encoded, "base64"));
    }

    return entries;
}

// Reads { alphabet, build, token, zone } from a served main.js. Throws a JsdError with
// shape: true when the script is not the program this encoder was written for.
function readScript({ script, scriptUrl = "" }) {
    if (typeof script !== "string" || script.length === 0) throw failure("JSD script is empty");
    if (script.length > MAX_SCRIPT_CHARACTERS) throw failure(`JSD script is too large (${script.length} characters)`);

    const entries = readTableEntries({ script });

    const key = findTableKey({ entries });
    if (!key) throw failure("JSD script: string table not readable (no entry decodes to the platform path)", { shape: true });

    const strings = new Set(entries.map((bytes) => decodeTableEntry({ bytes, key })).filter((text) => text !== null));

    const missing = REQUIRED_STRINGS.filter((text) => !strings.has(text));
    if (missing.length > 0) {
        const named = missing.map((text) => JSON.stringify(text)).join(", ");

        throw failure(`JSD script: not the known program (missing ${named})`, { shape: true });
    }

    const isAlphabet = (text) => text.length === ALPHABET_LENGTH
        && new Set(text).size === ALPHABET_LENGTH
        && PRINTABLE.test(text);
    const alphabets = [...strings].filter(isAlphabet);
    if (alphabets.length !== 1) throw failure(`JSD script: expected one alphabet, found ${alphabets.length}`, { shape: true });

    const oneshot = [...strings].map((text) => text.match(ONESHOT_PATH)).find(Boolean);
    if (!oneshot || !REQUEST_TOKEN.test(oneshot[2])) throw failure("JSD script: no oneshot path with a request token", { shape: true });

    const zoneInScript = script.match(ZONE_IN_SCRIPT);
    const zoneInUrl = String(scriptUrl).match(ZONE_IN_URL);
    const zone = zoneInScript?.[1] ?? zoneInUrl?.[1] ?? "";

    if (!zone) throw failure("JSD script: no platform zone (_cf_chl_opt)", { shape: true });

    return { alphabet: alphabets[0], build: oneshot[1], token: oneshot[2], zone };
}

function oneshotUrl({ origin, script, ray }) {
    return `${origin}${PLATFORM_PREFIX}${script.zone}/jsd/oneshot/${script.build}/${script.token}/${ray}`;
}

module.exports = { REQUIRED_STRINGS, readScript, oneshotUrl };
