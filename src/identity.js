// Reads a user-agent into the terms the stored censuses use: browser, major version, platform.

const MOBILE = /iPhone|iPad|iPod|Android|\bMobile\b/;
const ANDROID = /Android/;
const PHONE = /\bMobile\b/;
const WINDOWS = /Windows/;
const MACINTOSH = /Macintosh/;
const CHROME_VERSION = /\bChrome\/(\d+)\./;
// Other browsers that say "Chrome" in their user-agent, and an Android WebView ("; wv)"); there
// is no census for any of them
const OTHER_CHROMIUM = /\b(?:Edg|EdgA|OPR|SamsungBrowser|YaBrowser|UCBrowser|DuckDuckGo)\/|; wv\)/;

// { browser, major, platform, mobile }. browser is "Chrome" or "", and platform is "" when no
// census covers it.
// The one mobile platform is Android, and only on a phone: Chrome on a tablet leaves "Mobile" out
// of its user-agent, and there is no tablet census.
function browserOf({ userAgent }) {
    const text = String(userAgent || "");
    const mobile = MOBILE.test(text);
    let platform = "";

    if (ANDROID.test(text)) {
        if (PHONE.test(text)) platform = "Android";
    } else if (!mobile) {
        if (WINDOWS.test(text)) platform = "Windows";
        else if (MACINTOSH.test(text)) platform = "macOS";
    }

    const chrome = OTHER_CHROMIUM.test(text) ? null : text.match(CHROME_VERSION);
    if (chrome) return { browser: "Chrome", major: Number(chrome[1]), platform, mobile };

    return { browser: "", major: 0, platform, mobile };
}

module.exports = { browserOf };
