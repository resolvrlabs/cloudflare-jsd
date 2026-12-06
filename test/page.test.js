const test = require("node:test");
const assert = require("node:assert/strict");

const jsd = require("./jsd.js");
const { RAY, PAGE_URL, makePage } = require("./helpers.js");

test("a page is a JSD page when it loads the script, and its params are read from the loader snippet", () => {
    const html = makePage({ issued: 1796390953 });

    assert.equal(jsd.hasJsdLoader({ html }), true);
    assert.equal(jsd.hasJsdLoader({ html: "<html><script src='/cdn-cgi/challenge-platform/h/g/orchestrate/chl_page/v1'></script></html>" }), false);
    assert.equal(jsd.hasJsdLoader({ html: undefined }), false);

    const params = jsd.readPageParams({ html });

    assert.deepEqual(params, { r: RAY, t: "MTc5NjM5MDk1Mw==" });
    assert.equal(jsd.issuedAt({ params }), 1796390953);
});

test("the optional params keep their types, and a page without a ray has none", () => {
    const params = jsd.readPageParams({ html: makePage({ extra: ",api:true,u:'1',i:45" }) });

    assert.equal(params.api, true);
    assert.equal(params.u, "1");
    assert.equal(params.i, 45);

    assert.equal(jsd.readPageParams({ html: "<script>window.__CF$cv$params={t:'MTc5NjM5MDk1Mw=='};</script>" }), null);
    assert.equal(jsd.readPageParams({ html: "<html></html>" }), null);
});

test("the base URL of the loader's iframes is the page's own, or the <base href> it carries", () => {
    assert.equal(jsd.baseUrlOf({ html: makePage(), pageUrl: PAGE_URL }), "");
    assert.equal(jsd.baseUrlOf({ html: '<html><head><base href="/shop/"></head></html>', pageUrl: PAGE_URL }), "https://q.example.test/shop/");
    assert.equal(jsd.baseUrlOf({ html: "<html><head><base href='https://other.example.test/x'></head></html>", pageUrl: PAGE_URL }), "https://other.example.test/x");
    // A base a URL parser does not take is one a browser ignores as well
    assert.equal(jsd.baseUrlOf({ html: '<base href="http://">', pageUrl: PAGE_URL }), "");
});
