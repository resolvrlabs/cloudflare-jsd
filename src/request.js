// Builds the JSD post (its URL and encoded body) without sending it.

const { issuedAt, baseUrlOf } = require("./page.js");
const { oneshotUrl } = require("./script.js");
const { censusFor, buildCensus } = require("./census.js");
const { buildProfile } = require("./profile.js");
const { encodePayload } = require("./payload.js");

// The script ignores a polling interval (params.i) shorter than this
const MIN_POLL_INTERVAL_S = 30;

// The body's JSON, with its fields in the order the script writes them
function buildEnvelope({ params, census }) {
    const polling = typeof params.i === "number" && params.i >= MIN_POLL_INTERVAL_S;

    const envelope = {
        t: issuedAt({ params }),
        lhr: "about:blank",
        api: Boolean(params.api),
        c: !params.api && polling,
        payload: census,
    };

    if (params.u) envelope.u = params.u;
    if (params.ut) envelope.ut = params.ut;

    return envelope;
}

// { url, body, census: { browser, major } }, where census names the list that was used
function buildRequest({ pageUrl, html, params, script, identity, now = new Date() }) {
    const profile = buildProfile({ ...identity, pageUrl, baseUrl: baseUrlOf({ html, pageUrl }), now });
    const template = censusFor({ userAgent: profile.userAgent, seed: profile.seed });
    const census = buildCensus({ profile, template });
    const envelope = buildEnvelope({ params, census });

    return {
        url: oneshotUrl({ origin: profile.origin, script, ray: params.r }),
        body: encodePayload({ text: JSON.stringify(envelope), alphabet: script.alphabet }),
        census: { browser: template.browser, major: template.major },
    };
}

module.exports = { buildEnvelope, buildRequest };
