// ============================================================
// games.html — "თამაშები": the student's games.
// For now: "Bataille de mots" (js/pages/vocab-game.js). The student picks a game,
// then a week, and plays with that week's words and phrases.
// To add a game later: add one entry in GAMES (with its own start function).
// Needs: config.js, common.js, api.js, content-loader.js (vocabDataset), vocab-game.js
// ============================================================
const _supabase = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const COURSE_THEMES = {
    "A1 - სასაუბრო კურსი": ["#0072ce", "linear-gradient(135deg, #004280 0%, #0072ce 100%)"],
    "A2 - სასაუბრო კურსი": ["#008751", "linear-gradient(135deg, #004d2e 0%, #008751 100%)"],
    "DELF A2 - კურსი": ["#3b51d8", "linear-gradient(135deg, #1d2570 0%, #3b51d8 100%)"],
    "A2 - DELF კურსი": ["#3b51d8", "linear-gradient(135deg, #1d2570 0%, #3b51d8 100%)"],
    "DELF B1 - კურსი": ["#b01268", "linear-gradient(135deg, #4d0028 0%, #b01268 100%)"],
    "B1 - DELF კურსი": ["#b01268", "linear-gradient(135deg, #4d0028 0%, #b01268 100%)"],
    "B1 - სასაუბრო კურსი": ["#b01268", "linear-gradient(135deg, #4d0028 0%, #b01268 100%)"]
};

const GAMES = [
    {
        id: "bataille", title: "Bataille de mots", ka: "სიტყვების ბრძოლა", icon: "fa-solid fa-chess-board",
        desc: "დაიპყარი დაფა სიტყვებით! უპასუხე კითხვებს, დაიკავე უჯრები და მოუგე რობოს. 3 დონე: დამწყები, საშუალო, ექსპერტი.",
        tags: ["ლექსიკა", "ფრაზები", "რობოს წინააღმდეგ"],
        needsWeek: true,
        start: (w) => window.VocabGame.open({
            words: w.words, phrases: w.phrases, weekLabel: w.label,
            storageKey: studentCourse + "|" + w.key, course: studentCourse, week: w.num
        })
    },
    {
        id: "mavie", title: "Ma vie à Paris", ka: "ჩემი ცხოვრება პარიზში", icon: "fa-solid fa-landmark",
        desc: "30 დღე პარიზში — ყოველდღე ახალი თავი (~10 წუთი). კაფე, მეზობლები, მეგობრები და ინტრიგები. შენი არჩევანი მომავალს ცვლის!",
        tags: ["ისტორია", "არჩევანი", "30 დღე"],
        needsWeek: false,
        start: () => window.MaVie ? window.MaVie.open() : alert("თამაში ვერ ჩაიტვირთა. განაახლე გვერდი.")
    }
];

let studentCourse = null, currentGame = null;

async function handleLogout() {
    await _supabase.auth.signOut();
    window.location.href = "index.html";
}
function plain(html) {
    const d = document.createElement("div");
    d.innerHTML = String(html ?? "");
    return (d.textContent || "").trim();
}
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
const $id = id => document.getElementById(id);

// ---------- login ----------
let loadedFor = null;
_supabase.auth.onAuthStateChange((event, session) => {
    const ok = !!(session && session.user);
    $id("authRequiredMessage").style.display = ok ? "none" : "block";
    $id("protectedContent").style.display = ok ? "block" : "none";
    $id("logoutBtn").style.display = ok ? "block" : "none";
    if (ok && loadedFor !== session.user.id) {
        loadedFor = session.user.id;
        if (typeof loadHeaderScore === "function") loadHeaderScore(session.user.email);
        start(session);
    }
    if (!ok) loadedFor = null;
});

async function start(session) {
    try {
        const { data: st } = await _supabase.from("Students").select("course, is_active").eq("auth_id", session.user.id).maybeSingle();
        if (!st) { $id("gmLoading").innerHTML = "სტუდენტის პროფილი ვერ მოიძებნა."; return; }
        if (st.is_active === false) { $id("gmLoading").innerHTML = "თქვენი პროფილი დეაქტივირებულია. მიმართეთ ადმინისტრატორს."; return; }
        studentCourse = st.course;
        const theme = COURSE_THEMES[studentCourse] || ["#0055a5", "linear-gradient(135deg, #0055a5 0%, #0077e6 100%)"];
        document.documentElement.style.setProperty("--course-color", theme[0]);
        document.documentElement.style.setProperty("--course-gradient", theme[1]);
        await loadCourseContent("vocab");
        renderGames();
    } catch (e) {
        console.error(e);
        $id("gmLoading").innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> თამაშები ვერ ჩაიტვირთა. განაახლე გვერდი.';
    }
}

