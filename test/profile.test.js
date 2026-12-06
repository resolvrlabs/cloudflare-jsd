const test = require("node:test");
const assert = require("node:assert/strict");

const jsd = require("./jsd.js");
const { CHROME_UA, MAC_UA, ANDROID_UA, profileFor } = require("./helpers.js");

// document.lastModified is the one value that shows the browser's clock. A browser behind the exit
// IP keeps it in that IP's zone, whatever zone the machine the solve runs on is in.
test("the document's clock is the one of the zone given, and this machine's without one", () => {
    const now = new Date("2026-07-04T23:30:05Z");
    const clock = (timeZone) => profileFor({ now, timeZone }).lastModified;

    assert.equal(clock("Europe/London"), "07/05/2026 00:30:05");
    assert.equal(clock("America/Los_Angeles"), "07/04/2026 16:30:05");
    assert.equal(clock("Asia/Kolkata"), "07/05/2026 05:00:05");
    assert.equal(profileFor({ now: new Date("2026-12-04T00:05:09Z"), timeZone: "Europe/London" }).lastModified, "12/04/2026 00:05:09", "midnight is 00, not 24");

    const twoDigits = (value) => String(value).padStart(2, "0");
    const local = `${twoDigits(now.getMonth() + 1)}/${twoDigits(now.getDate())}/${now.getFullYear()} ${twoDigits(now.getHours())}:${twoDigits(now.getMinutes())}:${twoDigits(now.getSeconds())}`;

    assert.equal(clock(""), local);
    assert.equal(clock("Nowhere/Land"), local, "a zone the runtime does not know");
});

test("the machine's tier follows its cores as on the measured machines", () => {
    for (let index = 0; index < 200; index++) {
        const profile = profileFor({ seed: `profile-${index}` });

        assert.equal(profile.cpuPerformance, profile.hardwareConcurrency >= 12 ? 4 : 3);
        assert.ok([8, 12, 16].includes(profile.hardwareConcurrency));
    }
});

// The seeds of a run are spelled alike, and some spellings repeat the part that changes: each of
// them still has to get its own choice, whatever the low bits of the characters do.
test("seeds that repeat their changing part still spread over the core counts", () => {
    const shapes = [
        (index) => `task-${index}:user${index}@example.test`,
        (index) => `${index}:${index}`,
        (index) => `a${index}b${index}c${index}d${index}`,
        (index) => `task-${index}:user@example.test`,
    ];
    const total = 2000;

    for (const shape of shapes) {
        const cores = new Map();
        const label = shape(7);

        for (let index = 0; index < total; index++) {
            const count = profileFor({ seed: shape(index) }).hardwareConcurrency;

            cores.set(count, (cores.get(count) || 0) + 1);
        }

        // 8, 12 and 16 cores as two, one and one of four
        assert.deepEqual([...cores.keys()].sort((first, second) => first - second), [8, 12, 16], label);
        assert.ok(cores.get(8) > total * 0.4 && cores.get(12) > total * 0.18 && cores.get(16) > total * 0.18, `${label}: cores ${[...cores.entries()]}`);
    }
});

// Chrome's user-agent on Android names no model, so every such identity is the one phone the census
// was taken on, whatever its seed.
test("an Android phone has the measured phone's window and device", () => {
    const profile = jsd.buildProfile({ pageUrl: "https://shop.example.test/event/1", userAgent: ANDROID_UA, acceptLanguage: "en-GB,en-US;q=0.9,en;q=0.8", seed: "seed-1", timeZone: "Europe/London" });
    const values = (of) => [of.screenX, of.screenY, of.outerWidth, of.outerHeight, of.devicePixelRatio, of.hardwareConcurrency, of.cpuPerformance, of.deviceMemory, of.platform];

    assert.deepEqual(values(profile), [0, 0, 412, 915, 2.625, 9, 3, 8, "Linux armv81"]);
    assert.equal(profile.appVersion, ANDROID_UA.replace(/^Mozilla\//, ""));
    assert.deepEqual(values(jsd.buildProfile({ pageUrl: "https://shop.example.test/event/1", userAgent: ANDROID_UA, seed: "seed-2" })), values(profile));
});

test("a seed keeps its window and device, two seeds do not share them, and no value collides with a constant", () => {
    const first = profileFor();

    assert.deepEqual(profileFor(), first);

    const seen = new Set();

    for (let index = 0; index < 300; index++) {
        const profile = profileFor({ seed: `profile-${index}`, userAgent: index % 2 ? MAC_UA : CHROME_UA });
        const numbers = [profile.screenX, profile.screenY, profile.outerWidth, profile.outerHeight];

        assert.equal(new Set(numbers).size, 4, `window numbers differ (${numbers})`);

        for (const value of numbers) assert.ok(value > 32, `no window number equals a constant of the census (${numbers})`);

        // The smallest window is the one on a 1366 x 768 screen: 478 px high
        assert.ok(profile.outerWidth > 800 && profile.outerHeight >= 478, `a usable window (${numbers})`);
        seen.add(numbers.join(","));
    }

    assert.ok(seen.size > 250);
});

test("the page's values are the page's, and navigator.platform follows the user-agent", () => {
    const profile = jsd.buildProfile({ pageUrl: "https://shop.example.test/a/b?c=1#d", userAgent: CHROME_UA, baseUrl: "https://shop.example.test/base/" });

    assert.equal(profile.origin, "https://shop.example.test");
    assert.equal(profile.domain, "shop.example.test");
    assert.equal(profile.baseURI, "https://shop.example.test/base/");
    assert.equal(profile.platform, "Win32");
    assert.equal(jsd.buildProfile({ pageUrl: "https://q.example.test/", userAgent: MAC_UA }).platform, "MacIntel");
    assert.equal(jsd.buildProfile({ pageUrl: "https://q.example.test/", userAgent: CHROME_UA, navigatorPlatform: "Linux x86_64" }).platform, "Linux x86_64");
    assert.equal(jsd.buildProfile({ pageUrl: "https://q.example.test/x", userAgent: CHROME_UA }).baseURI, "https://q.example.test/x");
    assert.equal(jsd.buildProfile({ pageUrl: "https://q.example.test/", userAgent: CHROME_UA, acceptLanguage: "" }).languages, "en-US,en");
});
