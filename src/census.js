// The stored censuses: which one fits a user-agent, and how a profile's values fill it in.
// README.md explains how censuses are chosen; docs/census.md how to take a new one.

const { failure } = require("./failure.js");
const { seedHash } = require("./hash.js");
const { browserOf } = require("./identity.js");

// One literal require per file so bundlers can see it; loaded lazily so the census tool can run
// before a file exists.
const CENSUS = [
    { browser: "Chrome", major: 158, platform: "macOS", variant: "", load: () => require("../census/chrome158.macos.json") },
    { browser: "Chrome", major: 159, platform: "Windows", variant: "", load: () => require("../census/chrome159.windows.json") },
    { browser: "Chrome", major: 158, platform: "Windows", variant: "", load: () => require("../census/chrome158.windows.json") },
    { browser: "Chrome", major: 157, platform: "Windows", variant: "", load: () => require("../census/chrome157.windows.json") },
    // One phone (412 x 915 at 2.625, 9 cores). It has the touch handlers, NFC, contacts and
    // window.orientation that desktop Chrome lacks, and none of the desktop-only APIs.
    { browser: "Chrome", major: 159, platform: "Android", variant: "", load: () => require("../census/chrome159.android.json") },
    { browser: "Chrome", major: 158, platform: "Android", variant: "", load: () => require("../census/chrome158.android.json") },
];

// How many major versions away a census may still be used. Chrome 157 and 158 were each accepted
// in place of the other (docs/census.md, "What was observed").
const MAJOR_REACH = { Chrome: 1 };

const loadedCensuses = new Map();

function censusFileName({ browser, major, platform, variant = "" }) {
    return `${browser.toLowerCase()}${major}.${platform.toLowerCase()}${variant ? `.${variant}` : ""}.json`;
}

// The stored census for the user-agent's browser, platform and major version, or the nearest one
// within MAJOR_REACH (the older wins a tie). Null when none fits. When a version has several
// variants, the seed picks one and always the same one; `variant` restricts the choice.
function censusFor({ userAgent, seed = "", variant }) {
    const agent = browserOf({ userAgent });
    if (!agent.browser || !agent.platform) return null;

    const majorReach = MAJOR_REACH[agent.browser] || 0;
    const candidates = CENSUS.filter((entry) => entry.browser === agent.browser
        && entry.platform === agent.platform
        && Math.abs(entry.major - agent.major) <= majorReach
        && (variant === undefined || entry.variant === variant));

    if (candidates.length === 0) return null;

    const distance = (major) => Math.abs(major - agent.major);
    const nearestMajor = candidates
        .map((entry) => entry.major)
        .sort((first, second) => distance(first) - distance(second) || first - second)[0];

    const atNearestMajor = candidates.filter((entry) => entry.major === nearestMajor);
    const pick = seedHash(`census:${seed ?? ""}`) % atNearestMajor.length;
    const chosen = atNearestMajor[pick];

    if (!loadedCensuses.has(chosen)) loadedCensuses.set(chosen, chosen.load());

    return loadedCensuses.get(chosen);
}

// Why no stored census fits this identity, or "" when one does. `mobile` is what the identity's
// sec-ch-ua-mobile says (true for ?1), when the caller has it: it has to agree with the user-agent,
// because a phone's census goes with ?1 and a desktop's with ?0.
function censusMismatch({ userAgent, mobile }) {
    const agent = browserOf({ userAgent });

    if (mobile === true && !agent.mobile) return "the identity sends sec-ch-ua-mobile ?1 (mobile), its user-agent is a desktop browser's";
    if (mobile === false && agent.mobile && agent.browser === "Chrome") return "the user-agent is a mobile Chrome's, the identity does not send sec-ch-ua-mobile ?1";
    if (agent.mobile && !agent.platform) return "the one mobile census is Chrome's on an Android phone, the identity is another mobile device's";
    if (!agent.browser) return "the censuses are Chrome's, the user-agent is another browser's";
    if (censusFor({ userAgent })) return "";

    const storedNames = CENSUS
        .filter((entry) => entry.variant === "")
        .map((entry) => `${entry.browser} ${entry.major} ${entry.platform}`)
        .join(", ");
    const neighbourClause = MAJOR_REACH[agent.browser] === 1 ? " or of the version before or after it" : "";

    return `there is no census of ${agent.browser} ${agent.major} on ${agent.platform || "the user-agent's platform"}${neighbourClause} (stored: ${storedNames})`;
}

// The census as the script posts it: each group key (a type code, or a property's value) mapped
// to its property paths, in the browser's order. The template defaults to the profile's own.
function buildCensus({ profile, template = censusFor({ userAgent: profile.userAgent, seed: profile.seed }) }) {
    if (!template) throw failure("JSD census: none for the user-agent's browser, version and platform");

    // A Map, because a group key can be "__proto__", which a plain object would treat specially
    const groups = new Map();

    for (const target of template.targets) {
        for (const [groupSpec, names] of target.runs) {
            let groupKey = groupSpec;

            if (typeof groupSpec !== "string") {
                if (!Object.hasOwn(profile, groupSpec.var)) throw failure(`JSD census: no value for ${groupSpec.var}`);

                groupKey = String(profile[groupSpec.var]);
            }

            if (!groups.has(groupKey)) groups.set(groupKey, []);

            for (const name of names) groups.get(groupKey).push(target.prefix + name);
        }
    }

    return Object.fromEntries(groups);
}

const censusList = CENSUS.map(({ browser, major, platform, variant }) => ({
    browser,
    major,
    platform,
    variant,
    file: censusFileName({ browser, major, platform, variant }),
}));

module.exports = { censusList, censusFileName, censusFor, censusMismatch, buildCensus };