// ---------- the list of games ----------
function renderGames() {
    $id("gmLoading").hidden = true;
    $id("gmGrid").hidden = false;
    $id("gmGrid").innerHTML = GAMES.map(g => `
        <article class="gm-card">
            <button type="button" class="gm-thumb gm-thumb-${g.id}" data-game="${g.id}" aria-label="${esc(g.title)} — ითამაშე">${thumbOf(g)}</button>
            <div class="gm-card-body">
                <div class="gm-desc"><div class="gm-desc-in">
                    <h2>${esc(g.title)}</h2>
                    <p class="gm-card-ka">${esc(g.ka)}</p>
                    <p class="gm-card-text">${esc(g.desc)}</p>
                    <div class="gm-tags">${g.tags.map(t => `<span>${esc(t)}</span>`).join("")}</div>
                </div></div>
                <button type="button" class="gm-play" data-game="${g.id}"><i class="fa-solid fa-play"></i> ითამაშე</button>
            </div>
        </article>`).join("") + `
        <article class="gm-card gm-soon">
            <div class="gm-thumb gm-thumb-soon"><span class="gm-soon-ic"><i class="fa-solid fa-gamepad"></i></span></div>
            <div class="gm-card-body">
                <div class="gm-desc"><div class="gm-desc-in">
                    <h2>ახალი თამაშები</h2>
                    <p>მალე აქ კიდევ უფრო მეტი თამაში გამოჩნდება! 🎲</p>
                </div></div>
            </div>
        </article>`;
    document.querySelectorAll("[data-game]").forEach(b => b.onclick = () => chooseGame(GAMES.find(g => g.id === b.dataset.game)));
    showOwnRobot();
}

// the student's own OuiBot on the picture (instead of the drawn robot)
async function showOwnRobot() {
    try {
        if (!window.VocabGame || !window.VocabGame.loadOuiBot || !window.Robot3D || !window.Robot3D.supported) return;
        const bot = await window.VocabGame.loadOuiBot();
        if (!bot) return;
        const url = window.Robot3D.snapshot(bot.profile, "full", 92, 110);
        if (!url) return;
        document.querySelectorAll(".gm-thumb-bataille .gm-robo svg").forEach(svg => {
            const img = document.createElement("img");
            img.src = url; img.alt = bot.name; img.className = "gm-robo-img"; img.draggable = false;
            svg.replaceWith(img);
        });
    } catch (e) { /* keep the drawn robot */ }
}

// the picture of a game (drawn with HTML, no image file needed)
function thumbOf(g) {
    if (g.id === "mavie") return thumbMaVie();
    if (g.id !== "bataille") return `<i class="${g.icon}"></i>`;
    // a little board: robot's tiles (red) at the top, yours (course colour) at the bottom, words in the middle
    const rows = [
        ["ai", "ai", "free:le chat", "ai", "ai"],
        ["free:merci", "ai", "free:la mer", "free:pain", "ai"],
        ["free:soleil", "you", "free:bonjour", "you", "free:ami"],
        ["you", "you", "free:livre", "you", "you"]
    ];
    const tiles = rows.flat().map((t, i) => {
        const [kind, word] = t.split(":");
        return `<span class="gm-mt gm-mt-${kind}" style="--d:${i * 40}ms">${word ? esc(word) : ""}</span>`;
    }).join("");
    return `
        <span class="gm-board">${tiles}</span>
        <span class="gm-robo" aria-hidden="true">
            <svg viewBox="0 0 120 130" width="92" height="100">
                <line x1="60" y1="8" x2="60" y2="24" stroke="#cbd5e1" stroke-width="4" stroke-linecap="round"/>
                <circle cx="60" cy="8" r="7" fill="#ef4135"/>
                <rect x="18" y="24" width="84" height="64" rx="22" fill="#fff"/>
                <rect x="28" y="36" width="64" height="36" rx="14" fill="#0f172a"/>
                <circle cx="46" cy="52" r="7" fill="#5eead4"/><circle cx="74" cy="52" r="7" fill="#5eead4"/>
                <rect x="52" y="63" width="16" height="4" rx="2" fill="#5eead4"/>
                <rect x="8" y="46" width="10" height="20" rx="5" fill="#ef4135"/><rect x="102" y="46" width="10" height="20" rx="5" fill="#ef4135"/>
                <rect x="32" y="92" width="56" height="34" rx="14" fill="#ef4135"/>
            </svg>
            <span class="gm-vs">VS</span>
        </span>
        <span class="gm-thumb-title">Bataille<br>de mots</span>
        <span class="gm-thumb-play"><i class="fa-solid fa-play"></i></span>`;
}

