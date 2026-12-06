// The one error class this package throws. `shape` means the served script is not the program the
// encoder was written for; `transport` means the caller's request function returned nothing.
class JsdError extends Error {
    constructor(message, { shape = false, transport = false } = {}) {
        super(message);

        this.name = "JsdError";
        this.jsd = true;

        if (shape) this.shape = true;
        if (transport) this.transport = true;
    }
}

function failure(message, flags = {}) {
    return new JsdError(message, flags);
}

module.exports = { JsdError, failure };
