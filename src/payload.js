// Encodes the post body as the script does, and decodes captured bodies. docs/protocol.md
// describes the four layers.

const zlib = require("node:zlib");

const { failure } = require("./failure.js");
const { fnv1a } = require("./hash.js");
const { deflateFixed } = require("./deflate.js");

const FRAME_MARKER = 253;
const FRAME_VERSION = 1;
const FRAME_LENGTH = 3;
const COMPRESS_FROM_BYTES = 128;
const BASE64_DIGITS = 64;

// UTF-8 exactly as the script writes it. Unlike TextEncoder, a high surrogate always pairs with
// the next code unit, and a lone surrogate becomes three bytes instead of U+FFFD.
function utf8Encode(text) {
    const bytes = [];

    for (let i = 0; i < text.length; i++) {
        let unit = text.charCodeAt(i);

        if (unit < 128) {
            bytes.push(unit);
        } else if (unit < 2048) {
            bytes.push(192 | (unit >>> 6), 128 | (unit & 63));
        } else if (unit >= 55296 && unit <= 56319 && i + 1 < text.length) {
            unit = 65536 + ((unit & 1023) << 10) + (text.charCodeAt(++i) & 1023);
            bytes.push(240 | (unit >>> 18), 128 | ((unit >>> 12) & 63), 128 | ((unit >>> 6) & 63), 128 | (unit & 63));
        } else {
            bytes.push(224 | (unit >>> 12), 128 | ((unit >>> 6) & 63), 128 | (unit & 63));
        }
    }

    return bytes;
}

// XORs `bytes` with the script's xorshift32 stream, seeded from the alphabet. Applying it twice
// restores the input.
function maskInPlace({ bytes, alphabet }) {
    let state = fnv1a(alphabet);

    for (let i = 0; i < bytes.length; i++) {
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        state >>>= 0;
        bytes[i] ^= (state >>> 24) ^ alphabet.charCodeAt(i % BASE64_DIGITS);
    }
}

function base64InAlphabet({ bytes, alphabet }) {
    const digit = (value) => alphabet.charAt(value & 63);
    const whole = bytes.length - (bytes.length % 3);
    let text = "";

    for (let i = 0; i < whole; i += 3) {
        const group = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];

        text += digit(group >>> 18) + digit(group >>> 12) + digit(group >>> 6) + digit(group);
    }

    if (bytes.length - whole === 1) {
        const group = bytes[whole] << 16;

        text += digit(group >>> 18) + digit(group >>> 12);
    } else if (bytes.length - whole === 2) {
        const group = (bytes[whole] << 16) | (bytes[whole + 1] << 8);

        text += digit(group >>> 18) + digit(group >>> 12) + digit(group >>> 6);
    }

    return text;
}

// The post body for a JSON `text`, using the 65-character alphabet readScript returned.
function encodePayload({ text, alphabet }) {
    const utf8Bytes = utf8Encode(text == null ? "" : String(text));
    let data = utf8Bytes;
    let compressed = 0;

    if (utf8Bytes.length >= COMPRESS_FROM_BYTES) {
        const deflated = deflateFixed(utf8Bytes);

        if (deflated.length < utf8Bytes.length) {
            data = deflated;
            compressed = 1;
        }
    }

    const framed = new Uint8Array(data.length + FRAME_LENGTH);

    framed[0] = FRAME_MARKER;
    framed[1] = FRAME_VERSION;
    framed[2] = compressed;
    framed.set(data, FRAME_LENGTH);

    maskInPlace({ bytes: framed, alphabet });

    return base64InAlphabet({ bytes: framed, alphabet });
}

// Decodes a captured body to { text, compressed }. Throws a JsdError when the body was made with
// another alphabet or encoding.
function decodePayload({ body, alphabet }) {
    const digitOf = new Map();

    for (let i = 0; i < BASE64_DIGITS; i++) digitOf.set(alphabet[i], i);

    const bytes = [];
    let accumulator = 0;
    let pendingBits = 0;

    for (const character of String(body)) {
        const digit = digitOf.get(character);

        if (digit === undefined) throw failure(`JSD body: a character outside the script's alphabet (${JSON.stringify(character)})`);

        accumulator = ((accumulator << 6) | digit) & 0xffffff;
        pendingBits += 6;

        if (pendingBits >= 8) {
            pendingBits -= 8;
            bytes.push((accumulator >>> pendingBits) & 255);
        }
    }

    const framed = Uint8Array.from(bytes);

    maskInPlace({ bytes: framed, alphabet });

    if (framed[0] !== FRAME_MARKER || framed[1] !== FRAME_VERSION || framed[2] > 1) {
        throw failure(`JSD body: the frame is ${[...framed.subarray(0, FRAME_LENGTH)].join(", ")}, not ${FRAME_MARKER}, ${FRAME_VERSION}, 0|1 (another encoding, or another script's alphabet)`);
    }

    const data = Buffer.from(framed.subarray(FRAME_LENGTH));
    const compressed = framed[2] === 1;

    return { text: (compressed ? zlib.inflateRawSync(data) : data).toString("utf8"), compressed };
}

module.exports = { encodePayload, decodePayload };
