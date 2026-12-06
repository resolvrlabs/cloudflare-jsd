const test = require("node:test");
const assert = require("node:assert/strict");

const jsd = require("./jsd.js");
const { ALPHABET, TOKEN, BUILD, RAY, SCRIPT_STRINGS, scriptStringsWithout, failure, failureWith, makeScript } = require("./helpers.js");

test("the token, the alphabet, the build and the zone are read from the string table, whatever its key and quotes", () => {
    for (const [key, quote] of [[[0xed, 0xcc], "`"], [[0x12, 0x34], '"'], [[0x7f, 0x01], "'"]]) {
        const script = jsd.readScript({ script: makeScript({ key, quote }) });

        assert.deepEqual(script, { alphabet: ALPHABET, build: BUILD, token: TOKEN, zone: "g" });
    }

    assert.equal(
        jsd.oneshotUrl({ origin: "https://q.example.test", script: jsd.readScript({ script: makeScript({ zone: "b" }) }), ray: RAY }),
        `https://q.example.test/cdn-cgi/challenge-platform/h/b/jsd/oneshot/${BUILD}/${TOKEN}/${RAY}`
    );
});

test("the zone comes from the versioned URL when the script's own first statement is not there", () => {
    const withoutZone = makeScript().replace(/^window\._cf_chl_opt[^;]*;/, "");

    const zoneInUrl = `https://q.example.test/cdn-cgi/challenge-platform/h/z9/scripts/jsd/${BUILD}/main.js`;

    assert.throws(() => jsd.readScript({ script: withoutZone }), failureWith("shape", /no platform zone/));
    assert.equal(jsd.readScript({ script: withoutZone, scriptUrl: zoneInUrl }).zone, "z9");
    assert.equal(jsd.readScript({ script: makeScript({ zone: "b" }), scriptUrl: zoneInUrl }).zone, "b", "the script's own zone wins");
});

test("a script that is not the known program is refused, not guessed at", () => {
    assert.throws(() => jsd.readScript({ script: "" }), failure(/empty/));
    // Every refusal of a served script carries shape: true, which is what stops a post
    assert.throws(() => jsd.readScript({ script: "window._cf_chl_opt={a:'g'};var a='aGVsbG8=';" }), failureWith("shape", /string table not readable/));
    assert.throws(() => jsd.readScript({ script: makeScript({ strings: scriptStringsWithout("d.cookie") }) }), failureWith("shape", /missing "d\.cookie"/));
    assert.throws(() => jsd.readScript({ script: makeScript({ strings: scriptStringsWithout(ALPHABET) }) }), failureWith("shape", /expected one alphabet, found 0/));
    assert.throws(() => jsd.readScript({ script: makeScript({ strings: [...SCRIPT_STRINGS, [...ALPHABET].reverse().join("")] }) }), failureWith("shape", /expected one alphabet, found 2/));
    assert.throws(() => jsd.readScript({ script: makeScript({ strings: scriptStringsWithout(`/jsd/oneshot/${BUILD}/${TOKEN}/`) }) }), failureWith("shape", /no oneshot path/));
    assert.throws(() => jsd.readScript({ script: makeScript({ strings: scriptStringsWithout("lhr") }) }), failureWith("shape", /missing "lhr"/));
});
