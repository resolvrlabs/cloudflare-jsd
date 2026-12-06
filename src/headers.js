// The headers Chrome sends on the three calls, in the order it sends them. The orders come from a
// capture.

const PSEUDO_HEADER_ORDER = ["method", "authority", "scheme", "path"];

const ACCEPT_ENCODING = "gzip, deflate, br, zstd";
const POST_CONTENT_TYPE = "text/plain;charset=UTF-8";

// A plausible sec-ch-ua for a Chrome major. The real brand list changes with every version, so
// callers that have the browser's own header should pass that instead.
function defaultSecUa({ major }) {
    return `"Chromium";v="${major}", "Not.A/Brand";v="24", "Google Chrome";v="${major}"`;
}

function scriptHeaders({ browser, cookiePairs }) {
    return [
        ["sec-ch-ua-platform", browser.secPlatform],
        ["user-agent", browser.userAgent],
        ["sec-ch-ua", browser.secUa],
        ["sec-ch-ua-mobile", browser.secMobile],
        ["accept", "*/*"],
        ["sec-fetch-site", "same-origin"],
        ["sec-fetch-mode", "no-cors"],
        ["sec-fetch-dest", "script"],
        ["accept-encoding", ACCEPT_ENCODING],
        ["accept-language", browser.acceptLanguage],
        ...cookiePairs,
    ];
}

function postHeaders({ browser, origin, cookiePairs }) {
    return [
        ["sec-ch-ua-platform", browser.secPlatform],
        ["user-agent", browser.userAgent],
        ["sec-ch-ua", browser.secUa],
        ["content-type", POST_CONTENT_TYPE],
        ["sec-ch-ua-mobile", browser.secMobile],
        ["accept", "*/*"],
        ["origin", origin],
        ["sec-fetch-site", "same-origin"],
        ["sec-fetch-mode", "cors"],
        ["sec-fetch-dest", "empty"],
        ["accept-encoding", ACCEPT_ENCODING],
        ["accept-language", browser.acceptLanguage],
        ...cookiePairs,
        ["priority", "u=1, i"],
    ];
}

module.exports = { PSEUDO_HEADER_ORDER, defaultSecUa, scriptHeaders, postHeaders };
