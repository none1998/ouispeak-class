// ============================================================
// progress.html — "ჩემი პროგრესი": 🔥 streak, calendar, numbers and badges.
// Private: only the student sees it (no ranking). Data: GET /api/progress (ProgressController.cs).
// Needs: config.js, common.js (ouiTrack + header score), api.js
// ============================================================
const _supabase = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

async function handleLogout() {
    await _supabase.auth.signOut();
    window.location.href = "index.html";
}

const DAYS_KA = ["კვ", "ორ", "სამ", "ოთხ", "ხუთ", "პარ", "შაბ"];          // Sunday first (Date.getDay)
const MONTHS_KA = ["იან", "თებ", "მარ", "აპრ", "მაი", "ივნ", "ივლ", "აგვ", "სექ", "ოქტ", "ნოე", "დეკ"];

// ------------------------------------------------------------
// BADGES — tier: bronze / silver / gold / legend
// metric(m) = the number to reach `goal`
// ------------------------------------------------------------
const BADGE_GROUPS = [
    { title: "🔥 სერიები", badges: [
        { id: "s3", emoji: "🔥", tier: "bronze", name: "Allumé·e !", desc: "ისწავლე 3 დღე ზედიზედ.", goal: 3, metric: m => m.bestStreak },
        { id: "s7", emoji: "⚡", tier: "silver", name: "Une semaine de feu", desc: "ისწავლე 7 დღე ზედიზედ — მთელი კვირა!", goal: 7, metric: m => m.bestStreak },
        { id: "s14", emoji: "🌟", tier: "silver", name: "Deux semaines !", desc: "14 დღე ზედიზედ. ეს უკვე ჩვევაა!", goal: 14, metric: m => m.bestStreak },
        { id: "s30", emoji: "🏆", tier: "gold", name: "Inarrêtable", desc: "30 დღე ზედიზედ. შენ ვერავინ გაგაჩერებს!", goal: 30, metric: m => m.bestStreak },
        { id: "s100", emoji: "👑", tier: "legend", name: "Légende vivante", desc: "100 დღე ზედიზედ. ცოცხალი ლეგენდა!", goal: 100, metric: m => m.bestStreak },
        { id: "d10", emoji: "📅", tier: "bronze", name: "Habitué·e", desc: "სულ 10 დღე ისწავლე.", goal: 10, metric: m => m.studyDays },
        { id: "d50", emoji: "🗓️", tier: "gold", name: "Fidèle au poste", desc: "სულ 50 დღე ისწავლე.", goal: 50, metric: m => m.studyDays }
    ] },
    { title: "🃏 ლექსიკა", badges: [
        { id: "c1", emoji: "🃏", tier: "bronze", name: "Premier mot", desc: "გადააბრუნე პირველი ბარათი ლექსიკაში.", goal: 1, metric: m => m.c.card },
        { id: "c50", emoji: "🎒", tier: "bronze", name: "Mots en poche", desc: "გადააბრუნე 50 ბარათი.", goal: 50, metric: m => m.c.card },
        { id: "c300", emoji: "📚", tier: "silver", name: "Dictionnaire vivant", desc: "გადააბრუნე 300 ბარათი — ცოცხალი ლექსიკონი!", goal: 300, metric: m => m.c.card },
        { id: "c1000", emoji: "🎩", tier: "gold", name: "Vocabulaire de ministre", desc: "1000 ბარათი! მინისტრის ლექსიკა გაქვს.", goal: 1000, metric: m => m.c.card },
        { id: "sen20", emoji: "🔍", tier: "silver", name: "Curieux·se", desc: "20-ჯერ გახსენი „5 წინადადება“ სიტყვის ბარათზე.", goal: 20, metric: m => m.c.sentences }
    ] },
    { title: "🎮 თამაში", badges: [
        { id: "g1", emoji: "🎲", tier: "bronze", name: "Premier duel", desc: "ითამაშე „Bataille de mots“ რობოს წინააღმდეგ (თამაშები).", goal: 1, metric: m => m.c.game },
        { id: "gw5", emoji: "🛡️", tier: "silver", name: "Stratège", desc: "მოუგე რობოს 5-ჯერ.", goal: 5, metric: m => m.c.game_win },
        { id: "gp1", emoji: "💯", tier: "gold", name: "Sans faute !", desc: "დაასრულე თამაში ერთი შეცდომის გარეშე.", goal: 1, metric: m => m.c.game_perfect },
        { id: "ex1", emoji: "🎖️", tier: "gold", name: "Expert·e", desc: "მოიგე თამაში ექსპერტის დონეზე.", goal: 1, metric: m => m.c.expert_weeks },
        { id: "ex5", emoji: "🦁", tier: "legend", name: "Roi·Reine du territoire", desc: "მოიგე ექსპერტის დონეზე 5 სხვადასხვა კვირაში.", goal: 5, metric: m => m.c.expert_weeks }
    ] },
    { title: "✍️ სავარჯიშოები და დავალებები", badges: [
        { id: "e10", emoji: "🏃", tier: "bronze", name: "Échauffement", desc: "შეასრულე 10 სავარჯიშო.", goal: 10, metric: m => m.c.exercise },
        { id: "e100", emoji: "💪", tier: "gold", name: "Athlète du français", desc: "შეასრულე 100 სავარჯიშო.", goal: 100, metric: m => m.c.exercise },
        { id: "hw1", emoji: "📬", tier: "bronze", name: "Premier devoir", desc: "გააგზავნე პირველი დავალება.", goal: 1, metric: m => m.c.homework },
        { id: "hw5", emoji: "🎓", tier: "silver", name: "Élève modèle", desc: "გააგზავნე დავალება 5 კვირის განმავლობაში.", goal: 5, metric: m => m.c.homework },
        { id: "hw15", emoji: "🚀", tier: "gold", name: "Machine à devoirs", desc: "გააგზავნე დავალება 15 კვირის განმავლობაში.", goal: 15, metric: m => m.c.homework },
        { id: "delf1", emoji: "📝", tier: "silver", name: "Premier DELF", desc: "მიიღე პირველი DELF შეფასება (წერა ან ლაპარაკი).", goal: 1, metric: m => m.c.delf },
        { id: "delf10", emoji: "🥇", tier: "gold", name: "Prêt·e pour le DELF", desc: "მიიღე 10 DELF შეფასება.", goal: 10, metric: m => m.c.delf }
    ] },
    { title: "📔 დღიური", badges: [
        { id: "j1", emoji: "📔", tier: "bronze", name: "Cher journal", desc: "დაწერე პირველი გვერდი Mon journal-ში.", goal: 1, metric: m => m.c.journal_pages },
        { id: "j10", emoji: "🖋️", tier: "silver", name: "Écrivain·e", desc: "დაწერე 10 გვერდი დღიურში.", goal: 10, metric: m => m.c.journal_pages },
        { id: "j30", emoji: "🎨", tier: "gold", name: "Victor Hugo", desc: "30 გვერდი! თითქმის ვიქტორ ჰიუგო ხარ.", goal: 30, metric: m => m.c.journal_pages }
    ] },
    { title: "🤖 OuiBot და ჩანაწერები", badges: [
        { id: "r1", emoji: "👋", tier: "bronze", name: "Bonjour Robo !", desc: "მისწერე ან დაელაპარაკე რობოტს.", goal: 1, metric: m => m.c.robot },
        { id: "r100", emoji: "🗣️", tier: "gold", name: "Bavard·e", desc: "100 შეტყობინება რობოტთან. რა მოლაპარაკე ხარ!", goal: 100, metric: m => m.c.robot },
        { id: "rec5", emoji: "🎬", tier: "silver", name: "Cinéphile", desc: "ნახე 5 გაკვეთილის ჩანაწერი.", goal: 5, metric: m => m.c.recording }
    ] },
    { title: "✨ განსაკუთრებული", badges: [
        { id: "night", emoji: "🦉", tier: "silver", name: "Oiseau de nuit", desc: "ისწავლე ღამის 11 საათის შემდეგ.", goal: 1, metric: m => m.c.night },
        { id: "early", emoji: "🐦", tier: "silver", name: "Lève-tôt", desc: "ისწავლე დილის 8 საათამდე.", goal: 1, metric: m => m.c.early },
        { id: "weekend", emoji: "🥐", tier: "silver", name: "Week-end studieux", desc: "ისწავლე ერთი და იმავე შაბათ-კვირის ორივე დღეს.", goal: 1, metric: m => m.weekends },
        { id: "comeback", emoji: "💙", tier: "bronze", name: "Le grand retour", desc: "დაბრუნდი სწავლაზე ერთკვირიანი შესვენების შემდეგ. კარგია, რომ დაბრუნდი!", goal: 1, metric: m => m.comebacks },
        { id: "all", emoji: "🌈", tier: "gold", name: "Touche-à-tout", desc: "სცადე ყველაფერი: ბარათები, სავარჯიშოები, თამაში, დღიური, რობოტი და ჩანაწერები.", goal: 6, metric: m => m.sections }
    ] }
];
const ALL_BADGES = BADGE_GROUPS.flatMap(g => g.badges);
const TIER_KA = { bronze: "ბრინჯაო", silver: "ვერცხლი", gold: "ოქრო", legend: "ლეგენდა" };

