// ============================================================
// COURSE COLOURS — every student page takes the colour of the student's course
// (A1 orange, A2 green, DELF A2 indigo, B1 raspberry). Without a course: the site's blue.
// The CSS files use rgb(var(--brand-rgb, 0, 85, 165)) etc.: the numbers after the comma
// are the normal blue, used when no course colour is set.
// ============================================================
(function () {
    // each colour as "R, G, B"
    const T = {
        //            main           bright          dark            deep (backgrounds)  ink (dark text)  soft            light           lighter
        blue:   { brand: "0, 85, 165",  bright: "0, 119, 230", dark: "0, 63, 125",  deep: "8, 44, 85",    ink: "8, 44, 85",   soft: "147, 197, 253", light: "234, 242, 251", lighter: "244, 248, 253",
                  color: "#0055a5", gradient: "linear-gradient(135deg, #004280 0%, #0072ce 100%)" },
        orange: { brand: "229, 114, 0", bright: "245, 163, 0", dark: "196, 90, 0",  deep: "176, 80, 0",   ink: "92, 42, 0",   soft: "251, 201, 138", light: "255, 239, 219", lighter: "255, 248, 238",
                  color: "#ef8500", gradient: "linear-gradient(135deg, #e86f00 0%, #f5a300 100%)" },
        green:  { brand: "0, 135, 81",  bright: "0, 168, 101", dark: "0, 107, 64",  deep: "0, 77, 46",    ink: "0, 61, 36",   soft: "134, 214, 177", light: "227, 245, 236", lighter: "242, 250, 246",
                  color: "#008751", gradient: "linear-gradient(135deg, #004d2e 0%, #008751 100%)" },
        indigo: { brand: "59, 81, 216", bright: "91, 111, 240", dark: "42, 59, 176", deep: "29, 37, 112",  ink: "22, 29, 87",  soft: "165, 177, 247", light: "232, 235, 252", lighter: "244, 245, 254",
                  color: "#3b51d8", gradient: "linear-gradient(135deg, #1d2570 0%, #3b51d8 100%)" },
        raspberry: { brand: "176, 18, 104", bright: "214, 42, 133", dark: "138, 14, 82", deep: "77, 0, 40", ink: "61, 0, 32", soft: "240, 160, 202", light: "251, 230, 241", lighter: "253, 243, 248",
                  color: "#b01268", gradient: "linear-gradient(135deg, #4d0028 0%, #b01268 100%)" }
    };
    const COURSES = {
        "A1 - სასაუბრო კურსი": "orange",
        "A2 - სასაუბრო კურსი": "green",
        "DELF A2 - კურსი": "indigo",
        "A2 - DELF კურსი": "indigo",
        "DELF B1 - კურსი": "raspberry",
        "B1 - DELF კურსი": "raspberry",
        "B1 - სასაუბრო კურსი": "raspberry"
    };
    const KEY = "ouispeak-course-theme";

    function themeOf(course) {
        const c = String(course || "").trim();
        if (COURSES[c]) return COURSES[c];
        // same course written a little differently
        const u = c.toUpperCase();
        if (u.includes("B1")) return "raspberry";
        if (u.includes("DELF") && u.includes("A2")) return "indigo";
        if (u.includes("A2")) return "green";
        if (u.includes("A1")) return "orange";
        return "blue";
    }
    function apply(name) {
        const t = T[name] || T.blue, s = document.documentElement.style;
        ["brand", "bright", "dark", "deep", "ink", "soft", "light", "lighter"].forEach(k =>
            s.setProperty(k === "brand" ? "--brand-rgb" : "--brand-" + k + "-rgb", t[k]));
        s.setProperty("--course-color", t.color);
        s.setProperty("--course-gradient", t.gradient);
        document.documentElement.dataset.courseTheme = name;
    }
    window.ouiCourseTheme = { themeOf, apply, set: course => { const n = themeOf(course); apply(n); try { localStorage.setItem(KEY, n); } catch (e) {} } };

    // 1) at once, the colour remembered on this device (no blue flash)
    try { const saved = localStorage.getItem(KEY); if (saved && T[saved]) apply(saved); } catch (e) {}

    // 2) then the student's real course from the database
    //    (reads the login saved by Supabase on this device; no second Supabase client, so the login is never disturbed)
    async function refresh() {
        try {
            if (typeof SUPABASE_URL === "undefined") return;
            const ref = SUPABASE_URL.replace(/^https?:\/\//, "").split(".")[0];
            const raw = localStorage.getItem("sb-" + ref + "-auth-token");
            const ses = raw ? JSON.parse(raw) : null;
            const email = ses && ses.user && ses.user.email, token = ses && ses.access_token;
            if (!email || !token) { apply("blue"); try { localStorage.removeItem(KEY); } catch (e) {} return; }
            const r = await fetch(SUPABASE_URL + "/rest/v1/Students?select=course&email=eq." + encodeURIComponent(email),
                { headers: { apikey: SUPABASE_ANON_KEY, Authorization: "Bearer " + token } });
            if (!r.ok) return;
            const rows = await r.json();
            if (rows && rows[0]) window.ouiCourseTheme.set(rows[0].course);
        } catch (e) { /* keep the remembered colour */ }
    }
    if (document.readyState === "complete") refresh(); else window.addEventListener("load", refresh);
})();
