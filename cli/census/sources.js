// Reads a census from either source, returning the same shape for both:
//
//   kind       "capture" | "collected"
//   groups     the script's result object: group key -> the paths in it, in the source's order
//   recorded   every path in the engine's own order, when the source has it (a collected file)
//   userAgent  the browser the source is of
//   build      the script build a capture was taken against, null for a collected file
//   dump       what --dump prints
//   verify     ({ template, values }) -> a proof line; throws when the template is not the source

const { buildCensus } = require("../../src/census.js");
const { readScript } = require("../../src/script.js");
const { encodePayload, decodePayload } = require("../../src/payload.js");

const COLLECTED_FORMAT = "jsd-census-entries/1";
const ONESHOT_POST = /\/jsd\/oneshot\/([0-9a-f]+)\//;

function responseBody({ entry }) {
    const content = entry.response?.content || {};

    if (typeof content.text !== "string") return "";

    return content.encoding === "base64" ? Buffer.from(content.text, "base64").toString("utf8") : content.text;
}

function requestHeader({ entry, name }) {
    const found = (entry.request?.headers || []).find((header) => header.name.toLowerCase() === name);

    return found ? found.value : "";
}

// Some capture tools base64-encode a text/plain body without saying so; content-length tells
function requestBody({ entry }) {
    const text = entry.request?.postData?.text;

    if (typeof text !== "string") return "";

    const length = Number(requestHeader({ entry, name: "content-length" }));

    if (length && text.length !== length) {
        const decoded = Buffer.from(text, "base64").toString("latin1");

        if (decoded.length === length) return decoded;
    }

    return text;
}

function readCapture({ har }) {
    const entries = har.log?.entries || [];

    const postEntry = entries.find((entry) => entry.request?.method === "POST" && ONESHOT_POST.test(entry.request.url));
    if (!postEntry) throw new Error("the capture has no .../jsd/oneshot/<build>/... post");

    const build = postEntry.request.url.match(ONESHOT_POST)[1];
    const scriptPath = `/scripts/jsd/${build}/main.js`;

    const scriptEntry = entries.find((entry) => entry.request?.url.includes(scriptPath) && responseBody({ entry }).length > 0);

    if (!scriptEntry) {
        throw new Error(`the capture has no body for the script of build ${build} (it was served from the browser's cache: capture with the cache disabled)`);
    }

    const script = readScript({ script: responseBody({ entry: scriptEntry }), scriptUrl: scriptEntry.request.url });
    const encodedBody = requestBody({ entry: postEntry });
    const envelopeText = decodePayload({ body: encodedBody, alphabet: script.alphabet }).text;

    const envelope = JSON.parse(envelopeText);
    const groups = envelope.payload;
    if (!groups || typeof groups !== "object") throw new Error("the post has no payload");

    const verify = ({ template, values }) => {
        const rebuiltText = JSON.stringify({ ...envelope, payload: buildCensus({ profile: values, template }) });

        if (rebuiltText !== envelopeText) {
            throw new Error("the template does not give the captured envelope back (group or path order differs)");
        }

        if (encodePayload({ text: rebuiltText, alphabet: script.alphabet }) !== encodedBody) {
            throw new Error("the envelope matches but the encoded body differs from the captured one: the script's encoder changed");
        }

        return `envelope and encoded body (${encodedBody.length} characters) rebuilt from the template: identical to the capture`;
    };

    return {
        kind: "capture",
        groups,
        recorded: null,
        userAgent: requestHeader({ entry: postEntry, name: "user-agent" }),
        build,
        dump: envelopeText,
        verify,
    };
}

function readCollected({ collected }) {
    if (!Array.isArray(collected.entries) || collected.entries.length === 0) throw new Error("the collected file has no entries");

    if (collected.secureContext === false) {
        throw new Error("the file was collected on a page that is not a secure context (not https): the browser hid part of its APIs, collect it again on an https page");
    }

    // A Map, because a group key is a property's value and could be "__proto__"
    const gathered = new Map();
    const recorded = [];

    for (const [propertyPath, groupKey] of collected.entries) {
        if (typeof propertyPath !== "string" || typeof groupKey !== "string") {
            throw new Error("the collected file has an entry that is not [path, key]");
        }

        if (!gathered.has(groupKey)) gathered.set(groupKey, []);

        gathered.get(groupKey).push(propertyPath);
        recorded.push(propertyPath);
    }

    const groups = Object.fromEntries(gathered);

    const verify = ({ template, values }) => {
        if (JSON.stringify(buildCensus({ profile: values, template })) !== JSON.stringify(groups)) {
            throw new Error("the template does not give the collected census back (group or path order differs)");
        }

        return "census rebuilt from the template: identical to the collected one";
    };

    return {
        kind: "collected",
        groups,
        recorded,
        userAgent: String(collected.userAgent || ""),
        build: null,
        dump: JSON.stringify(groups),
        verify,
    };
}

function readSource({ parsed }) {
    if (parsed?.format === COLLECTED_FORMAT) return readCollected({ collected: parsed });
    if (parsed?.log?.entries) return readCapture({ har: parsed });

    throw new Error("neither a capture (.har) nor a file of tools/collect.js");
}

module.exports = { COLLECTED_FORMAT, readSource };
