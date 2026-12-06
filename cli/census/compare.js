// Compares two census templates: properties added, removed, or moved to another group.

// Maps each property path to its group, writing a filled-in value as <name>
function flatten({ template }) {
    const flat = new Map();

    for (const target of template.targets) {
        for (const [group, names] of target.runs) {
            for (const name of names) flat.set(target.prefix + name, typeof group === "string" ? JSON.stringify(group) : `<${group.var}>`);
        }
    }

    return flat;
}

// { added, removed, moved, before, now, differences }: paths only in `template`, paths only in
// `stored`, and paths in both under different groups.
function compare({ stored, template }) {
    const before = flatten({ template: stored });
    const now = flatten({ template });

    const added = [...now.keys()].filter((path) => !before.has(path));
    const removed = [...before.keys()].filter((path) => !now.has(path));
    const moved = [...now.keys()].filter((path) => before.has(path) && before.get(path) !== now.get(path));

    return { added, removed, moved, before, now, differences: added.length + removed.length + moved.length };
}

module.exports = { flatten, compare };
