// Paste into a browser's console to collect the census Cloudflare's JSD script would post from it.
// It downloads a file for `node bin/jsd.js census`; docs/census.md has the steps.
//
// Plain ES5 on purpose, so it runs in any browser.

(function () {
    "use strict";

    var TYPEOF_CODES = { object: "o", string: "s", undefined: "u", symbol: "z", number: "n", bigint: "I" };
    var KEY_LIMIT = 4096;

    function keysAlongPrototypeChain(target) {
        var keys = [];

        for (; target !== null; target = Object.getPrototypeOf(target)) keys = keys.concat(Object.keys(target));

        return keys;
    }

    function classify(realm, value) {
        if (value == null) return value === undefined ? "u" : "x";

        var type = typeof value;

        if (type === "object") {
            try {
                if (realm.Promise && value instanceof realm.Promise) {
                    // Handle the rejection so reading the property leaves no console error
                    value["catch"](function () {});

                    return "p";
                }
            } catch (error) {
                // instanceof throws on some exotic objects; those are not promises
            }
        }

        if (realm.Array.isArray(value)) return "a";
        if (realm.Array === value) return "E";
        if (value === true) return "T";
        if (value === false) return "F";

        if (type === "function") {
            return value instanceof realm.Function && realm.Function.prototype.toString.call(value).indexOf("[native code]") > 0 ? "N" : "f";
        }

        return TYPEOF_CODES[type] || "?";
    }

    function sliceKeepingSurrogatePair(text, length) {
        var last = text.charCodeAt(length - 1);
        var next = text.charCodeAt(length);
        var splitsPair = last >= 55296 && last <= 56319 && next >= 56320 && next <= 57343;

        return text.slice(0, splitsPair ? length + 1 : length);
    }

    function joinArrayLimited(realm, list, limit, depth) {
        if (depth > 64) throw new RangeError();

        var joined = "";

        for (var i = 0; i < list.length; i++) {
            var item = list[i];

            if (item == null) {
                item = "";
            } else {
                if (typeof item === "symbol") throw new TypeError();

                item = realm.Array.isArray(item) ? joinArrayLimited(realm, item, limit - joined.length, depth + 1) : realm.String(item);
            }

            item = i === 0 ? item : "," + item;

            if (joined.length + item.length > limit) return joined + sliceKeepingSurrogatePair(item, limit + 1 - joined.length);

            joined += item;
        }

        return joined;
    }

    function groupKeyOf(realm, value) {
        if (realm.Array.isArray(value)) return joinArrayLimited(realm, value, KEY_LIMIT, 0);

        var text = realm.String(value);

        return text.length > KEY_LIMIT ? sliceKeepingSurrogatePair(text, KEY_LIMIT + 1) : text;
    }

    // entries: [path, group key] in the order the script records them. skipped: properties the
    // script leaves out (strings that convert to a number), kept to show they exist.
    function census(realm, target, prefix, entries, skipped) {
        if (target === null || target === undefined) return;

        var keys = keysAlongPrototypeChain(target);

        if (realm.Object.getOwnPropertyNames) keys = keys.concat(realm.Object.getOwnPropertyNames(target));

        if (realm.Array.from && realm.Set) {
            keys = realm.Array.from(new realm.Set(keys));
        } else {
            keys.sort();

            var position = 0;

            while (position < keys.length) {
                if (keys[position + 1] === keys[position]) keys.splice(position + 1, 1);
                else position += 1;
            }
        }

        for (var i = 0; i < keys.length; i++) {
            var path = prefix + keys[i];

            try {
                var value = target[keys[i]];
                var kind = classify(realm, value);

                if (kind !== "n" && kind !== "s" && kind !== "a") entries.push([path, kind]);
                // Only the cookie's type is recorded, never its text
                else if (path === "d.cookie") entries.push([path, kind]);
                else if (kind === "s" && !isNaN(+value)) skipped.push(path);
                else entries.push([path, groupKeyOf(realm, value)]);
            } catch (error) {
                // A property whose getter throws is recorded as present, with no value
                entries.push([path, "i"]);
            }
        }
    }

    function nullableString(value) {
        return value === undefined || value === null ? null : String(value);
    }

    function orNull(value) {
        return value === undefined ? null : value;
    }

    var hostDocument = document;

    if (!hostDocument.body) throw new Error("jsd-census: the page has no body yet, run it again when the page has loaded");
    if (window.isSecureContext === false) console.warn("jsd-census: this page is not a secure context (not https): the browser hides part of its APIs here, the census is not the one a site would get");

    var loaderFrame = hostDocument.createElement("iframe");

    loaderFrame.height = 1;
    loaderFrame.width = 1;
    loaderFrame.style.position = "absolute";
    loaderFrame.style.top = 0;
    loaderFrame.style.left = 0;
    loaderFrame.style.border = "none";
    loaderFrame.style.visibility = "hidden";
    hostDocument.body.appendChild(loaderFrame);

    var entries = [];
    var skipped = [];

    try {
        var loaderDocument = loaderFrame.contentDocument || loaderFrame.contentWindow.document;
        var frame = loaderDocument.createElement("iframe");

        frame.style = "display: none";
        frame.tabIndex = "-1";
        loaderDocument.body.appendChild(frame);

        var realm = frame.contentWindow;

        census(realm, realm, "", entries, skipped);
        census(realm, realm.clientInformation || realm.navigator, "n.", entries, skipped);
        census(realm, frame.contentDocument, "d.", entries, skipped);
        loaderDocument.body.removeChild(frame);
    } catch (error) {
        throw new Error("jsd-census: the census failed, nothing was collected: " + String(error && error.stack ? error.stack : error));
    } finally {
        hostDocument.body.removeChild(loaderFrame);
    }

    var hostNavigator = navigator;
    var userAgentData = hostNavigator.userAgentData || null;
    var brands = userAgentData && userAgentData.brands
        ? Array.prototype.map.call(userAgentData.brands, function (entry) { return { brand: entry.brand, version: entry.version }; })
        : [];
    var languages = hostNavigator.languages ? Array.prototype.slice.call(hostNavigator.languages) : [];

    var result = {
        format: "jsd-census-entries/1",
        collectedAt: new Date().toISOString(),
        page: location.origin + location.pathname,
        secureContext: orNull(window.isSecureContext),
        userAgent: hostNavigator.userAgent,
        platform: nullableString(hostNavigator.platform),
        vendor: nullableString(hostNavigator.vendor),
        uaData: userAgentData ? { brands: brands, mobile: userAgentData.mobile, platform: userAgentData.platform } : null,
        language: nullableString(hostNavigator.language),
        languages: languages,
        hardwareConcurrency: orNull(hostNavigator.hardwareConcurrency),
        deviceMemory: orNull(hostNavigator.deviceMemory),
        maxTouchPoints: orNull(hostNavigator.maxTouchPoints),
        devicePixelRatio: window.devicePixelRatio,
        timezoneOffset: new Date().getTimezoneOffset(),
        screen: { width: screen.width, height: screen.height, availWidth: screen.availWidth, availHeight: screen.availHeight, colorDepth: screen.colorDepth },
        window: { outerWidth: window.outerWidth, outerHeight: window.outerHeight, innerWidth: window.innerWidth, innerHeight: window.innerHeight, screenX: window.screenX, screenY: window.screenY },
        skipped: skipped,
        entries: entries
    };

    var userAgent = hostNavigator.userAgent;

    var versionOf = function (pattern) {
        var match = userAgent.match(pattern);

        return match ? match[1] : "";
    };

    // Edge and Opera also say "Chrome", and Chrome says "Safari", so the narrower tests come first
    var browser = /Edg\//.test(userAgent) ? "edge" + versionOf(/Edg\/(\d+)/)
        : /OPR\//.test(userAgent) ? "opera" + versionOf(/OPR\/(\d+)/)
        : /Firefox\//.test(userAgent) ? "firefox" + versionOf(/Firefox\/(\d+)/)
        : /Chrome\//.test(userAgent) ? "chrome" + versionOf(/Chrome\/(\d+)/)
        : /Safari\//.test(userAgent) ? "safari" + versionOf(/Version\/(\d+)/)
        : "browser";

    var system = /iPhone|iPad|iPod/.test(userAgent) ? "ios"
        : /Android/.test(userAgent) ? "android"
        : /Windows/.test(userAgent) ? "windows"
        : /Mac OS X|Macintosh/.test(userAgent) ? "macos"
        : /Linux|CrOS/.test(userAgent) ? "linux"
        : "os";

    var fileName = "jsd-census-" + browser + "-" + system + ".json";
    var fileText = JSON.stringify(result);

    window.__jsdCensus = fileText;

    try {
        var link = hostDocument.createElement("a");

        link.href = URL.createObjectURL(new Blob([fileText], { type: "application/json" }));
        link.download = fileName;
        hostDocument.body.appendChild(link);
        link.click();
        hostDocument.body.removeChild(link);
    } catch (error) {
        console.warn("jsd-census: no download (" + error + "), use copy(__jsdCensus)");
    }

    console.log("jsd-census: " + entries.length + " properties (" + skipped.length + " numeric strings left out) -> " + fileName + "; the same text is in __jsdCensus");

    return fileName;
})();
