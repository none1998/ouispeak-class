// ============================================================
// games-admin.html — admin only: statistics of the games
//   1. Word game: who played which week (★ = won on expert level)
//   2. Ma vie à Paris: which student finished which chapter (day)
//   3. Ma vie à Paris: the major choices (with consequences) of each student
// Data: GET api/admin/games/stats (GameStatsController.cs, table content."GamePlays" — sql/18_game_stats.sql)
// The texts of the choices come from js/pages/mavie-story.js.
// Needs: config.js, api.js. Log in on admin.html first (same account).
// ============================================================
const _supabase = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = (id) => document.getElementById(id);
const ga = { tab: "vocab", data: null };
const STORY = window.MAVIE_STORY || {};

function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function shortDate(iso) { return iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : ""; }
function showMsg(html) { const m = $("gaMsg"); m.innerHTML = html; m.hidden = false; }
function pct(a, b) { return b ? Math.round(a / b * 100) : 0; }

async function start() {
    const { data } = await _supabase.auth.getSession();
    if (!data.session) {
        showMsg('<i class="fa-solid fa-lock"></i> Please <a href="admin.html">sign in on the admin page</a> first, then come back here.');
        return;
    }
    if (window.Admin2FA && !(await Admin2FA.ensure().catch(() => false))) {
        await _supabase.auth.signOut();
        showMsg('<i class="fa-solid fa-shield-halved"></i> 2-step verification is required. <a href="admin.html">Sign in again</a>.');
        return;
    }
    try {
        ga.data = prepare(await api("/api/admin/games/stats"));
    } catch (e) {
        console.error(e);
        showMsg(/403|forbidden/i.test(e.message)
            ? '<i class="fa-solid fa-ban"></i> This account is not an admin.'
            : '<i class="fa-solid fa-triangle-exclamation"></i> Could not load the statistics. Did you run <b>sql/18_game_stats.sql</b> in Supabase and deploy the API on Render?');
        return;
    }
    const courses = [...new Set(ga.data.students.map(s => s.course).filter(Boolean))].sort();
    $("gaCourse").insertAdjacentHTML("beforeend", courses.map(c => `<option>${esc(c)}</option>`).join(""));
    ["gaCourse", "gaSearch", "gaInactive"].forEach(id => $(id).addEventListener("input", render));
    document.querySelectorAll(".ga-tab").forEach(b => b.onclick = () => {
        ga.tab = b.dataset.tab;
        document.querySelectorAll(".ga-tab").forEach(x => x.classList.toggle("is-on", x === b));
        render();
    });
    $("gaTabs").hidden = false;
    $("gaCard").hidden = false;
    render();
}

// ---------- the Ma vie à Paris story: which choices have consequences ----------
function storyQuestions() {
    const qs = [], byFlag = {};
    for (let d = 1; d <= 30; d++) {
        const scenes = STORY["DAY" + d];
        if (!Array.isArray(scenes)) continue;
        scenes.forEach(sc => {
            const opts = (sc.choices || []).filter(c => c.flag && c.consequence);
            if (!opts.length) return;
            const text = String(sc.narration || "").split(/(?<=[.!?…])\s/)[0];
            const q = { day: d, id: sc.id, text, major: !!sc.major, options: opts.map(c => ({ flag: c.flag, fr: c.fr })) };
            qs.push(q);
            q.options.forEach(o => { byFlag[o.flag] = { day: d, fr: o.fr, q }; });
        });
    }
    return { qs, byFlag };
}

