// What the tests build: a string table and a script around it, a page that loads it, a client
// that answers from a table, and an inverse of the encoder written on its own. No capture, no copy
// of the script and no connection are needed anywhere.

const assert = require("node:assert/strict");
const path = require("node:path");
const zlib = require("node:zlib");

const jsd = require("./jsd.js");
const { REQUIRED_STRINGS } = require("../src/script.js");

const CENSUS_DIR = path.resolve(__dirname, "../census");

const ALPHABET = "q7ZxK2mWcE9$fLpB0yHtRa5JnUvD-s3GiO8dTlYh+1NwPb6XeMzQkCj4FgAuIrVSo";
const TOKEN = "0.1234567890123456:1796387734:AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde";
const BUILD = "0123456789ab";
const RAY = "8f3c2d1e4b5a6978";
const ZONE = "g";

// The tests run as the newest browser a census is stored for
const CENSUS_MAJOR = Math.max(...jsd.censusList.filter((line) => line.browser === "Chrome").map((line) => line.major));

const chromeAt = (major) => `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
const CHROME_UA = chromeAt(CENSUS_MAJOR);
// macOS runs as the newest browser a macOS census is stored for, which can be an older one
const MAC_MAJOR = Math.max(...jsd.censusList.filter((line) => line.platform === "macOS").map((line) => line.major));
const MAC_UA = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${MAC_MAJOR}.0.0.0 Safari/537.36`;
const LINUX_UA = `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CENSUS_MAJOR}.0.0.0 Safari/537.36`;
const FIREFOX_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:161.0) Gecko/20100101 Firefox/161.0";
const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/158.0.0.0 Mobile/15E148 Safari/604.1";
// Chrome on Android sends a reduced user-agent: "Android 10; K" whatever the phone
const ANDROID_UA = `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CENSUS_MAJOR}.0.0.0 Mobile Safari/537.36`;
const androidWith = (rest) => `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) ${rest}`;
const SAFARI_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0.1 Safari/605.1.15";

const ORIGIN = "https://q.example.test";
const PAGE_URL = `${ORIGIN}/view?c=shop&e=1`;
const LOADER_URL = `${ORIGIN}/cdn-cgi/challenge-platform/scripts/jsd/main.js?ray=${RAY}`;
const SCRIPT_URL = `${ORIGIN}/cdn-cgi/challenge-platform/h/${ZONE}/scripts/jsd/${BUILD}/main.js?ray=${RAY}`;
const POST_URL = `${ORIGIN}/cdn-cgi/challenge-platform/h/${ZONE}/jsd/oneshot/${BUILD}/${TOKEN}/${RAY}`;

const IDENTITY = {
    userAgent: CHROME_UA,
    secUa: `"Chromium";v="${CENSUS_MAJOR}", "Not.A/Brand";v="24", "Google Chrome";v="${CENSUS_MAJOR}"`,
    secPlatform: '"Windows"',
    acceptLanguage: "en-GB,en;q=0.9",
    timeZone: "Europe/London",
    seed: "profile-1",
};

// A failure of this package: a JsdError
const failure = (pattern) => (error) => error instanceof jsd.JsdError && error.jsd === true && pattern.test(error.message);
const failureWith = (flag, pattern) => (error) => failure(pattern)(error) && error[flag] === true;

// The script's string table: XOR with the key's two bytes in turn, base64
function encryptTableEntry(text, key) {
    return Buffer.from([...text].map((character, index) => character.charCodeAt(0) ^ key[index & 1])).toString("base64");
}

// Every string readScript requires, the two it reads values from, and two of the many a build
// carries besides
const SCRIPT_STRINGS = [...REQUIRED_STRINGS, `/jsd/oneshot/${BUILD}/${TOKEN}/`, ALPHABET, "call", "XMLHttpRequest"];

const scriptStringsWithout = (text) => SCRIPT_STRINGS.filter((entry) => entry !== text);

function makeScript({ strings = SCRIPT_STRINGS, key = [0xed, 0xcc], zone = ZONE, quote = "`" } = {}) {
    const calls = strings.map((text, index) => `var s${index}=a0(${quote}${encryptTableEntry(text, key)}${quote});`).join("");

    return `window._cf_chl_opt = {_0123456789abcdef01234567:"${zone}"};~function(){var a0=function(E){return E};${calls}}();`;
}

