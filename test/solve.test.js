// The three calls of a solve: what each one carries, what the answers do, and when nothing is sent.

const test = require("node:test");
const assert = require("node:assert/strict");

const jsd = require("./jsd.js");
const {
    ALPHABET, BUILD, CENSUS_MAJOR, MAC_MAJOR, chromeAt, CHROME_UA, MAC_UA, LINUX_UA, FIREFOX_UA, ANDROID_UA, IPHONE_UA, SAFARI_UA,
    ORIGIN, PAGE_URL, LOADER_URL, SCRIPT_URL, POST_URL, IDENTITY,
    failure, failureWith, makeScript, makePage, scriptStringsWithout, answers, makeClient, runSolve, headerNames,
} = require("./helpers.js");

test("a solve makes the browser's three calls and ends with the new clearance", async () => {
    const client = makeClient();
    const result = await runSolve(client);

    assert.deepEqual(result, { solved: true, build: BUILD, zone: "g", census: { browser: "Chrome", major: CENSUS_MAJOR }, setCookie: ["cf_clearance=new; Path=/; HttpOnly", "__cf_bm=three; Path=/"] });
    assert.deepEqual(client.sent.map((config) => `${config.method} ${config.url}`), [`GET ${LOADER_URL}`, `GET ${SCRIPT_URL}`, `POST ${POST_URL}`]);
    assert.equal(client.jar.get("cf_clearance"), "new");

    // Chrome's order; no referer on any of the three, no priority on the script loads
    const scriptOrder = ["sec-ch-ua-platform", "user-agent", "sec-ch-ua", "sec-ch-ua-mobile", "accept", "sec-fetch-site", "sec-fetch-mode", "sec-fetch-dest", "accept-encoding", "accept-language", "cookie", "cookie"];

    assert.deepEqual(headerNames(client.sent[0]), scriptOrder);
    assert.deepEqual(headerNames(client.sent[1]), [...scriptOrder, "cookie"], "the loader's __cf_bm is in the jar for the script load");
    assert.deepEqual(headerNames(client.sent[2]), ["sec-ch-ua-platform", "user-agent", "sec-ch-ua", "content-type", "sec-ch-ua-mobile", "accept", "origin", "sec-fetch-site", "sec-fetch-mode", "sec-fetch-dest", "accept-encoding", "accept-language", "cookie", "cookie", "cookie", "priority"]);

    for (const config of client.sent) {
        assert.ok(!headerNames(config).includes("referer"));
        assert.deepEqual(config.pseudoHeaderOrder, ["method", "authority", "scheme", "path"]);
    }

    // Each call carries the cookies the answer before it set
    const cookiesOf = (config) => config.headers.filter(([name]) => name === "cookie").map(([, value]) => value);

    assert.deepEqual(cookiesOf(client.sent[1]), ["cf_clearance=old", "session=1", "__cf_bm=one"]);
    assert.deepEqual(cookiesOf(client.sent[2]), ["cf_clearance=old", "session=1", "__cf_bm=two"]);

    const post = client.sent[2];

    assert.deepEqual(Object.fromEntries(post.headers.filter(([name]) => ["content-type", "origin", "sec-fetch-mode", "priority"].includes(name))), { "content-type": "text/plain;charset=UTF-8", origin: ORIGIN, "sec-fetch-mode": "cors", priority: "u=1, i" });

    const envelope = JSON.parse(jsd.decodePayload({ body: post.body, alphabet: ALPHABET }).text);

    assert.deepEqual(Object.keys(envelope), ["t", "lhr", "api", "c", "payload"]);
    assert.equal(envelope.lhr, "about:blank");
    assert.deepEqual(envelope.payload[CHROME_UA], ["n.userAgent"]);
    assert.deepEqual(envelope.payload["en-GB,en"], ["n.languages"]);
    assert.deepEqual(envelope.payload[ORIGIN], ["origin"]);
});

