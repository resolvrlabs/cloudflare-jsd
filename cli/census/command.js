// jsd census: reads a browser's census from a collected file or a capture, compares it with the
// stored censuses, and checks or writes its census file. docs/census.md explains both sources.

const fs = require("node:fs");
const path = require("node:path");

const { censusList, censusFileName } = require("../../src/census.js");
const { browserOf } = require("../../src/identity.js");
const { readSource } = require("./sources.js");
const { CHROME_ORDER_HINTS, totalOrder } = require("./order.js");
const { buildTemplate, valuesOf, serialise } = require("./template.js");
const { compare } = require("./compare.js");

const CENSUS_DIR = path.join(__dirname, "..", "..", "census");
const VARIANT_NAME = /^[a-z0-9]*$/;
const SHOWN_PER_LIST = 60;

const USAGE = "usage: jsd census <capture.har | collected.json> [--check | --update | --dump] [--variant=<name>]";

function readOptions({ argv }) {
    const variantFlag = argv.find((argument) => argument.startsWith("--variant="));
    const variant = variantFlag === undefined ? "" : variantFlag.slice("--variant=".length);

    if (!VARIANT_NAME.test(variant)) throw new Error("--variant is lower-case letters and digits");

    const input = argv.find((argument) => !argument.startsWith("--"));

    return {
        input,
        variant,
        check: argv.includes("--check"),
        update: argv.includes("--update"),
        dump: argv.includes("--dump"),
    };
}

// The browser and platform a source is from, plus a readable label for browsers with no census
function sourceIdentity({ userAgent }) {
    const agent = browserOf({ userAgent });
    // agent.platform is one a census can be stored for; an Android tablet's user-agent has none
    let platform = agent.platform;

    if (!platform && agent.mobile) {
        if (/iPhone|iPad|iPod/.test(userAgent)) platform = "iOS";
        else platform = /Android/.test(userAgent) ? "Android tablet" : "mobile";
    }

    platform ||= "other";

    const otherBrowser = userAgent.match(/(?:Firefox|Edg|OPR|HeadlessChrome|CriOS|FxiOS)\/\d+/)
        || userAgent.match(/Version\/\d+(?=.*Safari)/)
        || userAgent.match(/Chrome\/\d+/)
        || ["another browser"];
    const label = agent.browser && agent.platform ? `${agent.browser} ${agent.major}` : otherBrowser[0];

    return { agent, platform, label };
}

function reportComparison({ file, stored, template, log }) {
    const { added, removed, moved, before, now, differences } = compare({ stored, template });

    const list = (title, paths, describe) => {
        if (paths.length === 0) return;

        log(`  ${title} (${paths.length}):`);

        for (const property of paths.slice(0, SHOWN_PER_LIST)) log(`    ${describe(property)}`);

        if (paths.length > SHOWN_PER_LIST) log(`    ... and ${paths.length - SHOWN_PER_LIST} more`);
    };

    log(`against ${path.basename(file)} (${stored.browser} ${stored.major}, ${stored.platform}, ${stored.paths} paths):`);

    if (differences === 0) log("  the same properties in the same groups");

    list("only in this source", added, (name) => `${name} = ${now.get(name)}`);
    list("only in the stored template", removed, (name) => `${name} = ${before.get(name)}`);
    list("another group", moved, (name) => `${name}: ${before.get(name)} -> ${now.get(name)}`);
}

function runCensus({ argv, log = console.log, error = console.error }) {
    const { input, variant, check, update, dump } = readOptions({ argv });

    if (!input) {
        error(USAGE);

        return 2;
    }

    const source = readSource({ parsed: JSON.parse(fs.readFileSync(input, "utf8")) });

    if (dump) {
        log(source.dump);

        return 0;
    }

    const { agent, platform, label } = sourceIdentity({ userAgent: source.userAgent });
    const orderHints = agent.browser === "Chrome" ? CHROME_ORDER_HINTS : [];

    if (!source.recorded && agent.browser !== "Chrome") {
        throw new Error(`a capture can only be read for Chrome (its order is completed with Chrome's), and this one is ${label}'s: collect the census with tools/collect.js`);
    }

    const { ordered, groupOf, keys } = totalOrder({ groups: source.groups, recorded: source.recorded, orderHints });

    const template = buildTemplate({
        ordered,
        groupOf,
        browser: agent.browser || "other",
        major: agent.major,
        platform,
        variant,
        build: source.build,
    });

    const { values, missing } = valuesOf({ groupOf });
    const serialised = serialise({ template });
    const proof = source.verify({ template, values });

    const censusEntry = { browser: template.browser, major: template.major, platform, variant };
    const storedEntry = censusList.find((other) => other.browser === censusEntry.browser
        && other.major === censusEntry.major
        && other.platform === censusEntry.platform
        && other.variant === censusEntry.variant);
    const censusFile = path.join(CENSUS_DIR, storedEntry ? storedEntry.file : censusFileName(censusEntry));
    const storedText = fs.existsSync(censusFile) ? fs.readFileSync(censusFile, "utf8") : null;
    const shownPath = path.relative(process.cwd(), censusFile);

    const runCount = template.targets.reduce((total, target) => total + target.runs.length, 0);
    const sourceLabel = source.kind === "collected" ? "collected file" : `capture, build ${source.build}`;

    log(`${sourceLabel}: ${label} (${platform}), ${groupOf.size} paths in ${keys.length} groups, ${runCount} runs`);
    log(`window ${ordered[0].length}, navigator ${ordered[1].length}, document ${ordered[2].length}`);

    if (missing.length > 0) {
        log(`not in this census (numeric strings are never recorded, or the browser has no such property): ${missing.join(", ")}`);
    }

    log(proof);

    if (storedText !== null) reportComparison({ file: censusFile, stored: JSON.parse(storedText), template, log });
    else log(`no stored census of ${label} on ${platform}${variant ? ` (${variant})` : ""} yet (${shownPath})`);

    for (const other of censusList) {
        const file = path.join(CENSUS_DIR, other.file);

        if (other.browser === censusEntry.browser && file !== censusFile && fs.existsSync(file)) {
            reportComparison({ file, stored: JSON.parse(fs.readFileSync(file, "utf8")), template, log });
        }
    }

    if (check) {
        if (storedText === null) throw new Error(`${shownPath} does not exist (run with --update)`);

        if (storedText !== serialised) {
            error(`census: this census (${label}, ${platform}, ${groupOf.size} paths) is not the stored template`);

            return 1;
        }

        log("the stored template is this census");

        return 0;
    }

    if (update) {
        if (!agent.browser || !agent.platform) {
            throw new Error(`not written: stored are the censuses of Chrome on Windows, macOS and an Android phone, and this one is ${label}'s (${platform})`);
        }

        if (!storedEntry) {
            const loader = `require("../census/${censusFileName(censusEntry)}")`;
            const line = `{ browser: "${censusEntry.browser}", major: ${censusEntry.major}, platform: "${platform}", variant: "${variant}", load: () => ${loader} },`;

            throw new Error(`not written: src/census.js has no line for this census. Add it to CENSUS first:\n    ${line}`);
        }

        fs.writeFileSync(censusFile, serialised);
        log(`written: ${shownPath}`);

        return 0;
    }

    log("nothing written (use --update)");

    return 0;
}

module.exports = { runCensus };
