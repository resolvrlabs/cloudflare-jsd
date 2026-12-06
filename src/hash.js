const FNV_OFFSET_BASIS = 2166136261;
const FNV_PRIME = 16777619;
// The script uses this in place of a zero hash, so the mask's xorshift state is never 0
const ZERO_REPLACEMENT = 2779062077;

// 32-bit FNV-1a over UTF-16 code units, as the script computes it
function fnv1a(text) {
    let hash = FNV_OFFSET_BASIS;

    for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, FNV_PRIME) >>> 0;
    }

    return hash === 0 ? ZERO_REPLACEMENT : hash;
}

// A seed's hash before anything is picked with it. The low bits of fnv1a follow only the low bits
// of each character, so a remainder by 2 or 4 of the plain hash follows the seeds' spelling: seeds
// that repeat their changing part would all get the same list and two of the three core counts.
// MurmurHash3's 32-bit finalizer spreads every bit over all of them. Never used for the script's
// own fnv1a, which keys the encoder's XOR stream.
function seedHash(text) {
    let hash = fnv1a(text);

    hash ^= hash >>> 16;
    hash = Math.imul(hash, 0x85ebca6b);
    hash ^= hash >>> 13;
    hash = Math.imul(hash, 0xc2b2ae35);
    hash ^= hash >>> 16;

    return hash >>> 0;
}

module.exports = { fnv1a, seedHash };