// ------------------------------------------------------------
// helpers
// ------------------------------------------------------------
function dayKey(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function parseDay(k) { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); }
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function num(n) { return Number(n || 0).toLocaleString("en-US").replace(/,/g, " "); }
function store(key, val) {
    try {
        if (val === undefined) return JSON.parse(localStorage.getItem(key) || "null");
        localStorage.setItem(key, JSON.stringify(val));
    } catch (e) { return null; }
}

// streaks, weekends, comebacks… from the list of study days
function computeMetrics(res) {
    const today = dayKey(new Date());
    const active = new Map();
    for (const d of res.days || []) {
        const k = d.day > today ? today : d.day;           // a date "tomorrow" (time zones) counts as today
        active.set(k, (active.get(k) || 0) + (d.n || 1));
    }
    const sorted = [...active.keys()].sort();

    // current streak: from today (or yesterday if not studied yet today) backwards
    const studiedToday = active.has(today);
    let cur = 0, d = studiedToday ? new Date() : addDays(new Date(), -1);
    while (active.has(dayKey(d))) { cur++; d = addDays(d, -1); }

    // best streak, weekends, comebacks
    let best = 0, run = 0, prev = null, weekends = 0, comebacks = 0;
    for (const k of sorted) {
        const day = parseDay(k);
        if (prev) {
            const gap = Math.round((day - prev) / 86400000);
            run = gap === 1 ? run + 1 : 1;
            if (gap >= 8) comebacks++;
        } else run = 1;
        best = Math.max(best, run);
        if (day.getDay() === 6 && active.has(dayKey(addDays(day, 1)))) weekends++;
        prev = day;
    }

    const c = Object.assign({ card: 0, sentences: 0, game: 0, game_win: 0, game_perfect: 0, exercise: 0, delf: 0,
        journal: 0, robot: 0, recording: 0, night: 0, early: 0, homework: 0, journal_pages: 0, expert_weeks: 0 }, res.counts || {});
    const sections = [c.card, c.exercise + c.homework, c.game, c.journal_pages, c.robot, c.recording].filter(x => x > 0).length;
    return { active, today, studiedToday, curStreak: cur, bestStreak: Math.max(best, cur), studyDays: active.size, weekends, comebacks, sections, c };
}

