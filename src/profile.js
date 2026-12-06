// The values a census needs from this solve: window, device, clock, languages and page. The seed
// is any text that stays the same for one browser profile; it makes every chosen value stable.

const { seedHash } = require("./hash.js");
const { browserOf } = require("./identity.js");

// Common primary-screen sizes, by platform; windows are placed inside them, not maximized
const MAC_SCREENS = [[1440, 900], [1512, 982], [1728, 1117], [1680, 1050], [1920, 1080], [2560, 1440]];
const WINDOWS_SCREENS = [[1920, 1080], [1920, 1080], [1536, 864], [1366, 768], [2560, 1440], [1600, 900]];
// Listing 8 twice makes an 8-core machine as likely as the other two together
const CORE_COUNTS = [8, 8, 12, 16];
const DEVICE_MEMORY = 8;
// navigator.cpuPerformance was 3 on measured machines of 4 and 8 cores, 4 on those of 12 and up
const CORES_FOR_HIGH_TIER = 12;
// The one phone an Android census was taken on. Chrome's user-agent on Android names no model
// ("Android 10; K"), so every Android identity is this phone and the seed changes none of it. The
// browser fills the screen: the window is at 0, 0 and as large as the screen in CSS pixels.
const ANDROID_PHONE = { screenX: 0, screenY: 0, outerWidth: 412, outerHeight: 915, devicePixelRatio: 2.625, hardwareConcurrency: 9, cpuPerformance: 3 };

const MAC = /Macintosh|Mac OS X/;

function seedNumber(seed) {
    return seedHash(String(seed ?? ""));
}

function pick(list, seed, salt) {
    return list[seedHash(`${salt}:${seed}`) % list.length];
}

function navigatorPlatformOf({ userAgent }) {
    if (/Windows/.test(userAgent)) return "Win32";
    if (MAC.test(userAgent)) return "MacIntel";
    // A 64-bit Android phone: Chrome reports the kernel's 32-bit compatible name
    if (/Android/.test(userAgent)) return "Linux armv81";

    return "Linux x86_64";
}

function languagesOf({ acceptLanguage }) {
    const tags = String(acceptLanguage || "").split(",").map((part) => part.split(";")[0].trim()).filter(Boolean);

    return tags.length > 0 ? tags : ["en-US", "en"];
}

// The wall-clock parts of `now` in `timeZone` (an IANA name), or null when the zone is empty or
// unknown to this runtime.
function wallClock({ now, timeZone }) {
    if (typeof timeZone !== "string" || timeZone === "") return null;

    try {
        const format = new Intl.DateTimeFormat("en-US", {
            timeZone,
            hourCycle: "h23",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
        });

        const parts = format.formatToParts(now);
        const read = (type) => parts.find((part) => part.type === type).value;

        return {
            month: read("month"),
            day: read("day"),
            year: read("year"),
            hour: read("hour"),
            minute: read("minute"),
            second: read("second"),
        };
    } catch {
        return null;
    }
}

// document.lastModified of an about:blank document is the browser's current local time. It is
// written in `timeZone` (the exit IP's) when given, else in this machine's zone.
function lastModified({ now, timeZone = "" }) {
    const clock = wallClock({ now, timeZone });

    if (clock) return `${clock.month}/${clock.day}/${clock.year} ${clock.hour}:${clock.minute}:${clock.second}`;

    const twoDigits = (value) => String(value).padStart(2, "0");
    const date = `${twoDigits(now.getMonth() + 1)}/${twoDigits(now.getDate())}/${now.getFullYear()}`;
    const time = `${twoDigits(now.getHours())}:${twoDigits(now.getMinutes())}:${twoDigits(now.getSeconds())}`;

    return `${date} ${time}`;
}

// The census groups properties by value, so no two window numbers may be equal: a match would
// merge their groups into something no browser produces.
function windowOf({ seed, mac }) {
    const number = seedNumber(seed);
    const [screenWidth, screenHeight] = pick(mac ? MAC_SCREENS : WINDOWS_SCREENS, seed, "screen");

    const screenX = 40 + (number % 121);
    let screenY = 40 + ((number >>> 8) % 121);

    if (screenY === screenX) screenY += 1;

    let outerWidth = screenWidth - screenX - 60 - ((number >>> 16) % 80);
    const outerHeight = screenHeight - screenY - 70 - ((number >>> 24) % 60);

    if (outerWidth === outerHeight) outerWidth -= 1;

    return { screenX, screenY, outerWidth, outerHeight };
}

function buildProfile({
    pageUrl,
    baseUrl = "",
    userAgent: givenUserAgent,
    navigatorPlatform = "",
    acceptLanguage = "",
    timeZone = "",
    seed = "",
    now = new Date(),
}) {
    const page = new URL(pageUrl);
    const userAgent = String(givenUserAgent || "");
    const mac = MAC.test(userAgent);

    const agent = browserOf({ userAgent });

    let device;

    if (agent.platform === "Android") {
        device = ANDROID_PHONE;
    } else {
        const hardwareConcurrency = pick(CORE_COUNTS, seed, "cores");

        device = {
            ...windowOf({ seed, mac }),
            devicePixelRatio: mac ? 2 : 1,
            hardwareConcurrency,
            cpuPerformance: hardwareConcurrency >= CORES_FOR_HIGH_TIER ? 4 : 3,
        };
    }

    const languages = languagesOf({ acceptLanguage });

    return {
        origin: page.origin,
        domain: page.hostname,
        baseURI: baseUrl || page.href,
        screenX: device.screenX,
        screenY: device.screenY,
        outerWidth: device.outerWidth,
        outerHeight: device.outerHeight,
        devicePixelRatio: device.devicePixelRatio,
        hardwareConcurrency: device.hardwareConcurrency,
        cpuPerformance: device.cpuPerformance,
        deviceMemory: DEVICE_MEMORY,
        userAgent,
        appVersion: userAgent.replace(/^Mozilla\//, ""),
        platform: navigatorPlatform || navigatorPlatformOf({ userAgent }),
        language: languages[0],
        languages: languages.join(","),
        lastModified: lastModified({ now, timeZone }),
        // Not a census value: it picks between census variants
        seed: String(seed ?? ""),
    };
}

module.exports = { buildProfile };
