const test = require("node:test");
const assert = require("node:assert/strict");

const api = require("../src/index.js");

test("the package exports its public API and nothing else", () => {
    assert.deepEqual(Object.keys(api).sort(), [
        "JsdError",
        "buildRequest",
        "censusList",
        "decodePayload",
        "encodePayload",
        "readPageParams",
        "readScript",
        "solve",
    ]);
});

test("the package's main entry is its public API", () => {
    assert.equal(require(".."), api);
});
