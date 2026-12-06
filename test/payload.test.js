const test = require("node:test");
const assert = require("node:assert/strict");

const jsd = require("./jsd.js");
const { ALPHABET, failure, decodeIndependently, profileFor } = require("./helpers.js");

test("the encoder matches bodies captured from the real script", () => {
    // Bodies the script's own encoder gave for these texts with this alphabet
    assert.equal(jsd.encodePayload({ text: '{"t":1}', alphabet: ALPHABET }), "6V0kVZWbsyMF1q");
    assert.equal(jsd.encodePayload({ text: "abcabcabc".repeat(40), alphabet: ALPHABET }), "6V0CzKStHsS7CMWz");
});

test("a text under 128 bytes goes out as it is, a longer one as one DEFLATE block any inflater reads", () => {
    const short = "x".repeat(127);

    assert.deepEqual(decodeIndependently(jsd.encodePayload({ text: short, alphabet: ALPHABET })), { frame: [253, 1, 0], text: short });

    const long = JSON.stringify({ payload: { N: Array.from({ length: 900 }, (_, index) => `on${(index * 7919) % 211}change`), "é€😀": ["n.language"] } });
    const decoded = decodeIndependently(jsd.encodePayload({ text: long, alphabet: ALPHABET }));

    assert.deepEqual(decoded.frame, [253, 1, 1]);
    assert.equal(decoded.text, long);
});

test("a long text that does not shrink goes out uncompressed", () => {
    // Drawn with a xorshift: a sequence of a shorter period, even over 90 characters, repeats
    // within the window and would deflate
    let state = 2463534242;
    let noise = "";

    for (let i = 0; i < 200; i++) {
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        state >>>= 0;
        noise += String.fromCharCode(33 + (state % 90));
    }

    const decoded = decodeIndependently(jsd.encodePayload({ text: noise, alphabet: ALPHABET }));

    assert.deepEqual(decoded.frame, [253, 1, 0]);
    assert.equal(decoded.text, noise);
});

test("a body decodes to the text it was made from", () => {
    const text = JSON.stringify({ t: 1796390953, lhr: "about:blank", payload: jsd.buildCensus({ profile: profileFor() }) });
    const body = jsd.encodePayload({ text, alphabet: ALPHABET });

    assert.deepEqual(jsd.decodePayload({ body, alphabet: ALPHABET }), { text, compressed: true });
    assert.deepEqual(jsd.decodePayload({ body: jsd.encodePayload({ text: "{}", alphabet: ALPHABET }), alphabet: ALPHABET }), { text: "{}", compressed: false });
});

test("a body is refused under another script's alphabet", () => {
    const body = jsd.encodePayload({ text: '{"t":1}', alphabet: ALPHABET });
    const other = [...ALPHABET].reverse().join("");

    // Either the body holds a character the other alphabet has no digit for, or it decodes to
    // bytes that are no frame
    assert.throws(() => jsd.decodePayload({ body, alphabet: other }), failure(/frame|alphabet/));
    assert.throws(() => jsd.decodePayload({ body: "not base64 !", alphabet: ALPHABET }), failure(/outside the script's alphabet/));
});

test("the encoder and the decoder are inverses over every length around the frame and the compression floor", () => {
    for (const length of [0, 1, 2, 3, 4, 126, 127, 128, 129, 1000]) {
        const text = Array.from({ length }, (_, index) => String.fromCharCode(48 + (index % 10))).join("");
        const body = jsd.encodePayload({ text, alphabet: ALPHABET });
        const decoded = decodeIndependently(body);

        assert.equal(jsd.decodePayload({ body, alphabet: ALPHABET }).text, text, `length ${length}`);
        assert.equal(decoded.text, text, `length ${length}`);
        assert.equal(decoded.frame[2], length > 127 ? 1 : 0, `length ${length}: compressed`);
    }
});
