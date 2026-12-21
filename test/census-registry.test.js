// Which stored census stands for an identity, and that every stored file is the line it is filed
// under.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const jsd = require("./jsd.js");
const { CENSUS_DIR, CENSUS_MAJOR, chromeAt, CHROME_UA, MAC_UA, LINUX_UA, FIREFOX_UA, IPHONE_UA, ANDROID_UA, androidWith, failure, profileFor } = require("./helpers.js");

test("an identity gets the census of its own platform, and none of a platform or a phone no census is of", () => {
    assert.deepEqual([...new Set(jsd.censusList.map((line) => line.platform))].sort(), ["Android", "Windows", "macOS"]);
    assert.equal(jsd.censusFor({ userAgent: CHROME_UA }).platform, "Windows");
    assert.equal(jsd.censusFor({ userAgent: MAC_UA }).platform, "macOS");
    assert.equal(jsd.censusFor({ userAgent: ANDROID_UA }).platform, "Android");
    assert.equal(jsd.censusFor({ userAgent: LINUX_UA }), null);
    // An iPhone's user-agent says "like Mac OS X": no macOS census stands for it
    assert.equal(jsd.censusFor({ userAgent: IPHONE_UA }), null);

    assert.throws(() => jsd.buildCensus({ profile: profileFor({ userAgent: LINUX_UA }) }), failure(/none for the user-agent's browser, version and platform/));
});

// Every line of the list has its file, and the file says what the line says: the tool that writes
// them and the module that serves them name a census the same way.
test("every stored census is the browser, version, platform and variant of its line", () => {
    for (const line of jsd.censusList) {
        assert.equal(line.file, `${line.browser.toLowerCase()}${line.major}.${line.platform.toLowerCase()}${line.variant ? `.${line.variant}` : ""}.json`);

        const stored = JSON.parse(fs.readFileSync(path.join(CENSUS_DIR, line.file), "utf8"));

        assert.deepEqual(
            { browser: stored.browser, major: stored.major, platform: stored.platform, variant: stored.variant },
            { browser: line.browser, major: line.major, platform: line.platform, variant: line.variant },
            line.file
        );

        const names = stored.targets.flatMap((target) => target.runs.flatMap(([, list]) => list.map((name) => target.prefix + name)));

        assert.equal(names.length, stored.paths, line.file);
        assert.equal(new Set(names).size, stored.paths, `${line.file}: a path once`);
    }

    const stray = fs.readdirSync(CENSUS_DIR).filter((name) => name.endsWith(".json") && !jsd.censusList.some((line) => line.file === name));

    assert.deepEqual(stray, [], "a census file without a line is never served");
});

// One census is stored per browser, version and platform, so the seed changes the values of a
// profile and never the list.
test("every seed of one browser, version and platform posts the one stored census", () => {
    const stored = jsd.censusFor({ userAgent: CHROME_UA, variant: "" });

    for (let index = 0; index < 200; index++) {
        const profile = profileFor({ seed: `profile-${index}:user@example.test` });
        const census = jsd.buildCensus({ profile });

        assert.equal(jsd.censusFor({ userAgent: CHROME_UA, seed: profile.seed }), stored);
        assert.equal(Object.values(census).flat().length, stored.paths);
    }

    assert.equal(jsd.censusFor({ userAgent: MAC_UA, seed: "a" }), jsd.censusFor({ userAgent: MAC_UA, seed: "b" }));
    assert.equal(jsd.censusFor({ userAgent: CHROME_UA, variant: "nothing" }), null);
});

test("a version's census is that version's list", () => {
    const older = chromeAt(157);
    const androidAt = (major) => androidWith(`Chrome/${major}.0.0.0 Mobile Safari/537.36`);
    const census = jsd.buildCensus({ profile: profileFor({ userAgent: older }) });
    const newer = jsd.buildCensus({ profile: profileFor({ userAgent: chromeAt(158) }) });

    // 157 still has the XSLT processor and fenced frames, 158 has the install element instead
    assert.ok(census.N.includes("XSLTProcessor") && census.N.includes("HTMLFencedFrameElement") && !census.N.includes("HTMLInstallElement"));
    assert.ok(!newer.N.includes("XSLTProcessor") && newer.N.includes("HTMLInstallElement"));
    assert.deepEqual(census[older], ["n.userAgent"]);
    assert.equal(jsd.censusFor({ userAgent: older }).major, 157);

    // 159 has navigator.globalPrivacyControl and four WebTransport interfaces, and no
    // ProtectedAudience; requestResize and SharedWorker are listed at another place
    for (const [earlier, later] of [[chromeAt(158), chromeAt(159)], [androidAt(158), androidAt(159)]]) {
        const before = jsd.buildCensus({ profile: profileFor({ userAgent: earlier }) });
        const after = jsd.buildCensus({ profile: profileFor({ userAgent: later }) });

        assert.equal(jsd.censusFor({ userAgent: earlier }).major, 158);
        assert.equal(jsd.censusFor({ userAgent: later }).major, 159);

        assert.ok(after.F.includes("n.globalPrivacyControl") && !Object.values(before).flat().includes("n.globalPrivacyControl"));

        for (const name of ["WebTransportDatagramsWritable", "WebTransportReceiveStream", "WebTransportSendGroup", "WebTransportSendStream"]) {
            assert.ok(after.N.includes(name) && !before.N.includes(name), name);
        }

        assert.ok(before.N.includes("ProtectedAudience") && !after.N.includes("ProtectedAudience"));

        assert.equal(after.N[after.N.indexOf("requestResize") - 1], "requestIdleCallback");
        assert.equal(after.N[after.N.indexOf("SharedWorker") - 1], "SerialPort");
        assert.equal(before.N[before.N.indexOf("requestResize") + 1], "webkitRequestFileSystem");
        assert.equal(before.N[before.N.indexOf("SharedWorker") - 1], "Sanitizer");
    }
});

// A list one Chrome version off sets the same clearance as the version's own, in both directions;
// another engine's list is refused (the block page follows it), so the reach ends at what was
// measured.
test("a Chrome user-agent without a census of its version posts the list of the version next to it", () => {
    const stored = [...new Set(jsd.censusList.filter((line) => line.browser === "Chrome" && line.platform === "Windows").map((line) => line.major))].sort((first, second) => first - second);
    const oldest = stored[0];

    assert.deepEqual(stored, [157, 158, 159]);

    // Its own version first, however near another is
    for (const major of stored) assert.equal(jsd.censusFor({ userAgent: chromeAt(major), variant: "" }).major, major);

    assert.equal(jsd.censusFor({ userAgent: chromeAt(CENSUS_MAJOR + 1), seed: "a" }).major, CENSUS_MAJOR);
    assert.equal(jsd.censusFor({ userAgent: chromeAt(oldest - 1) }).major, oldest);
    assert.equal(jsd.censusFor({ userAgent: chromeAt(CENSUS_MAJOR + 2) }), null);
    assert.equal(jsd.censusFor({ userAgent: chromeAt(oldest - 2) }), null);

    // The list is the neighbour's, the values are the identity's own
    const newer = chromeAt(CENSUS_MAJOR + 1);
    const census = jsd.buildCensus({ profile: profileFor({ userAgent: newer }) });

    assert.deepEqual(census[newer], ["n.userAgent"]);
    assert.ok(census.N.includes("HTMLInstallElement"));

    // No other platform's, no other browser's
    assert.equal(jsd.censusFor({ userAgent: LINUX_UA }), null);
    assert.equal(jsd.censusFor({ userAgent: FIREFOX_UA }), null);
});

// Chrome on an Android phone: its own list. A phone has touch handlers, NFC and contacts a desktop
// lacks, and lacks the desktop-only APIs.
test("an Android phone's census is a phone's list", () => {
    const template = jsd.censusFor({ userAgent: ANDROID_UA });

    assert.equal(template.major, CENSUS_MAJOR);

    const census = jsd.buildCensus({ profile: profileFor({ userAgent: ANDROID_UA, navigatorPlatform: "", seed: "seed-1" }) });
    const paths = new Set(Object.values(census).flat());

    assert.equal(paths.size, template.paths);

    // The window fills the screen: its position joins the zeros, in the engine's place among them
    for (const name of ["screenX", "screenY", "screenLeft", "screenTop", "orientation", "innerWidth"]) assert.ok(census["0"].includes(name), name);

    assert.ok(census["0"].indexOf("screenX") < census["0"].indexOf("screenLeft"));
    assert.deepEqual(census["5"], ["n.maxTouchPoints", "d.ENTITY_REFERENCE_NODE"]);
    assert.deepEqual(census["2.625"], ["devicePixelRatio"]);
    assert.deepEqual(census["9"], ["n.hardwareConcurrency", "d.nodeType", "d.DOCUMENT_NODE"]);
    assert.deepEqual(census["Linux armv81"], ["n.platform"]);
    assert.deepEqual(census[ANDROID_UA], ["n.userAgent"]);

    for (const name of ["ontouchstart", "onorientationchange", "d.ontouchstart"]) assert.ok(census.x.includes(name), name);
    for (const name of ["NDEFReader", "ContactsManager", "BarcodeDetector"]) assert.ok(census.N.includes(name), name);
    for (const name of ["n.install", "documentPictureInPicture", "queryLocalFonts", "n.registerProtocolHandler"]) assert.equal(paths.has(name), false, name);

    assert.ok(census.F.includes("n.pdfViewerEnabled"));
});