// ------------------------------------------------------------
// render
// ------------------------------------------------------------
let M = null;

function renderHero() {
    $id("pgStreak").textContent = M.curStreak;
    $id("pgBest").textContent = M.bestStreak;
    $id("pgDays").textContent = M.studyDays;
    const flame = $id("pgFlame");
    flame.classList.toggle("is-off", M.curStreak === 0);
    flame.classList.toggle("is-big", M.curStreak >= 7);
    $id("pgStreakTitle").textContent = M.curStreak === 0 ? "სერია ჯერ არ არის" : `${M.curStreak} დღე ზედიზედ!`;
    $id("pgStreakMsg").textContent =
        M.curStreak === 0 ? "დაიწყე ახალი სერია დღეს! ერთი ბარათიც კი საკმარისია. 🔥"
            : M.studiedToday ? "დღეს უკვე ისწავლე ✓ ხვალაც დაბრუნდი, რომ ცეცხლი არ ჩაქრეს!"
                : "დღეს ჯერ არ გისწავლია — გააკეთე ერთი პატარა რამ და სერია გაგრძელდება!";

    // last 7 days
    let html = "";
    for (let i = 6; i >= 0; i--) {
        const d = addDays(new Date(), -i), k = dayKey(d);
        const on = M.active.has(k), isToday = i === 0;
        html += `<div class="pg-wd ${on ? "on" : ""} ${isToday ? "today" : ""}"><span>${on ? "🔥" : ""}</span><small>${isToday ? "დღეს" : DAYS_KA[d.getDay()]}</small></div>`;
    }
    $id("pgWeek").innerHTML = html;
}

