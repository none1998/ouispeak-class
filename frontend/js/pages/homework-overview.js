// ============================================================
// დავალებები → panel shown under "აირჩიეთ კვირა" before a week is chosen
//  1. the student's weeks, exactly like the admin "Exercises (homework)" table (read-only):
//     ✓ counted · ⏳ sent, waiting · ! missed · empty = not sent yet
//  2. a weekly AI advice (Gemini, in Georgian). It is written once per week (Monday, Georgian time),
//     saved on the server (content."HomeworkCoach") and shown the same way all week.
// Needs from exercice.js: _supabase, studentCourse, dataset, handleSubjectChange().
// API: GET /api/homework/mine, PUT /api/homework/coach (HomeworkController.cs, sql/17).
// ============================================================
(function () {
    "use strict";

    const SUPA = typeof SUPABASE_URL !== "undefined" ? SUPABASE_URL : "";
    const ANON = typeof SUPABASE_ANON_KEY !== "undefined" ? SUPABASE_ANON_KEY : "";
    const GEMINI_ENDPOINT = SUPA + "/functions/v1/gemini-delf";
    const CHATGPT_ENDPOINT = SUPA + "/functions/v1/openai-chat";
    const GEMINI_TRIES = [["gemini-flash-latest", "low"], ["gemini-flash-lite-latest", "off"]];
    const CHATGPT_MODELS = ["gpt-6-luna", "gpt-4.1-mini"];
    const MIN_WEEKS = 26;

    const $ = id => document.getElementById(id);
    const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const wait = ms => new Promise(r => setTimeout(r, ms));

    let root = null, loaded = null, info = null;

    // ---------- page structure ----------
    function ensureRoot() {
        if (root) return root;
        root = document.createElement("section");
        root.id = "hwOverview";
        root.className = "hwo";
        root.hidden = true;
        root.innerHTML = `
            <div class="hwo-card hwo-weeks">
                <div class="hwo-head">
                    <div>
                        <span class="hwo-kicker"><i class="fa-solid fa-list-check"></i> ჩემი დავალებები</span>
                        <h2 class="hwo-title">კვირების მიმოხილვა</h2>
                        <p class="hwo-sub" id="hwoSub">იტვირთება…</p>
                    </div>
                    <div class="hwo-ring" id="hwoRing" style="--p:0"><span id="hwoPct">0%</span><small>შესრულებული</small></div>
                </div>
                <div class="hwo-stats" id="hwoStats"></div>
                <div class="hwo-grid" id="hwoGrid"></div>
                <div class="hwo-legend">
                    <span><i class="hwo-dot done"></i> ჩათვლილი</span>
                    <span><i class="hwo-dot waiting"></i> გაგზავნილი, მოწმდება</span>
                    <span><i class="hwo-dot missed"></i> გამოტოვებული</span>
                    <span><i class="hwo-dot current"></i> მიმდინარე კვირა</span>
                    <span><i class="hwo-dot"></i> ჯერ არ არის გაგზავნილი</span>
                </div>
            </div>

            <div class="hwo-card hwo-coach" id="hwoCoach">
                <div class="hwo-coach-head">
                    <span class="hwo-coach-ic"><i class="fa-solid fa-wand-magic-sparkles"></i></span>
                    <div>
                        <span class="hwo-kicker">კვირის რჩევა</span>
                        <div class="hwo-coach-date" id="hwoCoachDate">ახლდება ყოველ ორშაბათს</div>
                    </div>
                </div>
                <div class="hwo-coach-body" id="hwoCoachBody">
                    <div class="hwo-skel"></div><div class="hwo-skel"></div><div class="hwo-skel short"></div>
                </div>
            </div>`;
        const wrap = document.querySelector(".subject-selector-wrapper");
        wrap.parentNode.insertBefore(root, wrap.nextSibling);
        return root;
    }

    // ---------- data ----------
    function weekNum(key) { const m = /^kvira_(\d+)$/.exec(key || ""); return m ? Number(m[1]) : 0; }

    function openWeeks() {
        // weeks that have exercises for this student's course
        const ds = (typeof dataset !== "undefined" && typeof studentCourse !== "undefined" && dataset[studentCourse]) || {};
        return Object.keys(ds).map(weekNum).filter(n => n > 0 && Object.keys(ds["kvira_" + n] || {}).length > 0).sort((a, b) => a - b);
    }

    function weeksInSelect() {
        return [...$("subjectSelect").options].map(o => weekNum(o.value)).filter(Boolean);
    }

    function summarise(mine) {
        const done = new Set(), waiting = new Set();
        (mine.weeks || []).forEach(w => (w.done ? done : waiting).add(w.week));
        const open = openWeeks();
        const lastOpen = open.length ? open[open.length - 1] : 0;
        const lastSent = Math.max(0, ...done, ...waiting);
        const total = Math.max(MIN_WEEKS, ...weeksInSelect(), lastSent);
        const sent = w => done.has(w) || waiting.has(w);

        // "current" = the newest week with exercises, if not sent yet (it is not late yet)
        const current = lastOpen && !sent(lastOpen) ? lastOpen : 0;
        const missed = [];
        for (let w = 1; w <= total; w++) {
            if (sent(w) || w === current) continue;
            if (w < lastSent || (open.includes(w) && w < lastOpen)) missed.push(w);
        }
        const expected = Math.max(lastSent, current ? current - 1 : lastOpen, 0);
        const pct = expected ? Math.round(Math.min(1, (done.size + waiting.size) / expected) * 100) : 0;
        return { done, waiting, missed, current, open, total, lastSent, pct, expected };
    }

    // ---------- 1. weeks ----------
    function renderWeeks(s) {
        $("hwoPct").textContent = s.pct + "%";
        $("hwoRing").style.setProperty("--p", s.pct);
        $("hwoRing").classList.toggle("good", s.pct >= 80);

        const sentCount = s.done.size + s.waiting.size;
        $("hwoSub").textContent = sentCount
            ? `გაგზავნილი გაქვს ${sentCount} კვირის დავალება${s.expected ? ` ${s.expected}-დან` : ""}.`
            : "ჯერ არცერთი კვირის დავალება არ გაგიგზავნია — დაიწყე დღესვე!";

        $("hwoStats").innerHTML = `
            <div class="hwo-stat done"><b>${s.done.size}</b><span>ჩათვლილი</span></div>
            <div class="hwo-stat waiting"><b>${s.waiting.size}</b><span>მოწმდება</span></div>
            <div class="hwo-stat missed"><b>${s.missed.length}</b><span>გამოტოვებული</span></div>`;

        let html = "";
        for (let w = 1; w <= s.total; w++) {
            let cls = "", icon = "", title = `კვირა ${w}: ჯერ არ არის გაგზავნილი`;
            if (s.done.has(w)) { cls = "done"; icon = '<i class="fa-solid fa-check"></i>'; title = `კვირა ${w}: ჩათვლილი`; }
            else if (s.waiting.has(w)) { cls = "waiting"; icon = "⏳"; title = `კვირა ${w}: გაგზავნილი, მოწმდება`; }
            else if (s.missed.includes(w)) { cls = "missed"; icon = "!"; title = `კვირა ${w}: გამოტოვებული — შეგიძლია ახლაც შეასრულო`; }
            else if (w === s.current) { cls = "current"; title = `კვირა ${w}: მიმდინარე კვირა`; }
            const canOpen = s.open.includes(w);
            html += `<button type="button" class="hwo-week ${cls} ${canOpen ? "" : "locked"}" data-week="${w}" title="${esc(title)}" ${canOpen ? "" : "disabled"}>
                        <span class="hwo-wn">${w}</span><span class="hwo-box">${icon}</span>
                     </button>`;
        }
        $("hwoGrid").innerHTML = html;
    }

    function openWeek(w) {
        const sel = $("subjectSelect");
        if (![...sel.options].some(o => o.value === "kvira_" + w)) return;
        sel.value = "kvira_" + w;
        if (typeof handleSubjectChange === "function") handleSubjectChange();
        sel.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    // ---------- 2. weekly advice ----------
    async function token() {
        try { const { data } = await _supabase.auth.getSession(); if (data.session) return data.session.access_token; } catch (e) { }
        return ANON;
    }

    async function studentFacts() {
        // first name + the evaluation points (same table as the header score)
        const out = { name: "", scores: null };
        try {
            const { data: sess } = await _supabase.auth.getSession();
            const uid = sess.session && sess.session.user.id;
            const { data: st } = await _supabase.from("Students").select("id, firstName").eq("auth_id", uid).maybeSingle();
            if (!st) return out;
            out.name = st.firstName || "";
            let { data: sc } = await _supabase.from("scores").select("homework, vocab1, vocab2, writing, speaking").eq("student_id", st.id).maybeSingle();
            if (!sc) ({ data: sc } = await _supabase.from("Scores").select("homework, vocab1, vocab2, writing, speaking").eq("student_id", st.id).maybeSingle());
            if (sc) {
                const n = v => parseFloat(String(v ?? 0).replace(",", ".")) || 0;
                out.scores = { homework: n(sc.homework), vocab1: n(sc.vocab1), vocab2: n(sc.vocab2), writing: n(sc.writing), speaking: n(sc.speaking) };
                out.scores.total = Math.round(Object.values(out.scores).reduce((a, b) => a + b, 0) * 10) / 10;
            }
        } catch (e) { console.warn("Advice: student facts", e); }
        return out;
    }

    function buildPrompt(s, facts) {
        const list = set => [...set].sort((a, b) => a - b).join(", ") || "none";
        return `You are a warm, encouraging French teacher at the OuiSpeak school in Georgia.
Write this week's personal advice for ONE student about their online homework, in natural, correct GEORGIAN (ქართული).
Speak directly to the student (informal "შენ"). Be specific to the data, positive and motivating, never harsh. No emojis.

Student data:
- first name: ${facts.name || "(unknown — do not use a name)"}
- course: ${studentCourse || "?"}
- weeks whose homework was sent and counted: ${list(s.done)}
- weeks sent and still being checked: ${list(s.waiting)}
- missed weeks (not sent, but already open): ${s.missed.join(", ") || "none"}
- the newest open week (current, not late yet): ${s.current || "none"}
- homework done: ${s.done.size + s.waiting.size} of ${s.expected || 0} expected weeks (${s.pct}%)
${facts.scores ? `- evaluation points (total ${facts.scores.total}/100): homework ${facts.scores.homework}, vocabulary test 1 ${facts.scores.vocab1}, vocabulary test 2 ${facts.scores.vocab2}, writing ${facts.scores.writing}, speaking ${facts.scores.speaking}. Each part has its own maximum, so compare parts carefully and do not invent maximums.` : "- evaluation points: not available yet"}

Reply ONLY with JSON, no other text:
{"title": "a short motivating headline, max 8 words",
 "overall": "2-3 sentences about the student's overall progress so far",
 "focus": ["3 short, concrete things to work on next week to improve (homework regularity, vocabulary, writing, speaking, listening…)"],
 "missed": ${s.missed.length ? '"1-2 sentences: kindly remind that every week\'s homework matters for progress and points, name the missed weeks and say they can still do them now on this page"' : '""'}}`;
    }

    function readJson(text) {
        const t = String(text || "").replace(/```(json)?/gi, "").trim();
        const a = t.indexOf("{"), b = t.lastIndexOf("}");
        if (a < 0 || b < a) return null;
        try {
            const o = JSON.parse(t.slice(a, b + 1));
            if (!o || typeof o.overall !== "string" || !o.overall.trim()) return null;
            return { title: String(o.title || ""), overall: String(o.overall), focus: Array.isArray(o.focus) ? o.focus.map(String).slice(0, 4) : [], missed: String(o.missed || "") };
        } catch (e) { return null; }
    }

    async function askAi(prompt) {
        const tk = await token();
        for (const [model, thinking] of GEMINI_TRIES) {
            const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 25000);
            try {
                const res = await fetch(GEMINI_ENDPOINT, {
                    method: "POST", signal: ctrl.signal,
                    headers: { "Content-Type": "application/json", apikey: ANON, Authorization: "Bearer " + tk },
                    body: JSON.stringify({ model, prompt, audio: [], thinking, timeoutMs: 22000 })
                });
                if (res.status === 429) { await wait(2500); continue; }
                if (!res.ok) continue;
                const data = await res.json();
                const parts = (data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
                const o = readJson(parts.filter(p => !p.thought).map(p => p.text || "").join(""));
                if (o) return o;
            } catch (e) { } finally { clearTimeout(timer); }
        }
        const system = "You are a French teacher. Reply ONLY with valid JSON, no other text.";
        for (const model of CHATGPT_MODELS) {
            const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 30000);
            try {
                const res = await fetch(CHATGPT_ENDPOINT, {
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

    // used when the AI can't be reached (not saved, so next visit tries again)
    function simpleAdvice(s, facts) {
        const hi = facts.name ? `${facts.name}, ` : "";
        return {
            title: s.pct >= 80 ? "შესანიშნავი რიტმი — ასე გააგრძელე!" : "ყოველი კვირა გაახლოებს მიზანთან",
            overall: (s.done.size + s.waiting.size)
                ? `${hi}უკვე გაგზავნილი გაქვს ${s.done.size + s.waiting.size} კვირის დავალება. რეგულარული მუშაობა ფრანგულის სწავლაში ყველაზე დიდ შედეგს იძლევა.`
                : `${hi}დაიწყე პირველი დავალებით — მცირე, მაგრამ ყოველკვირეული ნაბიჯები სწრაფ პროგრესს იძლევა.`,
            focus: ["შეასრულე ამ კვირის დავალება ვადაში", "გაიმეორე კვირის ახალი სიტყვები ლექსიკის გვერდზე", "ყოველდღე 10 წუთი ხმამაღლა ივარჯიშე წარმოთქმაში"],
            missed: s.missed.length ? `გამოტოვებული გაქვს კვირა ${s.missed.join(", ")}. ყოველი კვირის დავალება მნიშვნელოვანია — შეგიძლია ახლავე აირჩიო და შეასრულო.` : ""
        };
    }

    function renderAdvice(o, s) {
        const missed = o.missed && s.missed.length ? o.missed : "";
        $("hwoCoachBody").innerHTML = `
            ${o.title ? `<h3 class="hwo-coach-title">${esc(o.title)}</h3>` : ""}
            <p class="hwo-coach-text">${esc(o.overall)}</p>
            ${o.focus.length ? `<div class="hwo-focus">
                <div class="hwo-focus-h"><i class="fa-solid fa-bullseye"></i> რაზე ვიმუშაოთ მომავალ კვირას</div>
                <ol>${o.focus.map(f => `<li>${esc(f)}</li>`).join("")}</ol>
            </div>` : ""}
            ${missed ? `<div class="hwo-remind"><i class="fa-solid fa-bell"></i><div>
                <b>არ დაგავიწყდეს!</b> ${esc(missed)}
                <div class="hwo-remind-weeks">${s.missed.map(w => `<button type="button" data-week="${w}">კვირა ${w} <i class="fa-solid fa-arrow-right"></i></button>`).join("")}</div>
            </div></div>` : ""}`;
    }

    function weekLabel(key) {
        const months = ["იანვარი", "თებერვალი", "მარტი", "აპრილი", "მაისი", "ივნისი", "ივლისი", "აგვისტო", "სექტემბერი", "ოქტომბერი", "ნოემბერი", "დეკემბერი"];
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || "");
        return m ? `${Number(m[3])} ${months[Number(m[2]) - 1]}-ის კვირა · ახლდება ყოველ ორშაბათს` : "ახლდება ყოველ ორშაბათს";
    }

    async function loadAdvice(mine, s) {
        $("hwoCoachDate").textContent = weekLabel(mine.weekKey);
        let o = null;
        if (mine.coach) {
            o = readJson(mine.coach);
            if (o) { renderAdvice(o, s); return; }
        }
        const facts = await studentFacts();
        o = await askAi(buildPrompt(s, facts));
        if (o) {
            renderAdvice(o, s);
            try { await api("/api/homework/coach", { method: "PUT", body: JSON.stringify({ weekKey: mine.weekKey, text: JSON.stringify(o) }) }); }
            catch (e) { console.warn("Advice not saved", e); }
        } else {
            renderAdvice(simpleAdvice(s, facts), s);
        }
    }

    // ---------- load once, then show / hide ----------
    async function load() {
        try {
            const mine = await api("/api/homework/mine");
            info = summarise(mine);
            renderWeeks(info);
            loadAdvice(mine, info).catch(e => {
                console.warn(e);
                $("hwoCoachBody").innerHTML = `<p class="hwo-coach-text muted">რჩევა ახლა ვერ ჩაიტვირთა. სცადე მოგვიანებით.</p>`;
            });
        } catch (e) {
            console.warn("Homework overview", e);
            $("hwoSub").textContent = "ინფორმაცია ვერ ჩაიტვირთა. განაახლე გვერდი.";
            $("hwoCoach").hidden = true;
        }
    }

    function show() {
        ensureRoot();
        root.hidden = false;
        const win = document.querySelector(".exercise-window");
        if (win) win.hidden = true;
        if (!loaded) loaded = load();
    }
    function hide() {
        if (root) root.hidden = true;
        const win = document.querySelector(".exercise-window");
        if (win) win.hidden = false;
    }

    document.addEventListener("click", e => {
        const b = e.target.closest("#hwOverview [data-week]");
        if (b && !b.disabled) openWeek(Number(b.dataset.week));
    });

    window.HwOverview = { show, hide };
})();
