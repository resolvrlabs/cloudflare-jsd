// Reads the JSD loader snippet out of a page's HTML. docs/protocol.md describes each param.

const LOADER_PATH = "/cdn-cgi/challenge-platform/scripts/jsd/main.js";
// The script gives up once its params are this many seconds old
const MAX_PARAMS_AGE_S = 3600;

const PARAMS_OBJECT = /__CF\$cv\$params\s*=\s*\{([^}]*)\}/;
const PARAMS_PAIR = /([A-Za-z_$][\w$]*)\s*:\s*(?:'([^']*)'|"([^"]*)"|([^,}\s]+))/g;
const RAY = /^[0-9a-f]{8,32}$/i;
const BASE_HREF = /<base\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i;

function hasJsdLoader({ html }) {
    return typeof html === "string" && html.includes(LOADER_PATH);
}

// The loader's window.__CF$cv$params, or null when the page has none with a valid `r` and `t`
function readPageParams({ html }) {
    if (typeof html !== "string") return null;

    const object = html.match(PARAMS_OBJECT);
    if (!object) return null;

    const params = {};

    for (const [, name, singleQuoted, doubleQuoted, bare] of object[1].matchAll(PARAMS_PAIR)) {
        if (singleQuoted !== undefined) params[name] = singleQuoted;
        else if (doubleQuoted !== undefined) params[name] = doubleQuoted;
        else if (bare === "true" || bare === "false") params[name] = bare === "true";
        else if (bare !== "" && !Number.isNaN(Number(bare))) params[name] = Number(bare);
    }

    if (typeof params.r !== "string" || !RAY.test(params.r) || typeof params.t !== "string") return null;

    return params;
}

// The issue time in seconds, read as the script reads it: Math.floor(+atob(t))
function issuedAt({ params }) {
    const text = Buffer.from(String(params.t), "base64").toString("latin1");
    const seconds = Math.floor(+text);

    return Number.isFinite(seconds) ? seconds : NaN;
}

// The page's <base href> as an absolute URL, or "" when there is none or it is not a valid URL
// (a browser ignores an invalid one too)
function baseUrlOf({ html, pageUrl }) {
    if (typeof html !== "string") return "";

    const match = html.match(BASE_HREF);
    if (!match) return "";

    const [, doubleQuoted, singleQuoted] = match;
    const href = doubleQuoted !== undefined ? doubleQuoted : singleQuoted;

    try {
        return new URL(href, pageUrl).href;
    } catch {
        return "";
    }
}

module.exports = { LOADER_PATH, MAX_PARAMS_AGE_S, hasJsdLoader, readPageParams, issuedAt, baseUrlOf };
