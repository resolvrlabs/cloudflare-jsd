// Every module of the library in one object, internals included: the tests reach past the public API.

module.exports = {
    ...require("../src/page.js"),
    ...require("../src/script.js"),
    ...require("../src/identity.js"),
    ...require("../src/census.js"),
    ...require("../src/profile.js"),
    ...require("../src/request.js"),
    ...require("../src/payload.js"),
    ...require("../src/solve.js"),
    ...require("../src/failure.js"),
};
