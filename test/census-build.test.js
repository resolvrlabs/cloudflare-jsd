// What a built census holds: the identity's and the page's values, each in the group the engine
// would file it under.

const test = require("node:test");
const assert = require("node:assert/strict");

const jsd = require("./jsd.js");
const { MAC_MAJOR, chromeAt, CHROME_UA, MAC_UA, ANDROID_UA, profileFor } = require("./helpers.js");

const groupOf = (census, name) => Object.keys(census).find((key) => census[key].includes(name));

test("each value of the identity and the page is filed under the group the engine would put it in", () => {
    const profile = profileFor();
    const census = jsd.buildCensus({ profile });

    assert.equal(groupOf(census, "n.userAgent"), CHROME_UA);
    assert.equal(groupOf(census, "n.appVersion"), CHROME_UA.replace("Mozilla/", ""));
    assert.equal(groupOf(census, "n.platform"), "Win32");
    assert.equal(groupOf(census, "n.language"), "en-US");
    assert.equal(groupOf(census, "n.languages"), "en-US,en");
    assert.equal(groupOf(census, "origin"), "https://q.example.test");
    assert.equal(groupOf(census, "d.domain"), "q.example.test");
    assert.equal(groupOf(census, "d.baseURI"), "https://q.example.test/view?c=shop&e=1");
    assert.equal(groupOf(census, "d.lastModified"), "12/04/2026 15:29:13");
    // The cookie's text is never sent, only its type
    assert.equal(groupOf(census, "d.cookie"), "s");
    assert.equal(groupOf(census, "n.webdriver"), "F");
    assert.equal(groupOf(census, "screenLeft"), groupOf(census, "screenX"));
    assert.equal(groupOf(census, "screenTop"), groupOf(census, "screenY"));

    const paths = Object.values(census).flat();

    assert.equal(paths.length, new Set(paths).size, "a path is in one group only");
    assert.ok(census.N.length > 1000, "the native functions of window, navigator and document");
});

test("a value that joins another group takes the engine's place in it", () => {
    // Windows: devicePixelRatio 1 is an own attribute of the window, listed before its prototype's
    // constants
    const windows = jsd.buildCensus({ profile: profileFor() });

    assert.equal(windows["1"][0], "devicePixelRatio");
    assert.equal(windows["1"][1], "PERSISTENT");

    const mac = jsd.buildCensus({ profile: profileFor({ userAgent: MAC_UA, navigatorPlatform: "MacIntel" }) });

    assert.equal(mac["2"][0], "devicePixelRatio");

    const same = jsd.buildCensus({ profile: { ...profileFor(), hardwareConcurrency: 8, deviceMemory: 8 } });

    assert.deepEqual(same["8"].slice(0, 2), ["n.hardwareConcurrency", "n.deviceMemory"]);

    // navigator.cpuPerformance stands between the two; in its group it is ahead of the document's
    // constants
    for (const template of [CHROME_UA, MAC_UA].map((userAgent) => jsd.censusFor({ userAgent }))) {
        const slow = jsd.buildCensus({ profile: { ...profileFor(), hardwareConcurrency: 8, cpuPerformance: 3, deviceMemory: 8 }, template });

        assert.deepEqual(slow["3"].slice(0, 2), ["n.cpuPerformance", "d.TEXT_NODE"], template.platform);
        assert.ok(!slow["4"].includes("n.cpuPerformance"));

        const equal = jsd.buildCensus({ profile: { ...profileFor(), hardwareConcurrency: 4, cpuPerformance: 4, deviceMemory: 4 }, template });

        assert.deepEqual(equal["4"].slice(0, 3), ["n.hardwareConcurrency", "n.cpuPerformance", "n.deviceMemory"], template.platform);
    }
});

test("each platform's census is its own list", () => {
    const windows = jsd.buildCensus({ profile: profileFor() });
    const mac = jsd.buildCensus({ profile: profileFor({ userAgent: MAC_UA, navigatorPlatform: "MacIntel" }) });

    const pathsOf = (census) => new Set(Object.values(census).flat());
    const onlyIn = (census, other) => [...pathsOf(census)].filter((name) => !pathsOf(other).has(name));

    // Each platform has properties the other lacks (the shape detection API is not on Windows)
    assert.ok(onlyIn(mac, windows).includes("BarcodeDetector"));
    assert.ok(onlyIn(windows, mac).length + onlyIn(mac, windows).length < 40, "the same browser: the lists differ in a few properties only");
    assert.equal(pathsOf(windows).size, jsd.censusFor({ userAgent: CHROME_UA, seed: profileFor().seed }).paths);
    assert.equal(pathsOf(mac).size, jsd.censusFor({ userAgent: MAC_UA }).paths);
});

// One version of the engine lists a property at the same place on every platform. The Windows
// census is in the engine's own order, the macOS one was put in order from a post's groups: with
// the same values, also ones that join another group, both have to give the same lists for the
// paths they share.
test("the censuses of one version agree on the place of every property they share", () => {
    const templates = [chromeAt(MAC_MAJOR), MAC_UA].map((userAgent) => jsd.censusFor({ userAgent, variant: "" }));

    assert.equal(templates[0].major, templates[1].major);

    const shared = (census, other) => {
        const names = new Set(Object.values(other).flat());
        const out = {};

        for (const key of Object.keys(census)) {
            const list = census[key].filter((name) => names.has(name));

            if (list.length > 0) out[key] = list;
        }

        return out;
    };

    const devices = [
        {},
        { devicePixelRatio: 1, hardwareConcurrency: 4, deviceMemory: 4 },
        { devicePixelRatio: 1, hardwareConcurrency: 4, cpuPerformance: 4, deviceMemory: 4 },
        { devicePixelRatio: 2, hardwareConcurrency: 8, cpuPerformance: 3, deviceMemory: 8, screenX: 0, screenY: 0 },
        { devicePixelRatio: 3, hardwareConcurrency: 3, cpuPerformance: 3, deviceMemory: 2, screenX: 3, screenY: 2 },
        { devicePixelRatio: 1.5, hardwareConcurrency: 16, cpuPerformance: 1, deviceMemory: 32, screenX: 1, screenY: 2, outerWidth: 1, outerHeight: 0 },
    ];

    for (const device of devices) {
        const profile = { ...profileFor(), ...device };
        const [windows, mac] = templates.map((template) => jsd.buildCensus({ profile, template }));

        assert.deepEqual(shared(windows, mac), shared(mac, windows), JSON.stringify(device));
    }

    // Windows and an Android phone are both in the engine's own order: the same one
    const [desktop, phone] = [CHROME_UA, ANDROID_UA].map((userAgent) => {
        const template = jsd.censusFor({ userAgent });

        return { major: template.major, paths: template.targets.flatMap((target) => target.runs.flatMap(([, names]) => names.map((name) => target.prefix + name))) };
    });

    assert.equal(desktop.major, phone.major);
    assert.deepEqual(desktop.paths.filter((name) => phone.paths.includes(name)), phone.paths.filter((name) => desktop.paths.includes(name)));
});

test("array-index keys come first in the JSON, as a browser serialises the script's object", () => {
    const keys = Object.keys(JSON.parse(JSON.stringify(jsd.buildCensus({ profile: profileFor() }))));
    const numeric = keys.filter((key) => /^\d+$/.test(key));

    assert.deepEqual(keys.slice(0, numeric.length), [...numeric].sort((first, second) => first - second));
    assert.equal(keys[numeric.length], "o");
});
