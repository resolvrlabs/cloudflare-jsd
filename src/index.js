// cloudflare-jsd: Cloudflare JavaScript Detections (JSD), solved without a browser.
// README.md is how to use it; docs/ has the protocol and what is known of how Cloudflare answers.

const { readPageParams } = require("./page.js");
const { readScript } = require("./script.js");
const { censusList } = require("./census.js");
const { buildRequest } = require("./request.js");
const { encodePayload, decodePayload } = require("./payload.js");
const { solve } = require("./solve.js");
const { JsdError } = require("./failure.js");

module.exports = {
    // A whole solve, through the caller's own client
    solve,

    // The post alone, from a page and a script already in hand
    readPageParams,
    readScript,
    buildRequest,

    // The body codec, and the stored censuses
    encodePayload,
    decodePayload,
    censusList,

    JsdError,
};