test("the document's clock in the post is the zone the caller names", async () => {
    const client = makeClient();
    const now = new Date();

    await runSolve(client, { html: makePage({ issued: Math.floor(now.getTime() / 1000) }), now, identity: { ...IDENTITY, timeZone: "Asia/Kolkata" } });

    const payload = JSON.parse(jsd.decodePayload({ body: client.sent[2].body, alphabet: ALPHABET }).text).payload;
    const clock = Object.keys(payload).find((key) => payload[key].includes("d.lastModified"));

    assert.equal(clock, jsd.buildProfile({ pageUrl: PAGE_URL, userAgent: CHROME_UA, timeZone: "Asia/Kolkata", now }).lastModified);
});

test("a macOS identity posts the macOS census, a Chrome one version ahead the newest list", async () => {
    const mac = makeClient();

    assert.deepEqual((await runSolve(mac, { identity: { ...IDENTITY, userAgent: MAC_UA, secPlatform: undefined } })).census, { browser: "Chrome", major: MAC_MAJOR });
    assert.deepEqual(Object.fromEntries(mac.sent[0].headers)["sec-ch-ua-platform"], '"macOS"');

    const payload = JSON.parse(jsd.decodePayload({ body: mac.sent[2].body, alphabet: ALPHABET }).text).payload;

    assert.deepEqual(payload.MacIntel, ["n.platform"]);
    assert.ok(payload.N.includes("BarcodeDetector"));

    const next = makeClient();
    const userAgent = chromeAt(CENSUS_MAJOR + 1);
    const result = await runSolve(next, { identity: { ...IDENTITY, userAgent, secUa: undefined } });

    assert.deepEqual(result.census, { browser: "Chrome", major: CENSUS_MAJOR }, "the list of the version before");
    assert.equal(Object.fromEntries(next.sent[0].headers)["sec-ch-ua"], `"Chromium";v="${CENSUS_MAJOR + 1}", "Not.A/Brand";v="24", "Google Chrome";v="${CENSUS_MAJOR + 1}"`);
    assert.deepEqual(JSON.parse(jsd.decodePayload({ body: next.sent[2].body, alphabet: ALPHABET }).text).payload[userAgent], ["n.userAgent"]);
});

test("an Android phone posts its census with a phone's client hints", async () => {
    const client = makeClient();
    const result = await runSolve(client, { identity: { ...IDENTITY, userAgent: ANDROID_UA, secPlatform: undefined } });

    assert.deepEqual(result.census, { browser: "Chrome", major: CENSUS_MAJOR });

    for (const sent of client.sent) {
        const headers = Object.fromEntries(sent.headers);

        assert.equal(headers["sec-ch-ua-mobile"], "?1");
        assert.equal(headers["sec-ch-ua-platform"], '"Android"');
    }

    const payload = JSON.parse(jsd.decodePayload({ body: client.sent[2].body, alphabet: ALPHABET }).text).payload;

    assert.deepEqual(payload["Linux armv81"], ["n.platform"]);
    assert.ok(payload.x.includes("ontouchstart"));
    assert.equal(Object.values(payload).flat().length, jsd.censusFor({ userAgent: ANDROID_UA }).paths);
});

test("nothing is sent for a page without the loader, old params, or an identity no census stands for", async () => {
    const cases = [
        [{ html: "<html><body>no loader</body></html>" }, /does not load the JSD script/],
        [{ html: makePage({ issued: Math.floor(Date.now() / 1000) - 3700 }) }, /params are \d+s old/],
        [{ identity: { ...IDENTITY, userAgent: LINUX_UA } }, /no census of Chrome/],
        [{ identity: { ...IDENTITY, userAgent: chromeAt(CENSUS_MAJOR + 2) } }, /or of the version before or after it/],
        [{ identity: { ...IDENTITY, userAgent: ANDROID_UA, secUaMobile: "?0" } }, /does not send sec-ch-ua-mobile/],
        [{ identity: { ...IDENTITY, userAgent: IPHONE_UA } }, /another mobile device/],
        [{ identity: { ...IDENTITY, userAgent: SAFARI_UA } }, /another browser/],
        [{ identity: { ...IDENTITY, userAgent: FIREFOX_UA } }, /another browser/],
    ];

    for (const [overrides, reason] of cases) {
        const client = makeClient();
        const result = await runSolve(client, overrides);

        assert.equal(result.solved, false);
        assert.match(result.skipped, reason);
        assert.equal(client.sent.length, 0);
    }
});

