// What a user-agent says it is, and whether any stored census can stand for it.

const test = require("node:test");
const assert = require("node:assert/strict");

const jsd = require("./jsd.js");
const { CENSUS_MAJOR, chromeAt, CHROME_UA, MAC_UA, LINUX_UA, FIREFOX_UA, ANDROID_UA, IPHONE_UA, SAFARI_UA, androidWith } = require("./helpers.js");

test("a user-agent is read as its browser, its major version and its platform", () => {
    assert.deepEqual(jsd.browserOf({ userAgent: CHROME_UA }), { browser: "Chrome", major: CENSUS_MAJOR, platform: "Windows", mobile: false });
    assert.deepEqual(jsd.browserOf({ userAgent: MAC_UA }), { browser: "Chrome", major: CENSUS_MAJOR, platform: "macOS", mobile: false });
    assert.deepEqual(jsd.browserOf({ userAgent: FIREFOX_UA }), { browser: "", major: 0, platform: "Windows", mobile: false });
    assert.deepEqual(jsd.browserOf({ userAgent: LINUX_UA }), { browser: "Chrome", major: CENSUS_MAJOR, platform: "", mobile: false });
    assert.deepEqual(jsd.browserOf({ userAgent: ANDROID_UA }), { browser: "Chrome", major: CENSUS_MAJOR, platform: "Android", mobile: true });
    // A tablet: Chrome leaves "Mobile" out, and there is no tablet census
    assert.deepEqual(jsd.browserOf({ userAgent: androidWith(`Chrome/${CENSUS_MAJOR}.0.0.0 Safari/537.36`) }), { browser: "Chrome", major: CENSUS_MAJOR, platform: "", mobile: true });
    assert.deepEqual(jsd.browserOf({ userAgent: undefined }), { browser: "", major: 0, platform: "", mobile: false });

    // Browsers that name Chrome in their user-agent, and a WebView: no census is theirs
    assert.equal(jsd.browserOf({ userAgent: `${CHROME_UA} Edg/${CENSUS_MAJOR}.0.0.0` }).browser, "");
    assert.equal(jsd.browserOf({ userAgent: `${CHROME_UA} OPR/120.0.0.0` }).browser, "");
    assert.equal(jsd.browserOf({ userAgent: androidWith(`SamsungBrowser/29.0 Chrome/${CENSUS_MAJOR}.0.0.0 Mobile Safari/537.36`) }).browser, "");
    assert.equal(jsd.browserOf({ userAgent: ANDROID_UA.replace("K)", "K; wv)") }).browser, "");
    assert.equal(jsd.browserOf({ userAgent: SAFARI_UA }).browser, "");
});

test("a census stands for Chrome on its own platform, at its version or the one next to it", () => {
    assert.equal(jsd.censusMismatch({ userAgent: CHROME_UA }), "");
    assert.equal(jsd.censusMismatch({ userAgent: MAC_UA }), "");
    assert.equal(jsd.censusMismatch({ userAgent: chromeAt(157) }), "");
    assert.match(jsd.censusMismatch({ userAgent: LINUX_UA }), /no census of Chrome \d+ on the user-agent's platform/);

    // One version from a stored census: that one. Two: none
    assert.equal(jsd.censusMismatch({ userAgent: chromeAt(CENSUS_MAJOR + 1) }), "");
    assert.equal(jsd.censusMismatch({ userAgent: MAC_UA.replace(`Chrome/${CENSUS_MAJOR}`, `Chrome/${CENSUS_MAJOR - 1}`) }), "");
    assert.match(jsd.censusMismatch({ userAgent: MAC_UA.replace(`Chrome/${CENSUS_MAJOR}`, `Chrome/${CENSUS_MAJOR - 2}`) }), new RegExp(`no census of Chrome ${CENSUS_MAJOR - 2} on macOS or of the version before or after it`));
    assert.match(jsd.censusMismatch({ userAgent: chromeAt(CENSUS_MAJOR + 2) }), new RegExp(`no census of Chrome ${CENSUS_MAJOR + 2} on Windows or of the version before or after it`));

    assert.match(jsd.censusMismatch({ userAgent: SAFARI_UA }), /another browser/);
    assert.match(jsd.censusMismatch({ userAgent: FIREFOX_UA }), /another browser/);
    assert.match(jsd.censusMismatch({ userAgent: IPHONE_UA }), /another mobile device/);
    assert.match(jsd.censusMismatch({ userAgent: `${CHROME_UA} Edg/${CENSUS_MAJOR}.0.0.0` }), /another browser/);
});

// sec-ch-ua-mobile and the user-agent have to say the same thing: a phone's census goes with ?1
test("a phone is Chrome on Android with sec-ch-ua-mobile ?1, and nothing else mobile has a census", () => {
    assert.equal(jsd.censusMismatch({ userAgent: ANDROID_UA }), "");
    assert.equal(jsd.censusMismatch({ userAgent: ANDROID_UA, mobile: true }), "");
    assert.match(jsd.censusMismatch({ userAgent: ANDROID_UA, mobile: false }), /does not send sec-ch-ua-mobile \?1/);
    assert.match(jsd.censusMismatch({ userAgent: CHROME_UA, mobile: true }), /sec-ch-ua-mobile \?1 \(mobile\), its user-agent is a desktop/);

    // The version next to it, as on the desktop; two away nothing
    assert.equal(jsd.censusMismatch({ userAgent: ANDROID_UA.replace(`Chrome/${CENSUS_MAJOR}`, `Chrome/${CENSUS_MAJOR - 1}`) }), "");
    assert.match(jsd.censusMismatch({ userAgent: ANDROID_UA.replace(`Chrome/${CENSUS_MAJOR}`, `Chrome/${CENSUS_MAJOR + 2}`) }), /no census of Chrome \d+ on Android/);

    // A tablet, Samsung Internet, a WebView, Firefox on Android, an iPhone
    assert.match(jsd.censusMismatch({ userAgent: androidWith(`Chrome/${CENSUS_MAJOR}.0.0.0 Safari/537.36`) }), /another mobile device/);
    assert.match(jsd.censusMismatch({ userAgent: androidWith(`SamsungBrowser/29.0 Chrome/${CENSUS_MAJOR}.0.0.0 Mobile Safari/537.36`) }), /another browser/);
    assert.match(jsd.censusMismatch({ userAgent: `Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/${CENSUS_MAJOR}.0.0.0 Mobile Safari/537.36` }), /another browser/);
    assert.match(jsd.censusMismatch({ userAgent: "Mozilla/5.0 (Android 15; Mobile; rv:161.0) Gecko/161.0 Firefox/161.0" }), /another browser/);
    assert.match(jsd.censusMismatch({ userAgent: IPHONE_UA, mobile: true }), /another mobile device/);
});