function makePage({ ray = RAY, issued = Math.floor(Date.now() / 1000), extra = "", query = true } = {}) {
    const issuedAt = Buffer.from(String(issued)).toString("base64");
    const loader = query ? `/cdn-cgi/challenge-platform/scripts/jsd/main.js?ray=${ray}` : "/cdn-cgi/challenge-platform/scripts/jsd/main.js";

    return `<html><head><title>Page</title></head><body><script>(function(){function c(){var d=b.createElement('script');d.innerHTML="window.__CF$cv$params={r:'${ray}',t:'${issuedAt}'${extra}};var u='${loader}',a=document.createElement('script');a.src=u;";}})();</script></body></html>`;
}

// The inverse of encodePayload, written here on its own: an independently reached answer, and any
// DEFLATE reader takes the compressed form
function decodeIndependently(body, alphabet = ALPHABET) {
    const bytes = [];
    let accumulator = 0;
    let bits = 0;

    for (const character of body) {
        const digit = alphabet.slice(0, 64).indexOf(character);

        assert.notEqual(digit, -1, `character outside the alphabet: ${character}`);

        accumulator = ((accumulator << 6) | digit) & 0xffffff;
        bits += 6;

        if (bits >= 8) {
            bits -= 8;
            bytes.push((accumulator >>> bits) & 255);
        }
    }

    let state = 2166136261;

    for (let i = 0; i < alphabet.length; i++) state = Math.imul(state ^ alphabet.charCodeAt(i), 16777619) >>> 0;

    for (let i = 0; i < bytes.length; i++) {
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        state >>>= 0;
        bytes[i] ^= ((state >>> 24) ^ alphabet.charCodeAt(i % 64)) & 255;
    }

    const data = Buffer.from(bytes.slice(3));

    return { frame: bytes.slice(0, 3), text: (bytes[2] ? zlib.inflateRawSync(data) : data).toString("utf8") };
}

const profileFor = (overrides = {}) => jsd.buildProfile({
    pageUrl: PAGE_URL,
    userAgent: CHROME_UA,
    navigatorPlatform: "Win32",
    acceptLanguage: "en-US,en;q=0.9",
    seed: "profile-1:user@example.test",
    now: new Date(2026, 11, 4, 15, 29, 13),
    ...overrides,
});

// set-cookie comes back as an array on the loader, a string on the script and capitalised on the
// post: the three shapes a client may answer with are all exercised
const answers = () => ({
    [`GET ${LOADER_URL}`]: { status: 302, body: "", headers: { location: `/cdn-cgi/challenge-platform/h/${ZONE}/scripts/jsd/${BUILD}/main.js?ray=${RAY}`, "set-cookie": ["__cf_bm=one; Path=/"] } },
    [`GET ${SCRIPT_URL}`]: { status: 200, body: makeScript(), headers: { "set-cookie": "__cf_bm=two; Path=/" } },
    [`POST ${POST_URL}`]: { status: 200, body: "", headers: { "Set-Cookie": ["cf_clearance=new; Path=/; HttpOnly", "__cf_bm=three; Path=/"] } },
});

// A client that answers from a table, with a jar: what each call carried and what it stored
function makeClient({ table = answers() } = {}) {
    const sent = [];
    const jar = new Map([["cf_clearance", "old"], ["session", "1"]]);

    return {
        sent,
        jar,
        request: async (config) => {
            sent.push(config);

            const answer = table[`${config.method} ${config.url}`];

            if (answer === undefined) throw new Error(`unexpected request ${config.method} ${config.url}`);

            return answer;
        },
        cookies: () => [...jar].map(([name, value]) => `${name}=${value}`),
        onSetCookie: async ({ setCookie }) => {
            for (const line of setCookie) {
                const [name, value] = line.split(";")[0].split("=");

                jar.set(name, value);
            }
        },
    };
}

const runSolve = (client, overrides = {}) => jsd.solve({
    pageUrl: PAGE_URL,
    html: makePage(),
    identity: IDENTITY,
    request: client.request,
    cookies: client.cookies,
    onSetCookie: client.onSetCookie,
    ...overrides,
});

const headerNames = (config) => config.headers.map(([name]) => name);

module.exports = {
    CENSUS_DIR,
    ALPHABET,
    TOKEN,
    BUILD,
    RAY,
    ZONE,
    CENSUS_MAJOR,
    MAC_MAJOR,
    chromeAt,
    CHROME_UA,
    MAC_UA,
    LINUX_UA,
    FIREFOX_UA,
    IPHONE_UA,
    ANDROID_UA,
    androidWith,
    SAFARI_UA,
    ORIGIN,
    PAGE_URL,
    LOADER_URL,
    SCRIPT_URL,
    POST_URL,
    IDENTITY,
    SCRIPT_STRINGS,
    scriptStringsWithout,
    failure,
    failureWith,
    encryptTableEntry,
    makeScript,
    makePage,
    decodeIndependently,
    profileFor,
    answers,
    makeClient,
    runSolve,
    headerNames,
};