function renderStats() {
    const c = M.c;
    const tiles = [
        ["🃏", c.card, "ბარათი"],
        ["✍️", c.exercise, "სავარჯიშო"],
        ["📬", c.homework, "გაგზავნილი დავალება"],
        ["🎮", c.game, "თამაში"],
        ["📔", c.journal_pages, "დღიურის გვერდი"],
        ["🤖", c.robot, "შეტყობინება რობოტთან"]
    ];
    $id("pgStats").innerHTML = tiles.map(([e, n, l]) => `<div class="pg-stat"><span class="pg-stat-e">${e}</span><b>${num(n)}</b><small>${l}</small></div>`).join("");
}

const MONTHS_FULL = ["იანვარი", "თებერვალი", "მარტი", "აპრილი", "მაისი", "ივნისი", "ივლისი", "აგვისტო", "სექტემბერი", "ოქტომბერი", "ნოემბერი", "დეკემბერი"];
const WEEK_HEAD = ["ორშ", "სამ", "ოთხ", "ხუთ", "პარ", "შაბ", "კვი"];     // Monday first
let calMonth = null;                                                     // first day of the month shown

function renderHeat() {
    if (!calMonth) { const t = new Date(); calMonth = new Date(t.getFullYear(), t.getMonth(), 1); }
    const y = calMonth.getFullYear(), m = calMonth.getMonth();
    const today = new Date(), todayKey = dayKey(today);
    const first = new Date(y, m, 1), daysIn = new Date(y, m + 1, 0).getDate();
    const lead = (first.getDay() + 6) % 7;                                 // empty cells before the 1st (Monday first)

    let studied = 0, html = WEEK_HEAD.map((d, i) => `<div class="pg-cal-head ${i > 4 ? "we" : ""}">${d}</div>`).join("");
    for (let i = 0; i < lead; i++) html += `<div class="pg-cal-day empty"></div>`;
    for (let d = 1; d <= daysIn; d++) {
        const date = new Date(y, m, d), k = dayKey(date);
        const n = M.active.get(k) || 0;
        if (n) studied++;
        const lvl = n === 0 ? 0 : n <= 3 ? 1 : n <= 10 ? 2 : 3;
        const future = date > today && k !== todayKey;
        html += `<div class="pg-cal-day l${lvl} ${k === todayKey ? "today" : ""} ${future ? "future" : ""}"
            title="${d} ${MONTHS_FULL[m]}${n ? " · " + n + " აქტივობა" : ""}">
            <span class="pg-cal-n">${d}</span>${n ? `<span class="pg-cal-f">🔥</span>` : ""}</div>`;
    }
    $id("pgCal").innerHTML = html;
    $id("pgCalTitle").textContent = `${MONTHS_FULL[m]} ${y}`;
    $id("pgCalSub").textContent = studied ? `${studied} სწავლის დღე ამ თვეში` : "ამ თვეში სწავლის დღე ჯერ არ არის";

    // arrows: back up to 12 months, not after this month
    const thisMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const oldest = new Date(today.getFullYear(), today.getMonth() - 12, 1);
    $id("pgCalNext").disabled = calMonth >= thisMonth;
    $id("pgCalPrev").disabled = calMonth <= oldest;
}
document.getElementById("pgCalPrev").onclick = () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1); renderHeat(); };
document.getElementById("pgCalNext").onclick = () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1); renderHeat(); };

