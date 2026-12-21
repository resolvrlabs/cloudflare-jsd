// The command line, which is every piece of a solve that needs no connection.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const jsd = require("./jsd.js");
const { main } = require("../cli/jsd.js");
const { ALPHABET, CENSUS_MAJOR, CHROME_UA, LINUX_UA, PAGE_URL, POST_URL, makePage, makeScript } = require("./helpers.js");

// Every build command needs the page and the URL; the options after them are what each test is for
const buildArgv = (file, ...options) => ["build", "--url", PAGE_URL, "--page", file("page.html"), ...options];

function run({ argv, files = {} }) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "jsd-cli-"));
    const lines = [];
    const written = {};

    for (const [name, text] of Object.entries(files)) {
        written[name] = path.join(folder, name);
        fs.writeFileSync(written[name], text);
    }

    try {
        const code = main({
            argv: argv({ file: (name) => written[name] }),
            log: (line) => lines.push(String(line)),
            error: (line) => lines.push(String(line)),
        });

        return { code, output: lines.join("\n") };
    } finally {
        fs.rmSync(folder, { recursive: true, force: true });
    }
}

test("list names every stored census with its property count", () => {
    const { code, output } = run({ argv: () => ["list"] });

    assert.equal(code, 0);
    assert.equal(output.split("\n").length, jsd.censusList.length);

    for (const line of jsd.censusList) {
        assert.match(output, new RegExp(`${line.browser} ${line.major} ${line.platform}.*: \\d{3,} properties, census/${line.file.replace(/\./g, "\\.")}`), line.file);
    }
});

test("build gives the post for a saved page and the script that page loaded", () => {
    const { code, output } = run({
        files: { "page.html": makePage(), "main.js": makeScript() },
        argv: ({ file }) => buildArgv(file, "--script", file("main.js"), "--ua", CHROME_UA, "--tz", "Europe/London", "--seed", "profile-1", "--lang", "en-GB,en;q=0.9"),
    });

    assert.equal(code, 0);

    const request = JSON.parse(output);

    assert.deepEqual(Object.keys(request), ["url", "body", "census"]);
    assert.equal(request.url, POST_URL);
    assert.deepEqual(request.census, { browser: "Chrome", major: CENSUS_MAJOR });

    const envelope = JSON.parse(jsd.decodePayload({ body: request.body, alphabet: ALPHABET }).text);

    assert.deepEqual(envelope.payload[CHROME_UA], ["n.userAgent"]);
    assert.deepEqual(envelope.payload["en-GB,en"], ["n.languages"]);
});

test("decode gives back the JSON a body was made from", () => {
    const text = JSON.stringify({ t: 1796390953, lhr: "about:blank", payload: { o: ["window"] } });
    const { code, output } = run({
        files: { "main.js": makeScript(), "body.txt": `${jsd.encodePayload({ text, alphabet: ALPHABET })}\n` },
        argv: ({ file }) => ["decode", "--script", file("main.js"), "--body", file("body.txt")],
    });

    assert.equal(code, 0);
    assert.equal(output, text);
});

test("an unknown command prints the usage, and a missing option or a census no page carries is a failure", () => {
    const unknown = run({ argv: () => ["solve"] });

    assert.equal(unknown.code, 2);
    assert.match(unknown.output, /usage: jsd <command>/);
    assert.match(unknown.output, /\n {2}census {4}/);
    assert.equal(run({ argv: () => [] }).code, 2);

    const noUseragent = run({ files: { "page.html": makePage() }, argv: ({ file }) => buildArgv(file) });

    assert.equal(noUseragent.code, 1);
    assert.match(noUseragent.output, /^jsd build: --ua is missing$/m);

    const noScript = run({ files: { "page.html": makePage() }, argv: ({ file }) => buildArgv(file, "--ua", CHROME_UA) });

    assert.equal(noScript.code, 1);
    assert.match(noScript.output, /^jsd build: --script is missing$/m);

    const linux = run({
        files: { "page.html": makePage(), "main.js": makeScript() },
        argv: ({ file }) => buildArgv(file, "--script", file("main.js"), "--ua", LINUX_UA),
    });

    assert.equal(linux.code, 1);
    assert.match(linux.output, new RegExp(`^jsd build: there is no census of Chrome ${CENSUS_MAJOR} on the user-agent's platform`, "m"));

    const noParams = run({
        files: { "page.html": "<html><body>no loader</body></html>", "main.js": makeScript() },
        argv: ({ file }) => buildArgv(file, "--script", file("main.js"), "--ua", CHROME_UA),
    });

    assert.equal(noParams.code, 1);
    assert.match(noParams.output, /sets no __CF\$cv\$params/);
});

test("census without a source prints its own usage", () => {
    const { code, output } = run({ argv: () => ["census"] });

    assert.equal(code, 2);
    assert.match(output, /usage: jsd census <capture\.har \| collected\.json>/);
});