// "Ma vie à Paris": Paris at dusk — Eiffel Tower, zinc roofs with lit windows, a café table with a steaming coffee
function thumbMaVie() {
    const wins = [[6, 47], [11, 50], [24, 46], [31, 49], [45, 50], [52, 46], [65, 49], [79, 47], [87, 50], [94, 48]]
        .map(([x, y], i) => `<rect x="${x}" y="${y}" width="2.4" height="3.4" rx=".5" class="mvt-win" style="--d:${i * 0.4}s"/>`).join("");
    return `
        <svg class="mvt-art" viewBox="0 0 100 56.25" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <defs>
                <linearGradient id="mvtSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2a5e"/><stop offset=".55" stop-color="#7a4f8f"/><stop offset="1" stop-color="#f4a173"/></linearGradient>
                <radialGradient id="mvtSun" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffe3a3"/><stop offset="1" stop-color="#ffe3a3" stop-opacity="0"/></radialGradient>
            </defs>
            <rect width="100" height="56.25" fill="url(#mvtSky)"/>
            <circle cx="30" cy="44" r="16" fill="url(#mvtSun)"/>
            ${[[12, 8], [22, 14], [40, 6], [52, 12], [88, 9], [95, 18]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".35" fill="#fff" class="mvt-star"/>`).join("")}
            <g transform="translate(70 12) scale(.55)" fill="#16163a"><path d="M0 0 L3 0 L8 46 L15 46 L19 68 L11 68 L8 58 L-5 58 L-8 68 L-16 68 L-12 46 L-5 46 Z"/></g>
            <circle cx="71" cy="11.5" r=".7" fill="#ffd27a" class="mvt-beacon"/>
            <path d="M0 56.25 V44 L5 39 H13 L17 44 V39 H20 V44 L27 38 H37 L42 44 L49 39 H56 V43 L62 39 H72 L77 44 L83 39 H91 L100 44 V56.25 Z" fill="#262850"/>
            ${wins}
        </svg>
        <span class="mvt-table" aria-hidden="true">
            <span class="mvt-cup"><span class="mvt-steam"></span><span class="mvt-steam"></span></span>
            <span class="mvt-croissant"></span>
        </span>
        <span class="mvt-bubble">« Bonjour ! »</span>
        <span class="mvt-badge"><b>30</b> jours</span>
        <span class="gm-thumb-title mvt-title">Ma vie<br>à Paris</span>
        <span class="gm-thumb-play"><i class="fa-solid fa-play"></i></span>`;
}

// ---------- choose the week ----------
function weeksOfCourse() {
    const data = vocabDataset[studentCourse] || {};
    const list = [];
    for (let n = 1; n <= 40; n++) {
        const key = "kvira_" + n, wk = data[key];
        // only real entries count (French AND Georgian written) — the same rule as the game (at least 4)
        const real = arr => (arr || []).filter(x => x && plain(x.french) && plain(x.georgian));
        const words = real(wk && wk[2] && wk[2].vocabulary);
        const phrases = real(wk && wk[1] && wk[1].vocabulary);
        if (!wk && n > 26) continue;
        list.push({ key, num: n, label: "კვირა " + n, words, phrases, ready: words.length + phrases.length >= 4 });
    }
    // weeks after the last one in the course (27+) are not shown; the others stay visible, locked when not ready
    return list;
}

function bestOf(key) {
    try { const b = JSON.parse(localStorage.getItem("ouispeak-territory-best|" + studentCourse + "|" + key) || "null"); return b && b.score; }
    catch (e) { return null; }
}

function chooseGame(game) {
    currentGame = game;
    if (!game.needsWeek) return game.start({});
    const weeks = weeksOfCourse();
    $id("gmWeeksTitle").textContent = game.title;
    $id("gmWeekGrid").innerHTML = weeks.length ? weeks.map(w => {
        const best = bestOf(w.key);
        return `<button type="button" class="gm-week ${w.ready ? "" : "is-off"}" data-key="${w.key}" ${w.ready ? "" : 'disabled aria-disabled="true"'}>
            <b>${esc(w.label)}</b>
            <small>${w.ready ? `${w.words.length} სიტყვა · ${w.phrases.length} ფრაზა` : "მალე გაიხსნება"}</small>
            ${w.ready ? "" : '<span class="gm-lock"><i class="fa-solid fa-lock"></i></span>'}
            ${best != null ? `<span class="gm-best"><i class="fa-solid fa-trophy"></i> ${best}</span>` : ""}
        </button>`;
    }).join("") : '<p class="gm-empty">შენი კურსის ლექსიკა ჯერ არ არის დამატებული.</p>';
    document.querySelectorAll(".gm-week:not(.is-off)").forEach(b => b.onclick = () => {
        if (!window.VocabGame) { alert("თამაში ვერ ჩაიტვირთა. განაახლე გვერდი."); return; }
        currentGame.start(weeks.find(w => w.key === b.dataset.key));
    });
    $id("gmGrid").hidden = true;
    $id("gmWeeks").hidden = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
}
$id("gmBack").onclick = () => { $id("gmWeeks").hidden = true; $id("gmGrid").hidden = false; };

// when the game window closes, refresh the weeks (new best score 🏆)
new MutationObserver(() => {
    if (!document.body.classList.contains("vg-lock") && currentGame && !$id("gmWeeks").hidden) {
        const y = window.scrollY; chooseGame(currentGame); window.scrollTo(0, y);
    }
}).observe(document.body, { attributes: true, attributeFilter: ["class"] });
