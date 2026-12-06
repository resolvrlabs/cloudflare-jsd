// Builds a census template: every property of a new iframe's window, navigator and document,
// stored as runs of names that share a group, in the browser's order.

const { TARGET_PREFIXES } = require("./order.js");

// Properties whose value differs per solve; src/profile.js fills them in
const VARIABLES = {
    "origin": "origin",
    "screenX": "screenX",
    "screenLeft": "screenX",
    "screenY": "screenY",
    "screenTop": "screenY",
    "outerWidth": "outerWidth",
    "outerHeight": "outerHeight",
    "devicePixelRatio": "devicePixelRatio",
    "n.hardwareConcurrency": "hardwareConcurrency",
    "n.cpuPerformance": "cpuPerformance",
    "n.deviceMemory": "deviceMemory",
    "n.appVersion": "appVersion",
    "n.platform": "platform",
    "n.userAgent": "userAgent",
    "n.language": "language",
    "n.languages": "languages",
    "d.domain": "domain",
    "d.baseURI": "baseURI",
    "d.lastModified": "lastModified",
};

const HEAD_FIELDS = ["browser", "major", "platform", "variant", "build", "paths"];

function buildTemplate({ ordered, groupOf, browser, major, platform, variant, build }) {
    const targets = TARGET_PREFIXES.map((prefix, targetIndex) => {
        const runs = [];

        for (const path of ordered[targetIndex]) {
            const variable = VARIABLES[path] && groupOf.has(path) ? VARIABLES[path] : null;
            const group = variable ? { var: variable } : groupOf.get(path);
            const previous = runs[runs.length - 1];
            const sameRun = previous && (variable ? previous[0].var === variable : previous[0] === group);

            if (sameRun) previous[1].push(path.slice(prefix.length));
            else runs.push([group, [path.slice(prefix.length)]]);
        }

        return { prefix, runs };
    });

    return { browser, major, platform, variant, build, paths: groupOf.size, targets };
}

// The source's own values for those properties, used to check the template rebuilds the source.
// `missing` lists those absent: numeric strings are never recorded, and some browsers lack one.
function valuesOf({ groupOf }) {
    const values = {};
    const missing = [];

    for (const [path, variable] of Object.entries(VARIABLES)) {
        if (!groupOf.has(path)) {
            missing.push(path);
            continue;
        }

        const value = groupOf.get(path);

        if (Object.hasOwn(values, variable) && values[variable] !== value) {
            throw new Error(`${variable}: ${path} has another value than the other path that uses it`);
        }

        values[variable] = value;
    }

    return { values, missing };
}

// Writes one run per line, so a diff of two census files shows exactly what changed
function serialise({ template }) {
    const lines = ["{"];

    for (const field of HEAD_FIELDS) lines.push(` ${JSON.stringify(field)}: ${JSON.stringify(template[field])},`);

    lines.push(' "targets": [');

    for (const [targetIndex, target] of template.targets.entries()) {
        lines.push(`  { "prefix": ${JSON.stringify(target.prefix)}, "runs": [`);

        for (const [runIndex, run] of target.runs.entries()) lines.push(`   ${JSON.stringify(run)}${runIndex < target.runs.length - 1 ? "," : ""}`);

        lines.push(`  ] }${targetIndex < template.targets.length - 1 ? "," : ""}`);
    }

    lines.push(" ]", "}");

    return `${lines.join("\n")}\n`;
}

module.exports = { VARIABLES, buildTemplate, valuesOf, serialise };
