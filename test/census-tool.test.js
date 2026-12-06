// The tool that writes the censuses, against the censuses it wrote: every stored file is what the
// tool makes of a source of that browser, and a capture of it gives the encoder's own bytes back.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const jsd = require("./jsd.js");
const { serialise } = require("../cli/census/template.js");
const { runCensus } = require("../cli/census/command.js");
const { CENSUS_DIR, ALPHABET, TOKEN, RAY, ORIGIN, PAGE_URL, MAC_UA, FIREFOX_UA, LINUX_UA, makePage, makeScript } = require("./helpers.js");

const storedCensus = (line) => JSON.parse(fs.readFileSync(path.join(CENSUS_DIR, line.file), "utf8"));

// A user-agent of the browser, version and platform a stored line is filed under
function userAgentFor({ major, platform }) {
    if (platform === "Android") return `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Mobile Safari/537.36`;

    const system = platform === "macOS" ? "Macintosh; Intel Mac OS X 10_15_7" : "Windows NT 10.0; Win64; x64";

    return `Mozilla/5.0 (${system}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
}

// The file tools/collect.js writes, made from a template and the values of one machine: the paths
// in the template's own order, each with the group it is in
function collectedFrom({ template, profile, userAgent }) {
    const entries = [];

    for (const target of template.targets) {
        for (const [group, names] of target.runs) {
            const key = typeof group === "string" ? group : String(profile[group.var]);

            for (const name of names) entries.push([target.prefix + name, key]);
        }
    }

    return { format: "jsd-census-entries/1", userAgent: userAgent, secureContext: true, entries };
}

// A capture of the three calls, with the post the encoder makes for that template
function captureFrom({ template, profile, userAgent, build }) {
    const html = makePage();
    const script = makeScript();
    const envelope = jsd.buildEnvelope({ params: jsd.readPageParams({ html }), census: jsd.buildCensus({ profile, template }) });
    const body = jsd.encodePayload({ text: JSON.stringify(envelope), alphabet: ALPHABET });

    return {
        log: {
            entries: [
                {
                    request: { method: "GET", url: `${ORIGIN}/cdn-cgi/challenge-platform/h/g/scripts/jsd/${build}/main.js?ray=${RAY}`, headers: [{ name: "user-agent", value: userAgent }] },
                    response: { content: { text: script } },
                },
                {
                    request: {
                        method: "POST",
                        url: `${ORIGIN}/cdn-cgi/challenge-platform/h/g/jsd/oneshot/${build}/${TOKEN}/${RAY}`,
                        headers: [{ name: "user-agent", value: userAgent }, { name: "content-length", value: String(body.length) }],
                        postData: { text: body },
                    },
                    response: { content: { text: "" } },
                },
            ],
        },
    };
}

function runOn({ source, flags = [] }) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "jsd-census-"));
    const file = path.join(folder, "source.json");
    const lines = [];

    fs.writeFileSync(file, JSON.stringify(source));

    try {
        const code = runCensus({ argv: [file, ...flags], log: (line) => lines.push(String(line)), error: (line) => lines.push(String(line)) });

        return { code, output: lines.join("\n") };
    } finally {
        fs.rmSync(folder, { recursive: true, force: true });
    }
}

const profileFor = ({ userAgent }) => jsd.buildProfile({ pageUrl: PAGE_URL, userAgent, seed: "census-tool", now: new Date("2026-12-04T15:29:13Z") });

test("every stored census is written the way the tool writes one", () => {
    for (const line of jsd.censusList) {
        const text = fs.readFileSync(path.join(CENSUS_DIR, line.file), "utf8");

        assert.equal(serialise({ template: JSON.parse(text) }), text, line.file);
    }
});

test("a collected file of a stored census gives that census back", () => {
    for (const line of jsd.censusList) {
        const template = storedCensus(line);
        const userAgent = userAgentFor(line);
        const profile = profileFor({ userAgent });
        const source = collectedFrom({ template, profile, userAgent });

        const { code, output } = runOn({ source, flags: line.variant ? [`--variant=${line.variant}`] : [] });

        assert.equal(code, 0, `${line.file}: ${output}`);
        assert.match(output, /census rebuilt from the template: identical to the collected one/, line.file);
        assert.match(output, new RegExp(`against ${line.file.replace(/\./g, "\\.")} [^\\n]*\\n  the same properties in the same groups`), `${line.file}: ${output}`);
        assert.match(output, new RegExp(`${template.paths} paths in \\d+ groups`), line.file);

        // A collected file carries no script build, so only the censuses taken that way are the
        // stored bytes to the letter
        if (template.build === null) {
            const checked = runOn({ source, flags: [...(line.variant ? [`--variant=${line.variant}`] : []), "--check"] });

            assert.equal(checked.code, 0, `${line.file}: ${checked.output}`);
            assert.match(checked.output, /the stored template is this census/, line.file);
        }
    }
});

test("a capture gives the census back and proves the encoder on its own bytes", () => {
    const line = jsd.censusList.find((entry) => entry.platform === "macOS");
    const template = storedCensus(line);
    const userAgent = MAC_UA;
    const profile = profileFor({ userAgent });

    const { code, output } = runOn({ source: captureFrom({ template, profile, userAgent, build: template.build }) });

    assert.equal(code, 0, output);
    assert.match(output, /envelope and encoded body \(\d+ characters\) rebuilt from the template: identical to the capture/);
    assert.match(output, new RegExp(`capture, build ${template.build}: Chrome ${template.major} \\(macOS\\), ${template.paths} paths`));
    assert.match(output, new RegExp(`against ${line.file.replace(/\./g, "\\.")} [^\\n]*\\n  the same properties in the same groups`), output);
});

test("--dump prints the census a source holds and writes nothing", () => {
    const line = jsd.censusList.find((entry) => entry.platform === "Windows" && entry.variant === "");
    const template = storedCensus(line);
    const userAgent = userAgentFor(line);
    const profile = profileFor({ userAgent });

    const collected = runOn({ source: collectedFrom({ template, profile, userAgent }), flags: ["--dump"] });

    assert.equal(collected.code, 0);
    assert.deepEqual(JSON.parse(collected.output), jsd.buildCensus({ profile, template }));

    const captured = runOn({ source: captureFrom({ template, profile, userAgent, build: "0123456789ab" }), flags: ["--dump"] });

    assert.equal(captured.code, 0);
    assert.deepEqual(JSON.parse(captured.output).payload, jsd.buildCensus({ profile, template }));
});

test("a source that is not a census, a capture of another browser and a platform no census is of are refused", () => {
    const windows = jsd.censusList.find((entry) => entry.platform === "Windows" && entry.variant === "");
    const template = storedCensus(windows);

    assert.throws(() => runOn({ source: { log: { entries: [] } } }), /no \.\.\.\/jsd\/oneshot/);
    assert.throws(() => runOn({ source: { nothing: true } }), /neither a capture/);

    assert.throws(
        () => runOn({ source: captureFrom({ template, profile: profileFor({ userAgent: FIREFOX_UA }), userAgent: FIREFOX_UA, build: "0123456789ab" }) }),
        /a capture can only be read for Chrome/
    );

    assert.throws(
        () => runOn({ source: collectedFrom({ template, profile: profileFor({ userAgent: LINUX_UA }), userAgent: LINUX_UA }), flags: ["--update"] }),
        /not written: stored are the censuses of Chrome on Windows, macOS and an Android phone/
    );

    assert.throws(() => runOn({ source: collectedFrom({ template, profile: profileFor({ userAgent: userAgentFor(windows) }), userAgent: userAgentFor(windows) }), flags: ["--variant=Odd"] }), /--variant is lower-case/);
    assert.throws(() => runOn({ source: { format: "jsd-census-entries/1", userAgent: userAgentFor(windows), secureContext: false, entries: [["window", "o"]] } }), /not a secure context/);
});

test("a census of a line src/census.js does not have says which line to add", () => {
    const windows = jsd.censusList.find((entry) => entry.platform === "Windows" && entry.variant === "");
    const template = storedCensus(windows);
    const userAgent = userAgentFor(windows);

    assert.throws(
        () => runOn({ source: collectedFrom({ template, profile: profileFor({ userAgent }), userAgent }), flags: ["--variant=second", "--update"] }),
        /src\/census\.js has no line for this census[\s\S]*variant: "second"/
    );
});