test("a script answered as bytes is read like one answered as text", async () => {
    for (const body of [Buffer.from(makeScript()), new Uint8Array(Buffer.from(makeScript()))]) {
        const client = makeClient({ table: { ...answers(), [`GET ${SCRIPT_URL}`]: { status: 200, body, headers: {} } } });

        assert.equal((await runSolve(client)).solved, true);
    }
});

test("the loader is called with the page's own query or one built from the ray, and an absolute 307 is followed", async () => {
    const withoutQuery = makeClient();
    const built = await runSolve(withoutQuery, { html: makePage({ query: false }) });

    assert.equal(built.solved, true);
    assert.equal(withoutQuery.sent[0].url, LOADER_URL, "the page's snippet carries no query: the ray comes from its params");

    const absolute = makeClient({ table: { ...answers(), [`GET ${LOADER_URL}`]: { status: 307, body: "", headers: { location: SCRIPT_URL } } } });

    assert.equal((await runSolve(absolute)).solved, true);
});

test("a page is solved at the hour's edge, skipped past it, and skipped when its time does not read", async () => {
    const now = new Date();
    const issuedSecondsAgo = (seconds) => makePage({ issued: Math.floor(now.getTime() / 1000) - seconds });

    assert.equal((await runSolve(makeClient(), { html: issuedSecondsAgo(3600), now })).solved, true, "3600s is still inside the hour");
    assert.equal((await runSolve(makeClient(), { html: issuedSecondsAgo(3601), now })).skipped, "the page's JSD params are 3601s old");

    const withTime = (encoded) => runSolve(makeClient(), { html: makePage().replace(/t:'[^']*'/, `t:'${encoded}'`), now });

    // An unreadable t is NaN, which no comparison admits; one that is no base64 at all decodes to
    // nothing, which reads as the epoch
    assert.match((await withTime("YWJj")).skipped, /params are NaNs old/);
    assert.match((await withTime("!!!")).skipped, /params are 17\d+s old/);
});

test("a failed call, a missing clearance or an unknown script rejects the solve", async () => {
    const withAnswer = (key, answer) => makeClient({ table: { ...answers(), [key]: answer } });

    await assert.rejects(runSolve(withAnswer(`POST ${POST_URL}`, { status: 200, body: "", headers: { "set-cookie": ["__cf_bm=x"] } })), failure(/set no cf_clearance/));
    await assert.rejects(runSolve(withAnswer(`POST ${POST_URL}`, { status: 403, body: "", headers: {} })), failure(/expected 2xx, got 403/));
    await assert.rejects(runSolve(withAnswer(`GET ${LOADER_URL}`, { status: 200, body: "", headers: {} })), failure(/expected a redirect, got 200/));
    await assert.rejects(runSolve(withAnswer(`GET ${LOADER_URL}`, { status: 302, body: "", headers: { location: "https://elsewhere.example.test/main.js" } })), failure(/off the page's origin/));
    await assert.rejects(runSolve(withAnswer(`GET ${SCRIPT_URL}`, { status: 404, body: "", headers: {} })), failure(/expected 200, got 404/));

    const unknown = withAnswer(`GET ${SCRIPT_URL}`, { status: 200, body: makeScript({ strings: scriptStringsWithout("payload") }), headers: {} });

    await assert.rejects(runSolve(unknown), failureWith("shape", /not the known program/));
    assert.equal(unknown.sent.length, 2, "nothing is posted for a script that is not the known program");

    await assert.rejects(runSolve(withAnswer(`GET ${SCRIPT_URL}`, null)), failureWith("transport", /no response/));
    await assert.rejects(jsd.solve({ pageUrl: PAGE_URL, html: makePage(), identity: IDENTITY }), failure(/request is not a function/));
});
