// The post without the calls: the envelope's fields and the request a page and its script make.

const test = require("node:test");
const assert = require("node:assert/strict");

const jsd = require("./jsd.js");
const { ALPHABET, CENSUS_MAJOR, CHROME_UA, PAGE_URL, POST_URL, makePage, makeScript } = require("./helpers.js");

test("the envelope has the script's fields in the script's order", () => {
    const params = jsd.readPageParams({ html: makePage({ issued: 1796390953 }) });
    const envelope = jsd.buildEnvelope({ params, census: { o: ["window"] } });

    assert.equal(JSON.stringify(envelope), '{"t":1796390953,"lhr":"about:blank","api":false,"c":false,"payload":{"o":["window"]}}');

    const polled = jsd.buildEnvelope({ params: { ...params, i: 45, u: "1", ut: "2" }, census: {} });

    assert.deepEqual(Object.keys(polled), ["t", "lhr", "api", "c", "payload", "u", "ut"]);
    assert.equal(polled.c, true);
    assert.equal(jsd.buildEnvelope({ params: { ...params, i: 45, api: true }, census: {} }).c, false);
    assert.equal(jsd.buildEnvelope({ params: { ...params, i: 29 }, census: {} }).c, false, "an interval under 30 is no interval");
});

test("a request is the oneshot URL of the served script and the body of the identity's census", () => {
    const html = makePage();
    const built = jsd.buildRequest({
        pageUrl: PAGE_URL,
        html,
        params: jsd.readPageParams({ html }),
        script: jsd.readScript({ script: makeScript() }),
        identity: { userAgent: CHROME_UA, acceptLanguage: "en-GB,en;q=0.9", timeZone: "Europe/London", seed: "profile-1" },
        now: new Date("2026-12-04T15:29:13Z"),
    });

    assert.equal(built.url, POST_URL);
    assert.deepEqual(built.census, { browser: "Chrome", major: CENSUS_MAJOR });

    const envelope = JSON.parse(jsd.decodePayload({ body: built.body, alphabet: ALPHABET }).text);

    assert.deepEqual(Object.keys(envelope), ["t", "lhr", "api", "c", "payload"]);
    assert.deepEqual(envelope.payload[CHROME_UA], ["n.userAgent"]);
    assert.deepEqual(envelope.payload["en-GB,en"], ["n.languages"]);
    assert.deepEqual(envelope.payload["12/04/2026 15:29:13"], ["d.lastModified"]);
    assert.deepEqual(envelope.payload[PAGE_URL], ["d.baseURI"], "no base href: the page's own URL");
});

test("a page with a base href posts that as the iframe's base URL", () => {
    const html = makePage().replace("<title>", "<base href='/shop/'><title>");
    const built = jsd.buildRequest({
        pageUrl: PAGE_URL,
        html,
        params: jsd.readPageParams({ html }),
        script: jsd.readScript({ script: makeScript() }),
        identity: { userAgent: CHROME_UA },
    });

    const envelope = JSON.parse(jsd.decodePayload({ body: built.body, alphabet: ALPHABET }).text);

    assert.deepEqual(envelope.payload["https://q.example.test/shop/"], ["d.baseURI"]);
});