function badgeState(b) {
    const v = Math.max(0, Number(b.metric(M)) || 0);
    return { value: v, done: v >= b.goal, pct: Math.min(100, Math.round(v / b.goal * 100)) };
}

function medal(b, st, big) {
    return `<span class="pg-medal t-${b.tier} ${st.done ? "" : "locked"} ${big ? "big" : ""}"><span class="pg-medal-e">${b.emoji}</span>${st.done ? "" : '<i class="fa-solid fa-lock pg-medal-lock"></i>'}</span>`;
}

function renderBadges() {
    const earnedDates = store(earnedKey()) || {};
    let earned = 0;
    $id("pgBadges").innerHTML = BADGE_GROUPS.map(g => `
        <div class="pg-group">
            <h4>${g.title}</h4>
            <div class="pg-grid">${g.badges.map(b => {
                const st = badgeState(b);
                if (st.done) earned++;
                return `<button type="button" class="pg-badge ${st.done ? "is-done" : ""}" data-id="${b.id}">
                    ${medal(b, st)}
                    <b>${esc(b.name)}</b>
                    ${st.done
                        ? `<small class="pg-got">${earnedDates[b.id] ? "✓ " + esc(earnedDates[b.id]) : "✓ მიღებულია"}</small>`
                        : `<span class="pg-bar"><span style="width:${st.pct}%"></span></span><small>${num(Math.min(st.value, b.goal))} / ${num(b.goal)}</small>`}
                </button>`;
            }).join("")}</div>
        </div>`).join("");
    $id("pgBadgeCount").textContent = `${earned} / ${ALL_BADGES.length}`;
    document.querySelectorAll(".pg-badge").forEach(el => el.onclick = () => openBadge(ALL_BADGES.find(b => b.id === el.dataset.id)));

    // closest badges to unlock
    const next = ALL_BADGES.map(b => ({ b, st: badgeState(b) })).filter(x => !x.st.done && x.st.value > 0)
        .sort((a, z) => z.st.pct - a.st.pct).slice(0, 3);
    const fallback = ["c1", "g1", "j1"].map(id => ALL_BADGES.find(b => b.id === id)).map(b => ({ b, st: badgeState(b) })).filter(x => !x.st.done);
    const list = next.length ? next : fallback;
    $id("pgNextCard").hidden = list.length === 0;
    $id("pgNext").innerHTML = list.map(({ b, st }) => `
        <button type="button" class="pg-next-item" data-id="${b.id}">
            ${medal(b, st)}
            <div><b>${esc(b.name)}</b><small>${esc(b.desc)}</small>
                <span class="pg-bar"><span style="width:${st.pct}%"></span></span></div>
            <em>${num(st.value)}/${num(b.goal)}</em>
        </button>`).join("");
    document.querySelectorAll(".pg-next-item").forEach(el => el.onclick = () => openBadge(ALL_BADGES.find(b => b.id === el.dataset.id)));
}

// ------------------------------------------------------------
// badge window + celebration for new badges
// ------------------------------------------------------------
function openModal(html) {
    $id("pgModalBody").innerHTML = html;
    $id("pgModal").hidden = false;
}
function closeModal() { $id("pgModal").hidden = true; }
$id("pgModalX").onclick = closeModal;
$id("pgModal").addEventListener("click", e => { if (e.target.id === "pgModal") closeModal(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); });

function openBadge(b) {
    const st = badgeState(b);
    const dates = store(earnedKey()) || {};
    openModal(`
        <div class="pg-modal-badge">${medal(b, st, true)}</div>
        <span class="pg-tier t-${b.tier}">${TIER_KA[b.tier]}</span>
        <h2>${esc(b.name)}</h2>
        <p>${esc(b.desc)}</p>
        ${st.done
            ? `<p class="pg-modal-got">🎉 მიღებულია${dates[b.id] ? " · " + esc(dates[b.id]) : ""}</p>`
            : `<div class="pg-modal-prog"><span class="pg-bar big"><span style="width:${st.pct}%"></span></span><b>${num(st.value)} / ${num(b.goal)}</b></div>`}`);
}