// ---------- put the server data in a handy shape ----------
function prepare(raw) {
    const r = k => raw[k] || raw[k.charAt(0).toUpperCase() + k.slice(1)] || [];
    const g = (o, k) => o[k] ?? o[k.charAt(0).toUpperCase() + k.slice(1)];
    const { byFlag } = storyQuestions();
    const students = r("students").map(s => ({
        id: g(s, "id"), name: g(s, "name") || "(no name)", course: g(s, "course") || "", active: g(s, "active") !== false,
        vocab: {}, days: {}, decisions: {}, lastMavie: null
    }));
    const byId = Object.fromEntries(students.map(s => [s.id, s]));

    r("plays").forEach(p => {
        const s = byId[g(p, "studentId")];
        if (!s) return;
        const game = g(p, "game"), item = g(p, "item");
        if (game === "vocab") {
            if (g(p, "course") !== s.course) return;   // weeks of the student's current course
            const v = s.vocab[item] || (s.vocab[item] = { plays: 0, wins: 0, best: null, expert: false });
            v.plays += g(p, "plays") || 0; v.wins += g(p, "wins") || 0;
            const b = g(p, "best"); if (b != null) v.best = Math.max(v.best || 0, b);
            v.last = g(p, "lastAt");
        } else if (game === "mavie") {
            s.days[item] = { at: g(p, "lastAt"), plays: g(p, "plays") || 1 };
            if (!s.lastMavie || g(p, "lastAt") > s.lastMavie) s.lastMavie = g(p, "lastAt");
            let dec = []; try { dec = JSON.parse(g(p, "decisions") || "[]") || []; } catch (e) {}
            dec.forEach(f => { s.decisions[f] = item; });
        }
    });
    r("expert").forEach(x => {
        const s = byId[g(x, "studentId")];
        if (!s || g(x, "course") !== s.course) return;
        const w = g(x, "week");
        const v = s.vocab[w] || (s.vocab[w] = { plays: 0, wins: 0, best: null, expert: false });
        v.expert = true;
        v.plays = Math.max(v.plays, g(x, "wins") || 1);
        v.wins = Math.max(v.wins, g(x, "wins") || 1);
    });
    // Ma vie à Paris progress kept in the login (days finished before the statistics existed)
    r("mavie").forEach(m => {
        const s = byId[g(m, "studentId")];
        if (!s) return;
        let st = null; try { st = JSON.parse(g(m, "mavie") || "null"); } catch (e) {}
        if (!st || st.v !== 2) return;
        s.started = !!st.started;
        for (let d = 1; d <= (st.done || 0); d++) if (!s.days[d]) s.days[d] = { at: null, plays: 1 };
        Object.entries(st.flags || {}).forEach(([f, d]) => { if (byFlag[f] && s.decisions[f] == null) s.decisions[f] = d; });
    });
    return { students };
}

function filtered() {
    const course = $("gaCourse").value, q = $("gaSearch").value.trim().toLowerCase(), inactive = $("gaInactive").checked;
    return ga.data.students.filter(s => (inactive || s.active) && (!course || s.course === course) && (!q || s.name.toLowerCase().includes(q)));
}
function nameCell(s) {
    return `<td class="ga-name"><b>${esc(s.name)}</b><small>${esc(s.course || "—")}${s.active ? "" : " · inactive"}</small></td>`;
}
function stats(items) {
    $("gaStats").innerHTML = items.map(([n, label, cls]) => `<div class="${cls || ""}"><b>${n}</b><span>${label}</span></div>`).join("");
}

function render() {
    const list = filtered();
    if (ga.tab === "vocab") renderVocab(list);
    else if (ga.tab === "days") renderDays(list);
    else renderChoices(list);
}

