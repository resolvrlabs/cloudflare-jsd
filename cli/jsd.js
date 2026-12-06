// The jsd command: the parts of a solve that need no network connection.

const fs = require("node:fs");
const path = require("node:path");

const jsd = require("../src/index.js");
const { censusMismatch } = require("../src/census.js");
const { runCensus } = require("./census/command.js");

const CENSUS_DIR = path.join(__dirname, "..", "census");

const USAGE = [
    "usage: jsd <command>",
    "",
    "  list      the stored censuses, with the property count of each",
    "  build     --url <page url> --page <page.html> --script <main.js> --ua \"<user-agent>\"",
    "            [--script-url <url>] [--lang \"<accept-language>\"] [--tz <IANA zone>]",
    "            [--seed <text>] [--platform <navigator.platform>]",
    "            the post for a saved page and the script that page loaded: { url, body, census }",
    "  decode    --script <main.js> --body <body.txt> [--script-url <url>]",
    "            the JSON a captured post was made from",
    "  census    <capture.har | collected.json> [--check | --update | --dump] [--variant=<name>]",
    "            read a browser's census and write or check its template",
].join("\n");

function optionReader({ argv }) {
    const option = (name, fallback) => {
        const position = argv.indexOf(`--${name}`);

        if (position === -1 || position + 1 >= argv.length) return fallback;

        return argv[position + 1];
    };

    const required = (name) => {
        const value = option(name);

        if (value === undefined) throw new Error(`--${name} is missing`);

        return value;
    };

    return { option, required };
}

function listCensuses({ log }) {
    for (const entry of jsd.censusList) {
        const template = JSON.parse(fs.readFileSync(path.join(CENSUS_DIR, entry.file), "utf8"));
        const variant = entry.variant ? ` (${entry.variant})` : "";

        log(`${entry.browser} ${entry.major} ${entry.platform}${variant}: ${template.paths} properties, census/${entry.file}`);
    }

    return 0;
}

// --script-url supplies the zone when the script itself does not carry one
function readScriptFiles({ option, required }) {
    return jsd.readScript({ script: fs.readFileSync(required("script"), "utf8"), scriptUrl: option("script-url", "") });
}

function buildPost({ argv, log }) {
    const { option, required } = optionReader({ argv });

    const pageUrl = required("url");
    const html = fs.readFileSync(required("page"), "utf8");
    const userAgent = required("ua");

    const mismatch = censusMismatch({ userAgent });
    if (mismatch) throw new Error(mismatch);

    const params = jsd.readPageParams({ html });
    if (!params) throw new Error("the page sets no __CF$cv$params");

    const script = readScriptFiles({ option, required });

    const request = jsd.buildRequest({
        pageUrl,
        html,
        params,
        script,
        identity: {
            userAgent,
            navigatorPlatform: option("platform", ""),
            acceptLanguage: option("lang", "en-US,en;q=0.9"),
            timeZone: option("tz", ""),
            seed: option("seed", ""),
        },
    });

    log(JSON.stringify(request, null, 1));

    return 0;
}

function decodeBody({ argv, log }) {
    const { option, required } = optionReader({ argv });

    const script = readScriptFiles({ option, required });
    const body = fs.readFileSync(required("body"), "utf8").trim();

    log(jsd.decodePayload({ body, alphabet: script.alphabet }).text);

    return 0;
}

const COMMANDS = {
    list: listCensuses,
    build: buildPost,
    decode: decodeBody,
    census: runCensus,
};

function main({ argv, log = console.log, error = console.error }) {
    const [name, ...rest] = argv;
    const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : null;

    if (!command) {
        error(USAGE);

        return 2;
    }

    try {
        return command({ argv: rest, log, error });
    } catch (thrown) {
        error(`jsd ${name}: ${thrown?.message || thrown}`);

        return 1;
    }
}

module.exports = { USAGE, main };
