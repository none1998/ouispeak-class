// ============================================================
// "Ma vie à Paris" — 30 days in Paris, one day per real day (~10 minutes).
// Story + Day 1: mavie-story.js. Days 2–30: written by the AI (Gemini, via the Supabase function
// "gemini-delf") from the story plan + the student's own earlier choices (flags), in 3 parts
// (morning / afternoon / evening), saved on this device so a day never changes.
// Choices (always logical, French only — no translations in the game): ok / rude (too familiar) / decision.
// A decision with consequences shows "ამ გადაწყვეტილებას შესაბამისი შედეგები მოჰყვება!"
// and comes back later as "შენი გადაწყვეტილების შედეგი".
// Progress (small) is saved in the account (user_metadata.mavie) + this device.
// Days open one after the other right away (no waiting). Test link: games.html?mavie=reset (start again)
// Needs: _supabase (games.js), SUPABASE_URL / SUPABASE_ANON_KEY (config.js), mavie-story.js
// ============================================================
(function () {
    "use strict";
    const S = window.MAVIE_STORY;
    const SUPA = typeof SUPABASE_URL !== "undefined" ? SUPABASE_URL : "";
    const ANON = typeof SUPABASE_ANON_KEY !== "undefined" ? SUPABASE_ANON_KEY : "";
    const GEMINI = SUPA + "/functions/v1/gemini-delf";
    const CHATGPT = SUPA + "/functions/v1/openai-chat";
    const GEMINI_TRIES = [["gemini-flash-latest", "low"], ["gemini-flash-latest", "off"], ["gemini-flash-lite-latest", "off"]];
    const CHATGPT_MODELS = ["gpt-6-luna", "gpt-4.1-mini"];
    const DAYS = 30, PARTS = 3;
    const READY = S.READY || 1;                       // days written so far
    // hand-written days (S.DAY1, S.DAY2, ... from mavie-story.js)
    const SCRIPTS = {};
    for (let d = 1; d <= 30; d++) if (Array.isArray(S["DAY" + d])) SCRIPTS[d] = S["DAY" + d];
    const AI_DAYS = false;                            // the AI writes no days in this version
    // title, end place/time/picture can depend on the path: "{flag:A|B}"
    const planOf = d => {
        const p = S.PLAN[d - 1] || { d, title: "Bientôt…", flags: {} };
        return Object.assign({}, p, { title: fill(p.title), endPlace: p.endPlace && fill(p.endPlace), endTime: p.endTime && fill(p.endTime), endImage: p.endImage && fill(p.endImage) });
    };
    const CONSEQ = "ამ გადაწყვეტილებას შესაბამისი შედეგები მოჰყვება!";

    const $ = (sel, el) => (el || document).querySelector(sel);
    const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

    let root = null, uid = null, st = null, run = null, firstName = "", level = "A2";
    const scripts = {};      // "day|part" → { scenes, journal, recap }
    const pending = {};      // "day|part" → Promise

    // ---------- small helpers ----------
    function todayKey(d) {
        d = d || new Date();
        return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    }
    const LS = k => "mavie|" + uid + "|" + k;
    function lsGet(k, fb) { try { const v = localStorage.getItem(LS(k)); return v ? JSON.parse(v) : fb; } catch (e) { return fb; } }
    function lsSet(k, v) { try { localStorage.setItem(LS(k), JSON.stringify(v)); } catch (e) { /* full: ignore */ } }
    function lsDel(k) { try { localStorage.removeItem(LS(k)); } catch (e) {} }
    function fem() { return st && st.g === "f"; }
    // {g:for a man|for a woman}  {e}  {name}
    function fill(t) {
        return String(t ?? "")
            .replace(/\{g:([^|}]*)\|([^}]*)\}/g, (m, a, b) => fem() ? b : a)
            .replace(/\{e\}/g, fem() ? "e" : "")
            .replace(/\{name\}/g, (S.HERO && S.HERO.name.split(" ")[0]) || "Pauline")
            // {flag:A|B} → A if that choice was made, otherwise B (e.g. {cancel_chloe:Catherine|Chloé})
            .replace(/\{([a-z_]+):([^|}]*)\|([^}]*)\}/g, (m, f, a, b) => has(f) ? a : b);
    }
    // journal text → HTML: **bold**, empty line = new paragraph
    function richText(t) {
        return String(t || "").split(/\n\s*\n/).map(p => "<p>" + esc(p.trim()).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>") + "</p>").join("");
    }
    // relationship: a new person starts at 2 hearts, each +1 / -1 adds or removes a heart (0 to 5).
    // Drawn with icons (an ❤ emoji is always red on iPhone, so the "empty" hearts looked full).
    function hearts(v) {
        const n = clamp(2 + Math.round(v || 0), 0, 5);
        return Array.from({ length: 5 }, (_, i) => `<i class="fa-solid fa-heart mv-h ${i < n ? "mv-h-on" : "mv-h-off"}"></i>`).join("") +
            `<span class="mv-h-n">${n}/5</span>`;
    }
    function levelOf(course) {
        const c = String(course || "").toUpperCase();
        return c.includes("B1") ? "B1" : c.includes("A1") ? "A1" : "A2";
    }

    // ---------- state (small: saved in the account too) ----------
    function freshState() { return { v: 2, day: 1, last: "", flags: {}, rel: {}, ok: 0, rude: 0, g: "f", met: {}, places: {}, done: 0, started: false }; }
    // a step that needs the internet never blocks the game: after `ms` it gives up
    const withTimeout = (pr, ms) => Promise.race([pr, new Promise(res => setTimeout(() => res({ data: null, timedOut: true }), ms))]);
    async function loadState() {
        const { data } = (await withTimeout(_supabase.auth.getSession(), 6000).catch(() => null)) || {};
        let user = data && data.session && data.session.user;
        // the latest copy from the server (the copy inside the session on this device can be old)
        try { const { data: fresh } = (await withTimeout(_supabase.auth.getUser(), 5000)) || {}; if (fresh && fresh.user) user = fresh.user; } catch (e) {}
        uid = user ? user.id : "guest";
        tester = await isTester(user && user.email);
        const remote = (user && user.user_metadata && user.user_metadata.mavie) || null;
        const local = lsGet("state", null);
        // the copy with the most recent restart / replay wins; otherwise the most advanced one (another device may be ahead)
        const pick = [remote, local].filter(x => x && x.v === 2).sort((a, b) => ((b.resetAt || 0) - (a.resetAt || 0)) || (b.done - a.done) || String(b.last).localeCompare(String(a.last)))[0];
        st = Object.assign(freshState(), pick || {});
        if (!pick) { lsDel("run"); lsSet("journal", {}); lsSet("recap", {}); }   // the old story (v1) is forgotten
        st.g = "f";
        try {
            const { data: s } = (await withTimeout(_supabase.from("Students").select("firstName, course").eq("auth_id", uid).maybeSingle(), 5000)) || {};
            if (s) { firstName = String(s.firstName || "").trim(); level = levelOf(s.course); }
        } catch (e) {}
        st.places = st.places || {}; st.met = st.met || {};
        // test switches (own account only)
        const q = new URLSearchParams(location.search).get("mavie");
        if (q === "reset") { st = freshState(); allowLess = true; lsDel("run"); lsSet("journal", {}); lsSet("recap", {}); await saveState(true); }
        lsDel("run");   // half-played days saved by the older version are forgotten
    }
    let remoteTimer = null;
    let allowLess = false;   // true only for a real restart ("Supprimer")
    // the teacher's TEST account: replay any episode + change the big choices without replaying.
    // Only the SHA-256 fingerprint of the e-mail is written here (the address itself stays private).
    const TESTER = "8cc36f90043cd4f8b9f54db6c401c37c6d3f8e5860c5dcf8daaeb5a086c3315c";
    let tester = false;
    async function isTester(email) {
        try {
            if (!email || !(window.crypto && crypto.subtle)) return false;
            const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(email).trim().toLowerCase()));
            return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("") === TESTER;
        } catch (e) { return false; }
    }
    async function saveState(now) {
        lsSet("state", st);
        const push = async () => {
            try {
                if (uid === "guest") return;
                if (!allowLess) {
                    // the account already has MORE progress (another device)? keep it, don't erase it
                    const { data: fresh } = await _supabase.auth.getUser();
                    const remote = fresh && fresh.user && fresh.user.user_metadata && fresh.user.user_metadata.mavie;
                    const newerReset = remote && (remote.resetAt || 0) > (st.resetAt || 0);
                    const sameReset = remote && (remote.resetAt || 0) === (st.resetAt || 0);
                    if (remote && remote.v === 2 && (newerReset || (sameReset && (remote.done || 0) > (st.done || 0)))) {
                        st = Object.assign(freshState(), remote);
                        lsSet("state", st);
                        return;
                    }
                }
                allowLess = false;
                await _supabase.auth.updateUser({ data: { mavie: st } });
            } catch (e) { /* device copy is enough */ }
        };
        clearTimeout(remoteTimer);
        if (now) await push(); else remoteTimer = setTimeout(push, 1500);
    }

    // ============================================================
    // ART — Paris backgrounds (SVG, colours from CSS variables per time of day)
    // ============================================================
    const EIFFEL = '<path d="M0 0 L3 0 L8 46 L15 46 L19 68 L11 68 L8 58 L-5 58 L-8 68 L-16 68 L-12 46 L-5 46 Z" />';
    const DOME = '<path d="M-14 0 Q-14 -20 0 -24 Q14 -20 14 0 Z"/><rect x="-2" y="-32" width="4" height="9"/><path d="M-30 0 Q-30 -10 -22 -12 Q-14 -10 -14 0 Z"/><path d="M14 0 Q14 -10 22 -12 Q30 -10 30 0 Z"/><rect x="-34" y="0" width="68" height="16"/>';
    function sky(extra) {
        return `<rect width="400" height="225" fill="url(#mvSky)"/>
            <circle class="mv-sun" cx="320" cy="48" r="22" fill="var(--sun)"/>
            <g class="mv-stars">${[[40, 20], [90, 45], [150, 15], [210, 38], [270, 22], [360, 30], [120, 70], [300, 75]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.2" fill="#fff"/>`).join("")}</g>
            ${extra || ""}`;
    }
    function roofs(y, fillVar) {
        let d = `M0 225 L0 ${y}`;
        for (let x = 0; x <= 400; x += 40) {
            const h = y - ((x * 7) % 23);
            d += ` L${x} ${h} L${x + 8} ${h - 8} L${x + 26} ${h - 8} L${x + 34} ${h} L${x + 34} ${h - 14} L${x + 38} ${h - 14} L${x + 38} ${h}`;
        }
        return `<path d="${d} L400 225 Z" fill="var(${fillVar})"/>`;
    }
    function windows(x0, y0, cols, rows, w, h, gx, gy) {
        let s = "";
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
            const lit = ((r * 3 + c * 5) % 4) !== 0;
            s += `<rect x="${x0 + c * gx}" y="${y0 + r * gy}" width="${w}" height="${h}" rx="1.5" fill="var(${lit ? "--win" : "--win-off"})"/>`;
        }
        return s;
    }
    const ART = {
        rue: () => sky(`<g fill="var(--far)" transform="translate(70 120)">${DOME}</g>`) +
            `<rect x="0" y="60" width="130" height="165" fill="var(--wall)"/><rect x="0" y="52" width="130" height="10" fill="var(--roof)"/>
             ${windows(12, 75, 4, 4, 18, 24, 30, 34)}
             <rect x="270" y="50" width="130" height="175" fill="var(--wall2)"/><rect x="270" y="42" width="130" height="10" fill="var(--roof)"/>
             ${windows(282, 66, 4, 4, 18, 24, 30, 34)}
             <path d="M140 225 L180 150 L220 150 L260 225 Z" fill="var(--ground)"/>
             <rect x="246" y="96" width="4" height="100" fill="var(--dark)"/><circle class="mv-lamp" cx="248" cy="94" r="7" fill="var(--lamp)"/>
             <path d="M278 150 L392 150 L384 164 L286 164 Z" fill="#b3363b"/><path d="M286 164 L384 164" stroke="#fff" stroke-width="3" stroke-dasharray="8 8"/>`,
        appart: () => `<rect width="400" height="225" fill="var(--in1)"/>
            <path d="M0 0 L400 0 L400 40 L0 110 Z" fill="var(--in2)"/>
            <g transform="translate(150 22)"><path d="M0 0 L110 0 L110 80 L0 80 Z" fill="url(#mvSky)"/>${roofs(78, "--roof").replace(/M0 225/, "M0 80").replace(/L400 225/, "L110 80")}
            <rect x="53" y="0" width="4" height="80" fill="var(--frame)"/><rect x="0" y="38" width="110" height="4" fill="var(--frame)"/><rect x="0" y="0" width="110" height="80" fill="none" stroke="var(--frame)" stroke-width="6"/></g>
            <rect x="20" y="150" width="140" height="45" rx="8" fill="#e8d5c4"/><rect x="20" y="140" width="40" height="22" rx="6" fill="#fff"/><rect x="20" y="186" width="140" height="10" fill="#8a6a55"/>
            <rect x="290" y="140" width="80" height="8" fill="#8a6a55"/><rect x="300" y="148" width="6" height="50" fill="#8a6a55"/><rect x="354" y="148" width="6" height="50" fill="#8a6a55"/>
            <rect x="318" y="118" width="14" height="22" rx="3" fill="#a3734f"/><path d="M325 118 q-8 -20 0 -30 q8 10 0 30" fill="#8b7bb8"/><circle class="mv-lamp" cx="345" cy="130" r="9" fill="var(--lamp)"/>
            <rect y="196" width="400" height="29" fill="#9c7a63"/>`,
        escalier: () => `<rect width="400" height="225" fill="var(--in1)"/>
            <rect x="40" y="0" width="70" height="225" fill="var(--in2)"/><rect x="300" y="0" width="60" height="225" fill="var(--in2)"/>
            ${[0, 1, 2, 3, 4, 5, 6].map(i => `<rect x="${130 + i * 20}" y="${200 - i * 26}" width="${140 - i * 4}" height="10" rx="2" fill="#8a6a55"/>`).join("")}
            <path d="M130 190 Q200 120 280 40" stroke="#5c4033" stroke-width="5" fill="none"/>
            ${[0, 1, 2, 3, 4, 5].map(i => `<rect x="${140 + i * 24}" y="${172 - i * 26}" width="3" height="24" fill="#5c4033"/>`).join("")}
            <rect x="55" y="30" width="40" height="60" rx="3" fill="url(#mvSky)" stroke="var(--frame)" stroke-width="4"/>
            <circle class="mv-lamp" cx="330" cy="40" r="10" fill="var(--lamp)"/><rect x="329" y="0" width="2" height="30" fill="#333"/>`,
        cafe: () => `<rect width="400" height="225" fill="var(--in1)"/>
            <rect x="20" y="20" width="200" height="120" rx="6" fill="url(#mvSky)"/>${'<rect x="20" y="20" width="200" height="120" rx="6" fill="none" stroke="#5a3a2a" stroke-width="8"/><rect x="117" y="20" width="6" height="120" fill="#5a3a2a"/>'}
            <text x="120" y="88" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="20" fill="rgba(255,255,255,.85)">Café du Coin</text>
            <rect x="240" y="120" width="160" height="105" fill="#6b4632"/><rect x="236" y="112" width="168" height="12" fill="#8a5d43"/>
            <rect x="300" y="72" width="44" height="40" rx="6" fill="#c9ced6"/><rect x="306" y="80" width="32" height="12" rx="3" fill="#8f96a3"/>
            <g class="mv-steam"><path d="M312 66 q-6 -10 0 -18 q6 -8 0 -16" stroke="rgba(255,255,255,.7)" stroke-width="3" fill="none"/><path d="M330 66 q-6 -10 0 -18 q6 -8 0 -16" stroke="rgba(255,255,255,.6)" stroke-width="3" fill="none"/></g>
            ${[270, 350].map(x => `<rect x="${x}" y="0" width="2" height="34" fill="#333"/><path d="M${x - 14} 34 L${x + 16} 34 L${x + 8} 22 L${x - 6} 22 Z" fill="#2f5d50"/><circle class="mv-lamp" cx="${x + 1}" cy="38" r="5" fill="var(--lamp)"/>`).join("")}
            <ellipse cx="110" cy="190" rx="60" ry="9" fill="#5a3a2a"/><rect x="106" y="190" width="8" height="35" fill="#5a3a2a"/>
            <path d="M96 178 h20 v10 a10 6 0 0 1 -20 0 z" fill="#fff"/><path d="M116 181 q8 0 6 6" stroke="#fff" stroke-width="3" fill="none"/>`,
        boulangerie: () => `<rect width="400" height="225" fill="var(--in1)"/>
            <rect x="0" y="0" width="400" height="34" fill="#2f4858"/><text x="200" y="24" text-anchor="middle" font-family="Georgia, serif" font-size="18" fill="#f8e7c1" letter-spacing="3">BOULANGERIE</text>
            ${[50, 90, 130].map(y => `<rect x="20" y="${y}" width="360" height="5" fill="#8a5d43"/>`).join("")}
            ${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<rect x="${30 + i * 44}" y="${70 - (i % 2) * 2}" width="34" height="9" rx="4.5" fill="#d99a4e" transform="rotate(${i % 2 ? -12 : 10} ${47 + i * 44} 74)"/>`).join("")}
            ${[0, 1, 2, 3, 4, 5].map(i => `<path d="M${40 + i * 56} 124 q14 -16 28 0 q-14 6 -28 0" fill="#e0a95b"/>`).join("")}
            <rect x="0" y="150" width="400" height="75" fill="#7a5038"/><rect x="0" y="146" width="400" height="8" fill="#a06d4c"/>
            <rect x="60" y="156" width="280" height="40" rx="4" fill="rgba(255,255,255,.25)"/>
            ${[0, 1, 2, 3, 4].map(i => `<circle cx="${90 + i * 55}" cy="178" r="11" fill="#c98a45"/>`).join("")}`,
        ecole: () => `<rect width="400" height="225" fill="var(--in1)"/>
            <rect x="70" y="30" width="260" height="110" rx="6" fill="#2f4f43"/><rect x="70" y="30" width="260" height="110" rx="6" fill="none" stroke="#8a6a55" stroke-width="6"/>
            <text x="200" y="80" text-anchor="middle" font-family="'Comic Sans MS', cursive" font-size="26" fill="#f1f5f9">Bonjour !</text>
            <text x="200" y="112" text-anchor="middle" font-family="'Comic Sans MS', cursive" font-size="14" fill="#cbd5e1">je suis · tu es · il/elle est</text>
            <rect x="345" y="30" width="40" height="70" rx="3" fill="url(#mvSky)" stroke="var(--frame)" stroke-width="4"/>
            ${[60, 170, 280].map(x => `<rect x="${x}" y="170" width="70" height="10" fill="#a0785e"/><rect x="${x + 6}" y="180" width="5" height="45" fill="#7a5a46"/><rect x="${x + 59}" y="180" width="5" height="45" fill="#7a5a46"/>`).join("")}`,
        seine: () => sky(`<g fill="var(--far)" transform="translate(300 92) scale(1.5)">${EIFFEL}</g>`) +
            roofs(150, "--roof") +
            `<rect x="0" y="160" width="400" height="65" fill="var(--water)"/>
             <g class="mv-waves">${[0, 1, 2, 3].map(i => `<path d="M${i * 100} ${185 + (i % 2) * 12} q25 -6 50 0 t50 0" stroke="rgba(255,255,255,.35)" stroke-width="2" fill="none"/>`).join("")}</g>
             <path d="M-10 160 Q60 110 130 160" stroke="var(--stone)" stroke-width="14" fill="none"/><rect x="-10" y="150" width="150" height="8" fill="var(--stone)"/>
             ${[0, 1, 2].map(i => `<rect x="${200 + i * 56}" y="140" width="44" height="18" rx="2" fill="#2f5d3a"/><rect x="${200 + i * 56}" y="136" width="44" height="6" fill="#244a2e"/>`).join("")}`,
        marche: () => sky() + roofs(110, "--far2") +
            [0, 1, 2].map(i => `<g transform="translate(${20 + i * 130} 0)"><path d="M0 110 L110 110 L100 132 L10 132 Z" fill="${["#c0392b", "#2e86ab", "#e9a23b"][i]}"/>
              <path d="M10 132 L100 132" stroke="#fff" stroke-width="4" stroke-dasharray="10 10"/><rect x="10" y="132" width="90" height="50" fill="#8a6a55"/>
              ${[0, 1, 2, 3, 4].map(j => `<circle cx="${22 + j * 17}" cy="${150 + (j % 2) * 4}" r="7" fill="${["#e74c3c", "#f39c12", "#27ae60", "#f1c40f", "#8e44ad"][(i + j) % 5]}"/>`).join("")}</g>`).join("") +
            `<rect y="182" width="400" height="43" fill="var(--ground)"/>`,
        puces: () => sky() + roofs(105, "--far2") +
            `<rect x="20" y="120" width="360" height="62" fill="#8a6a55"/>
             <rect x="40" y="96" width="34" height="24" rx="3" fill="#6b4f3a"/><circle cx="57" cy="108" r="7" fill="#c9b37e"/>
             <path d="M110 120 l12 -40 l12 40 z" fill="#b08d57"/><circle cx="122" cy="76" r="8" fill="#e7d3a1"/>
             <rect x="160" y="88" width="22" height="32" rx="4" fill="#444"/><circle cx="171" cy="96" r="5" fill="#999"/><rect x="169" y="100" width="4" height="20" fill="#777"/>
             <rect x="210" y="100" width="50" height="20" rx="3" fill="#2e86ab"/><rect x="280" y="92" width="30" height="28" rx="4" fill="#a0522d"/><circle cx="340" cy="108" r="12" fill="#d4af37"/>
             <rect y="182" width="400" height="43" fill="var(--ground)"/>`,
        librairie: () => `<rect width="400" height="225" fill="var(--in1)"/>
            ${[0, 1, 2, 3].map(r => `<rect x="10" y="${20 + r * 48}" width="380" height="5" fill="#5a3a2a"/>` +
                Array.from({ length: 30 }, (_, i) => `<rect x="${14 + i * 12.6}" y="${25 + r * 48 - (i * 7 % 9)}" width="10" height="${38 + (i * 7 % 9) - 2}" fill="${["#22395e", "#8e3b46", "#2f5d50", "#c39b5a", "#5b4a7a", "#b5651d"][(i + r) % 6]}"/>`).join("")).join("")}
            <rect x="140" y="160" width="120" height="65" fill="#6b4632"/><circle class="mv-lamp" cx="200" cy="150" r="9" fill="var(--lamp)"/>`,
        musee: () => `<rect width="400" height="225" fill="var(--in1)"/>
            <circle cx="200" cy="85" r="70" fill="url(#mvSky)"/><circle cx="200" cy="85" r="70" fill="none" stroke="#c8a24a" stroke-width="7"/>
            ${Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6; return `<rect x="${200 + Math.cos(a) * 58 - 2}" y="${85 + Math.sin(a) * 58 - 6}" width="4" height="12" fill="#c8a24a" transform="rotate(${i * 30 + 90} ${200 + Math.cos(a) * 58} ${85 + Math.sin(a) * 58})"/>`; }).join("")}
            <rect x="198" y="40" width="4" height="46" fill="#3b3b3b"/><rect x="198" y="83" width="34" height="4" fill="#3b3b3b"/>
            <rect x="30" y="60" width="60" height="44" fill="#c39b5a"/><rect x="36" y="66" width="48" height="32" fill="#6c8ebf"/>
            <rect x="310" y="60" width="60" height="44" fill="#c39b5a"/><rect x="316" y="66" width="48" height="32" fill="#d98c5f"/>
            <rect y="175" width="400" height="50" fill="#b8a88a"/>`,
        toit: () => sky(`<g fill="var(--far)" transform="translate(110 70) scale(1.7)">${EIFFEL}</g>`) +
            roofs(170, "--roof") +
            `<path d="M0 225 L0 190 L400 160 L400 225 Z" fill="var(--zinc)"/>
             ${[60, 140, 260].map(x => `<rect x="${x}" y="${175 - x / 12}" width="16" height="22" fill="#a0522d"/><rect x="${x - 2}" y="${171 - x / 12}" width="20" height="5" fill="#7a3e22"/>`).join("")}
             <g class="mv-lights">${Array.from({ length: 9 }, (_, i) => `<circle cx="${20 + i * 45}" cy="${110 + Math.sin(i) * 6 + i * 2}" r="3" fill="var(--lamp)"/>`).join("")}</g>`,
        metro: () => `<rect width="400" height="225" fill="#e9eef2"/>
            ${Array.from({ length: 11 }, (_, r) => Array.from({ length: 21 }, (_, c) => `<rect x="${c * 20 - (r % 2) * 10}" y="${r * 12}" width="18" height="10" rx="3" fill="#f8fafc"/>`).join("")).join("")}
            <rect x="120" y="22" width="160" height="34" rx="6" fill="#1f3b73"/><text x="200" y="46" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="15" fill="#fff">École Militaire</text>
            <rect x="0" y="120" width="400" height="80" fill="#2e7d32"/><rect x="0" y="120" width="400" height="10" fill="#e8f5e9"/>
            ${[20, 120, 220, 320].map(x => `<rect x="${x}" y="138" width="60" height="34" rx="6" fill="#bcd3e8"/>`).join("")}
            <rect y="200" width="400" height="25" fill="#9aa5b1"/>`,
        parc: () => sky() +
            `<rect y="150" width="400" height="75" fill="var(--grass)"/>
             ${[[60, 120, 40], [150, 110, 52], [300, 115, 46], [360, 125, 34]].map(([x, y, r]) => `<rect x="${x - 4}" y="${y}" width="8" height="${150 - y + 10}" fill="#6b4f3a"/><circle cx="${x}" cy="${y}" r="${r}" fill="var(--tree)"/>`).join("")}
             <rect x="210" y="170" width="70" height="6" fill="#6b4f3a"/><rect x="210" y="158" width="70" height="5" fill="#6b4f3a"/><rect x="214" y="176" width="4" height="14" fill="#333"/><rect x="272" y="176" width="4" height="14" fill="#333"/>
             <path d="M0 200 Q200 170 400 205" stroke="#d9c9a3" stroke-width="14" fill="none"/>`,
        mairie: () => sky() +
            `<rect x="60" y="60" width="280" height="140" fill="var(--wall)"/><path d="M50 62 L200 20 L350 62 Z" fill="var(--wall2)"/>
             <rect x="194" y="2" width="3" height="40" fill="#555"/><rect x="197" y="4" width="10" height="16" fill="#1f4fa0"/><rect x="207" y="4" width="10" height="16" fill="#fff"/><rect x="217" y="4" width="10" height="16" fill="#d22e2e"/>
             ${[0, 1, 2, 3, 4, 5].map(i => `<rect x="${80 + i * 44}" y="80" width="10" height="110" fill="var(--wall2)"/>`).join("")}
             <text x="200" y="76" text-anchor="middle" font-family="Georgia, serif" font-size="11" fill="#555" letter-spacing="2">MAIRIE DU VIIe</text>
             <rect x="180" y="150" width="40" height="50" fill="#5a3a2a"/><rect y="200" width="400" height="25" fill="var(--ground)"/>`,
        soiree: () => sky() + roofs(140, "--far2") +
            `<g class="mv-lights">${Array.from({ length: 14 }, (_, i) => `<circle cx="${10 + i * 29}" cy="${70 + Math.abs(7 - i) * 4}" r="4" fill="${["#ffd166", "#ef476f", "#06d6a0", "#ffd166"][i % 4]}"/>`).join("")}</g>
             <path d="M0 70 Q200 110 400 70" stroke="#333" stroke-width="1" fill="none"/>
             ${[70, 200, 330].map(x => `<rect x="${x - 40}" y="170" width="80" height="8" fill="#e9e1d1"/><rect x="${x - 36}" y="178" width="4" height="30" fill="#8a6a55"/><rect x="${x + 32}" y="178" width="4" height="30" fill="#8a6a55"/>`).join("")}
             <rect y="205" width="400" height="20" fill="var(--ground)"/>`
    };
    const PLACE_KA = { catherine: "კატრინთან", rue: "Rue Cler", appart: "ჩემი ბინა", escalier: "სადარბაზო", cafe: "კაფე", boulangerie: "საცხობი", ecole: "École Lumière", seine: "სენის სანაპირო", marche: "ბაზარი", puces: "Marché aux puces", librairie: "Les Pages Bleues", musee: "Musée d'Orsay", toit: "სახურავი", metro: "მეტრო", parc: "პარკი", mairie: "მერია", soiree: "დღესასწაული" };
    const TIME_KA = { matin: "დილა", midi: "შუადღე", soir: "საღამო", nuit: "ღამე" };
    function stageArt(place, time, own) {
        const photo = own || (S.IMAGES && ((time && S.IMAGES[place + "-" + time]) || S.IMAGES[place]));
        if (photo) return `<img class="mv-art mv-photo mv-art-bg" src="${esc(photo)}" alt="" aria-hidden="true" draggable="false"><img class="mv-art mv-photo mv-art-main" src="${esc(photo)}" alt="" draggable="false">`;
        const draw = ART[place] || ART.rue;
        return `<svg class="mv-art" viewBox="0 0 400 225" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <defs><linearGradient id="mvSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--sky2)"/><stop offset="1" stop-color="var(--sky1)"/></linearGradient></defs>
            ${draw()}</svg>`;
    }

    // ---------- portraits of the 10 characters (drawn) ----------
    function faceSrc(id, mood) {
        const c = S.CHARS[id];
        return c && c.faces ? (c.faces[mood] || c.faces.normal) : "";
    }
    function portrait(id, extraName, mood) {
        const c = S.CHARS[id];
        if (c && c.faces) return `<img class="mv-face mv-face-img" src="${esc(faceSrc(id, mood))}" alt="${esc(extraName || c.name)}" draggable="false">`;
        if (!c) {
            return `<svg viewBox="0 0 100 100" class="mv-face"><circle cx="50" cy="50" r="50" fill="#e2e8f0"/><path d="M15 100 Q20 72 50 70 Q80 72 85 100 Z" fill="#64748b"/><ellipse cx="50" cy="45" rx="19" ry="22" fill="#e9c4a6"/><path d="M31 40 Q34 18 50 18 Q66 18 69 40 Q60 28 50 30 Q40 28 31 40" fill="#5b4636"/><circle cx="43" cy="46" r="2.2" fill="#2b2b2b"/><circle cx="57" cy="46" r="2.2" fill="#2b2b2b"/><path d="M44 56 Q50 60 56 56" stroke="#7a4a3a" stroke-width="2" fill="none"/></svg>`;
        }
        if (c.img) return `<img class="mv-face mv-face-img" src="${esc(c.img)}" alt="${esc(extraName || c.name)}" draggable="false">`;
        const L = c.look, a = L.acc || [];
        const hair = {
            bun: `<path d="M30 42 Q30 20 50 19 Q70 20 70 42 Q62 30 50 30 Q38 30 30 42" fill="${L.hair}"/><circle cx="50" cy="16" r="9" fill="${L.hair}"/>`,
            curly: [[32, 30], [38, 22], [47, 18], [56, 19], [64, 24], [69, 32], [29, 40], [71, 42], [30, 52], [70, 54], [34, 60], [66, 62]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="8" fill="${L.hair}"/>`).join(""),
            short: `<path d="M30 40 Q30 20 50 20 Q70 20 70 40 L66 34 Q56 28 44 30 Q36 32 30 40" fill="${L.hair}"/>`,
            slick: `<path d="M30 42 Q28 18 52 18 Q72 20 70 40 Q64 26 48 28 Q38 30 30 42" fill="${L.hair}"/><path d="M44 22 Q60 18 70 30" stroke="rgba(255,255,255,.25)" stroke-width="2" fill="none"/>`,
            bob: `<path d="M28 60 Q24 20 50 18 Q76 20 72 60 L66 60 Q68 36 56 32 L32 36 Q32 50 34 60 Z" fill="${L.hair}"/>`,
            baker: `<path d="M33 30 L34 8 Q40 2 50 6 Q60 2 66 8 L67 30 Z" fill="#fff" stroke="#e2e8f0"/><rect x="32" y="27" width="36" height="7" fill="#f1f5f9"/>`,
            long: `<path d="M28 80 Q22 22 50 18 Q78 22 72 80 L64 80 Q68 40 56 30 Q44 34 36 40 Q32 60 36 80 Z" fill="${L.hair}"/>`,
            beanie: `<path d="M29 40 Q29 12 50 12 Q71 12 71 40 Z" fill="#3d5a80"/><rect x="28" y="34" width="44" height="8" rx="3" fill="#2c4463"/>`,
            chignon: `<path d="M30 42 Q30 20 50 19 Q70 20 70 42 Q60 30 46 31 Q36 33 30 42" fill="${L.hair}"/><circle cx="68" cy="30" r="8" fill="${L.hair}"/>`,
            grey: `<path d="M31 40 Q31 22 50 22 Q69 22 69 40 Q66 30 58 28 Q50 32 42 28 Q34 30 31 40" fill="${L.hair}"/>`
        }[L.style] || "";
        const acc = {
            glasses: `<circle cx="43" cy="46" r="6" fill="none" stroke="#333" stroke-width="1.6"/><circle cx="57" cy="46" r="6" fill="none" stroke="#333" stroke-width="1.6"/><path d="M49 46 h2" stroke="#333" stroke-width="1.6"/>`,
            pearls: Array.from({ length: 7 }, (_, i) => `<circle cx="${38 + i * 4}" cy="${72 + Math.abs(3 - i)}" r="1.8" fill="#fff"/>`).join(""),
            freckles: `<circle cx="40" cy="52" r=".9" fill="#c27a55"/><circle cx="43" cy="54" r=".9" fill="#c27a55"/><circle cx="57" cy="54" r=".9" fill="#c27a55"/><circle cx="60" cy="52" r=".9" fill="#c27a55"/>`,
            brush: `<path d="M70 30 L80 14" stroke="#a0522d" stroke-width="2.4"/><path d="M80 14 l2 -4" stroke="#4f46e5" stroke-width="3"/>`,
            beard: `<path d="M31 50 Q33 72 50 74 Q67 72 69 50 Q64 60 50 62 Q36 60 31 50" fill="${L.hair}"/>`,
            apron: `<path d="M36 76 L64 76 L66 100 L34 100 Z" fill="#f8fafc"/><path d="M38 76 L44 68 M62 76 L56 68" stroke="#f8fafc" stroke-width="2"/>`,
            collar: `<path d="M42 70 L50 82 L58 70" fill="#fff"/>`,
            earrings: `<circle cx="30" cy="54" r="2.2" fill="#d4af37"/><circle cx="70" cy="54" r="2.2" fill="#d4af37"/>`,
            mustache: `<path d="M40 54 Q45 50 50 53 Q55 50 60 54 Q56 57 50 55 Q44 57 40 54" fill="#ececec"/>`,
            scarf: `<path d="M36 68 Q50 76 64 68 L64 74 Q50 82 36 74 Z" fill="#e9a23b"/>`,
            camera: `<rect x="40" y="82" width="20" height="13" rx="2" fill="#2b2b2b"/><circle cx="50" cy="88" r="4" fill="#64748b"/>`,
            stubble: `<path d="M34 54 Q36 66 50 68 Q64 66 66 54" fill="none" stroke="rgba(60,40,30,.35)" stroke-width="5" stroke-dasharray="1 2"/>`,
            tie: `<path d="M48 72 L52 72 L54 92 L50 96 L46 92 Z" fill="#7f1d1d"/>`
        };
        const back = L.style === "long" || L.style === "bob" ? hair : "";
        return `<svg viewBox="0 0 100 100" class="mv-face" aria-label="${esc(extraName || c.name)}">
            <circle cx="50" cy="50" r="50" fill="${L.bg}"/>${back}
            <path d="M15 100 Q20 72 50 70 Q80 72 85 100 Z" fill="${L.top}"/>
            <rect x="45" y="62" width="10" height="10" fill="${L.skin}"/>
            <ellipse cx="50" cy="46" rx="19" ry="22" fill="${L.skin}"/>
            ${back ? "" : hair}
            <circle cx="43" cy="46" r="2.2" fill="#2b2b2b"/><circle cx="57" cy="46" r="2.2" fill="#2b2b2b"/>
            <path d="M44 57 Q50 61 56 57" stroke="#7a4a3a" stroke-width="2" fill="none" stroke-linecap="round"/>
            ${a.map(k => acc[k] || "").join("")}
        </svg>`;
    }
    // a person whose name Pauline doesn't know yet is shown with an alias (e.g. "La fille rousse")
    function nameOf(id) {
        const c = S.CHARS[id];
        if (!c) return "";
        return c.alias && !has(c.knows) ? c.alias : c.name;
    }
    function charName(line) { return line && S.CHARS[line.who] ? nameOf(line.who) : (line && line.name) || "—"; }

    // ============================================================
    // AI — writes days 2–30 (3 parts each)
    // ============================================================
    async function token() {
        try { const { data } = await _supabase.auth.getSession(); if (data.session) return data.session.access_token; } catch (e) {}
        return ANON;
    }
    async function askAi(prompt) {
        const tk = await token();
        for (const [model, thinking] of GEMINI_TRIES) {
            const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 60000);
            try {
                const res = await fetch(GEMINI, {
                    method: "POST", signal: ctrl.signal,
                    headers: { "Content-Type": "application/json", apikey: ANON, Authorization: "Bearer " + tk },
                    body: JSON.stringify({ model, prompt, audio: [], thinking, timeoutMs: 55000 })
                });
                if (res.status === 429) { await wait(3000); continue; }
                if (!res.ok) continue;
                const data = await res.json();
                const parts = (data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
                const o = readJson(parts.filter(p => !p.thought).map(p => p.text || "").join(""));
                if (o) return o;
            } catch (e) { } finally { clearTimeout(timer); }
        }
        const system = "You write an interactive story game. Reply ONLY with valid JSON, no other text.";
        for (const model of CHATGPT_MODELS) {
            const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 70000);
            try {
                const res = await fetch(CHATGPT, {
                    method: "POST", signal: ctrl.signal,
                    headers: { "Content-Type": "application/json", apikey: ANON, Authorization: "Bearer " + tk },
                    body: JSON.stringify({ model, thinkingOff: true, system, messages: [{ role: "user", content: prompt }], prompt: system + "\n\n" + prompt })
                });
                if (!res.ok) continue;
                const data = await res.json();
                const o = readJson(data.text || data.output_text || (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || "");
                if (o) return o;
            } catch (e) { } finally { clearTimeout(timer); }
        }
        return null;
    }
    function readJson(text) {
        const t = String(text || "").replace(/```(json)?/gi, "").trim();
        const a = t.indexOf("{"), b = t.lastIndexOf("}");
        if (a < 0 || b < a) return null;
        try {
            const o = JSON.parse(t.slice(a, b + 1));
            const scenes = cleanScenes(o && o.scenes);
            if (scenes.length < 2) return null;
            return { scenes, journal: String(o.journal || "").slice(0, 1600), recap: String(o.recap || "").slice(0, 240) };
        } catch (e) { return null; }
    }
    const TYPES = ["ok", "rude", "decision"];
    function cleanLine(l) {
        if (!l || !l.fr) return null;
        const who = S.CHARS[l.who] ? l.who : "other";
        return { who, name: who === "other" ? String(l.name || "").slice(0, 40) : undefined, fr: String(l.fr).slice(0, 400) };
    }
    function cleanScenes(arr) {
        if (!Array.isArray(arr)) return [];
        return arr.slice(0, 8).map((s, i) => {
            if (!s || !s.narration) return null;
            const choices = (Array.isArray(s.choices) ? s.choices : []).slice(0, 3).map(c => {
                if (!c || !c.fr || c.type === "funny") return null;   // no silly answers
                const rel = {};
                if (c.rel && typeof c.rel === "object") for (const k in c.rel) if (S.CHARS[k]) rel[k] = clamp(Math.round(Number(c.rel[k]) || 0), -2, 2);
                const flag = typeof c.flag === "string" && /^[a-z_]{3,30}$/.test(c.flag) ? c.flag : null;
                return {
                    type: TYPES.includes(c.type) ? c.type : "ok", fr: String(c.fr).slice(0, 300),
                    reply: cleanLine(c.reply), after: String(c.after || "").slice(0, 400),
                    fix: c.fix ? String(c.fix).slice(0, 200) : "", note: c.note ? String(c.note).slice(0, 300) : "",
                    rel, flag, consequence: !!(flag && c.consequence !== false)
                };
            }).filter(Boolean);
            return {
                id: String(s.id || "s" + i).slice(0, 30),
                place: S.PLACES.includes(s.place) ? s.place : "rue",
                time: S.TIMES.includes(s.time) ? s.time : "midi",
                mood: ["cozy", "happy", "sad", "tense", "mystery"].includes(s.mood) ? s.mood : "cozy",
                weather: ["soleil", "pluie", "neige", "vent"].includes(s.weather) ? s.weather : "",
                narration: String(s.narration).slice(0, 900),
                think: s.think ? String(s.think).slice(0, 300) : "",
                callback: s.callback ? String(s.callback).slice(0, 300) : "",
                requires: typeof s.requires === "string" ? s.requires : "",
                unless: typeof s.unless === "string" ? s.unless : "",
                lines: (Array.isArray(s.lines) ? s.lines : []).slice(0, 3).map(cleanLine).filter(Boolean),
                choices,
                next: choices.length ? "" : "გაგრძელება"
            };
        }).filter(Boolean);
    }

    function flagMeaning(f) {
        for (const p of S.PLAN) if (p.flags && p.flags[f]) return `${f} (day ${p.d}): ${p.flags[f]}`;
        return f;
    }
    function weekWords() {
        try {
            if (typeof weeksOfCourse !== "function") return [];
            const ready = weeksOfCourse().filter(w => w.ready);
            const w = ready[ready.length - 1];
            return w ? w.words.slice(0, 12).map(x => String(x.french || "").replace(/<[^>]+>/g, "").trim()).filter(Boolean) : [];
        } catch (e) { return []; }
    }
    function buildPrompt(day, part, prev) {
        const plan = S.PLAN[day - 1];
        const chars = Object.entries(S.CHARS).map(([id, c]) => `- ${id}: ${c.bio}`).join("\n");
        const owned = Object.keys(st.flags);
        const relevant = owned.filter(f => (plan.uses || []).includes(f));
        const recaps = lsGet("recap", {});
        const recapText = Object.keys(recaps).map(Number).filter(d => d < day).sort((a, b) => a - b).slice(-6).map(d => `Day ${d}: ${recaps[d]}`).join("\n") || "(none)";
        const words = weekWords();
        const partInfo = [
            "PART 1 of 3 = MORNING: start with waking up / the morning atmosphere in Paris (light, sounds, smells, coffee). 5 scenes.",
            "PART 2 of 3 = AFTERNOON: the main events of the day. 5 scenes.",
            "PART 3 of 3 = EVENING and NIGHT: consequences of the day, a cosy or tense evening, and the LAST scene is a calm night moment with a \"think\" and NO choices. 5 scenes. Also write \"journal\": the player's personal diary of the WHOLE day, in FRENCH at level " + level + ", first person (je), 4-6 short paragraphs separated by an empty line (\\n\\n), with the important names, places and moments in **bold** (markdown **...**), warm and personal like a real diary; and \"recap\" (one short English sentence: what happened today)."
        ][part];
        const prevText = prev.length ? "SCENES ALREADY WRITTEN TODAY (continue from here, do not repeat):\n" + prev.map(s => `- [${s.place}/${s.time}] ${s.narration.slice(0, 140)}${s.choices.some(c => c.flag) ? " (flags offered: " + s.choices.filter(c => c.flag).map(c => c.flag).join(", ") + ")" : ""}`).join("\n") : "";
        const todayFlags = Object.entries(plan.flags || {}).map(([k, v]) => `- ${k}: ${v}`).join("\n") || "(none today)";
        const usedFlags = new Set(prev.flatMap(s => s.choices.map(c => c.flag).filter(Boolean)));
        return `You write PART ${part + 1} of DAY ${day}/30 of the interactive story game "Ma vie à Paris" for Georgian students learning French (CEFR level ${level}).
The player (called "შენ" in Georgian narration) spends 30 days living in an old building in Montmartre, Paris. ${fem() ? "The player is a young WOMAN (use feminine French agreements: contente, fatiguée, prête...)." : "The player is a young MAN (use masculine French agreements)."} ${firstName ? `Characters may call the player "${firstName}".` : ""}
Atmosphere: cosy, cinematic, sensory Paris — morning light on zinc roofs, smell of coffee and croissants, café chatter, metro sounds, rain on cobblestones, accordion far away, friendship, small intrigues, kind and evil people.

THE 10 CHARACTERS (use their ids in "who"):
${chars}

THE 30-DAY STORY (orientation): ${S.PLAN.map(p => `D${p.d} ${p.title}`).join(" · ")}

TODAY — Day ${day}: "${plan.title}". Plan: ${plan.beats}

TODAY'S CONSEQUENCE FLAGS (offer them as "decision" choices; each flag can be set by ONE choice only in the whole day${usedFlags.size ? "; already offered today: " + [...usedFlags].join(", ") : ""}):
${todayFlags}

EARLIER DECISIONS OF THIS PLAYER (flags) — bring consequences back! Especially: ${relevant.join(", ") || "(none)"}
${owned.length ? owned.map(flagMeaning).join("\n") : "(no flags yet)"}
Relationships (from -10 to +10): ${Object.entries(st.rel).map(([k, v]) => k + " " + v).join(", ") || "all 0"}
Previous days:
${recapText}
${words.length ? "French words the student is learning this week — use some naturally in dialogue: " + words.join(", ") : ""}

${partInfo}
${prevText}

RULES:
- "narration": GEORGIAN, natural and correct, 2-4 sentences, present tense, second person (შენ...), atmospheric and sensory, no French in it except place names.
- "think" (optional, in about 2 scenes): a short inner thought of the player, Georgian.
- "lines": 1-2 lines of a character in FRENCH ONLY at level ${level} (short, natural Parisian French). NO translation anywhere — never add Georgian to French text.
- "choices": in 4 of the 5 scenes give exactly 3 choices in FRENCH ONLY. Every choice must be LOGICAL and realistic — something a real person would say in this situation (no absurd, silly or nonsense answers). The choices differ by attitude, politeness and decisions:
  "ok" = a correct, natural French answer;
  "rude" = logical but too familiar / impolite (tu instead of vous, no "s'il vous plaît", too direct) → the character reacts; add "fix" (the polite French version) and "note" (a short Georgian tip about politeness);
  "decision" = a choice of action or attitude (all good French). A decision that sets one of TODAY'S FLAGS gets "flag": "<name>" and "consequence": true. Not every decision has a flag.
  Every choice has "reply" (the character's answer in French only), "after" (1 Georgian sentence of narration: what happens), optional "rel" ({"lea": 1}, values -2..2).
- When a scene happens BECAUSE of an earlier decision of the player, add "callback": a Georgian sentence that names that earlier decision and its day, e.g. "მე-3 დღეს ლეას საიდუმლო მარგოს გაუმხილე — ამიტომ ლეა დღეს შენთან არ ლაპარაკობს." Give 1-2 callbacks today if the player has relevant flags.
- Optional "requires" / "unless": a flag name — the scene is shown only if the player has / doesn't have it (use for alternative versions of a scene; it can also be a flag offered earlier TODAY).
- One scene (not the last of part 1/2) may have no choices: then omit "choices".
- "place": one of ${S.PLACES.join(", ")}. "time": one of ${S.TIMES.join(", ")} (fit the part). "mood": cozy, happy, sad, tense or mystery. "weather" (optional): soleil, pluie, neige, vent.
- Only the 10 characters, or "who": "other" with "name" (e.g. "Le serveur").
- No markdown. Reply ONLY with this JSON:
{"scenes":[{"id":"s1","place":"cafe","time":"matin","mood":"cozy","weather":"","narration":"...","think":"","callback":"","requires":"","unless":"","lines":[{"who":"antoine","fr":"..."}],"choices":[{"type":"ok","fr":"...","reply":{"who":"antoine","fr":"..."},"after":"...","rel":{"antoine":1},"flag":null,"consequence":false,"fix":"","note":""}]}]${part === 2 ? ',"journal":"...","recap":"..."' : ""}}`;
    }

    function getPart(day, part) {
        const key = day + "|" + part;
        if (SCRIPTS[day]) return Promise.resolve({ scenes: SCRIPTS[day], journal: "", recap: planOf(day).title });
        if (!AI_DAYS) return Promise.reject(new Error("not written yet"));
        if (scripts[key]) return Promise.resolve(scripts[key]);
        const saved = lsGet("script|" + key, null);
        if (saved && saved.scenes && saved.scenes.length) { scripts[key] = saved; return Promise.resolve(saved); }
        if (pending[key]) return pending[key];
        pending[key] = (async () => {
            const prev = [];
            for (let p = 0; p < part; p++) { const s = await getPart(day, p); prev.push(...s.scenes); }
            const o = await askAi(buildPrompt(day, part, prev));
            delete pending[key];
            if (!o) throw new Error("ai");
            scripts[key] = o;
            lsSet("script|" + key, o);
            return o;
        })();
        pending[key].catch(() => { delete pending[key]; });
        return pending[key];
    }
    function prefetch(day) {
        if (!AI_DAYS || day < 2 || day > DAYS) return;
        let chain = Promise.resolve();
        for (let p = 0; p < PARTS; p++) chain = chain.then(() => getPart(day, p)).catch(() => {});
    }

    // ============================================================
    // SCREENS
    // ============================================================
    // ---------- sounds (all at half volume) ----------
    // In the story: a scene with music: "cozy" starts the cozy café music (it keeps playing in the next
    // scenes), music: "stop" stops it, sfx: "sonnette" = the door bell. Every MAJOR (split screen)
    // choice plays the cinematic music on repeat.
    const SND = { cozy: "audio/mavie/cafe.mp3", drama: "audio/mavie/choix.mp3", choix: "audio/mavie/choix.mp3", sonnette: "audio/mavie/sonnette.mp3",
                  joyeux: "audio/mavie/joyeux.mp3", triste: "audio/mavie/triste.mp3", tension: "audio/mavie/tension.mp3", horreur: "audio/mavie/horreur.mp3",
                  pluie: "audio/mavie/pluie.mp3", reve: "audio/mavie/reve.mp3", mystere: "audio/mavie/mystere.mp3", poursuite: "audio/mavie/poursuite.mp3" };
    const VOL = 0.5;
    let soundOn = (() => { try { return localStorage.getItem("mavie_sound") !== "off"; } catch (e) { return true; } })();
    let music = null, wantMusic = "", splitOn = false, sceneSeq = 0;
    let loopEl = null;
    function fadeTo(a, v, ms, done) {
        clearInterval(a._fade);
        const from = a.volume, t0 = performance.now();
        a._fade = setInterval(() => {
            const k = Math.min(1, (performance.now() - t0) / Math.max(ms, 1));
            try { a.volume = from + (v - from) * k; } catch (e) {}
            if (k >= 1) { clearInterval(a._fade); if (done) done(); }
        }, 40);
    }
    function setMusic(name, fadeMs) { wantMusic = name || ""; applyMusic(fadeMs); }
    function applyMusic(fadeMs) {
        const name = soundOn && !splitOn && root ? wantMusic : "";
        if (music && music._n === name) return;
        if (music) { const old = music; music = null; fadeTo(old, 0, fadeMs == null ? 900 : fadeMs, () => old.pause()); }
        if (name && SND[name]) {
            const a = new Audio(SND[name]); a._n = name; a.loop = true; a.volume = 0;
            a.play().catch(() => {});
            fadeTo(a, VOL, 900); music = a;
        }
    }
    function sfx(name) {
        if (!soundOn || !SND[name]) return;
        const a = new Audio(SND[name]); a.volume = VOL; a.play().catch(() => {});
    }
    // the split-screen music, on repeat. A normal <audio> (like the café music): on iPhone, Web Audio
    // is muted when the phone is on silent mode, a normal <audio> is not. The file is 8 loops long (~1 min).
    function startLoop() {
        if (!soundOn || loopEl) return;
        const a = new Audio(SND.choix);
        a.loop = true; a.volume = 0;
        a.play().catch(() => {});          // called right in the click → allowed on phones too
        fadeTo(a, VOL, 500);
        loopEl = a;
    }
    function stopLoop(ms) {
        ms = ms == null ? 900 : ms;
        if (loopEl) { const a = loopEl; loopEl = null; fadeTo(a, 0, ms, () => a.pause()); }
    }
    function silence(ms) { sceneSeq++; splitOn = false; stopLoop(ms); setMusic("", ms); }
    function soundIcon() { const b = root && $("#mvSound", root); if (b) { b.innerHTML = `<i class="fa-solid ${soundOn ? "fa-volume-high" : "fa-volume-xmark"}"></i>`; b.classList.toggle("is-off", !soundOn); b.title = soundOn ? "ხმის გამორთვა" : "ხმის ჩართვა"; } }
    function toggleSound() {
        soundOn = !soundOn;
        try { localStorage.setItem("mavie_sound", soundOn ? "on" : "off"); } catch (e) {}
        soundIcon();
        if (soundOn) { applyMusic(); if (splitOn) startLoop(); } else { stopLoop(300); applyMusic(300); }
    }
    // which music should play in scene number "pos" of a written day (the last "music" before it wins)
    function musicAt(script, pos) {
        let m = "";
        for (let k = 0; k <= pos && k < script.length; k++) {
            const x = script[k];
            if (!visible(x) || x.music === undefined) continue;
            if (k === pos && x.sfx && x.music === "stop") continue;   // stops only after its sound
            m = x.music === "stop" ? "" : x.music;
        }
        return m;
    }

    function body() { return $("#mvBody", root); }
    function open() {
        if (root) return;
        root = document.createElement("div");
        root.className = "mv-overlay";
        root.innerHTML = `
            <div class="mv-window" role="dialog" aria-label="Ma vie à Paris">
                <div class="mv-top">
                    <div class="mv-brand"><span class="mv-brand-ic">✦</span><div><b>Ma vie à Paris</b><small id="mvSub">30 ეპიზოდი პარიზში</small></div></div>
                    <div class="mv-top-btns">
                        <button class="mv-tbtn mv-tbtn-wide" id="mvHome" title="მთავარი მენიუ" hidden><i class="fa-solid fa-house"></i> <span>მენიუ</span></button>
                        <button class="mv-tbtn" id="mvEye" title="სურათის ნახვა (ტექსტის დამალვა)" hidden><i class="fa-solid fa-eye"></i></button>
                        <button class="mv-tbtn" id="mvSound"></button>
                        <button class="mv-tbtn mv-x" id="mvClose" title="დახურვა"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                </div>
                <div class="mv-body" id="mvBody"><div class="mv-loading"><div class="mv-eiffel">${'<svg viewBox="-20 -4 40 76" width="40"><g fill="currentColor">' + EIFFEL + "</g></svg>"}</div><p>Paris s'éveille…</p></div></div>
            </div>`;
        document.body.appendChild(root);
        document.body.classList.add("mv-lock");
        $("#mvClose", root).onclick = close;
        $("#mvSound", root).onclick = toggleSound;
        $("#mvEye", root).onclick = () => root.classList.toggle("mv-clean");
        root.addEventListener("click", e => { if (root && root.classList.contains("mv-clean") && e.target.closest(".mv-stage")) root.classList.remove("mv-clean"); });
        soundIcon();
        $("#mvHome", root).onclick = () => { saveRun(); renderHome(); };
        root.addEventListener("click", e => {
            const sp = e.target.closest("[data-say]");
            if (sp) e.stopPropagation();
        });
        const showError = e => {
            console.error("[Ma vie à Paris]", e);
            if (!root) return;
            body().innerHTML = `<div class="mv-msg">თამაში ვერ ჩაიტვირთა.<br><small style="opacity:.7">${esc((e && (e.message || e)) || "")}</small><br><br>
                <button class="mv-btn" id="mvRetry">თავიდან ცდა</button></div>`;
            $("#mvRetry", root).onclick = () => { close(); open(); };
        };
        loadState().then(() => {
            try { if (!st.started) renderIntro(); else renderHome(); } catch (e) { showError(e); }
        }).catch(showError);
    }
    function close() {
        clearTimeout(majorTimer);
        silence(0);
        run = null;   // closing the game = the unfinished day starts again next time
        if (root) root.remove();
        root = null;
        document.body.classList.remove("mv-lock");
    }
    function say(text) {
        try {
            const u = new SpeechSynthesisUtterance(String(text).replace(/[«»]/g, ""));
            u.lang = "fr-FR"; u.rate = 0.92;
            const v = speechSynthesis.getVoices().find(x => /^fr(-|_)FR/i.test(x.lang));
            if (v) u.voice = v;
            speechSynthesis.cancel(); speechSynthesis.speak(u);
        } catch (e) {}
    }

    // ---------- first time: who is Pauline ----------
    function renderIntro() {
        silence(500);
        $("#mvHome", root).hidden = true;
        body().innerHTML = `
            <div class="mv-intro">
                <div class="mv-intro-art time-matin">${stageArt("appart")}</div>
                <div class="mv-intro-face">${portrait("pauline")}</div>
                <h2>Ma vie à Paris</h2>
                <p>შენ ხარ <b>პოლინ შევალიე</b>, 25 წლის. ახლახან გადმოხვედი პატარა ბინაში, პარიზის მე-7 ოლქში. ახალი ქალაქი, ახალი მეზობლები, ახალი ცხოვრება...</p>
                <p>ეპიზოდი ეპიზოდის მიყოლებით იხსნება. შენი არჩევანი ამბავს ცვლის.</p>
                <div class="mv-intro-btns"><button class="mv-btn mv-btn-big" id="mvStart"><i class="fa-solid fa-play"></i> Commencer</button></div>
            </div>`;
        $("#mvStart", root).onclick = () => { st.started = true; saveState(); playDay(st.day); };
    }

    // ---------- home: days · people · places · journal ----------
    let homeTab = "days";
    function renderHome(tab) {
        clearTimeout(majorTimer); if (root) root.querySelectorAll(".mv-split, .mv-reflect").forEach(e => e.remove());
        if (root) { root.classList.remove("mv-clean"); $("#mvEye", root).hidden = true; }
        silence(700);
        if (tab) homeTab = tab;
        $("#mvHome", root).hidden = true;
        $("#mvSub", root).textContent = "30 ეპიზოდი პარიზში";
        const finished = st.done >= DAYS;
        const soon = !finished && !avail(st.day);
        const plan = planOf(Math.min(st.day, DAYS));
        const resume = run && run.day === st.day && run.pos + run.part > 0;
        const metIds = Object.keys(S.CHARS).filter(k => st.met[k] && !S.CHARS[k].me);
        const nChars = Object.keys(S.CHARS).filter(k => !S.CHARS[k].me).length;
        const placeIds = S.PLACES.filter(k => st.places[k]);
        const journal = restoreJournal();
        const tabs = [["days", "fa-film", "ეპიზოდები", ""], ["people", "fa-users", "პერსონაჟები", metIds.length + "/" + nChars],
            ["places", "fa-map-location-dot", "ადგილები", placeIds.length + "/" + S.PLACES.length], ["journal", "fa-book", "Mon journal", Object.keys(journal).filter(d => +d <= (st.done || 0)).length || ""]];
        body().innerHTML = `
            <div class="mv-home">
                <div class="mv-hero time-${finished ? "soir" : "matin"}">
                    ${S.IMAGES.home ? stageArt("home", "", S.IMAGES.home) : stageArt(finished ? "toit" : "rue")}
                    <div class="mv-hero-in">
                        ${finished ? `<span class="mv-kicker">Fin</span><h2>30 jours à Paris ✨</h2><p>შენ დაასრულე შენი პარიზული ამბავი.</p>`
                        : soon ? `<span class="mv-kicker">ეპიზოდი ${st.day} / ${DAYS}</span><h2>À suivre…</h2><p>შემდეგი ეპიზოდი მალე გაიხსნება. ✨</p>`
                        : `<span class="mv-kicker">ეპიზოდი ${st.day} / ${DAYS}</span><h2>${esc(plan.title)}</h2>
                           <button class="mv-btn mv-btn-big" id="mvPlay"><i class="fa-solid fa-play"></i> ${resume ? "გაგრძელება" : "ეპიზოდის დაწყება"}</button>`}
                    </div>
                </div>
                <nav class="mv-tabs">${tabs.map(([id, ic, label, n]) => `<button class="mv-tab ${homeTab === id ? "is-on" : ""}" data-tab="${id}"><i class="fa-solid ${ic}"></i> ${label}${n !== "" ? ` <small>${n}</small>` : ""}</button>`).join("")}</nav>
                <div class="mv-tabbody">${homeTab === "people" ? peopleHtml(metIds) : homeTab === "places" ? placesHtml(placeIds) : homeTab === "journal" ? journalHtml(journal) : daysHtml(finished)}</div>
            </div>`;
        body().querySelector(".mv-home").insertAdjacentHTML("beforeend",
            `<div class="mv-restart"><button class="mv-btn mv-btn-danger" id="mvRestart"><i class="fa-solid fa-rotate-left"></i> თამაშის თავიდან დაწყება</button></div>`);
        $("#mvRestart", root).onclick = askRestart;
        const play = $("#mvPlay", root);
        if (play) play.onclick = () => playDay(st.day);
        if (soon && play) play.remove();
        body().querySelectorAll(".mv-tab").forEach(b => b.onclick = () => renderHome(b.dataset.tab));
        body().querySelectorAll(".mv-day.is-done").forEach(b => b.onclick = () => tester ? askReplay(+b.dataset.d) : openJournalAt(+b.dataset.d));
        body().querySelectorAll(".mv-test-opt").forEach(b => b.onclick = () => setMajor(+b.dataset.d, b.dataset.scene, b.dataset.flag));
        body().querySelectorAll(".mv-day.is-now").forEach(b => b.onclick = () => playDay(st.day));
        body().querySelectorAll(".mv-person[data-id]").forEach(b => b.onclick = () => b.classList.toggle("is-open"));
        if (!finished) prefetch(st.day);
    }
    // start again from day 1 — asks in Georgian, the student must type "Supprimer"
    function askRestart() {
        const box = document.createElement("div");
        box.className = "mv-confirm";
        box.innerHTML = `
            <div class="mv-confirm-card" role="alertdialog" aria-modal="true">
                <div class="mv-confirm-ic"><i class="fa-solid fa-triangle-exclamation"></i></div>
                <h3>ნამდვილად გინდა თავიდან დაწყება?</h3>
                <p>მთელი პროგრესი წაიშლება: ეპიზოდები, შენი გადაწყვეტილებები, პერსონაჟები, ადგილები და დღიური. ამის დაბრუნება შეუძლებელია.</p>
                <p>დასადასტურებლად ჩაწერე სიტყვა <b>Supprimer</b>:</p>
                <input type="text" id="mvConfirmIn" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Supprimer">
                <div class="mv-confirm-btns">
                    <button class="mv-btn mv-btn-ghost" id="mvConfirmNo">გაუქმება</button>
                    <button class="mv-btn mv-btn-danger" id="mvConfirmYes" disabled><i class="fa-solid fa-trash"></i> წაშლა და თავიდან დაწყება</button>
                </div>
            </div>`;
        root.appendChild(box);
        const input = $("#mvConfirmIn", box), yes = $("#mvConfirmYes", box);
        const ok = () => input.value.trim().toLowerCase() === "supprimer";
        input.oninput = () => { yes.disabled = !ok(); };
        input.onkeydown = e => { if (e.key === "Enter" && ok()) yes.click(); if (e.key === "Escape") box.remove(); };
        $("#mvConfirmNo", box).onclick = () => box.remove();
        box.onclick = e => { if (e.target === box) box.remove(); };
        yes.onclick = async () => {
            if (!ok()) return;
            yes.disabled = true;
            st = freshState(); run = null; allowLess = true; st.resetAt = Date.now();
            lsDel("run"); lsSet("journal", {}); lsSet("recap", {});
            for (let d = 1; d <= DAYS; d++) for (let p = 0; p < PARTS; p++) lsDel("script|" + d + "|" + p);
            await saveState(true);
            box.remove();
            homeTab = "days";
            renderIntro();
        };
        setTimeout(() => input.focus(), 50);
    }
    function daysHtml(finished) {
        return `<div class="mv-days">${Array.from({ length: DAYS }, (_, i) => planOf(i + 1)).map(p => {
                const done = p.d <= st.done;
                const cur = p.d === st.day && !finished && !done && avail(p.d);
                return `<button class="mv-day ${done ? "is-done" : cur ? "is-now" : "is-off"}" data-d="${p.d}" ${done || cur ? "" : "disabled"} title="${esc(p.title)}">
                    <b>${p.d}</b><small>${done ? "✓" : cur ? "▶" : !avail(p.d) && p.d >= st.day ? "✨" : "🔒"}</small></button>`;
            }).join("")}</div>
            ${st.done && tester ? `<p class="mv-muted mv-replay-hint"><i class="fa-solid fa-rotate-left"></i> დააჭირე დასრულებულ ეპიზოდს (✓), რომ ხელახლა ითამაშო. ამ ეპიზოდისა და მომდევნოების პროგრესი წაიშლება.</p>` : ""}
            ${st.done && !tester ? `<p class="mv-muted mv-replay-hint"><i class="fa-solid fa-book-open"></i> დააჭირე დასრულებულ ეპიზოდს (✓), რომ მისი დღიური წაიკითხო.</p>` : ""}
            ${tester ? testerHtml() : ""}
            ${(() => {
                const rows = [];
                for (let d = 1; d <= (st.done || 0); d++) majorChoices(d).forEach(t => rows.push(`<li><em>ეპიზოდი ${d}</em>« ${esc(t)} »</li>`));
                return rows.length ? `<div class="mv-card mv-majors"><h3><i class="fa-solid fa-bolt"></i> ჩემი დიდი გადაწყვეტილებები</h3><ul>${rows.join("")}</ul><small class="mv-muted">ამ გადაწყვეტილებებს შესაბამისი შედეგები მოჰყვება!</small></div>` : "";
            })()}
            <p class="mv-muted mv-pad">✅ ${st.ok} ფრაზა · 🙊 ${st.rude} ზედმეტად თავისუფლად</p>`;
    }
    function peopleHtml(ids) {
        return `<div class="mv-grid2">${Object.keys(S.CHARS).filter(id => !S.CHARS[id].me).map(id => {
            const c = S.CHARS[id];
            if (!st.met[id]) return `<div class="mv-person is-unknown"><div class="mv-face mv-face-q">?</div><div><b>???</b><small>ჯერ არ შეგიხვედრია</small></div></div>`;
            const known = c.knows && has(c.knows);
            const role = known && c.roleKnown ? c.roleKnown : c.role;
            const more = (S.PEOPLE_KA || {})[known && (S.PEOPLE_KA || {})[id + "_known"] ? id + "_known" : id] || "";
            return `<button class="mv-person" data-id="${id}">${portrait(id)}<div><b>${esc(nameOf(id))}</b><small>${esc(role)}</small><span class="mv-hearts">${hearts(st.rel[id])}</span>
                <p class="mv-person-more">${esc(more)}</p></div></button>`;
        }).join("")}</div>
        <p class="mv-muted mv-pad">${ids.length ? "დააჭირე პერსონაჟს, რომ მეტი გაიგო." : "პერსონაჟები აქ გამოჩნდებიან, როცა შეხვდები."}</p>`;
    }
    function placesHtml(ids) {
        return `<div class="mv-grid2">${S.PLACES.map(id => {
            const info = (S.PLACES_KA || {})[id] || [PLACE_KA[id] || id, ""];
            if (!st.places[id]) return `<div class="mv-place is-unknown"><div class="mv-place-art mv-place-q"><i class="fa-solid fa-lock"></i></div><div><b>???</b><small>ჯერ არ გიპოვია</small></div></div>`;
            return `<div class="mv-place"><div class="mv-place-art time-${id === "toit" || id === "soiree" ? "soir" : "matin"}">${stageArt(id)}</div>
                <div><b>${esc(info[0])}</b><small>${esc(info[1])}</small><em>ეპიზოდი ${st.places[id]}</em></div></div>`;
        }).join("")}</div>`;
    }
    // the choices of one day (st.flags = { flag: day })
    function dayFlags(d) { return Object.fromEntries(Object.entries(st.flags || {}).filter(([, v]) => v === d).map(([k]) => [k, 1])); }
    // the MAJOR choices (with consequences) made on day d, as their French text
    function majorChoices(d) {
        const out = [];
        (SCRIPTS[d] || []).forEach(sc => (sc.choices || []).forEach(c => {
            if (c.consequence && c.flag && st.flags[c.flag] === d) out.push(fill(c.fr));
        }));
        return out;
    }
    // the journal of a finished written day can always be rewritten from the saved choices
    // (it lives on the device; this brings it back on a new phone or after it was lost)
    function restoreJournal() {
        const journal = lsGet("journal", {});
        let changed = false;
        for (let d = 1; d <= (st.done || 0); d++) {
            const fn = S["day" + d + "Journal"];
            if (!journal[d] && typeof fn === "function") { journal[d] = fn(dayFlags(d)); changed = true; }
        }
        if (changed) lsSet("journal", journal);
        return journal;
    }
    function journalHtml(journal) {
        const days = Object.keys(journal).map(Number).filter(d => d <= (st.done || 0)).sort((a, b) => a - b);
        if (!days.length) return `<p class="mv-muted mv-pad">ყოველი ეპიზოდის ბოლოს აქ შენი დღიური ჩაიწერება — ფრანგულად.</p>`;
        return `<div class="mv-journal">${days.map(d => `
            <article class="mv-page" id="mvJ${d}">
                <header><span>Épisode ${d}</span><h4>${esc(planOf(d).title)}</h4></header>
                <div class="mv-page-text">${richText(journal[d])}</div>
                ${majorChoices(d).length ? `<footer class="mv-page-choices"><b>⚡ Mes choix importants</b>${majorChoices(d).map(t => `<span>« ${esc(t)} »</span>`).join("")}</footer>` : ""}
            </article>`).join("")}</div>`;
    }

    // ---------- playing a day ----------
    function newRun(day) { return { day, part: 0, pos: 0, flags: {}, rel: {}, ok: 0, rude: 0, log: [], met: {}, places: {} }; }
    // an unfinished day is NOT saved: it stays only in memory while the game is open
    // (menu → back continues; closing the game or reloading the page starts the day again)
    function saveRun() {}
    function has(flag) { return !!(st.flags[flag] || (run && run.flags[flag])); }
    function avail(d) { return d <= READY && (!SCRIPTS[d] || SCRIPTS[d].some(sc => visible(sc))); }
    function visible(s) { return (!s.requires || has(s.requires)) && (!s.unless || !has(s.unless)); }

    async function playDay(day) {
        run = run && run.day === day ? run : newRun(day);
        $("#mvHome", root).hidden = false;
        if (!avail(day)) return renderHome();
        $("#mvSub", root).textContent = `ეპიზოდი ${day} · ${planOf(day).title}`;
        await showCurrent();
    }
    async function loadPartOrWait(day, part) {
        if (SCRIPTS[day]) return part === 0 ? getPart(day, 0) : null;
        try {
            if (!scripts[day + "|" + part] && !lsGet("script|" + day + "|" + part, null)) showWriting(part);
            const p = await getPart(day, part);
            if (part + 1 < PARTS) getPart(day, part + 1).catch(() => {});   // write the next part while playing
            return p;
        } catch (e) { return "error"; }
    }
    function showWriting(part) {
        body().innerHTML = `<div class="mv-loading"><div class="mv-eiffel">${'<svg viewBox="-20 -4 40 76" width="40"><g fill="currentColor">' + EIFFEL + "</g></svg>"}</div>
            <p>${["Paris s'éveille…", "L'après-midi commence…", "Le soir tombe sur Paris…"][part] || "…"}</p><small>ამბავი იწერება — რამდენიმე წამი</small></div>`;
    }
    async function showCurrent() {
        const day = run.day;
        const maxPart = SCRIPTS[day] ? 1 : PARTS;
        while (run.part < maxPart) {
            const part = await loadPartOrWait(day, run.part);
            if (!root) return;
            if (part === "error") {
                body().innerHTML = `<div class="mv-msg"><p>😔 ამბავი ვერ ჩაიტვირთა (ინტერნეტი ან AI დაკავებულია).</p><button class="mv-btn" id="mvRetry"><i class="fa-solid fa-rotate"></i> თავიდან ცდა</button></div>`;
                $("#mvRetry", root).onclick = () => showCurrent();
                return;
            }
            const scenes = part.scenes;
            while (run.pos < scenes.length && !visible(scenes[run.pos])) run.pos++;
            if (run.pos < scenes.length) return renderScene(scenes[run.pos], part);
            run.part++; run.pos = 0; saveRun();
        }
        return endDay();
    }

    function lineHtml(l, cls) {
        const name = charName(l);
        const me = S.CHARS[l.who] && S.CHARS[l.who].me;
        return `<div class="mv-line ${me ? "mv-me" : ""} ${cls || ""}" data-who="${esc(l.who)}" data-mood="${esc(l.mood || "normal")}">
            <span class="mv-line-face">${portrait(l.who, name, l.mood)}</span>
            <div class="mv-bubble"><b class="mv-who">${esc(name)}</b>
                <p class="mv-fr">« ${esc(fill(l.fr))} » </p>
</div></div>`;
    }
    function renderScene(s, part) {
        const day = run.day;
        // who is in the scene (portraits on the stage)
        const replyWho = c => [c.reply, ...(c.replies || [])].filter(Boolean).map(r => r.who);
        const speakers = [...new Set([...(s.lines || []).map(l => l.who), ...(s.choices || []).flatMap(replyWho)])].filter(w => S.CHARS[w]);
        const cast = speakers.filter(w => !S.CHARS[w].me).slice(0, 2);
        const heroOn = !!S.CHARS.pauline && (speakers.some(w => S.CHARS[w].me) || (s.choices || []).some(c => !c.action));
        const firstMood = w => ((s.lines || []).find(l => l.who === w) || {}).mood || "normal";
        cast.forEach(w => { run.met[w] = 1; });
        (s.lines || []).forEach(l => { if (S.CHARS[l.who] && !S.CHARS[l.who].me) run.met[l.who] = 1; });
        run.places = run.places || {}; run.places[s.place] = 1;
        if (s.flag) run.flags[s.flag] = 1;
        (s.meet || []).forEach(w => { if (S.CHARS[w]) run.met[w] = 1; });   // a scene can also mark something (e.g. "the cat lives here now")
        const script = SCRIPTS[day];
        // count only the scenes of the player's own path (flags chosen IN this episode count as "will come")
        const own = new Set(); (script || []).forEach(x => { if (x.flag) own.add(x.flag); (x.choices || []).forEach(c => c.flag && own.add(c.flag)); });
        const onPath = x => !x.alt && (!x.requires || has(x.requires) || own.has(x.requires)) && (!x.unless || !has(x.unless));
        const totalScenes = script ? script.filter(onPath).length : PARTS * 5;
        const idx = script ? script.slice(0, run.pos + 1).filter(onPath).length : run.part * 5 + run.pos + 1;
        const hasChoices = !!(s.choices && s.choices.length);
        // the last scene that will be shown in this episode?
        const isLast = !!script && !script.slice(run.pos + 1).some(x => visible(x));
        root.classList.remove("mv-clean");
        $("#mvEye", root).hidden = false;
        // everything is ON the picture: the text box at the bottom, the choices in the middle
        body().innerHTML = `
            <div class="mv-scene mood-${s.mood || "cozy"} ${s.box === "top" ? "box-top" : ""}">
                <div class="mv-stage time-${s.time || "midi"} place-${s.place}">
                    ${stageArt(s.place, s.time, s.image ? fill(s.image) : "")}
                    <div class="mv-fx ${s.weather ? "fx-" + s.weather : ""} ${s.time === "nuit" ? "fx-night" : ""}"></div>
                    <div class="mv-cast">${cast.map((w, i) => `<span class="mv-actor" data-actor="${w}" style="--i:${i}">${portrait(w, "", firstMood(w))}<em>${esc(nameOf(w))}</em></span>`).join("")}</div>
                    ${heroOn ? `<div class="mv-cast mv-cast-me"><span class="mv-actor" data-actor="pauline" style="--i:1">${portrait("pauline", "", firstMood("pauline"))}<em>${esc(S.CHARS.pauline ? S.CHARS.pauline.name : "")}</em></span></div>` : ""}
                    <span class="mv-where"><i class="fa-solid fa-location-dot"></i> ${esc(PLACE_KA[s.place] || "")} · ${esc(TIME_KA[s.time] || "")}</span>
                    <span class="mv-progress">${Math.min(idx, totalScenes)} / ${totalScenes}</span>
                </div>
                <div class="mv-panel" id="mvPanel">
                    ${s.callback ? `<div class="mv-callback"><i class="fa-solid fa-clock-rotate-left"></i><div><b>შენი გადაწყვეტილების შედეგი</b><span>${esc(fill(s.callback))}</span></div></div>` : ""}
                    ${s.narration ? `<p class="mv-narr" id="mvNarr"></p>` : `<p class="mv-narr mv-narr-empty" id="mvNarr"></p>`}
                    <div class="mv-lines">${(s.lines || []).map(l => lineHtml(l, "mv-hide")).join("")}</div>
                    ${[].concat(s.think || []).map(t => `<div class="mv-think mv-hide"><i class="fa-solid fa-cloud"></i> <em>${esc(fill(t))}</em></div>`).join("")}
                    <div class="mv-result" id="mvResult"></div>
                    ${s.major ? `<button class="mv-btn mv-next mv-major-btn mv-hide" id="mvMajorOpen">გაგრძელება <i class="fa-solid fa-arrow-right"></i></button>` : ""}
                    ${hasChoices ? "" : `<button class="mv-btn mv-next mv-hide ${isLast && !s.song ? "mv-end-btn" : ""}" id="mvNext">${isLast && !s.song ? '<i class="fa-solid fa-flag-checkered"></i> ეპიზოდის დასასრული' : `${esc(s.next || "გაგრძელება")} <i class="fa-solid fa-arrow-right"></i>`}</button>`}
                </div>
                ${hasChoices ? `<div class="mv-choicebox ${s.major ? "is-major" : ""}"><div class="mv-choices mv-hide">${s.choices.map((c, i) => `
                    <button class="mv-choice ${c.action ? "mv-action" : ""}" data-i="${i}">${c.action ? `<i class="fa-solid ${esc(c.icon || "fa-hand-pointer")}"></i> <span class="mv-choice-fr">${esc(fill(c.fr))}</span>` : `<span class="mv-choice-fr">« ${esc(fill(c.fr))} »</span>`}</button>`).join("")}</div></div>` : ""}
            </div>`;
        const panel = $("#mvPanel", root);
        panel.onscroll = () => panel.classList.toggle("is-scrolled", panel.scrollTop > 4);
        // narration types itself, then the rest appears
        const seq = ++sceneSeq;
        setMusic(script ? musicAt(script, run.pos) : (s.music && s.music !== "stop" ? s.music : wantMusic));
        const narr = $("#mvNarr", root), text = fill(s.narration || "");
        let i = 0, done = false;
        const reveal = () => {
            if (done) return; done = true;
            narr.textContent = text;
            if (s.sfx) {
                setTimeout(() => { if (seq === sceneSeq) sfx(s.sfx); }, 300);
                // the music ends softly after the sound (e.g. after the door bell)
                if (s.music === "stop") setTimeout(() => { if (seq === sceneSeq) setMusic("", 1800); }, 2700);
            }
            const items = [...root.querySelectorAll(".mv-scene .mv-hide")].filter(el => !el.closest(".mv-choicebox.is-major"));
            items.forEach((el, k) => setTimeout(() => showItem(el), 250 + k * 380));
        };
        const typer = setInterval(() => {
            if (!root || done) return clearInterval(typer);
            i += 2; narr.textContent = text.slice(0, i);
            if (i >= text.length) { clearInterval(typer); reveal(); }
        }, 18);
        narr.onclick = () => { clearInterval(typer); reveal(); };
        root.querySelectorAll(".mv-choice").forEach(b => b.onclick = () => choose(s, s.choices[+b.dataset.i], b));
        const nx = $("#mvNext", root);
        if (nx) nx.onclick = () => {
            if (!s.song) return nextScene();
            // after the song: the same scene, with the button to go on (or to end the episode)
            openKaraoke(s.song, fill(s.image || ""), () => {
                if (!root || !nx.isConnected) return;
                nx.classList.toggle("mv-end-btn", isLast);
                nx.innerHTML = isLast ? '<i class="fa-solid fa-flag-checkered"></i> ეპიზოდის დასასრული' : 'გაგრძელება <i class="fa-solid fa-arrow-right"></i>';
                nx.onclick = () => nextScene();
            });
        };
        const mo = $("#mvMajorOpen", root);
        if (mo) mo.onclick = () => openSplit(s);
    }
    // one more line appears in the text box on the picture; the box follows it
    function showItem(el) {
        if (!root || !el.isConnected) return;
        el.classList.add("mv-show");
        actorMood(el);
        const panel = $("#mvPanel", root);
        // keep the newest line at the bottom of the box, fully visible
        if (panel && panel.contains(el)) requestAnimationFrame(() => panel.scrollTo({ top: panel.scrollHeight, behavior: "smooth" }));
    }

    // ---------- a MAJOR choice: the screen splits in two ----------
    let majorTimer = null;
    function openSplit(s) {
        clearTimeout(majorTimer);
        if (!root || root.querySelector(".mv-split") || root.querySelector(".mv-choice.is-picked")) return;
        const win = $(".mv-window", root);
        const el = document.createElement("div");
        el.className = "mv-split";
        // both sides use the same picture → each side shows it whole in its own half (e.g. the phone twice)
        const imgs = s.choices.slice(0, 2).map(c => c.img || s.image || "");
        if (imgs[0] && imgs[0] === imgs[1]) el.classList.add("same-img");
        el.innerHTML = `
            <div class="mv-split-flash"></div>
            <div class="mv-split-head"><span><i class="fa-solid fa-bolt"></i> დიდი გადაწყვეტილება</span><small>${CONSEQ}</small></div>
            ${s.choices.slice(0, 2).map((c, i) => `
                <button class="mv-half mv-half-${i ? "r" : "l"}" data-i="${i}">
                    <span class="mv-half-bg" style="background-image:url('${esc(c.img || s.image || "")}')"></span>
                    <span class="mv-half-shade"></span>
                    <span class="mv-sparks">${"<i></i>".repeat(8)}</span>
                    <span class="mv-half-in">
                        ${c.face && S.CHARS[c.face] && S.CHARS[c.face].faces
                            ? `<span class="mv-half-ic mv-half-face"><img src="${esc(faceSrc(c.face, c.faceMood || "normal"))}" alt=""><i class="fa-solid ${esc(c.icon || "fa-phone")}"></i></span>`
                            : `<span class="mv-half-ic"><i class="fa-solid ${esc(c.icon || "fa-hand-pointer")}"></i></span>`}
                        <b>${esc(fill(c.fr))}</b>
                    </span>
                </button>`).join("")}
            <div class="mv-split-line"><i></i></div>
            <span class="mv-split-ou">ou</span>`;
        win.appendChild(el);
        splitOn = true; applyMusic(600); startLoop();
        const halves = [...el.querySelectorAll(".mv-half")];
        halves.forEach(h => {
            h.onmouseenter = () => { el.classList.toggle("lean-l", h.dataset.i === "0"); el.classList.toggle("lean-r", h.dataset.i === "1"); };
            h.onmouseleave = () => el.classList.remove("lean-l", "lean-r");
            h.onclick = () => {
                if (el.classList.contains("is-done")) return;
                const i = +h.dataset.i;
                el.classList.add("is-done", i ? "pick-r" : "pick-l");
                splitOn = false; stopLoop(1600);
                h.classList.add("is-chosen");
                setTimeout(() => {
                    el.classList.add("is-out");
                    const btn = root.querySelector(`.mv-choice[data-i="${i}"]`);
                    choose(s, s.choices[i], btn);
                    const mo = $("#mvMajorOpen", root); if (mo) mo.remove();
                    setTimeout(() => el.remove(), 600);
                }, 1100);
            };
        });
    }

    // the big picture of a person on the stage takes the expression of the line being shown
    function actorMood(el) {
        if (!root || !el || !el.dataset || !el.dataset.who) return;
        const who = el.dataset.who, src = faceSrc(who, el.dataset.mood);
        const actor = root.querySelector(`.mv-actor[data-actor="${who}"]`);
        if (!actor) return;
        actor.classList.add("is-talking");
        root.querySelectorAll(".mv-actor.is-talking").forEach(a => { if (a !== actor) a.classList.remove("is-talking"); });
        const img = actor.querySelector("img");
        if (src && img && !img.src.endsWith(src)) { img.classList.add("mv-swap"); setTimeout(() => { img.src = src; img.classList.remove("mv-swap"); }, 120); }
    }
    function choose(s, c, btn) {
        if (!c || root.querySelector(".mv-choice.is-picked")) return;
        btn.classList.add("is-picked");
        root.querySelectorAll(".mv-choice").forEach(b => { b.disabled = true; if (b !== btn) b.classList.add("is-faded"); });
        const box = root.querySelector(".mv-choicebox");
        if (box) setTimeout(() => box.classList.add("is-gone"), 350);
        const mo = $("#mvMajorOpen", root); if (mo) mo.remove();
        // effects
        if (c.type === "rude") run.rude++; else run.ok++;
        const rels = Object.entries(c.rel || {}).filter(([k, v]) => v && S.CHARS[k]);
        rels.forEach(([k, v]) => { run.rel[k] = (run.rel[k] || 0) + v; });
        if (c.flag) run.flags[c.flag] = 1;
        run.log.push({ fr: fill(c.fr), type: c.type, flag: c.flag || "", conseq: !!c.consequence });
        saveRun();
        // a quiet moment for yourself (read a book, listen to music...)
        if (c.reflect) return setTimeout(() => openReflect(c.reflect), 500);
        const replies = [c.reply, ...(c.replies || [])].filter(Boolean);
        replies.forEach(r => { if (S.CHARS[r.who] && !S.CHARS[r.who].me) run.met[r.who] = 1; });
        // what Pauline said or did goes into the text box first
        const picked = c.action
            ? `<div class="mv-act-chip mv-hide"><i class="fa-solid ${esc(c.icon || "fa-hand-pointer")}"></i> ${esc(fill(c.fr))}</div>`
            : lineHtml({ who: "pauline", fr: c.fr, mood: c.mood }, "mv-reply mv-hide");
        const tip = c.type === "rude" ? `
            <div class="mv-tip mv-tip-rude mv-hide"><b>🙊 ზედმეტად თავისუფლად</b>
                ${c.fix ? `<p>სწორად: <span class="mv-fix">« ${esc(fill(c.fix))} »</span></p>` : ""}
                ${c.note ? `<p class="mv-note">${esc(c.note)}</p>` : ""}</div>` : "";
        $("#mvResult", root).innerHTML = `
            ${picked}
            ${c.consequence ? `<div class="mv-conseq mv-hide"><i class="fa-solid fa-hourglass-half"></i><span>${CONSEQ}</span></div>` : ""}
            ${[].concat(c.think || []).map(t => `<div class="mv-think mv-hide"><i class="fa-solid fa-cloud"></i> <em>${esc(fill(t))}</em></div>`).join("")}
            ${replies.map(r => lineHtml(r, "mv-reply mv-hide")).join("")}
            ${c.after ? `<p class="mv-after mv-hide">${esc(fill(c.after))}</p>` : ""}
            ${tip}
            ${rels.length ? `<div class="mv-rels mv-hide">${rels.map(([k, v]) => `<span class="${v > 0 ? "up" : "down"}">${v > 0 ? "❤" : "💔"} ${esc(nameOf(k))} ${v > 0 ? "+" + v : v}</span>`).join("")}</div>` : ""}
            <button class="mv-btn mv-next mv-hide" id="mvNext2">გაგრძელება <i class="fa-solid fa-arrow-right"></i></button>`;
        // the answers appear one after the other, like a real conversation
        [...root.querySelectorAll("#mvResult .mv-hide")].forEach((el, k) => setTimeout(() => showItem(el), 250 + k * 700));
        $("#mvNext2", root).onclick = () => nextScene();
    }

    // ---------- a reflection moment: picture, cozy music, thoughts in the middle of the screen ----------
    // choice.reflect = { image, music: "cozy", thoughts: [...], seconds?: 60 } — about one minute, or until ✕
    // ---------- a song with its words on the screen (karaoke) ----------
    // The words come from a text file (one line = one line of the song). A line may start with its time:
    //   [00:12.50] the words…      → shown exactly then. Lines without a time are spread between the timed ones.
    // Timing helper: open the game with ?karaoke=timing → press SPACE (or click) when each line starts,
    // and at the end the game shows the file with all the times, ready to copy.
    async function loadLyrics(url) {
        try {
            const r = await fetch(url, { cache: "no-cache" });
            if (!r.ok) return [];
            return (await r.text()).split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith("#")).map(l => {
                const m = l.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
                return m ? { t: +m[1] * 60 + +m[2], text: m[3] } : { t: null, text: l };
            }).filter(x => x.text);
        } catch (e) { return []; }
    }
    function timeLyrics(lines, duration) {
        // lines with a time keep it; the others are spread (by their length) between the known times
        const n = lines.length;
        if (!n) return lines;
        const first = 6, last = Math.max(first + 10, duration - 4);
        const w = l => l.text.length + 8;
        const spread = (from, to, t0, t1) => {          // lines from … to-1, starting at t0, until t1
            const tot = lines.slice(from, to).reduce((a, l) => a + w(l), 0) || 1;
            let t = t0;
            for (let i = from; i < to; i++) { lines[i].t = t; t += (t1 - t0) * w(lines[i]) / tot; }
        };
        const anchors = lines.map((l, i) => l.t != null ? i : -1).filter(i => i >= 0);
        if (!anchors.length) spread(0, n, first, last);
        else {
            if (anchors[0] > 0) spread(0, anchors[0], first, lines[anchors[0]].t);
            anchors.forEach((a, k) => {
                const b = k + 1 < anchors.length ? anchors[k + 1] : n;
                const tEnd = b < n ? lines[b].t : last;
                spread(a, b, lines[a].t, tEnd);
            });
        }
        lines.forEach((l, i) => { l.end = i + 1 < n ? lines[i + 1].t : Math.min(duration, l.t + 6); });
        return lines;
    }
    function openKaraoke(song, image, done) {
        const timing = /karaoke=timing/.test(location.search);
        // the singer's face changes during the song (her expressions)
        const who = song.who && S.CHARS[song.who] && S.CHARS[song.who].faces ? song.who : null;
        const faceOf = who ? (m => faceSrc(who, m)) : null;
        const moods = song.moods || ["smiling", "normal", "smiling", "doubted", "smiling", "angry", "smiling", "normal"];
        const win = $(".mv-window", root);
        silence(800);
        const el = document.createElement("div");
        el.className = "mv-reflect mv-karaoke";
        el.innerHTML = `
            <img class="mv-reflect-img" src="${esc(image)}" alt="" draggable="false">
            <div class="mv-reflect-shade mv-karaoke-shade"></div>
            <div class="mv-lights" aria-hidden="true"><i></i><i></i><i></i><i></i><b></b>${"<s></s>".repeat(10)}</div>
            <span class="mv-karaoke-who"><i class="fa-solid fa-microphone"></i> ${esc(song.singer || "")}</span>
            ${faceOf ? `<div class="mv-karaoke-face"><img id="mvKFace" src="${esc(faceOf("smiling"))}" alt=""></div>` : ""}
            ${timing ? "" : `<div class="mv-karaoke-score" id="mvKScore" hidden>🎯 <b>0</b> / <span>0</span></div>
            <div class="mv-karaoke-fb" id="mvKFb"></div>
            <div class="mv-karaoke-cue" id="mvKCue" aria-hidden="true"><span>👆</span><b>MAINTENANT !</b></div>
            <div class="mv-karaoke-hint" id="mvKHint" hidden>👆 დააჭირე ეკრანს (ან SPACE-ს) ზუსტად მაშინ, როცა ახალი სტრიქონი იწყება!</div>`}
            <div class="mv-karaoke-lines" id="mvKLines"></div>
            ${timing ? `<div class="mv-karaoke-timing">⏱ SPACE / click = ახალი სტრიქონის დასაწყისი</div>` : ""}
            <button class="mv-reflect-x" id="mvKX" title="დასრულება"><i class="fa-solid fa-xmark"></i></button>
            <div class="mv-reflect-bar"><i id="mvKBar" style="animation:none;transform:scaleX(0)"></i></div>`;
        win.appendChild(el);
        const box = $("#mvKLines", el), bar = $("#mvKBar", el);
        const audio = new Audio(song.audio);
        audio.volume = soundOn ? Math.min(1, VOL + 0.2) : 0;
        let lines = [], page = -1, ended = false, raf = 0, lastLine = -2;
        const stamps = [];
        // rhythm game: tap (click / SPACE) when each line starts. Too early / too late → the line turns red.
        const judged = [];               // per line: "perfect" | "good" | "early" | "late" | "miss"
        let hits = 0, fbTimer = 0;
        const fbEl = $("#mvKFb", el), scoreEl = $("#mvKScore", el), hintEl = $("#mvKHint", el);
        const FB = { perfect: "✨ Parfait !", good: "👍 Bien !", early: "⏪ Trop tôt !", late: "⏩ Trop tard !", miss: "❌ Raté !", retry: "⏪ Trop tôt ! Réessaie…" };
        const triedEarly = [];
        function feedback(how) {
            if (!fbEl) return;
            fbEl.textContent = FB[how]; fbEl.className = "mv-karaoke-fb is-" + how;
            void fbEl.offsetWidth; fbEl.classList.add("is-on");
            clearTimeout(fbTimer); fbTimer = setTimeout(() => fbEl.classList.remove("is-on"), 900);
        }
        function judge(k, how) {
            if (judged[k]) return;
            judged[k] = how;
            if (how === "perfect" || how === "good") hits++;
            const pEl = box.querySelector(`p[data-i="${k}"]`);
            if (pEl) pEl.dataset.judge = how;
            if (scoreEl) { scoreEl.hidden = false; $("b", scoreEl).textContent = hits; $("span", scoreEl).textContent = lines.length; }
            feedback(how);
        }
        function tap() {
            if (timing || !lines.length || ended) return;
            if (hintEl) hintEl.hidden = true;
            const c = audio.currentTime;
            const k = lines.findIndex((l, i) => !judged[i] && l.t + 1.2 >= c);   // the next line not judged yet
            if (k < 0) return;
            const diff = c - lines[k].t;
            if (diff < -0.7) {
                // too early: the line turns red for now… but you can still catch it with another tap
                triedEarly[k] = true;
                const pEl = box.querySelector(`p[data-i="${k}"]`);
                if (pEl) pEl.dataset.judge = "early";
                feedback("retry");
                return;
            }
            judge(k, Math.abs(diff) <= 0.35 ? "perfect" : Math.abs(diff) <= 0.7 ? "good" : "late");
        }
        const words = l => l.text.split(/\s+/);
        function drawPage(p) {
            page = p;
            const slice = lines.slice(p * 4, p * 4 + 4);
            box.innerHTML = slice.map((l, k) => `<p data-i="${p * 4 + k}" ${judged[p * 4 + k] || triedEarly[p * 4 + k] ? `data-judge="${judged[p * 4 + k] || "early"}"` : ""}>${words(l).map(w => `<span>${esc(w)}</span>`).join(" ")}</p>`).join("");
        }
        function tick() {
            if (ended) return;
            const t = audio.currentTime, d = audio.duration || 1;
            bar.style.transform = `scaleX(${Math.min(1, t / d)})`;
            if (lines.length && !timing) {
                let i = lines.findIndex((l, k) => t >= l.t && t < l.end);
                if (i < 0) i = t < lines[0].t ? -1 : lines.length - 1;
                const p = Math.max(0, Math.floor(Math.max(i, 0) / 4));
                if (p !== page) drawPage(p);
                // lines nobody tapped → missed
                lines.forEach((l, k) => { if (!judged[k] && t > l.t + 1.2) judge(k, triedEarly[k] ? "early" : "miss"); });
                // the signal: tap NOW (from a little before the line until the end of its window)
                const cue = $("#mvKCue", el);
                if (cue) cue.classList.toggle("is-on", lines.some((l, k) => !judged[k] && t >= l.t - 0.45 && t <= l.t + 0.7));
                // a new line: the singer changes expression
                if (i !== lastLine) {
                    lastLine = i;
                    const f = $("#mvKFace", el);
                    if (f && i >= 0) { f.classList.add("is-swap"); setTimeout(() => { f.src = faceOf(moods[i % moods.length]); f.classList.remove("is-swap"); }, 150); }
                    if (hintEl && i < 0 && lines.length) hintEl.hidden = false;
                }
                box.querySelectorAll("p").forEach(pEl => {
                    const k = +pEl.dataset.i, l = lines[k];
                    pEl.classList.toggle("is-now", k === i);
                    pEl.classList.toggle("is-past", k < i);
                    const spans = pEl.querySelectorAll("span");
                    if (k < i) spans.forEach(s => s.classList.add("is-sung"));
                    else if (k > i) spans.forEach(s => s.classList.remove("is-sung"));
                    else {
                        // word by word: by the length of the words
                        const prog = Math.min(1, (t - l.t) / Math.max(0.5, (l.end - l.t) * 0.92));
                        const ws = words(l), tot = ws.reduce((n, w) => n + w.length + 1, 0);
                        let acc = 0;
                        spans.forEach((s, j) => { acc += ws[j].length + 1; s.classList.toggle("is-sung", acc / tot <= prog + 0.02); });
                    }
                });
            }
            raf = requestAnimationFrame(tick);
        }
        function finish() {
            if (ended) return; ended = true;
            cancelAnimationFrame(raf);
            fadeTo(audio, 0, 1400, () => audio.pause());
            if (timing && stamps.length) {
                const fmt = t => { const m = Math.floor(t / 60), s2 = (t - m * 60).toFixed(2).padStart(5, "0"); return `[${String(m).padStart(2, "0")}:${s2}]`; };
                const txt = lines.map((l, i) => (stamps[i] != null ? fmt(stamps[i]) + " " : "") + l.text).join("\n");
                el.innerHTML = `<div class="mv-karaoke-out"><h3>⏱ ${esc(song.lyrics)}</h3><p>დააკოპირე და ჩასვი ამ ფაილში:</p><textarea readonly>${esc(txt)}</textarea><button class="mv-btn" id="mvKDone">OK</button></div>`;
                $("#mvKDone", el).onclick = () => { el.remove(); done && done(); };
                return;
            }
            const played = judged.filter(Boolean).length;
            if (!timing && lines.length && played) {
                const pct = Math.round(hits / lines.length * 100);
                const stars = pct >= 85 ? "⭐⭐⭐" : pct >= 55 ? "⭐⭐" : pct >= 25 ? "⭐" : "🎤";
                const bestKey = "karaoke-best|" + song.audio;
                const before = lsGet(bestKey, 0), isBest = hits > before;
                if (isBest) lsSet(bestKey, hits);
                const card = document.createElement("div");
                card.className = "mv-karaoke-result";
                card.innerHTML = `<div><span>${stars}</span><b>${hits} / ${lines.length}</b>
                    <small>${pct >= 85 ? "Bravo, quel rythme !" : pct >= 55 ? "Très bien !" : "Continue, tu vas y arriver !"}</small>
                    <em>${isBest ? "🏆 Nouveau record !" : `🏆 Meilleur score : ${before} / ${lines.length}`}</em>
                    <div class="mv-karaoke-btns">
                        <button class="mv-btn mv-btn-ghost" id="mvKAgain"><i class="fa-solid fa-rotate-right"></i> Rechanter</button>
                        <button class="mv-btn" id="mvKGoOn">გაგრძელება <i class="fa-solid fa-arrow-right"></i></button>
                    </div></div>`;
                el.appendChild(card);
                $("#mvKGoOn", card).onclick = () => { el.classList.add("is-out"); setTimeout(() => { el.remove(); if (root) done && done(); }, 1100); };
                $("#mvKAgain", card).onclick = () => { card.remove(); restart(); };
                return;
            }
            el.classList.add("is-out");
            setTimeout(() => { el.remove(); if (root) done && done(); }, 1100);
        }
        function restart() {
            judged.length = 0; triedEarly.length = 0; hits = 0; lastLine = -2; page = -1; ended = false;
            if (scoreEl) { scoreEl.hidden = true; $("b", scoreEl).textContent = 0; }
            clearInterval(audio._fade);
            audio.currentTime = 0;
            audio.volume = soundOn ? Math.min(1, VOL + 0.2) : 0;
            audio.play().catch(() => {});
            if (lines.length) drawPage(0);
            raf = requestAnimationFrame(tick);
        }
        $("#mvKX", el).onclick = e => { e.stopPropagation(); finish(); };
        if (!timing) {
            el.addEventListener("pointerdown", e => { if (!e.target.closest(".mv-reflect-x, .mv-karaoke-result")) tap(); });
            const key = e => {
                if (!el.isConnected) return document.removeEventListener("keydown", key);   // the song screen is closed
                if (e.code === "Space" && !ended) { e.preventDefault(); tap(); }
            };
            document.addEventListener("keydown", key);
        }
        audio.addEventListener("ended", finish);
        if (timing) {
            const mark = () => { if (stamps.length < lines.length) { stamps.push(audio.currentTime); const k = stamps.length - 1; drawPage(Math.floor(k / 4)); box.querySelectorAll("p").forEach(pEl => pEl.classList.toggle("is-now", +pEl.dataset.i === k)); } };
            el.addEventListener("click", e => { if (!e.target.closest(".mv-reflect-x")) mark(); });
            const key = e => { if (e.code === "Space") { e.preventDefault(); mark(); } };
            document.addEventListener("keydown", key);
            audio.addEventListener("pause", () => document.removeEventListener("keydown", key));
        }
        const startSong = (ls, playing) => {
            if (!playing) audio.play().catch(() => {});
            const go = () => { lines = timeLyrics(ls, audio.duration || 150); if (lines.length) drawPage(0); };
            if (audio.readyState >= 1) go(); else audio.addEventListener("loadedmetadata", go, { once: true });
            raf = requestAnimationFrame(tick);
        };
        if (!timing) { audio.play().catch(() => {}); loadLyrics(song.lyrics).then(ls => startSong(ls, true)); return; }   // play right in the click (phones)
        loadLyrics(song.lyrics).then(ls => {
            if (ls.length) return startSong(ls);
            // timing helper with an empty file: paste the words here, one line of the song per line
            const pasteBox = document.createElement("div");
            pasteBox.className = "mv-karaoke-out";
            pasteBox.innerHTML = `<h3>⏱ ${esc(song.lyrics)}</h3><p>ჩასვი სიმღერის ტექსტი (ერთი სტრიქონი = ერთი ხაზი), მერე დააჭირე „დაწყება“ და ყოველი სტრიქონის დასაწყისში დააჭირე SPACE-ს.</p>
                <textarea id="mvKPaste" placeholder="…"></textarea><button class="mv-btn" id="mvKGo">დაწყება ▶</button>`;
            el.appendChild(pasteBox);
            $("#mvKGo", pasteBox).onclick = () => {
                const ls2 = $("#mvKPaste", pasteBox).value.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(text => ({ t: null, text }));
                pasteBox.remove();
                startSong(ls2);
            };
        });
    }

    function openReflect(r) {
        const win = $(".mv-window", root);
        const thoughts = (r.thoughts || []).map(fill);
        // each thought stays about 10 seconds on the screen (enough time to read it calmly)
        const slot = r.slot || 10500;
        const total = 1600 + thoughts.length * slot;
        const el = document.createElement("div");
        el.className = "mv-reflect";
        el.innerHTML = `
            <img class="mv-reflect-img" src="${esc(r.image || "")}" alt="" draggable="false">
            <div class="mv-reflect-shade"></div>
            <div class="mv-reflect-text"><p id="mvThought"></p></div>
            <button class="mv-reflect-x" id="mvReflectX" title="დასრულება"><i class="fa-solid fa-xmark"></i></button>
            <div class="mv-reflect-bar"><i style="animation-duration:${total}ms"></i></div>`;
        win.appendChild(el);
        const mySeq = sceneSeq;
        if (r.music) setMusic(r.music, 1500);
        const p = $("#mvThought", el);
        const timers = [];
        thoughts.forEach((t, k) => {
            timers.push(setTimeout(() => {
                p.classList.remove("is-in"); p.textContent = t;
                void p.offsetWidth;              // restart the animation
                p.style.animationDuration = slot + "ms";
                p.classList.add("is-in");
            }, 1600 + k * slot));
        });
        let ended = false;
        const end = () => {
            if (ended) return; ended = true;
            timers.forEach(clearTimeout);
            el.classList.add("is-out");
            setMusic("", 2200);
            setTimeout(() => { el.remove(); if (root && mySeq === sceneSeq) nextScene(); }, 1100);
        };
        timers.push(setTimeout(end, 1600 + thoughts.length * slot));
        $("#mvReflectX", el).onclick = end;
    }
    function nextScene() { run.pos++; saveRun(); showCurrent(); }

    function openJournalAt(d) {
        homeTab = "journal"; renderHome();
        const el = $("#mvJ" + d, root); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    // ---------- TEST account only: change the big choices of finished episodes without replaying ----------
    function testerHtml() {
        const rows = [];
        for (let d = 1; d <= (st.done || 0); d++) {
            (SCRIPTS[d] || []).filter(sc => sc.major && visible(sc)).forEach(sc => {
                rows.push(`<div class="mv-test-row"><em>ეპიზოდი ${d}</em><div class="mv-test-opts">${(sc.choices || []).filter(c => c.flag).map(c =>
                    `<button class="mv-test-opt ${st.flags[c.flag] === d ? "is-on" : ""}" data-d="${d}" data-scene="${esc(sc.id)}" data-flag="${esc(c.flag)}">${esc(fill(c.fr))}</button>`).join("")}</div></div>`);
            });
        }
        if (!rows.length) return "";
        return `<div class="mv-card mv-test"><h3><i class="fa-solid fa-flask"></i> ტესტი: დიდი გადაწყვეტილებების შეცვლა</h3>
            <small class="mv-muted">მხოლოდ შენ ხედავ ამას. შეცვლისას შემდეგი ეპიზოდების ის არჩევანი, რომელიც ახალ გზას აღარ ეკუთვნის, იშლება. თუ ახალი არჩევანი გამოჩნდა არჩევის გარეშე, აქვე აირჩიე.</small>
            ${rows.join("")}</div>`;
    }
    async function setMajor(d, sceneId, flag) {
        const sc = (SCRIPTS[d] || []).find(x => x.id === sceneId);
        if (!sc) return;
        (sc.choices || []).forEach(c => { if (c.flag && st.flags[c.flag] === d) delete st.flags[c.flag]; });
        st.flags[flag] = d;
        // the later episodes: forget the choices of scenes that are not on the new path any more
        for (let pass = 0; pass < 4; pass++) {
            let changed = false;
            for (let e = d; e <= (st.done || 0); e++) {
                const flagsOf = x => [x.flag, ...(x.choices || []).map(c => c.flag)].filter(Boolean);
                const ownUnless = x => x.unless && flagsOf(x).includes(x.unless);   // "unless" its own flag: still on the path
                const onPath = x => (!x.requires || has(x.requires)) && (!x.unless || ownUnless(x) || !has(x.unless));
                const keep = new Set((SCRIPTS[e] || []).filter(onPath).flatMap(flagsOf));   // a flag that a scene of the path can give
                (SCRIPTS[e] || []).filter(x => !onPath(x)).flatMap(flagsOf).forEach(f => {
                    if (st.flags[f] === e && !keep.has(f) && !(e === d && f === flag)) { delete st.flags[f]; changed = true; }
                });
            }
            if (!changed) break;
        }
        // the journal pages from this episode on are written again from the new choices
        const journal = lsGet("journal", {});
        Object.keys(journal).forEach(e => { if (+e >= d) delete journal[e]; });
        lsSet("journal", journal);
        allowLess = true;
        st.resetAt = Date.now();
        await saveState(true);
        renderHome("days");
    }

    // ---------- replay a finished episode: this episode and ALL the later ones are erased ----------
    function askReplay(d) {
        if (!tester) return openJournalAt(d);
        const last = st.done || d;
        const range = last > d ? `${d}–${last}` : `${d}`;
        const box = document.createElement("div");
        box.className = "mv-confirm";
        box.innerHTML = `
            <div class="mv-confirm-card mv-replay-card" role="dialog" aria-modal="true">
                <div class="mv-confirm-ic mv-replay-ic"><i class="fa-solid fa-rotate-left"></i></div>
                <h3>ეპიზოდი ${d} · ${esc(planOf(d).title)}</h3>
                <p>თუ ამ ეპიზოდს ხელახლა ითამაშებ, <b>ეპიზოდი ${range}-ის პროგრესი წაიშლება</b>: გადაწყვეტილებები, დღიურის გვერდები, პერსონაჟები და ადგილები, რომლებიც მასში გაიხსნა.</p>
                <p class="mv-muted-dark">ეპიზოდი ${d}-მდე ყველაფერი ისე დარჩება, როგორც არის.</p>
                <div class="mv-confirm-btns">
                    <button class="mv-btn mv-btn-ghost" id="mvRpJournal"><i class="fa-solid fa-book-open"></i> დღიური</button>
                    <button class="mv-btn" id="mvRpPlay"><i class="fa-solid fa-rotate-left"></i> ხელახლა თამაში</button>
                </div>
            </div>`;
        root.appendChild(box);
        box.onclick = e => { if (e.target === box) box.remove(); };
        $("#mvRpJournal", box).onclick = () => {
            box.remove(); homeTab = "journal"; renderHome();
            const el = $("#mvJ" + d, root); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
        };
        $("#mvRpPlay", box).onclick = async () => {
            $("#mvRpPlay", box).disabled = true;
            await rollbackTo(d);
            box.remove();
            playDay(d);
        };
    }
    // erase episode d and everything after it (keep 1 … d-1)
    async function rollbackTo(d) {
        const hist = st.hist || {};
        let legacy = false;
        for (let e = d; e <= (st.done || 0); e++) {
            const h = hist[e];
            if (!h) { legacy = true; continue; }
            Object.entries(h.rel || {}).forEach(([k, v]) => { st.rel[k] = (st.rel[k] || 0) - v; if (!st.rel[k]) delete st.rel[k]; });
            (h.met || []).forEach(k => { delete st.met[k]; });
            st.ok = Math.max(0, st.ok - (h.ok || 0)); st.rude = Math.max(0, st.rude - (h.rude || 0));
        }
        Object.keys(hist).forEach(e => { if (+e >= d) delete hist[e]; });
        st.hist = hist;
        Object.keys(st.flags).forEach(f => { if (st.flags[f] >= d) delete st.flags[f]; });
        Object.keys(st.places).forEach(p => { if (st.places[p] >= d) delete st.places[p]; });
        // progress saved before this feature: rebuild "people met" from the episodes that are kept
        if (legacy) {
            const met = {};
            for (let e = 1; e < d; e++) (SCRIPTS[e] || []).filter(sc => visible(sc)).forEach(sc => {
                (sc.lines || []).forEach(l => { met[l.who] = 1; });
                (sc.choices || []).forEach(c => [c.reply, ...(c.replies || [])].filter(Boolean).forEach(r => { met[r.who] = 1; }));
                (sc.meet || []).forEach(w => { met[w] = 1; });
            });
            Object.keys(st.met).forEach(k => { if (!met[k]) delete st.met[k]; });
        }
        st.done = d - 1;
        st.day = d;
        const journal = lsGet("journal", {}), recap = lsGet("recap", {});
        Object.keys(journal).forEach(e => { if (+e >= d) delete journal[e]; });
        Object.keys(recap).forEach(e => { if (+e >= d) delete recap[e]; });
        lsSet("journal", journal); lsSet("recap", recap);
        run = null;
        allowLess = true;            // less progress on purpose: allowed to replace the saved copy
        st.resetAt = Date.now();     // so other devices don't bring the erased episodes back
        await saveState(true);
    }

    // ---------- end of the day ----------
    async function endDay() {
        const day = run.day;
        const last = SCRIPTS[day] ? await getPart(day, 0) : await getPart(day, PARTS - 1).catch(() => null);
        st.hist = st.hist || {};
        st.hist[day] = { rel: Object.assign({}, run.rel), met: Object.keys(run.met).filter(k => !st.met[k]), ok: run.ok, rude: run.rude };
        Object.keys(run.flags).forEach(f => { st.flags[f] = day; });
        Object.entries(run.rel).forEach(([k, v]) => { st.rel[k] = clamp((st.rel[k] || 0) + v, -10, 10); });
        Object.keys(run.met).forEach(k => { st.met[k] = 1; });
        Object.keys(run.places || {}).forEach(k => { if (!st.places[k]) st.places[k] = day; });
        st.ok += run.ok; st.rude += run.rude;
        st.done = Math.max(st.done, day);
        st.last = todayKey();
        if (day < DAYS) st.day = day + 1;
        const journal = lsGet("journal", {}), recap = lsGet("recap", {});
        const jfn = S["day" + day + "Journal"];
        journal[day] = typeof jfn === "function" ? jfn(run.flags) : ((last && last.journal) || "Une journée de plus à **Paris**.\n\nChaque jour, cette ville devient un peu plus **la mienne**.");
        recap[day] = (last && last.recap) || planOf(day).title;
        lsSet("journal", journal); lsSet("recap", recap);
        const r = run;
        run = null; lsDel("run");
        await saveState(true);
        if (typeof window.ouiTrack === "function") { try { window.ouiTrack("game", "mavie-" + day); } catch (e) {} }
        // admin statistics: this day is finished + its major choices (with consequences)
        if (typeof api === "function") {
            const decisions = r.log.filter(l => l.conseq && l.flag).map(l => l.flag);
            api("/api/games/played", { method: "POST", body: JSON.stringify({ game: "mavie", item: day, decisions }) }).catch(() => {});
        }
        // write tomorrow's morning already (so it opens instantly)
        if (day < DAYS) prefetch(day + 1);
        renderSummary(day, r, journal[day]);
    }
    function renderSummary(day, r, journalText) {
        silence(1200);
        root.classList.remove("mv-clean"); $("#mvEye", root).hidden = true;
        const choices = r.log.filter(l => l.conseq);
        const rels = Object.entries(r.rel).filter(([, v]) => v);
        const total = r.ok + r.rude;
        const next = day < DAYS && avail(day + 1);
        body().innerHTML = `
            <div class="mv-summary">
                <div class="mv-sum-head time-${planOf(day).endTime || "nuit"}">${stageArt(planOf(day).endPlace || "toit", "", planOf(day).endImage || "")}<div class="mv-hero-in"><span class="mv-kicker">ეპიზოდის დასასრული · ეპიზოდი ${day}</span><h2>${esc(planOf(day).title)}</h2>
                    <p>${next ? `შემდეგი: <b>ეპიზოდი ${day + 1} · ${esc(planOf(day + 1).title)}</b>` : day < DAYS ? "À suivre… ეპიზოდი " + (day + 1) + " მალე გაიხსნება ✨" : "Fin. Merci, Paris ! ✨"}</p></div></div>
                <div class="mv-sum-grid">
                    <article class="mv-page mv-span2"><header><span>Épisode ${day}</span><h4>Mon journal</h4></header><div class="mv-page-text">${richText(journalText)}</div></article>
                    <div class="mv-card"><h3>🇫🇷 ამ ეპიზოდში</h3>
                        <div class="mv-score"><span><b>${r.ok}</b> ✅ ფრაზა</span><span><b>${r.rude}</b> 🙊 ზედმეტად თავისუფლად</span></div>
                        ${total ? `<div class="mv-bar"><i style="width:${Math.round(r.ok / total * 100)}%"></i></div>` : ""}</div>
                    ${choices.length ? `<div class="mv-card"><h3>⏳ გადაწყვეტილებები შედეგებით</h3><ul class="mv-decs">${choices.map(c => `<li>« ${esc(c.fr)} »</li>`).join("")}</ul><p class="mv-muted">მათ შედეგებს მომდევნო ეპიზოდებში ნახავ...</p></div>` : ""}
                    ${rels.length ? `<div class="mv-card"><h3>❤ ურთიერთობები</h3>${rels.map(([k, v]) => `<div class="mv-relrow">${portrait(k)}<b>${esc(nameOf(k))}</b><span class="${v > 0 ? "up" : "down"}">${v > 0 ? "+" + v : v}</span><span class="mv-hearts">${hearts(st.rel[k])}</span></div>`).join("")}</div>` : ""}
                </div>
                <div class="mv-sum-btns">
                    <button class="mv-btn mv-btn-ghost" id="mvToHome"><i class="fa-solid fa-calendar-days"></i> მენიუ</button>
                    ${next ? `<button class="mv-btn mv-btn-big" id="mvNextDay"><i class="fa-solid fa-play"></i> ეპიზოდი ${day + 1} — დაწყება</button>` : ""}
                </div>
            </div>`;
        $("#mvToHome", root).onclick = () => renderHome("days");
        const nd = $("#mvNextDay", root);
        if (nd) nd.onclick = () => playDay(st.day);
        $(".mv-body", root).scrollTop = 0;
    }

    window.MaVie = { open, close, _fill: fill, _clean: cleanScenes };
})();
