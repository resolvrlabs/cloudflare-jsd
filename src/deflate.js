// A DEFLATE compressor that matches the page script's own, byte for byte. zlib's output would be
// valid but different, and the post has to be exactly what the script would send.

const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];

const END_OF_BLOCK = 256;
const FIRST_LENGTH_SYMBOL = 257;
const FINAL_BLOCK = 1;
const FIXED_HUFFMAN = 1;
const WINDOW_SIZE = 32768;
const WINDOW_MASK = WINDOW_SIZE - 1;
const HASH_SIZE = 8192;
const HASH_MASK = HASH_SIZE - 1;
const MAX_MATCH = 258;
const MIN_MATCH = 3;
const MATCH_CANDIDATES = 2;

function reverseBits(value, count) {
    let reversed = 0;

    for (; count > 0; count--) {
        reversed = (reversed << 1) | (value & 1);
        value >>>= 1;
    }

    return reversed;
}

// The fixed Huffman codes of RFC 1951 §3.2.6, bit-reversed so they can be written LSB first
function buildFixedCodes() {
    const codes = [];
    const widths = [];

    for (let symbol = 0; symbol < 288; symbol++) {
        let code;
        let bits;

        if (symbol < 144) {
            code = 48 + symbol;
            bits = 8;
        } else if (symbol < 256) {
            code = 400 + symbol - 144;
            bits = 9;
        } else if (symbol < 280) {
            code = symbol - 256;
            bits = 7;
        } else {
            code = 192 + symbol - 280;
            bits = 8;
        }

        codes[symbol] = reverseBits(code, bits);
        widths[symbol] = bits;
    }

    return { codes, widths };
}

const { codes: FIXED_CODE, widths: FIXED_BITS } = buildFixedCodes();

// Whether `candidate` is an earlier position the 32 KiB window still reaches
function inWindow(candidate, position) {
    return candidate >= 0 && candidate < position && position - candidate <= WINDOW_SIZE;
}

// The index of the length or distance code whose range covers `value`
function codeIndex(value, bases, extras) {
    let index = 0;

    while (value > bases[index] + (1 << extras[index]) - 1) index++;

    return index;
}

// Compresses `input` (byte values) into one fixed-Huffman block; returns the raw DEFLATE bytes.
function deflateFixed(input) {
    const out = [];
    const hashHead = new Int32Array(HASH_SIZE);
    const hashPrev = new Int32Array(WINDOW_SIZE);
    const inputLength = input.length;

    let bitBuffer = 0;
    let bitCount = 0;

    const writeBits = (value, count) => {
        bitBuffer |= value << bitCount;
        bitCount += count;

        for (; bitCount >= 8; bitCount -= 8) {
            out.push(bitBuffer & 255);
            bitBuffer >>>= 8;
        }
    };

    const emitSymbol = (symbol) => writeBits(FIXED_CODE[symbol], FIXED_BITS[symbol]);

    // Adds `at` to the chain of positions whose next three bytes hash alike, and returns the most
    // recent earlier position on that chain (-1 if none)
    const insertHash = (at) => {
        const hash = HASH_MASK & (input[at + 2] ^ ((input[at] << 5) ^ (input[at + 1] << 2)));
        const head = hashHead[hash];

        hashPrev[WINDOW_MASK & at] = head;
        hashHead[hash] = at + 1;

        return head - 1;
    };

    const emitMatch = (length, distance) => {
        const lengthIndex = codeIndex(length, LENGTH_BASE, LENGTH_EXTRA);
        const distanceIndex = codeIndex(distance, DIST_BASE, DIST_EXTRA);

        emitSymbol(FIRST_LENGTH_SYMBOL + lengthIndex);

        if (LENGTH_EXTRA[lengthIndex]) writeBits(length - LENGTH_BASE[lengthIndex], LENGTH_EXTRA[lengthIndex]);

        writeBits(reverseBits(distanceIndex, 5), 5);

        if (DIST_EXTRA[distanceIndex]) writeBits(distance - DIST_BASE[distanceIndex], DIST_EXTRA[distanceIndex]);
    };

    writeBits(FINAL_BLOCK, 1);
    writeBits(FIXED_HUFFMAN, 2);

    let position = 0;

    while (position < inputLength) {
        let bestLength = 0;
        let bestDistance = 0;

        if (position + MIN_MATCH <= inputLength) {
            const longest = Math.min(MAX_MATCH, inputLength - position);
            let candidate = insertHash(position);

            for (let steps = 0; steps < MATCH_CANDIDATES && inWindow(candidate, position); steps++) {
                let length = 0;

                while (length < longest && input[candidate + length] === input[position + length]) length++;

                if (length > bestLength && length >= MIN_MATCH) {
                    bestLength = length;
                    bestDistance = position - candidate;

                    if (length === longest) break;
                }

                candidate = hashPrev[WINDOW_MASK & candidate] - 1;
            }
        }

        if (bestLength >= MIN_MATCH) {
            emitMatch(bestLength, bestDistance);

            for (let skip = 1; skip < bestLength && position + skip + MIN_MATCH <= inputLength; skip++) {
                insertHash(position + skip);
            }

            position += bestLength;
        } else {
            emitSymbol(input[position++]);
        }
    }

    emitSymbol(END_OF_BLOCK);

    if (bitCount > 0) out.push(bitBuffer & 255);

    return out;
}

module.exports = { deflateFixed };