// ---------- 1. word game ----------
function renderVocab(list) {
    const played = list.filter(s => Object.keys(s.vocab).length);
    const maxWeek = Math.max(1, ...list.flatMap(s => Object.keys(s.vocab).map(Number)));
    const total = played.reduce((n, s) => n + Object.values(s.vocab).reduce((a, v) => a + v.plays, 0), 0);
    stats([[`${played.length} / ${list.length}`, "students have played"], [total, "games played"],
        [list.length - played.length, "never played", list.length - played.length ? "is-due" : ""]]);
    $("gaLegend").innerHTML = `
        <span><i class="ga-chip is-legend is-played"></i> played</span>
        <span><i class="ga-chip is-legend is-won"></i> won</span>
        <span><i class="ga-chip is-legend is-expert"></i> ★ won on expert level</span>
        <span><i class="ga-chip is-legend"></i> not played</span>`;
    const rows = list.map(s => {
        const weeks = Array.from({ length: maxWeek }, (_, i) => {
            const w = i + 1, v = s.vocab[w];
            if (!v) return `<span class="ga-chip" title="Week ${w}: not played">${w}</span>`;
            const cls = v.expert ? "is-expert" : v.wins ? "is-won" : "is-played";
            const tip = `Week ${w}: played ${v.plays}×, won ${v.wins}×${v.best != null ? ", best score " + v.best : ""}${v.expert ? ", ★ expert win" : ""}${v.last ? ", last: " + shortDate(v.last) : ""}`;
            return `<span class="ga-chip ${cls}" title="${esc(tip)}">${v.expert ? "★" : ""}${w}</span>`;
        }).join("");
        const n = Object.values(s.vocab).reduce((a, v) => a + v.plays, 0);
        const wins = Object.values(s.vocab).reduce((a, v) => a + v.wins, 0);
        return `<tr>${nameCell(s)}<td><div class="ga-chips">${weeks}</div></td>
            <td class="ga-num">${n || '<span class="ga-none">0</span>'}</td><td class="ga-num">${wins || '<span class="ga-none">0</span>'}</td></tr>`;
    }).join("");
    $("gaBody").innerHTML = `<table class="pa-table"><thead><tr><th>Student</th><th>Weeks played</th><th>Games</th><th>Wins</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="4" class="muted">No students.</td></tr>`}</tbody></table>
        <p class="ga-note"><i class="fa-solid fa-circle-info"></i> Hover a week to see how many times it was played. Games are counted from the day this page was installed; expert wins (★) also from before.</p>`;
}

// ---------- 2. Ma vie à Paris: chapters ----------
function renderDays(list) {
    const ready = STORY.READY || 1;
    const maxDay = Math.max(ready, ...list.flatMap(s => Object.keys(s.days).map(Number)));
    const anyDone = list.filter(s => Object.keys(s.days).length);
    const counts = Array.from({ length: maxDay }, (_, i) => list.filter(s => s.days[i + 1]).length);
    stats([[`${anyDone.length} / ${list.length}`, "finished at least 1 episode"],
        ...counts.map((n, i) => [`${n}`, `finished episode ${i + 1}`]),
        [list.length - anyDone.length, "no episode finished yet", list.length - anyDone.length ? "is-due" : ""]]);
    $("gaLegend").innerHTML = `
        <span><i class="ga-chip is-legend is-done"></i> episode finished</span>
        <span><i class="ga-chip is-legend"></i> not finished</span>
        <span>Playable now: episode 1${ready > 1 ? "–" + ready : ""} (of 30)</span>`;
    const rows = list.map(s => {
        const days = Array.from({ length: maxDay }, (_, i) => {
            const d = i + 1, x = s.days[d];
            return x ? `<span class="ga-chip is-done" title="${esc("Episode " + d + " finished" + (x.at ? " — " + shortDate(x.at) : ""))}">${d}</span>`
                     : `<span class="ga-chip" title="Episode ${d}: not finished">${d}</span>`;
        }).join("");
        const n = Object.keys(s.days).length;
        return `<tr>${nameCell(s)}<td><div class="ga-chips">${days}</div></td>
            <td class="ga-num">${n || '<span class="ga-none">0</span>'}</td><td>${s.lastMavie ? shortDate(s.lastMavie) : '<span class="ga-none">—</span>'}</td></tr>`;
    }).join("");
    $("gaBody").innerHTML = `<table class="pa-table"><thead><tr><th>Student</th><th>Episodes finished</th><th>Total</th><th>Last finished</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="4" class="muted">No students.</td></tr>`}</tbody></table>
        <p class="ga-note"><i class="fa-solid fa-circle-info"></i> An episode counts only when the student reaches its end (the game doesn't save half episodes).</p>`;
}

// ---------- 3. Ma vie à Paris: major choices ----------
function renderChoices(list) {
    const { qs, byFlag } = storyQuestions();
    const withChoice = list.filter(s => Object.keys(s.decisions).some(f => byFlag[f]));
    stats([[`${withChoice.length} / ${list.length}`, "students with major choices"], [qs.length, "major choices in the story so far"]]);
    $("gaLegend").innerHTML = "";
    // one card per choice: how many students chose each option (and who)
    const cards = qs.map(q => {
        const answered = q.options.map(o => ({ o, who: list.filter(s => s.decisions[o.flag] != null) }));
        const total = answered.reduce((n, a) => n + a.who.length, 0);
        return `<div class="ga-q"><h3>Episode ${q.day}${q.major ? " · ⚡ split screen" : ""}<small>${esc(q.text)}</small></h3>
            ${answered.map(a => `<div class="ga-opt">
                <div><span>« ${esc(a.o.fr)} »</span><b>${a.who.length} · ${pct(a.who.length, total)}%</b></div>
                <div class="ga-bar"><i style="width:${pct(a.who.length, total)}%"></i></div>
                <small>${a.who.map(s => esc(s.name)).join(", ") || "—"}</small></div>`).join("")}</div>`;
    }).join("");
    // and the list per student
    const rows = list.map(s => {
        const decs = Object.entries(s.decisions).filter(([f]) => byFlag[f]).sort((a, b) => a[1] - b[1]);
        return `<tr>${nameCell(s)}<td>${decs.length
            ? `<div class="ga-dec">${decs.map(([f, d]) => `<span><em>Ep. ${d}</em>« ${esc(byFlag[f].fr)} »</span>`).join("")}</div>`
            : '<span class="ga-none">no major choice yet</span>'}</td></tr>`;
    }).join("");
    $("gaBody").innerHTML = `
        <div class="ga-summary">${cards || '<p class="muted">The story has no major choices yet.</p>'}</div>
        <table class="pa-table" style="margin-top:1.4rem"><thead><tr><th>Student</th><th>Major choices (with consequences)</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="2" class="muted">No students.</td></tr>`}</tbody></table>`;
}

start();
