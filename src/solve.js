// A full solve: the three calls a browser makes for a page that carries the JSD loader.
//
//   GET  /cdn-cgi/challenge-platform/scripts/jsd/main.js?ray=<r>        302 to the versioned script
//   GET  /cdn-cgi/challenge-platform/h/<zone>/scripts/jsd/<build>/main.js?ray=<r>
//   POST /cdn-cgi/challenge-platform/h/<zone>/jsd/oneshot/<build>/<token>/<r>
//
// It opens no connections itself. Every call goes through the caller's client, which must be the
// one that loaded the page (see README.md).

const { failure } = require("./failure.js");
const { LOADER_PATH, MAX_PARAMS_AGE_S, hasJsdLoader, readPageParams, issuedAt } = require("./page.js");
const { readScript } = require("./script.js");
const { browserOf } = require("./identity.js");
const { censusMismatch } = require("./census.js");
const { buildRequest } = require("./request.js");
const { PSEUDO_HEADER_ORDER, defaultSecUa, scriptHeaders, postHeaders } = require("./headers.js");

const REDIRECT = [301, 302, 303, 307, 308];
const LOADER_URL_IN_PAGE = /\/cdn-cgi\/challenge-platform\/scripts\/jsd\/main\.js(?:\?[\w=&%.-]*)?/;
const CLEARANCE = /^\s*cf_clearance=/i;
const DEFAULT_ACCEPT_LANGUAGE = "en-US,en;q=0.9";

function headerValue({ response, name }) {
    const headers = response?.headers || {};
    const found = Object.keys(headers).find((key) => key.toLowerCase() === name);

    return found === undefined ? undefined : headers[found];
}

function responseHeader({ response, name }) {
    const value = headerValue({ response, name });

    if (Array.isArray(value)) return value[0] || "";

    return value || "";
}

function setCookieLines({ response }) {
    const value = headerValue({ response, name: "set-cookie" });

    if (Array.isArray(value)) return value;

    return value ? [value] : [];
}

// Resolves { solved: true, build, zone, census, setCookie } once the post is answered with a
// cf_clearance, or { solved: false, skipped } when nothing was sent. Rejects with a JsdError
// when a call fails or the served script is not the program this encoder was written for.
async function solve({
    pageUrl,
    html,
    identity = {},
    request,
    cookies = () => [],
    onSetCookie = async () => {},
    now = new Date(),
}) {
    if (typeof request !== "function") throw failure("JSD solve: request is not a function");
    if (!URL.canParse(pageUrl)) throw failure(`JSD solve: pageUrl is not a URL (${pageUrl})`);

    if (!hasJsdLoader({ html })) return { solved: false, skipped: "the page does not load the JSD script" };

    const params = readPageParams({ html });
    if (!params) throw failure("the page loads the JSD script without __CF$cv$params");

    // An unreadable t gives NaN, which fails this check too
    const age = Math.floor(now.getTime() / 1000) - issuedAt({ params });
    if (!(age <= MAX_PARAMS_AGE_S)) return { solved: false, skipped: `the page's JSD params are ${age}s old` };

    const userAgent = String(identity.userAgent || "");
    const agent = browserOf({ userAgent });

    // What the identity's own sec-ch-ua-mobile says, when it has one: it has to agree with the user-agent
    let sentMobile;

    if (identity.secUaMobile === "?1") sentMobile = true;
    else if (identity.secUaMobile === "?0") sentMobile = false;

    const mismatch = censusMismatch({ userAgent, mobile: sentMobile });
    if (mismatch) return { solved: false, skipped: mismatch };

    const browser = {
        userAgent,
        acceptLanguage: identity.acceptLanguage || DEFAULT_ACCEPT_LANGUAGE,
        secUa: identity.secUa || defaultSecUa({ major: agent.major }),
        secPlatform: identity.secPlatform || `"${agent.platform}"`,
        secMobile: agent.mobile ? "?1" : "?0",
    };

    const page = new URL(pageUrl);

    const call = async ({ label, url, method, headersFor, body }) => {
        const cookiePairs = (await cookies({ url }) || []).map((pair) => ["cookie", pair]);
        const response = await request({
            url,
            method,
            headers: headersFor({ cookiePairs }),
            pseudoHeaderOrder: [...PSEUDO_HEADER_ORDER],
            body,
        });

        if (!response) throw failure(`JSD ${label}: no response`, { transport: true });

        const setCookie = setCookieLines({ response });

        if (setCookie.length > 0) await onSetCookie({ url, setCookie });

        return response;
    };

    const asScriptLoad = ({ cookiePairs }) => scriptHeaders({ browser, cookiePairs });

    const loaderInPage = html.match(LOADER_URL_IN_PAGE);
    const loaderPath = loaderInPage?.[0].includes("?") ? loaderInPage[0] : `${LOADER_PATH}?ray=${params.r}`;
    const loaderUrl = `${page.origin}${loaderPath}`;

    const loader = await call({ label: "loader", url: loaderUrl, method: "GET", headersFor: asScriptLoad });

    const location = responseHeader({ response: loader, name: "location" });
    if (!REDIRECT.includes(loader.status) || !location) throw failure(`JSD loader expected a redirect, got ${loader.status}`);

    const scriptUrl = new URL(location, loaderUrl).toString();
    if (new URL(scriptUrl).origin !== page.origin) throw failure(`JSD loader redirects off the page's origin (${scriptUrl})`);

    const scriptResponse = await call({ label: "script", url: scriptUrl, method: "GET", headersFor: asScriptLoad });
    const scriptText = scriptResponse.body instanceof Uint8Array ? Buffer.from(scriptResponse.body).toString("utf8") : scriptResponse.body;
    if (scriptResponse.status !== 200 || !scriptText) throw failure(`JSD script expected 200, got ${scriptResponse.status} (${scriptUrl})`);

    const script = readScript({ script: scriptText, scriptUrl });

    const post = buildRequest({
        pageUrl,
        html,
        params,
        script,
        identity: {
            userAgent,
            navigatorPlatform: identity.navigatorPlatform || "",
            acceptLanguage: browser.acceptLanguage,
            timeZone: identity.timeZone || "",
            seed: identity.seed ?? "",
        },
        now,
    });

    const posted = await call({
        label: "post",
        url: post.url,
        method: "POST",
        body: post.body,
        headersFor: ({ cookiePairs }) => postHeaders({ browser, origin: page.origin, cookiePairs }),
    });

    if (posted.status < 200 || posted.status > 299) throw failure(`JSD post expected 2xx, got ${posted.status}`);

    const setCookie = setCookieLines({ response: posted });
    if (!setCookie.some((cookie) => CLEARANCE.test(cookie))) throw failure(`JSD post ${posted.status} set no cf_clearance`);

    return { solved: true, build: script.build, zone: script.zone, census: post.census, setCookie };
}

module.exports = { solve };
