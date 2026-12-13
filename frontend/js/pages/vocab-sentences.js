// ============================================================
// ლექსიკა → უცხო სიტყვები: 5 example sentences for each word
// 1st click on a word card → Georgian meaning (as before)
// "წინადადებები" button on the Georgian side → a big card opens in the middle of the screen with the word
//             and 5 natural French sentences (written by Gemini, word in bold);
//             when it is closed, the small card turns back to French.
// Sentences are kept in the browser (localStorage), so each word is asked only once.
// ============================================================
(function () {
    "use strict";

    const SUPA = typeof SUPABASE_URL !== "undefined" ? SUPABASE_URL : "";
    const ANON = typeof SUPABASE_ANON_KEY !== "undefined" ? SUPABASE_ANON_KEY : "";
    const GEMINI_ENDPOINT = SUPA + "/functions/v1/gemini-delf";
    const CHATGPT_ENDPOINT = SUPA + "/functions/v1/openai-chat";
    // [model, thinking]: the first one thinks a little (more natural sentences), the others are quick backups
    const GEMINI_TRIES = [["gemini-flash-latest", "low"], ["gemini-flash-lite-latest", "off"], ["gemini-flash-latest", "off"]];
    const CHATGPT_MODELS = ["gpt-6-luna", "gpt-4.1-mini"];
    const CACHE_PREFIX = "ouispeak-sentences:v1:";
    const COUNT = 5;

    const pending = {};   // key -> Promise (one request per word at a time)
    let overlay = null, current = null;

    // ---------- helpers ----------
    function esc(s) {
        return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    }
    function strip(html) {
        const d = document.createElement("div");
        d.innerHTML = String(html == null ? "" : html).replace(/<br\s*\/?>/gi, " ");
        return (d.textContent || "").replace(/\s+/g, " ").trim();
    }
    const wait = ms => new Promise(r => setTimeout(r, ms));
    function levelOf(course) {
        const m = String(course || "").match(/\b(A1|A2|B1|B2|C1)\b/i);
        return m ? m[1].toUpperCase() : "A2";
    }
    function cacheKey(level, word) { return CACHE_PREFIX + level + "|" + word.toLowerCase(); }
    function cacheGet(key) {
        try { const v = JSON.parse(localStorage.getItem(key) || "null"); return Array.isArray(v) && v.length >= COUNT ? v : null; }
        catch (e) { return null; }
    }
    function cacheSet(key, list) { try { localStorage.setItem(key, JSON.stringify(list)); } catch (e) { /* full / private mode */ } }
    async function token() {
        try {
            if (typeof _supabase !== "undefined") {
                const { data } = await _supabase.auth.getSession();
                if (data && data.session && data.session.access_token) return data.session.access_token;
            }
        } catch (e) { /* anon key */ }
        return ANON;
    }

    const LEVEL_RULES = {
        A1: "Very simple sentences (5 to 10 words). Present tense mostly, sometimes passé composé or futur proche. Only very common everyday vocabulary (family, home, food, city, school, work, hobbies, weather).",
        A2: "Simple sentences (6 to 13 words). Present, passé composé, imparfait, futur proche; simple links like et, mais, parce que, quand. Common everyday vocabulary.",
        B1: "Natural sentences (8 to 18 words). All common tenses (also futur simple, conditionnel, subjonctif after il faut que); links like pourtant, donc, alors que, depuis. Everyday and social topics (work, travel, studies, health, environment, culture).",
        B2: "Natural, varied sentences (10 to 22 words) with richer vocabulary and structures, as in a good newspaper or a real conversation.",
        C1: "Natural, varied sentences with idiomatic, precise vocabulary."
    };

    function buildPrompt(word, georgian, level, others) {
        return `You are a native French teacher writing example sentences for Georgian-speaking students of level ${level} (CEFR).

Target word or expression: "${word}"
Its meaning (Georgian translation given to the students): "${georgian}"
${others.length ? `Other words the student is learning this week (you MAY use one or two of them if it is natural, never force it): ${others.slice(0, 25).join(", ")}` : ""}

Write exactly ${COUNT} French sentences that each contain the target word/expression, used with EXACTLY the meaning above.
Rules:
- ${LEVEL_RULES[level] || LEVEL_RULES.A2}
- Every sentence must sound 100% natural: something a native speaker would really say or write in daily life. Nothing strange, absurd, poetic, or forced. No odd word combinations.
- Perfect grammar, agreement, accents and punctuation.
- Each sentence is complete and makes sense on its own; the five sentences show five different everyday situations.
- If the target is a noun, adapt the article/number naturally (un/le/des…). If it is a verb, conjugate it (different persons and tenses allowed by the level). If the target contains "/" alternatives, use one of them per sentence.
- Use simple French first names only if needed (e.g. Léa, Hugo, Marie, Paul), no famous people, no brands.
- Put the target word/expression, in the exact form you used, between ** and ** (for example: Je bois un **café** le matin.). Only the target word is bold, once per sentence.
- No translation, no explanation, no numbering.

Before answering, check each sentence: is it natural? Is the meaning the one above? Is the level right? Rewrite any sentence that is not perfect.

Reply ONLY with JSON: {"sentences":["...","...","...","...","..."]}`;
    }

    // extract the list from any reply shape
    function readList(raw) {
        let txt = String(raw || "").replace(/```json|```/g, "").trim();
        const a = txt.indexOf("{"), b = txt.lastIndexOf("}");
        if (a >= 0 && b > a) txt = txt.slice(a, b + 1);
        const obj = JSON.parse(txt);
        const list = (obj && (obj.sentences || obj.phrases)) || [];
        return list.map(s => String(s || "").replace(/\s+/g, " ").trim()).filter(Boolean);
    }
    // make sure the word is bold even if the AI forgot the ** marks
    function ensureBold(sentence, word) {
        if (/\*\*[^*]+\*\*/.test(sentence)) return sentence;
        const parts = word.split("/").map(p => p.replace(/\([^)]*\)/g, "").trim()).filter(Boolean);
        for (const p of parts) {
            const core = p.replace(/^(le|la|les|un|une|des|du|de la|se|s'|l')\s*/i, "").trim();
            if (!core) continue;
            const stem = core.length > 5 ? core.slice(0, Math.max(4, core.length - 3)) : core;
            const re = new RegExp("(" + stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[\\p{L}'-]*)", "iu");
            if (re.test(sentence)) return sentence.replace(re, "**$1**");
        }
        return sentence;
    }

    async function askGemini(prompt, tk) {
        let last = new Error("Gemini failed");
        for (const [model, thinking] of GEMINI_TRIES) {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 25000);
            try {
                const res = await fetch(GEMINI_ENDPOINT, {
                    method: "POST", signal: ctrl.signal,
                    headers: { "Content-Type": "application/json", apikey: ANON, Authorization: "Bearer " + tk },
                    body: JSON.stringify({ model, prompt, audio: [], thinking, timeoutMs: 22000 })
                });
                if (res.status === 429) { last = new Error("Gemini 429"); await wait(2500); continue; }
                if (!res.ok) { last = new Error("Gemini " + res.status); continue; }
                const data = await res.json();
                const parts = (data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
                const list = readList(parts.filter(p => !p.thought).map(p => p.text || "").join(""));
                if (list.length >= COUNT) return list;
                last = new Error("Gemini: not enough sentences");
            } catch (e) { last = e; }
            finally { clearTimeout(timer); }
        }
        throw last;
    }
    async function askChatGpt(prompt, tk) {
        let last = new Error("ChatGPT failed");
        const system = "You are a native French teacher. Reply ONLY with valid JSON, no other text.";
        for (const model of CHATGPT_MODELS) {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 30000);
            try {
                const res = await fetch(CHATGPT_ENDPOINT, {
                    method: "POST", signal: ctrl.signal,
                    headers: { "Content-Type": "application/json", apikey: ANON, Authorization: "Bearer " + tk },
                    body: JSON.stringify({ model, thinkingOff: true, system, messages: [{ role: "user", content: prompt }], prompt: system + "\n\n" + prompt })
                });
                if (!res.ok) { last = new Error("ChatGPT " + res.status); continue; }
                const data = await res.json();
                const list = readList(data.text || data.output_text || (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || "");
                if (list.length >= COUNT) return list;
            } catch (e) { last = e; }
            finally { clearTimeout(timer); }
        }
        throw last;
    }

    // ---------- get the sentences (cache → Gemini → ChatGPT) ----------
    function getSentences(item, ctx, { fresh = false } = {}) {
        const word = strip(item.french), georgian = strip(item.georgian);
        const level = levelOf(ctx.course);
        const key = cacheKey(level, word);
        if (!fresh) {
            const hit = cacheGet(key);
            if (hit) return Promise.resolve(hit);
            if (pending[key]) return pending[key];
        }
        const others = (ctx.words || []).map(w => strip(w.french)).filter(w => w && w.toLowerCase() !== word.toLowerCase());
        const prompt = buildPrompt(word, georgian, level, others);
        const p = (async () => {
            const tk = await token();
            let list;
            try { list = await askGemini(prompt, tk); }
            catch (e) { console.warn("Sentences: Gemini failed, using ChatGPT", e); list = await askChatGpt(prompt, tk); }
            list = list.slice(0, COUNT).map(s => ensureBold(s, word));
            cacheSet(key, list);
            return list;
        })();
        pending[key] = p;
        p.finally(() => { if (pending[key] === p) delete pending[key]; }).catch(() => {});
        return p;
    }

    function sentenceHtml(s) {
        return esc(s).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/\*/g, "");
    }

    // ---------- the big card ----------
    function build() {
        overlay = document.createElement("div");
        overlay.className = "vs-overlay";
        overlay.innerHTML = `
            <div class="vs-card" role="dialog" aria-modal="true" aria-labelledby="vsWord">
                <button type="button" class="vs-close" aria-label="დახურვა"><i class="fa-solid fa-xmark"></i></button>
                <div class="vs-head">
                    <div class="vs-label"><i class="fa-solid fa-quote-left"></i> 5 წინადადება</div>
                    <div class="vs-word" id="vsWord"></div>
                </div>
                <div class="vs-body"></div>
                <div class="vs-foot">
                    <button type="button" class="vs-more"><i class="fa-solid fa-rotate"></i> სხვა წინადადებები</button>
                </div>
            </div>`;
        document.body.appendChild(overlay);
        overlay.addEventListener("click", e => { if (e.target === overlay) close(); });
        overlay.querySelector(".vs-close").addEventListener("click", close);
        overlay.querySelector(".vs-more").addEventListener("click", () => { if (current) load(true); });
        document.addEventListener("keydown", e => { if (e.key === "Escape" && overlay.classList.contains("vs-open")) close(); });
    }

    function showLoading() {
        overlay.querySelector(".vs-body").innerHTML =
            `<div class="vs-loading"><span class="vs-dots"><i></i><i></i><i></i></span> წინადადებები იწერება…</div>` +
            Array.from({ length: COUNT }, (_, i) => `<div class="vs-skel" style="--w:${[92, 78, 86, 70, 82][i]}%"></div>`).join("");
    }
    function showList(list) {
        overlay.querySelector(".vs-body").innerHTML = `<ol class="vs-list">${list.map((s, i) =>
            `<li style="--i:${i}"><span class="vs-num">${i + 1}</span><span class="vs-text">${sentenceHtml(s)}</span></li>`).join("")}</ol>`;
    }
    function showError() {
        overlay.querySelector(".vs-body").innerHTML = `
            <div class="vs-error">
                <i class="fa-solid fa-triangle-exclamation"></i>
                <p>წინადადებები ვერ ჩაიტვირთა. შეამოწმე ინტერნეტი და სცადე თავიდან.</p>
                <button type="button" class="vs-retry"><i class="fa-solid fa-rotate-right"></i> თავიდან ცდა</button>
            </div>`;
        overlay.querySelector(".vs-retry").onclick = () => load(false);
    }

    async function load(fresh) {
        const me = current;
        const more = overlay.querySelector(".vs-more");
        more.disabled = true;
        showLoading();
        try {
            const list = await getSentences(me.item, me.ctx, { fresh });
            if (current !== me) return;
            showList(list);
        } catch (e) {
            console.warn("Sentences failed:", e);
            if (current === me) showError();
        } finally {
            if (current === me) more.disabled = false;
        }
    }

    function open(cardEl, item, ctx) {
        if (!overlay) build();
        current = { cardEl, item, ctx };
        if (window.ouiTrack) ouiTrack("sentences", strip(item.french));
        overlay.querySelector(".vs-word").textContent = strip(item.french);
        const card = overlay.querySelector(".vs-card");
        overlay.classList.add("vs-open");
        document.body.classList.add("vs-lock");
        // the big card grows out of the small one
        const from = cardEl.getBoundingClientRect();
        card.style.transform = "";
        const to = card.getBoundingClientRect();
        const dx = (from.left + from.width / 2) - (to.left + to.width / 2);
        const dy = (from.top + from.height / 2) - (to.top + to.height / 2);
        const sx = Math.max(0.08, from.width / to.width), sy = Math.max(0.05, from.height / to.height);
        if (card.animate) {
            card.animate([
                { transform: `perspective(1400px) translate(${dx}px, ${dy}px) scale(${sx}, ${sy}) rotateY(180deg)`, opacity: 0.4 },
                { transform: "perspective(1400px) translate(0px, 0px) scale(1.04, 1.04) rotateY(-6deg)", opacity: 1, offset: 0.75 },
                { transform: "perspective(1400px) translate(0px, 0px) scale(1, 1) rotateY(0deg)", opacity: 1 }
            ], { duration: 650, easing: "cubic-bezier(.2,.9,.25,1)" });
        }
        overlay.animate && overlay.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
        load(false);
        setTimeout(() => { const b = overlay.querySelector(".vs-close"); if (b) b.focus({ preventScroll: true }); }, 50);
    }

    function close() {
        if (!current || !overlay.classList.contains("vs-open")) return;
        const { cardEl } = current;
        current = null;
        const card = overlay.querySelector(".vs-card");
        const done = () => {
            overlay.classList.remove("vs-open");
            document.body.classList.remove("vs-lock");
            if (cardEl) cardEl.classList.remove("flipped");     // back to the French side
        };
        if (!card.animate || !cardEl || !cardEl.isConnected) return done();
        const from = card.getBoundingClientRect(), to = cardEl.getBoundingClientRect();
        const dx = (to.left + to.width / 2) - (from.left + from.width / 2);
        const dy = (to.top + to.height / 2) - (from.top + from.height / 2);
        const anim = card.animate([
            { transform: "perspective(1400px) translate(0px, 0px) scale(1, 1) rotateY(0deg)", opacity: 1 },
            { transform: `perspective(1400px) translate(${dx}px, ${dy}px) scale(${Math.max(0.08, to.width / from.width)}, ${Math.max(0.05, to.height / from.height)}) rotateY(90deg)`, opacity: 0 }
        ], { duration: 380, easing: "cubic-bezier(.5,0,.75,0)", fill: "forwards" });
        overlay.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, fill: "forwards" });
        anim.onfinish = () => { done(); anim.cancel(); overlay.getAnimations().forEach(a => a.cancel()); };
    }

    // ---------- the click on a small word card ----------
    // ctx = { course, words }
    // Georgian side: the "წინადადებები" button opens the big card, a click anywhere else turns the card back to French
    function cardClick(cardEl, item, ctx, ev) {
        if (!cardEl.classList.contains("flipped")) {
            cardEl.classList.add("flipped");                     // 1st click: Georgian meaning
            if (window.ouiTrack) ouiTrack("card", strip(item.french));
            getSentences(item, ctx).catch(() => {});             // start writing the sentences already
            return;
        }
        const onButton = ev && ev.target && ev.target.closest && ev.target.closest(".vs-card-hint");
        if (onButton) { ev.stopPropagation(); open(cardEl, item, ctx); }
        else cardEl.classList.remove("flipped");                 // straight back to French
    }

    window.VocabSentences = { cardClick, open, close, getSentences };
})();
