// Puts every property of a census in the browser's order. A collected file records that order;
// for a capture it is rebuilt from the groups' order plus the hints below.

// The three objects a census covers, in order: window, navigator, document
const TARGET_PREFIXES = ["", "n.", "d."];

// Orderings a capture cannot show but a census depends on when a value moves between groups.
// They are Chrome's, so only a Chrome capture can be read.
const CHROME_ORDER_HINTS = [
    ["length", "innerWidth", "innerHeight", "scrollX", "pageXOffset", "scrollY", "pageYOffset", "screenX", "screenY", "outerWidth", "outerHeight", "devicePixelRatio", "screenLeft", "screenTop", "TEMPORARY", "PERSISTENT"],
    ["n.maxTouchPoints", "n.hardwareConcurrency", "n.cpuPerformance", "n.deviceMemory"],
];

const INDEX_KEY = /^(?:0|[1-9]\d*)$/;
const MAX_ARRAY_INDEX = 4294967295;

function targetOf(path) {
    if (path.startsWith("n.")) return 1;
    if (path.startsWith("d.")) return 2;

    return 0;
}

// Integer-like keys come first in a JS object whatever order they were added in, so their
// position says nothing about the browser's order
function isIndexKey(key) {
    return INDEX_KEY.test(key) && Number(key) < MAX_ARRAY_INDEX;
}

function constraintsOf({ groups, orderHints }) {
    const keys = Object.keys(groups);
    const groupOf = new Map();

    for (const key of keys) {
        for (const path of groups[key]) {
            if (groupOf.has(path)) throw new Error(`${path} is in two groups`);

            groupOf.set(path, key);
        }
    }

    const mustFollow = new Map();
    const waitingOn = new Map();

    for (const path of groupOf.keys()) {
        mustFollow.set(path, new Set());
        waitingOn.set(path, 0);
    }

    const addEdge = (first, second) => {
        if (!groupOf.has(first) || !groupOf.has(second) || targetOf(first) !== targetOf(second)) return;
        if (mustFollow.get(first).has(second)) return;

        mustFollow.get(first).add(second);
        waitingOn.set(second, waitingOn.get(second) + 1);
    };

    for (const key of keys) {
        const paths = groups[key];

        for (let i = 1; i < paths.length; i++) {
            if (targetOf(paths[i - 1]) > targetOf(paths[i])) {
                throw new Error(`group ${JSON.stringify(key)} lists ${paths[i]} after ${paths[i - 1]}: not window, navigator, document`);
            }

            addEdge(paths[i - 1], paths[i]);
        }
    }

    const created = keys.filter((key) => !isIndexKey(key)).map((key) => groups[key][0]);

    for (let i = 1; i < created.length; i++) {
        if (targetOf(created[i - 1]) > targetOf(created[i])) throw new Error(`group order: ${created[i]} after ${created[i - 1]}`);

        addEdge(created[i - 1], created[i]);
    }

    for (const chain of orderHints) {
        const presentPaths = chain.filter((path) => groupOf.has(path));

        for (let i = 1; i < presentPaths.length; i++) addEdge(presentPaths[i - 1], presentPaths[i]);
    }

    return { keys, groupOf, mustFollow, waitingOn, groupIndex: new Map(keys.map((key, index) => [key, index])) };
}

// A topological sort that stays in the current group while it can, so the written template has
// long runs of names rather than one name per run.
function orderFromConstraints({ groupOf, mustFollow, waitingOn, groupIndex }) {
    const ordered = [[], [], []];
    const ready = [...groupOf.keys()].filter((path) => waitingOn.get(path) === 0);
    let lastPath = null;

    const sameRun = (path) => lastPath !== null && groupOf.get(path) === groupOf.get(lastPath) && targetOf(path) === targetOf(lastPath);

    const comesFirst = (first, second) => {
        if (targetOf(first) !== targetOf(second)) return targetOf(first) < targetOf(second);

        return groupIndex.get(groupOf.get(first)) < groupIndex.get(groupOf.get(second));
    };

    while (ready.length > 0) {
        let pickedIndex = ready.findIndex(sameRun);

        if (pickedIndex < 0) {
            pickedIndex = 0;

            for (let i = 1; i < ready.length; i++) {
                if (comesFirst(ready[i], ready[pickedIndex])) pickedIndex = i;
            }
        }

        const [path] = ready.splice(pickedIndex, 1);

        ordered[targetOf(path)].push(path);
        lastPath = path;

        for (const next of mustFollow.get(path)) {
            waitingOn.set(next, waitingOn.get(next) - 1);

            if (waitingOn.get(next) === 0) ready.push(next);
        }
    }

    return ordered;
}

function orderFromRecorded({ recorded, orderHints }) {
    const ordered = [[], [], []];

    for (const path of recorded) ordered[targetOf(path)].push(path);

    // Captures are ordered with these hints, so a browser's real order must agree with them;
    // otherwise censuses read from its captures would be ordered wrongly
    const position = new Map(recorded.map((path, index) => [path, index]));

    for (const chain of orderHints) {
        const presentPaths = chain.filter((path) => position.has(path));

        for (let i = 1; i < presentPaths.length; i++) {
            if (position.get(presentPaths[i - 1]) > position.get(presentPaths[i])) {
                throw new Error(`this browser lists ${presentPaths[i]} before ${presentPaths[i - 1]}: the order hints are wrong for it`);
            }
        }
    }

    return ordered;
}

// { ordered: [window paths, navigator paths, document paths], groupOf, keys }
function totalOrder({ groups, recorded, orderHints }) {
    const constraints = constraintsOf({ groups, orderHints });
    const ordered = recorded ? orderFromRecorded({ recorded, orderHints }) : orderFromConstraints(constraints);

    const placed = ordered[0].length + ordered[1].length + ordered[2].length;

    if (placed !== constraints.groupOf.size) {
        throw new Error(`the order hints contradict the source (${constraints.groupOf.size - placed} paths in a cycle): the engine's order changed, correct the order hints`);
    }

    return { ordered, groupOf: constraints.groupOf, keys: constraints.keys };
}

module.exports = { TARGET_PREFIXES, CHROME_ORDER_HINTS, totalOrder };