let userKey = "x";
function earnedKey() { return "ouispeak-badges-" + userKey; }

function celebrateNew() {
    const known = store(earnedKey());
    const firstVisit = known === null;
    const dates = known || {};
    const now = new Date(), label = `${now.getDate()} ${MONTHS_KA[now.getMonth()]}`;
    const fresh = ALL_BADGES.filter(b => badgeState(b).done && !dates[b.id]);
    fresh.forEach(b => { dates[b.id] = label; });
    store(earnedKey(), dates);
    if (!fresh.length) return;
    renderBadges();
    const shown = fresh.slice(-3);
    openModal(`
        <div class="pg-new-title">${firstVisit && fresh.length > 1 ? "შენ უკვე გაქვს " + fresh.length + " ბეჯი!" : fresh.length > 1 ? "ახალი ბეჯები!" : "ახალი ბეჯი!"}</div>
        <div class="pg-new-row">${shown.map(b => `<div class="pg-new-one">${medal(b, { done: true }, true)}<b>${esc(b.name)}</b></div>`).join("")}</div>
        <p>${shown.length === 1 ? esc(shown[0].desc) : "ყოჩაღ! განაგრძე ასე. 💪"}</p>
        <button type="button" class="pg-btn" onclick="closeModal()">Super ! 🎉</button>`);
    confetti();
}

function confetti() {
    const cv = $id("pgConfetti"), ctx = cv.getContext("2d");
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    cv.width = innerWidth; cv.height = innerHeight;
    const colors = ["#0055a5", "#ef4135", "#f5b301", "#16a34a", "#7c3aed", "#ffffff"];
    const parts = Array.from({ length: 140 }, () => ({
        x: innerWidth / 2 + (Math.random() - 0.5) * 120, y: innerHeight * 0.35,
        vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 13 - 4, s: Math.random() * 7 + 4,
        r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, c: colors[Math.floor(Math.random() * colors.length)]
    }));
    let t = 0;
    (function frame() {
        ctx.clearRect(0, 0, cv.width, cv.height);
        parts.forEach(p => {
            p.vy += 0.35; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.vx *= 0.99;
            ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c;
            ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
        });
        if (++t < 150) requestAnimationFrame(frame); else ctx.clearRect(0, 0, cv.width, cv.height);
    })();
}

function $id(id) { return document.getElementById(id); }

// ------------------------------------------------------------
// start
// ------------------------------------------------------------
let loadedFor = null;
_supabase.auth.onAuthStateChange((event, session) => {
    const ok = !!(session && session.user);
    $id("authRequiredMessage").style.display = ok ? "none" : "block";
    $id("protectedContent").style.display = ok ? "block" : "none";
    $id("logoutBtn").style.display = ok ? "block" : "none";
    if (ok && loadedFor !== session.user.id) {
        loadedFor = session.user.id;
        userKey = session.user.id;
        if (typeof loadHeaderScore === "function") loadHeaderScore(session.user.email);
        load();
    }
    if (!ok) loadedFor = null;
});

async function load() {
    try {
        const res = await api("/api/progress");
        M = computeMetrics(res);
        $id("pgLoading").hidden = true;
        $id("pgContent").hidden = false;
        renderHero(); renderStats(); renderHeat(); renderBadges();
        setTimeout(celebrateNew, 500);
    } catch (e) {
        console.error(e);
        const msg = String(e && e.message || "");
        // a hint for the admin about what is missing (the student just sees "try again")
        const why = /Failed to fetch|NetworkError|Load failed/i.test(msg) ? "API is not reachable (is the C# server running / deployed?)"
            : /Student not found/i.test(msg) ? "This account is not in the Students table (log in with a student account)"
            : /StudentActivity|relation|500/i.test(msg) ? "Database error — run sql/16_progress.sql in Supabase and restart the API"
            : /404/.test(msg) ? "API has no /api/progress yet — deploy / restart the API with ProgressController.cs"
            : msg.slice(0, 160);
        $id("pgLoading").innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> პროგრესი ვერ ჩაიტვირთა. განაახლე გვერდი.'
            + `<small class="pg-why">${esc(why)}</small>`;
    }
}
