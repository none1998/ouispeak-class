// ============================================================
// Mon journal — the students' personal diary (in French)
//  • Left page: the student's page for that day (writing, stickers, drawing, photos). Date added automatically.
//  • Right page: writing ideas in French (click → they go onto the page).
//  • index.html: "Mon journal" button above the robot button + the notebook window + first-visit introduction.
// Private: only the student sees their pages on the site.
// Needs: config.js, api.js (api()), js/journal-stickers.js, and the page's _supabase client.
// API: GET/PUT/DELETE /api/journal (JournalController.cs, sql/12_journal_pages.sql)
// ============================================================
(function () {
    "use strict";

    const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
    const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
    const INTRO_KEY = "ouispeak-journal-intro-seen";
    const MAX_PHOTOS = 3;

    // ---------- helpers ----------
    const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const wait = ms => new Promise(r => setTimeout(r, ms));
    function store(key, val) {
        try {
            if (val === undefined) return JSON.parse(localStorage.getItem(key) || "null");
            localStorage.setItem(key, JSON.stringify(val));
        } catch (e) { return null; }
    }
    function localDate(d = new Date()) {
        const p = n => String(n).padStart(2, "0");
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    }
    function dateParts(iso) {
        const [y, m, d] = iso.split("-").map(Number);
        return { day: d, month: MOIS[m - 1], year: y, weekday: JOURS[new Date(y, m - 1, d).getDay()] };
    }
    function hash(str) {
        let h = 0x811c9dc5;
        for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
        return h >>> 0;
    }

    // ---------- data ----------
    async function loadJournalIndex() {
        const res = await api("/api/journal");
        return (res && res.pages || []).map(p => p.date);
    }
    async function loadJournalPage(date) {
        const res = await api("/api/journal/" + date);
        let data = null;
        try { data = res && res.data ? JSON.parse(res.data) : null; } catch (e) { data = null; }
        data = data || {};
        return { v: 1, text: data.text || "", stickers: Array.isArray(data.stickers) ? data.stickers : [], drawing: data.drawing || null };
    }
    const isEmptyPage = d => !d.text.trim() && !d.stickers.length && !d.drawing;

    // ============================================================
    // STICKERS & IDEAS
    // ============================================================
    const LIB = () => window.JOURNAL_STICKERS || {};
    const SETS = () => window.JOURNAL_STICKER_SETS || [];
    function stickerInner(v) {
        if (String(v).startsWith("e:")) return `<span class="jr-emoji">${esc(v.slice(2))}</span>`;
        if (String(v).startsWith("tape-")) return `<span class="jr-tape ${esc(v)}"></span>`;
        const svg = LIB()[v];
        return svg ? `<span class="jr-svg">${svg}</span>` : "";
    }
    function stickerHtml(st) {
        const style = `left:${st.x}%;top:${st.y}%;--r:${st.r || 0}deg;--s:${st.s || 1}`;
        const inner = st.t === "photo"
            ? `<span class="jr-polaroid"><img src="${esc(st.v)}" alt="" draggable="false"></span>`
            : st.t === "draw"
                ? `<span class="jr-drawing"><img src="${esc(st.v)}" alt="" draggable="false" style="width:${Number(st.w) || 30}cqw"></span>`
                : stickerInner(st.v);
        const kind = st.t === "photo" ? "photo" : st.t === "draw" ? "draw" : String(st.v).startsWith("tape-") ? "tape" : "sticker";
        return `<div class="jr-st jr-st-${kind}" data-id="${esc(st.id)}" style="${style}">${inner}</div>`;
    }
    // little buttons on the selected item: × delete, ↘ drag = bigger/smaller (and turn)
    const HANDLES = `<button type="button" class="jr-h jr-h-del" aria-label="Supprimer"><i class="fa-solid fa-xmark"></i></button>
        <span class="jr-h jr-h-size" aria-label="Taille"><i class="fa-solid fa-up-right-and-down-left-from-center"></i></span>`;
    const IDEES = [
        "Aujourd'hui, j'ai…", "Mon moment préféré de la journée, c'était…", "Demain, je voudrais…",
        "J'ai appris un nouveau mot :", "Je me sens… parce que…", "Ce matin, j'ai mangé…",
        "Ce que j'aime en ce moment :", "Une chose qui m'a fait rire :", "Ce week-end, je vais…",
        "Si j'étais à Paris, je…", "Mon plat préféré, c'est…", "La personne qui m'a aidé(e) aujourd'hui :",
        "Trois choses qui me rendent heureux / heureuse :", "Mon rêve pour cette année :", "Le dernier film que j'ai vu :",
        "Ma chanson du moment :", "Aujourd'hui, il fait…", "Ce soir, je vais…", "Un endroit où je voudrais aller :", "J'ai réussi à…"
    ];
    const PEN_COLORS = ["#2f2e41", "#b8322c", "#0055a5", "#e0a526", "#6a4fb3", "#2b8a83"];

    // ============================================================
    // 1. THE PAGE EDITOR (left page)
    // ============================================================
    function createEditor(sheet, date, data, { onChange }) {
        const p = dateParts(date);
        sheet.innerHTML = `
            <div class="jr-sheet-in">
                <div class="jr-date"><span class="jr-date-day">${p.day}</span><span class="jr-date-rest">${p.month} ${p.year}<small>${p.weekday}</small></span></div>
                <span class="jr-save" aria-live="polite"></span>
                <textarea class="jr-text" spellcheck="false" lang="fr" placeholder="Cher journal, aujourd'hui…"></textarea>
                <canvas class="jr-draw" width="900" height="1200"></canvas>
                <div class="jr-stickers"></div>
            </div>`;
        const ta = sheet.querySelector(".jr-text"), canvas = sheet.querySelector(".jr-draw"), layer = sheet.querySelector(".jr-stickers");
        const saveEl = sheet.querySelector(".jr-save");
        const ctx = canvas.getContext("2d");
        ta.value = data.text || "";
        let mode = "write", pen = { color: PEN_COLORS[0], size: 6, tool: "pen" }, selected = null;
        const undo = [];

        // ---- stickers ----
        function drawStickers() {
            layer.innerHTML = data.stickers.map(stickerHtml).join("");
            if (selected) {
                const el = layer.querySelector(`[data-id="${selected}"]`);
                if (el) { el.classList.add("jr-selected"); el.insertAdjacentHTML("beforeend", HANDLES); } else selected = null;
            }
            sheet.dispatchEvent(new CustomEvent("jr-select", { detail: selected }));
        }
        function addSticker(t, v) {
            const st = { id: Math.random().toString(36).slice(2, 9), t, v, x: 25 + Math.random() * 50, y: 30 + Math.random() * 45, r: Math.round(Math.random() * 20 - 10), s: 1 };
            if (String(v).startsWith("tape-")) st.r = Math.round(Math.random() * 50 - 25);
            data.stickers.push(st);
            selected = st.id;
            drawStickers();
            onChange();
        }
        function changeSelected(fn) {
            const st = data.stickers.find(s => s.id === selected);
            if (!st) return;
            fn(st);
            if (st.deleted) data.stickers = data.stickers.filter(s => s !== st);
            drawStickers();
            onChange();
        }
        // move / resize: works in "Écrire" and "Stickers" (not while drawing)
        let drag = null;
        const SCALE_MIN = 0.2, SCALE_MAX = 4;
        function select(id) { selected = id; drawStickers(); }
        layer.addEventListener("pointerdown", e => {
            if (mode === "draw") return;
            const el = e.target.closest(".jr-st");
            if (!el) { if (selected) select(null); return; }
            const st = data.stickers.find(s => s.id === el.dataset.id);
            if (!st) return;
            e.preventDefault();
            if (document.activeElement === ta) ta.blur();
            if (e.target.closest(".jr-h-del")) { changeSelected(x => { x.deleted = true; selected = null; }); return; }
            const rect = sheet.getBoundingClientRect();
            const cx = rect.left + st.x / 100 * rect.width, cy = rect.top + st.y / 100 * rect.height;
            if (e.target.closest(".jr-h-size")) {
                // drag the corner: farther from the centre = bigger, around = turn
                drag = { st, rect, kind: "size", cx, cy, d0: Math.hypot(e.clientX - cx, e.clientY - cy) || 1,
                    a0: Math.atan2(e.clientY - cy, e.clientX - cx), s0: st.s || 1, r0: st.r || 0 };
            } else {
                if (selected !== st.id) {
                    // the touched item comes to the front
                    data.stickers = data.stickers.filter(s => s !== st).concat(st);
                    select(st.id);
                }
                drag = { st, rect, kind: "move", dx: e.clientX - cx, dy: e.clientY - cy };
            }
            drag.moved = false;
            layer.setPointerCapture(e.pointerId);
        });
        layer.addEventListener("pointermove", e => {
            if (!drag) return;
            const { st, rect } = drag;
            const el = layer.querySelector(`[data-id="${st.id}"]`);
            if (drag.kind === "size") {
                const d = Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy);
                const a = Math.atan2(e.clientY - drag.cy, e.clientX - drag.cx);
                st.s = Math.round(Math.max(SCALE_MIN, Math.min(SCALE_MAX, drag.s0 * d / drag.d0)) * 100) / 100;
                st.r = Math.round(drag.r0 + (a - drag.a0) * 180 / Math.PI);
                if (el) { el.style.setProperty("--s", st.s); el.style.setProperty("--r", st.r + "deg"); }
            } else {
                st.x = Math.max(0, Math.min(100, (e.clientX - drag.dx - rect.left) / rect.width * 100));
                st.y = Math.max(0, Math.min(100, (e.clientY - drag.dy - rect.top) / rect.height * 100));
                if (el) { el.style.left = st.x + "%"; el.style.top = st.y + "%"; }
            }
            drag.moved = true;
        });
        const endDrag = () => { if (drag && drag.moved) onChange(); drag = null; };
        layer.addEventListener("pointerup", endDrag);
        layer.addEventListener("pointercancel", endDrag);
        // mouse wheel / trackpad on the selected item = bigger / smaller
        layer.addEventListener("wheel", e => {
            if (mode === "draw" || !selected || !e.target.closest(".jr-selected")) return;
            e.preventDefault();
            changeSelected(st => { st.s = Math.max(SCALE_MIN, Math.min(SCALE_MAX, (st.s || 1) * (e.deltaY < 0 ? 1.06 : 0.94))); });
        }, { passive: false });
        // clicking the text (empty paper) in "Écrire" = unselect
        ta.addEventListener("pointerdown", () => { if (selected) select(null); });

        // ---- drawing ----
        function canvasIsEmpty() {
            const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
            for (let i = 3; i < px.length; i += 16) if (px[i]) return false;
            return true;
        }
        function saveDrawing() {
            data.drawing = canvasIsEmpty() ? null : canvas.toDataURL("image/png");
            onChange();
        }
        let stroke = null;
        const pos = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * canvas.width, y: (e.clientY - r.top) / r.height * canvas.height }; };
        canvas.addEventListener("pointerdown", e => {
            if (mode !== "draw") return;
            undo.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
            if (undo.length > 20) undo.shift();
            stroke = pos(e);
            canvas.setPointerCapture(e.pointerId);
            ctx.lineCap = "round"; ctx.lineJoin = "round";
            ctx.globalCompositeOperation = pen.tool === "eraser" ? "destination-out" : "source-over";
            ctx.globalAlpha = pen.tool === "marker" ? 0.35 : 1;
            ctx.strokeStyle = pen.color;
            ctx.lineWidth = pen.tool === "eraser" ? pen.size * 5 : pen.tool === "marker" ? pen.size * 4 : pen.size;
            ctx.beginPath(); ctx.moveTo(stroke.x, stroke.y); ctx.lineTo(stroke.x + 0.1, stroke.y + 0.1); ctx.stroke();
            e.preventDefault();
        });
        canvas.addEventListener("pointermove", e => {
            if (!stroke) return;
            const q = pos(e);
            ctx.beginPath(); ctx.moveTo(stroke.x, stroke.y); ctx.lineTo(q.x, q.y); ctx.stroke();
            stroke = q;
        });
        const endStroke = () => { if (!stroke) return; stroke = null; ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; saveDrawing(); };
        canvas.addEventListener("pointerup", endStroke);
        canvas.addEventListener("pointercancel", endStroke);

        // The finished drawing becomes ONE item (like a sticker) that can be moved and resized.
        function commitDrawing() {
            if (canvasIsEmpty()) { if (data.drawing) { data.drawing = null; onChange(); } return; }
            const W = canvas.width, H = canvas.height;
            const px = ctx.getImageData(0, 0, W, H).data;
            let x0 = W, y0 = H, x1 = -1, y1 = -1;
            for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
                if (px[(y * W + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
            }
            if (x1 < 0) { ctx.clearRect(0, 0, W, H); data.drawing = null; onChange(); return; }
            const pad = 6;
            x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W, x1 + pad); y1 = Math.min(H, y1 + pad);
            const cw = x1 - x0, ch = y1 - y0;
            const out = document.createElement("canvas"); out.width = cw; out.height = ch;
            out.getContext("2d").drawImage(canvas, x0, y0, cw, ch, 0, 0, cw, ch);
            data.stickers.push({
                id: Math.random().toString(36).slice(2, 9), t: "draw", v: out.toDataURL("image/png"),
                w: Math.round(cw / W * 1000) / 10,                       // width in % of the page
                x: Math.round((x0 + cw / 2) / W * 1000) / 10, y: Math.round((y0 + ch / 2) / H * 1000) / 10, r: 0, s: 1
            });
            ctx.clearRect(0, 0, W, H);
            undo.length = 0;
            data.drawing = null;
            drawStickers();
            onChange();
        }

        // ---- text ----
        ta.addEventListener("input", () => { data.text = ta.value.slice(0, 20000); onChange(); });

        function setMode(m) {
            if (mode === "draw" && m !== "draw") commitDrawing();
            mode = m;
            sheet.dataset.mode = m;
            if (m === "draw" && selected) { selected = null; drawStickers(); }
            if (m === "write" && !selected) setTimeout(() => ta.focus({ preventScroll: true }), 30);
        }
        drawStickers();
        // a page saved with the old "one big drawing": turn it into a movable item
        if (data.drawing) {
            const old = new Image();
            old.onload = () => { ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.drawImage(old, 0, 0, canvas.width, canvas.height); if (mode !== "draw") commitDrawing(); };
            old.src = data.drawing;
        }
        setMode("write");

        return {
            setMode,
            commitDrawing: () => { if (mode !== "draw") return; commitDrawing(); },
            setPen: q => Object.assign(pen, q),
            undo() { const img = undo.pop(); if (img) { ctx.putImageData(img, 0, 0); saveDrawing(); } },
            clearDrawing() { undo.push(ctx.getImageData(0, 0, canvas.width, canvas.height)); ctx.clearRect(0, 0, canvas.width, canvas.height); saveDrawing(); },
            addSticker,
            photoCount: () => data.stickers.filter(s => s.t === "photo").length,
            rotate: d => changeSelected(st => { st.r = ((st.r || 0) + d) % 360; }),
            scale: f => changeSelected(st => { st.s = Math.max(SCALE_MIN, Math.min(SCALE_MAX, (st.s || 1) * f)); }),
            removeSelected: () => changeSelected(st => { st.deleted = true; selected = null; }),
            insertText(t) {
                const start = ta.selectionStart ?? ta.value.length;
                const before = ta.value.slice(0, start), after = ta.value.slice(start);
                const add = (before && !before.endsWith("\n") ? "\n" : "") + t + " ";
                ta.value = before + add + after;
                data.text = ta.value; onChange();
                mode = "write"; sheet.dataset.mode = "write";
                ta.focus({ preventScroll: true });
                ta.setSelectionRange(before.length + add.length, before.length + add.length);
            },
            setSaveState(text, kind) { saveEl.textContent = text; saveEl.className = "jr-save" + (kind ? " jr-save-" + kind : ""); }
        };
    }

    // photo → small JPEG (pages stay light)
    function photoToDataUrl(file) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => {
                const max = 520, k = Math.min(1, max / Math.max(img.width, img.height));
                const c = document.createElement("canvas");
                c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
                c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
                URL.revokeObjectURL(img.src);
                resolve(c.toDataURL("image/jpeg", 0.8));
            };
            img.onerror = reject;
            img.src = URL.createObjectURL(file);
        });
    }

    // ============================================================
    // 2. RIGHT PAGE: writing ideas (in French)
    // ============================================================
    function rightPageHtml(date) {
        const h = hash(date), picks = [];
        for (let i = 0; picks.length < 3; i++) { const idea = IDEES[(h + i * 7) % IDEES.length]; if (!picks.includes(idea)) picks.push(idea); }
        const deco = ["sun", "croissant", "flagheart", "coffee", "cat", "sparkle", "macarons", "balloon"];
        const s1 = deco[h % deco.length], s2 = deco[(h >> 3) % deco.length] === s1 ? "star" : deco[(h >> 3) % deco.length];
        return `
            <div class="jr-right-title">Idées pour écrire</div>
            ${picks.map((idea, i) => `
                <button type="button" class="jr-idea" data-prompt="${esc(idea)}" style="--tilt:${[-1.4, 1.1, -0.6][i]}deg">
                    <span class="jr-idea-tape" aria-hidden="true"></span>
                    <span class="jr-idea-text">${esc(idea)}</span>
                    <span class="jr-idea-go"><i class="fa-solid fa-feather"></i> écrire</span>
                </button>`).join("")}
            <div class="jr-right-deco" aria-hidden="true">
                <span class="jr-deco jr-deco-1">${stickerInner(s1)}</span>
                <span class="jr-deco jr-deco-2">${stickerInner(s2)}</span>
            </div>`;
    }


    // ============================================================
    // 2b. PDF: every written day drawn on an A4 page (canvas → html2pdf/jsPDF)
    // ============================================================
    const PDF_W = 1240, PDF_H = 1754;                 // A4 at 150 dpi
    function cssVar(name, fallback) {
        const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
        return v || fallback;
    }
    function loadImg(src) {
        return new Promise(resolve => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = src;
        });
    }
    const svgCache = {};
    function svgImg(id) {
        if (!svgCache[id]) {
            let svg = LIB()[id];
            if (!svg) return Promise.resolve(null);
            svg = svg.replace("<svg ", '<svg width="300" height="300" ');
            svgCache[id] = loadImg("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg));
        }
        return svgCache[id];
    }
    // white "die-cut" border around any drawing, like the stickers on screen
    function withOutline(src, w, h, o) {
        const c = document.createElement("canvas");
        c.width = Math.ceil(w + o * 2); c.height = Math.ceil(h + o * 2);
        const x = c.getContext("2d");
        for (let a = 0; a < 16; a++) x.drawImage(src, o + Math.cos(a / 8 * Math.PI) * o, o + Math.sin(a / 8 * Math.PI) * o, w, h);
        x.globalCompositeOperation = "source-in"; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
        x.globalCompositeOperation = "source-over"; x.drawImage(src, o, o, w, h);
        return c;
    }
    function emojiCanvas(ch, size) {
        const c = document.createElement("canvas"); c.width = c.height = Math.ceil(size * 1.4);
        const x = c.getContext("2d");
        x.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
        x.textAlign = "center"; x.textBaseline = "middle";
        x.fillText(ch, c.width / 2, c.height / 2 + size * 0.05);
        return c;
    }
    const TAPES = {
        "tape-mint": "#9ad8c4", "tape-rose": "#f4b4b0", "tape-sun": "#f5d77e", "tape-sky": "#a9c8ee",
        "tape-dots": "#f6c9a8", "tape-stripes": "#d8ccf2", "tape-check": "#fdf0ef", "tape-hearts": "#a9c8ee"
    };
    function drawTape(x, v, w, h, u) {
        x.save();
        x.beginPath();
        x.moveTo(-w / 2 + w * .02, -h / 2); x.lineTo(w / 2 - w * .02, -h / 2 + h * .04); x.lineTo(w / 2, 0);
        x.lineTo(w / 2 - w * .03, h / 2); x.lineTo(-w / 2 + w * .01, h / 2 - h * .04); x.lineTo(-w / 2, 0); x.closePath();
        x.globalAlpha = 0.88; x.fillStyle = TAPES[v] || "#f5d77e"; x.fill(); x.clip();
        const step = 2.4 * u;
        if (v === "tape-dots") { x.fillStyle = "#fff"; for (let i = -w / 2; i < w / 2; i += 2.2 * u) for (let j = -h / 2; j < h / 2; j += 2.2 * u) { x.beginPath(); x.arc(i + 1.1 * u, j + 1.1 * u, 0.5 * u, 0, 7); x.fill(); } }
        if (v === "tape-stripes") { x.strokeStyle = "#b9a4e0"; x.lineWidth = 1.4 * u * 0.7; for (let i = -w; i < w; i += 2.8 * u) { x.beginPath(); x.moveTo(i, h / 2); x.lineTo(i + h, -h / 2); x.stroke(); } }
        if (v === "tape-check") { x.fillStyle = "#f4b4b0"; const k = 1.3 * u; for (let i = -w / 2, a = 0; i < w / 2; i += k, a++) for (let j = -h / 2, b = 0; j < h / 2; j += k, b++) if ((a + b) % 2 === 0) x.fillRect(i, j, k, k); }
        if (v === "tape-hearts") { x.fillStyle = "#ef4135"; for (let i = -w / 2; i < w / 2; i += 3 * u) for (let j = -h / 2; j < h / 2; j += 3 * u) { x.beginPath(); x.arc(i + 1.5 * u, j + 1.5 * u, 0.55 * u, 0, 7); x.fill(); } }
        x.restore();
        void step;
    }
    // split the text into the lines the notebook would show
    function wrapLines(x, text, maxW) {
        const out = [];
        String(text).split("\n").forEach(par => {
            if (!par) { out.push(""); return; }
            let line = "";
            par.split(/(\s+)/).forEach(word => {
                const test = line + word;
                if (x.measureText(test).width <= maxW || !line.trim()) {
                    // a single word longer than the line: cut it
                    if (x.measureText(test).width > maxW && !line.trim()) {
                        let piece = "";
                        for (const ch of test) { if (x.measureText(piece + ch).width > maxW) { out.push(piece); piece = ""; } piece += ch; }
                        line = piece;
                    } else line = test;
                } else { out.push(line.trimEnd()); line = word.trimStart(); }
            });
            out.push(line.trimEnd());
        });
        return out;
    }
    // draws one journal day; returns one or more A4 canvases (long texts continue on the next sheet)
    async function renderDayPages(date, data) {
        const hand = cssVar("--jr-hand", "'Patrick Hand', cursive");
        try { await document.fonts.load(`40px ${hand}`, "Bonjour"); } catch (e) { /* default font */ }
        const ink = cssVar("--jr-ink", "#2f2e41"), paper = cssVar("--jr-paper", "#fdf8ee"), blue = cssVar("--jr-cover", "#0055a5");
        const red = cssVar("--jr-red", "#ef4135"), lineCol = cssVar("--jr-line", "rgba(0,85,165,0.16)");
        const M = 70, W = PDF_W - M * 2, H = W * 4 / 3, top = 90;  // the notebook page keeps its 3:4 shape
        const u = W / 100;                                          // 1 "cqw"
        const lineH = 8 * u, textTop = 0.19 * H, padX = 7 * u, textW = W - padX * 2;
        const firstRows = Math.floor((H - textTop - 6 * u) / lineH);
        const nextRows = Math.floor((H - 6 * u - 4 * u) / lineH);

        const measure = document.createElement("canvas").getContext("2d");
        measure.font = `${4.6 * u}px ${hand}`;
        const lines = wrapLines(measure, data.text || "", textW);
        while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
        const chunks = [lines.slice(0, firstRows)];
        for (let i = firstRows; i < lines.length; i += nextRows) chunks.push(lines.slice(i, i + nextRows));

        const p = dateParts(date), sheets = [];
        for (let n = 0; n < chunks.length; n++) {
            const c = document.createElement("canvas"); c.width = PDF_W; c.height = PDF_H;
            const x = c.getContext("2d");
            x.fillStyle = "#ffffff"; x.fillRect(0, 0, PDF_W, PDF_H);
            // small header + footer
            x.fillStyle = blue; x.font = `34px ${hand}`; x.textBaseline = "alphabetic";
            x.fillText("Mon journal", M, 60);
            x.textAlign = "right"; x.fillStyle = "#8a7d68"; x.font = `28px ${hand}`;
            x.fillText(`${p.weekday} ${p.day} ${p.month} ${p.year}${n ? " (suite)" : ""}`, PDF_W - M, 60);
            x.textAlign = "left";
            // the paper
            x.save();
            x.translate(M, top);
            x.shadowColor = "rgba(8,44,85,0.18)"; x.shadowBlur = 24; x.shadowOffsetY = 8;
            x.fillStyle = paper; x.beginPath(); x.roundRect ? x.roundRect(0, 0, W, H, 14) : x.rect(0, 0, W, H); x.fill();
            x.shadowColor = "transparent";
            x.beginPath(); x.roundRect ? x.roundRect(0, 0, W, H, 14) : x.rect(0, 0, W, H); x.clip();
            // ruled lines + text
            const tTop = n ? 4 * u : textTop, rows = n ? nextRows : firstRows;
            x.strokeStyle = lineCol; x.lineWidth = Math.max(1, u * 0.12);
            for (let r = 1; r <= rows; r++) { const y = tTop + r * lineH + 0.2 * u - 0.5; x.beginPath(); x.moveTo(0, y); x.lineTo(W, y); x.stroke(); }
            x.fillStyle = ink; x.font = `${4.6 * u}px ${hand}`; x.textBaseline = "middle";
            chunks[n].forEach((ln, r) => x.fillText(ln, padX, tTop + r * lineH + lineH / 2));
            if (n === 0) {
                // the date, like on the page
                x.save(); x.textBaseline = "alphabetic";
                x.font = `${12 * u}px ${hand}`;
                const dayW = x.measureText(String(p.day)).width;
                x.translate(7 * u + dayW / 2, 3.5 * u + 11 * u); x.rotate(-5 * Math.PI / 180);
                x.fillStyle = red; x.textAlign = "center"; x.fillText(String(p.day), 0, 0);
                x.restore();
                const restX = 7 * u + dayW + 2.5 * u;
                x.fillStyle = ink; x.textBaseline = "alphabetic"; x.font = `${5 * u}px ${hand}`;
                x.fillText(`${p.month} ${p.year}`, restX, 3.5 * u + 6.5 * u);
                x.fillStyle = "#8a7d68"; x.font = `${3.8 * u}px ${hand}`;
                x.fillText(p.weekday, restX, 3.5 * u + 11 * u);
                // drawing
                if (data.drawing) { const img = await loadImg(data.drawing); if (img) x.drawImage(img, 0, 0, W, H); }
                // stickers, tapes and photos
                for (const st of data.stickers) {
                    const v = String(st.v);
                    x.save();
                    x.translate(st.x / 100 * W, st.y / 100 * H);
                    x.rotate((st.r || 0) * Math.PI / 180);
                    x.scale(st.s || 1, st.s || 1);
                    x.shadowColor = "rgba(60,30,20,0.3)"; x.shadowBlur = 0.8 * u; x.shadowOffsetY = 0.8 * u;
                    if (st.t === "photo") {
                        const img = await loadImg(v);
                        if (img) {
                            const iw = 30 * u, ih = Math.min(36 * u, iw * img.height / img.width), pad = 1.6 * u;
                            const fw = iw + pad * 2, fh = ih + pad + 6 * u;
                            x.shadowBlur = 1.6 * u; x.shadowColor = "rgba(0,0,0,0.25)";
                            x.fillStyle = "#fff"; x.fillRect(-fw / 2, -fh / 2, fw, fh);
                            x.shadowColor = "transparent";
                            // object-fit: cover
                            const k = Math.max(iw / img.width, ih / img.height), sw = iw / k, sh = ih / k;
                            x.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, -fw / 2 + pad, -fh / 2 + pad, iw, ih);
                        }
                    } else if (st.t === "draw") {
                        const img = await loadImg(v);
                        if (img) {
                            x.shadowColor = "transparent";
                            const w = (Number(st.w) || 30) * u, h = w * img.height / img.width;
                            x.drawImage(img, -w / 2, -h / 2, w, h);
                        }
                    } else if (v.startsWith("tape-")) {
                        x.shadowBlur = 0.4 * u; x.shadowOffsetY = 0.4 * u; x.shadowColor = "rgba(0,0,0,0.12)";
                        drawTape(x, v, 26 * u, 6.4 * u, u);
                    } else if (v.startsWith("e:")) {
                        const size = 11 * u, ec = emojiCanvas(v.slice(2), size), oc = withOutline(ec, ec.width, ec.height, 0.55 * u);
                        x.drawImage(oc, -oc.width / 2, -oc.height / 2);
                    } else {
                        const img = await svgImg(v);
                        if (img) { const sz = 19 * u, oc = withOutline(img, sz, sz, 0.55 * u); x.drawImage(oc, -oc.width / 2, -oc.height / 2); }
                    }
                    x.restore();
                }
            }
            x.restore();
            // page footer
            x.fillStyle = "#b9ad94"; x.font = `24px ${hand}`; x.textAlign = "center"; x.textBaseline = "alphabetic";
            x.fillText("OuiSpeak", PDF_W / 2, PDF_H - 40);
            sheets.push(c);
        }
        return sheets;
    }
    async function buildJournalPdf(dates, onProgress) {
        if (typeof html2pdf === "undefined") throw new Error("html2pdf missing");
        // html2pdf carries jsPDF inside it: open a blank A4, then put one picture per page
        const blank = document.createElement("div"); blank.style.cssText = "width:10px;height:10px;background:#fff";
        const pdf = await html2pdf().set({ margin: 0, html2canvas: { scale: 1, backgroundColor: "#ffffff" }, jsPDF: { unit: "mm", format: "a4", orientation: "portrait" } })
            .from(blank).toPdf().get("pdf");
        let first = true, count = 0;
        for (let i = 0; i < dates.length; i++) {
            if (onProgress) onProgress(i, dates.length);
            let data;
            try { data = await loadJournalPage(dates[i]); } catch (e) { continue; }
            if (isEmptyPage(data)) continue;
            for (const c of await renderDayPages(dates[i], data)) {
                if (!first) pdf.addPage("a4", "portrait");
                pdf.addImage(c.toDataURL("image/jpeg", 0.9), "JPEG", 0, 0, 210, 297, undefined, "FAST");
                first = false; count++;
            }
        }
        return count ? pdf : null;
    }

    // ============================================================
    // 3. THE NOTEBOOK
    // ============================================================
    function mountBook(host, { onClose } = {}) {
        host.innerHTML = `
            <div class="jr-stage">
                <div class="jr-topbar">
                    <div class="jr-brand"><span class="jr-brand-ic"><i class="fa-solid fa-book-bookmark"></i></span><span><b>Mon journal</b><small>ჩემი დღიური</small></span></div>
                    <div class="jr-nav">
                        <button type="button" class="jr-turn jr-older" aria-label="Jour précédent"><i class="fa-solid fa-chevron-left"></i></button>
                        <select class="jr-jump" aria-label="Choisir un jour"></select>
                        <button type="button" class="jr-turn jr-newer" aria-label="Jour suivant"><i class="fa-solid fa-chevron-right"></i></button>
                    </div>
                    ${onClose ? '<button type="button" class="jr-close" aria-label="Fermer"><i class="fa-solid fa-xmark"></i></button>' : '<span></span>'}
                </div>
                <div class="jr-body">
                <div class="jr-book">
                    <div class="jr-ribbon" aria-hidden="true"></div>
                    <div class="jr-spread">
                        <section class="jr-page jr-page-left"><div class="jr-sheet"><div class="jr-loading">Ouverture…</div></div></section>
                        <div class="jr-gutter" aria-hidden="true"></div>
                        <section class="jr-page jr-page-right"><div class="jr-right"></div></section>
                    </div>
                </div>
                <div class="jr-tools" hidden>
                    <div class="jr-rail">
                        <button type="button" class="jr-tb" data-mode="write" title="Écrire"><i class="fa-solid fa-pen"></i><span>Écrire</span></button>
                        <button type="button" class="jr-tb" data-mode="draw" title="Dessiner"><i class="fa-solid fa-paintbrush"></i><span>Dessiner</span></button>
                        <button type="button" class="jr-tb" data-mode="stick" title="Stickers"><i class="fa-regular fa-face-smile"></i><span>Stickers</span></button>
                        <button type="button" class="jr-tb" data-act="photo" title="Photo"><i class="fa-solid fa-camera-retro"></i><span>Photo</span></button>
                        <span class="jr-rail-sep"></span>
                        <button type="button" class="jr-tb jr-dl" data-act="pdf" title="PDF"><i class="fa-solid fa-download"></i><span>გადმოწერა</span></button>
                    </div>
                    <div class="jr-sub jr-sub-draw" hidden>
                        <div class="jr-sub-title">Dessiner</div>
                        <div class="jr-sub-row">${PEN_COLORS.map((c, i) => `<button type="button" class="jr-color${i ? "" : " jr-on"}" data-color="${c}" style="--c:${c}" aria-label="Couleur"></button>`).join("")}</div>
                        <div class="jr-sub-row">
                            <button type="button" class="jr-mini jr-on" data-tool="pen" title="Stylo"><i class="fa-solid fa-pen-nib"></i></button>
                            <button type="button" class="jr-mini" data-tool="marker" title="Surligneur"><i class="fa-solid fa-highlighter"></i></button>
                            <button type="button" class="jr-mini" data-tool="eraser" title="Gomme"><i class="fa-solid fa-eraser"></i></button>
                        </div>
                        <div class="jr-sub-row">
                            <button type="button" class="jr-mini" data-size="3" title="Fin"><span class="jr-dot" style="--d:5px"></span></button>
                            <button type="button" class="jr-mini jr-on" data-size="6" title="Moyen"><span class="jr-dot" style="--d:9px"></span></button>
                            <button type="button" class="jr-mini" data-size="11" title="Épais"><span class="jr-dot" style="--d:14px"></span></button>
                        </div>
                        <div class="jr-sub-row">
                            <button type="button" class="jr-mini" data-act="undo" title="Annuler"><i class="fa-solid fa-rotate-left"></i></button>
                            <button type="button" class="jr-mini jr-danger" data-act="clear" title="Effacer le dessin"><i class="fa-regular fa-trash-can"></i></button>
                        </div>
                    </div>
                    <div class="jr-sub jr-sub-stick" hidden>
                        <div class="jr-sub-title">Stickers</div>
                        <div class="jr-sets"></div>
                        <div class="jr-tray"></div>
                        <div class="jr-selbar" hidden>
                            <button type="button" class="jr-mini" data-act="rotl" aria-label="Tourner"><i class="fa-solid fa-rotate-left"></i></button>
                            <button type="button" class="jr-mini" data-act="rotr" aria-label="Tourner"><i class="fa-solid fa-rotate-right"></i></button>
                            <button type="button" class="jr-mini" data-act="smaller" aria-label="Plus petit"><i class="fa-solid fa-minus"></i></button>
                            <button type="button" class="jr-mini" data-act="bigger" aria-label="Plus grand"><i class="fa-solid fa-plus"></i></button>
                            <button type="button" class="jr-mini jr-danger" data-act="delete" aria-label="Supprimer"><i class="fa-regular fa-trash-can"></i></button>
                        </div>
                    </div>
                    <input type="file" accept="image/*" class="jr-file" hidden>
                </div>
                </div>
            </div>`;
        const $ = sel => host.querySelector(sel);
        const sheet = $(".jr-sheet"), right = $(".jr-right"), tools = $(".jr-tools"), spread = $(".jr-spread");
        const older = $(".jr-older"), newer = $(".jr-newer"), jump = $(".jr-jump"), file = $(".jr-file");
        if (onClose) $(".jr-close").onclick = onClose;

        let days = [], index = 0, editor = null, current = null, saveTimer = null, pending = null;

        // ---- automatic saving ----
        async function saveNow() {
            if (!pending) return;
            const { date, data } = pending; pending = null;
            if (current && current.date === date) editor.setSaveState("enregistrement…", "busy");
            try {
                if (isEmptyPage(data)) await api("/api/journal/" + date, { method: "DELETE" });
                else {
                    await api("/api/journal/" + date, { method: "PUT", body: JSON.stringify({ data: JSON.stringify(data) }) });
                    if (window.ouiTrack) ouiTrack("journal", date);
                }
                if (current && current.date === date) editor.setSaveState("enregistré ✓", "ok");
            } catch (e) {
                console.warn("Journal page not saved:", e);
                pending = pending || { date, data };
                if (current && current.date === date) editor.setSaveState("pas enregistré — nouvel essai…", "err");
                clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 5000);
            }
        }
        function changed() {
            if (!current) return;
            pending = { date: current.date, data: current.data };
            editor.setSaveState("…", "busy");
            clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 1200);
        }

        // ---- one day ----
        async function show(i, dir) {
            await saveNow();
            index = Math.max(0, Math.min(days.length - 1, i));
            const date = days[index];
            older.disabled = index >= days.length - 1;
            newer.disabled = index <= 0;
            jump.value = String(index);
            if (dir) { spread.classList.remove("jr-turn-in"); void spread.offsetWidth; spread.classList.add(dir > 0 ? "jr-turn-back" : "jr-turn-fwd"); await wait(220); }
            right.innerHTML = rightPageHtml(date);
            sheet.innerHTML = '<div class="jr-loading">Ouverture…</div>';
            if (dir) { spread.classList.remove("jr-turn-back", "jr-turn-fwd"); spread.classList.add("jr-turn-in"); }
            let data;
            try { data = await loadJournalPage(date); }
            catch (e) { sheet.innerHTML = '<div class="jr-loading">Impossible d\'ouvrir cette page. Réessaie plus tard.</div>'; tools.hidden = true; return; }
            if (days[index] !== date) return;
            current = { date, data };
            editor = createEditor(sheet, date, data, { onChange: changed });
            tools.hidden = false;
            setToolMode("write");
        }
        function setToolMode(m) {
            host.querySelectorAll(".jr-tb[data-mode]").forEach(b => b.classList.toggle("jr-on", b.dataset.mode === m));
            $(".jr-sub-draw").hidden = m !== "draw";
            $(".jr-sub-stick").hidden = m !== "stick";
            if (editor) editor.setMode(m);
        }
        function fillSets() {
            $(".jr-sets").innerHTML = SETS().map((s, i) => `<button type="button" class="jr-set${i ? "" : " jr-on"}" data-set="${s.id}" title="${esc(s.name)}"><span class="jr-set-ic">${stickerInner(s.icon)}</span><span class="jr-set-name">${esc(s.name)}</span></button>`).join("");
            fillTray(SETS()[0] && SETS()[0].id);
        }
        function fillTray(setId) {
            const set = SETS().find(s => s.id === setId) || SETS()[0];
            if (!set) return;
            host.querySelectorAll(".jr-set").forEach(b => b.classList.toggle("jr-on", b.dataset.set === set.id));
            $(".jr-tray").innerHTML = set.items.map(v => `<button type="button" class="jr-pick" data-v="${esc(v)}" aria-label="Sticker">${stickerInner(v)}</button>`).join("");
        }

        // ---- toolbar ----
        tools.addEventListener("click", e => {
            const b = e.target.closest("button");
            if (!b || !editor) return;
            if (b.dataset.mode) {
                // clicking the tool that is already chosen: hide / show its options panel (the tool stays chosen)
                const panel = b.dataset.mode === "draw" ? $(".jr-sub-draw") : b.dataset.mode === "stick" ? $(".jr-sub-stick") : null;
                if (panel && b.classList.contains("jr-on")) { panel.hidden = !panel.hidden; return; }
                return setToolMode(b.dataset.mode);
            }
            if (b.dataset.color) {
                host.querySelectorAll(".jr-color").forEach(x => x.classList.toggle("jr-on", x === b));
                host.querySelectorAll("[data-tool]").forEach(x => x.classList.toggle("jr-on", x.dataset.tool === "pen"));
                return editor.setPen({ color: b.dataset.color, tool: "pen" });
            }
            if (b.dataset.tool) { host.querySelectorAll("[data-tool]").forEach(x => x.classList.toggle("jr-on", x === b)); return editor.setPen({ tool: b.dataset.tool }); }
            if (b.dataset.size) { host.querySelectorAll("[data-size]").forEach(x => x.classList.toggle("jr-on", x === b)); return editor.setPen({ size: Number(b.dataset.size) }); }
            if (b.dataset.set) return fillTray(b.dataset.set);
            if (b.dataset.v) return editor.addSticker("sticker", b.dataset.v);
            switch (b.dataset.act) {
                case "undo": return editor.undo();
                case "clear": if (confirm("Effacer le dessin de cette page ?")) editor.clearDrawing(); return;
                case "rotl": return editor.rotate(-15);
                case "rotr": return editor.rotate(15);
                case "smaller": return editor.scale(0.85);
                case "bigger": return editor.scale(1.18);
                case "delete": return editor.removeSelected();
                case "pdf": return downloadPdf(b);
                case "photo":
                    if (editor.photoCount() >= MAX_PHOTOS) { alert(`${MAX_PHOTOS} photos maximum par page.`); return; }
                    file.value = ""; file.click(); return;
            }
        });
        file.addEventListener("change", async () => {
            const f = file.files && file.files[0];
            if (!f || !editor) return;
            try {
                const url = await photoToDataUrl(f);
                setToolMode("stick");
                editor.addSticker("photo", url);
            } catch (e) { alert("Impossible d'ajouter cette photo."); }
        });
        right.addEventListener("click", e => {
            const b = e.target.closest(".jr-idea");
            if (b && editor) { setToolMode("write"); editor.insertText(b.dataset.prompt); }
        });
        sheet.addEventListener("jr-select", e => { $(".jr-selbar").hidden = !e.detail; });


        // ---- download the whole journal as a PDF ----
        let pdfBusy = false;
        async function downloadPdf(btn) {
            if (pdfBusy) return;
            pdfBusy = true;
            const label = btn.querySelector("span"), old = label.textContent, icon = btn.querySelector("i"), oldIc = icon.className;
            btn.disabled = true; icon.className = "fa-solid fa-spinner fa-spin"; label.textContent = "მზადდება…";
            try {
                clearTimeout(saveTimer); await saveNow();
                const dates = (await loadJournalIndex()).sort();            // oldest day first
                const pdf = dates.length ? await buildJournalPdf(dates, (i, n) => { label.textContent = `მზადდება… ${i + 1}/${n}`; }) : null;
                if (!pdf) { alert("შენი დღიური ჯერ ცარიელია — დაწერე რამე და მერე გადმოწერე."); return; }
                pdf.save(`mon-journal-${localDate()}.pdf`);
            } catch (e) {
                console.warn("Journal PDF failed:", e);
                alert("PDF-ის შექმნა ვერ მოხერხდა. სცადე თავიდან.");
            } finally {
                pdfBusy = false; btn.disabled = false; icon.className = oldIc; label.textContent = old;
            }
        }

        // ---- days ----
        older.onclick = () => show(index + 1, 1);
        newer.onclick = () => show(index - 1, -1);
        jump.onchange = () => { const i = Number(jump.value); show(i, i > index ? 1 : -1); };
        host.addEventListener("keydown", e => {
            if (/^(TEXTAREA|INPUT|SELECT)$/.test(e.target.tagName)) return;
            if (e.key === "ArrowLeft" && !older.disabled) older.click();
            if (e.key === "ArrowRight" && !newer.disabled) newer.click();
        });
        window.addEventListener("beforeunload", () => { if (pending) saveNow(); });

        fillSets();

        return {
            async load() {
                const pages = await loadJournalIndex();
                const today = localDate();
                days = [...new Set([today, ...pages])].sort().reverse();
                jump.innerHTML = days.map((d, i) => { const q = dateParts(d); return `<option value="${i}">${d === today ? "Aujourd'hui · " : ""}${q.weekday} ${q.day} ${q.month} ${q.year}</option>`; }).join("");
                jump.hidden = days.length < 2;
                await show(0);
            },
            flush: saveNow,
            error() { sheet.innerHTML = '<div class="jr-loading">Impossible d\'ouvrir le journal. Réessaie dans un moment.</div>'; }
        };
    }

    // ---------- the window ----------
    let overlay = null, overlayBook = null;
    async function open() {
        if (overlay) return;
        overlay = document.createElement("div");
        overlay.className = "jr-overlay";
        overlay.setAttribute("role", "dialog");
        overlay.setAttribute("aria-modal", "true");
        overlay.setAttribute("aria-label", "Mon journal");
        document.body.appendChild(overlay);
        document.body.classList.add("jr-lock");
        overlayBook = mountBook(overlay, { onClose: close });
        overlay.addEventListener("pointerdown", e => { if (e.target === overlay || e.target.classList.contains("jr-stage")) close(); });
        requestAnimationFrame(() => overlay.classList.add("jr-open"));
        try { await overlayBook.load(); }
        catch (e) { console.warn("Journal not loaded:", e); overlayBook.error(); }
    }
    async function close() {
        if (!overlay) return;
        const o = overlay, b = overlayBook; overlay = null; overlayBook = null;
        try { await b.flush(); } catch (e) {}
        o.classList.remove("jr-open");
        document.body.classList.remove("jr-lock");
        setTimeout(() => o.remove(), 350);
    }
    document.addEventListener("keydown", e => {
        if (e.key === "Escape" && overlay && !/^(TEXTAREA|INPUT)$/.test(e.target.tagName)) close();
    });

    // the button above the robot button (homepage)
    let fab = null;
    function mountFab() {
        if (fab || !document.getElementById("obLauncher")) return;
        fab = document.createElement("button");
        fab.type = "button";
        fab.className = "jr-fab";
        fab.setAttribute("aria-label", "Mon journal");
        fab.innerHTML = '<span class="jr-fab-ic"><i class="fa-solid fa-book-bookmark"></i></span><span class="jr-fab-text"><span class="jr-fab-name">Mon journal</span><span class="jr-fab-sub">ჩემი დღიური</span></span>';
        fab.onclick = open;
        document.body.appendChild(fab);   // after #obLauncher → CSS places it right above the robot button
        // same width as the robot button (its width depends on the robot's name)
        const launcher = document.getElementById("obLauncher");
        const syncWidth = () => {
            if (window.innerWidth <= 760 || launcher.hidden) { fab.style.width = ""; return; }
            fab.style.width = Math.max(launcher.offsetWidth, 0) ? launcher.offsetWidth + "px" : "";
        };
        if (window.ResizeObserver) new ResizeObserver(syncWidth).observe(launcher);
        new MutationObserver(syncWidth).observe(launcher, { attributes: true, attributeFilter: ["hidden"] });
        window.addEventListener("resize", syncWidth);
        syncWidth();
    }

    // ---------- first visit: introduction (in Georgian, so everyone understands) ----------
    function robotBusy() {
        const ov = document.getElementById("obOverlay"), hero = document.getElementById("obHero");
        return (ov && !ov.hidden) || (hero && !hero.hidden);
    }
    async function maybeIntro(user) {
        if (store(INTRO_KEY) || (user && user.user_metadata && user.user_metadata.journal_intro_seen)) return;
        await wait(2500);
        for (let i = 0; i < 900; i++) {   // wait until the robot window has been closed for 2 seconds
            if (!robotBusy()) { await wait(2000); if (!robotBusy()) break; }
            else await wait(1000);
        }
        if (robotBusy() || overlay || store(INTRO_KEY)) return;
        showIntro();
    }
    function showIntro() {
        const lib = LIB();
        const o = document.createElement("div");
        o.className = "jr-overlay";
        o.setAttribute("role", "dialog");
        o.setAttribute("aria-modal", "true");
        o.innerHTML = `
            <div class="jr-stage">
                <div class="jr-intro">
                    <div class="jr-intro-cover">
                        <span class="jr-intro-label">Mon journal</span>
                        <span class="jr-intro-st jr-intro-st1">${lib.croissant || ""}</span>
                        <span class="jr-intro-st jr-intro-st2">${lib.flagheart || ""}</span>
                        <span class="jr-intro-st jr-intro-st3">${lib.bonjour || ""}</span>
                    </div>
                    <div class="jr-intro-text">
                        <h2>გაიცანი შენი პირადი დღიური — Mon journal!</h2>
                        <p>აქ შეგიძლია ყოველდღე ფრანგულად ჩაწერო, რა მოხდა, რას ფიქრობ ან რა ისწავლე. ფრანგულად წერა საუკეთესო ვარჯიშია!</p>
                        <ul>
                            <li>✍️ <b>Écrire</b> — წერა. თარიღი თავისით ემატება, ყოველ დღეს თავისი გვერდი აქვს.</li>
                            <li>🎨 <b>Dessiner</b> — ხატვა, ✨ <b>Stickers</b> — სტიკერები, 📷 <b>Photo</b> — ფოტოები.</li>
                            <li>💡 მარჯვენა გვერდზე ყოველდღე ახალი იდეებია, რაზე დაწერო.</li>
                            <li>🔒 შენი დღიური პირადია — საიტზე მას მხოლოდ შენ ხედავ.</li>
                        </ul>
                        <p class="jr-intro-where">დღიური იხსნება ღილაკით <b>„Mon journal“</b> — რობოტის ღილაკის ზემოთ.</p>
                        <div class="jr-intro-btns">
                            <button type="button" class="jr-btn" data-act="open"><i class="fa-solid fa-book-open"></i> გავხსნათ დღიური</button>
                            <button type="button" class="jr-btn jr-btn-light" data-act="later">მოგვიანებით</button>
                        </div>
                    </div>
                </div>
            </div>`;
        document.body.appendChild(o);
        document.body.classList.add("jr-lock");
        requestAnimationFrame(() => o.classList.add("jr-open"));
        const done = (andOpen) => {
            store(INTRO_KEY, true);
            try { _supabase.auth.updateUser({ data: { journal_intro_seen: true } }); } catch (e) {}
            o.classList.remove("jr-open");
            document.body.classList.remove("jr-lock");
            setTimeout(() => { o.remove(); if (andOpen) open(); }, 350);
        };
        o.querySelector('[data-act="open"]').onclick = () => done(true);
        o.querySelector('[data-act="later"]').onclick = () => done(false);
    }

    // ---------- start ----------
    function start() {
        if (typeof _supabase === "undefined" || !document.getElementById("obLauncher")) return;
        let ready = false;
        const onSession = async (session) => {
            if (!session) { if (fab) fab.hidden = true; return; }
            if (ready) return;
            ready = true;
            try {
                await loadJournalIndex();   // also checks that this account is a student
                mountFab();
                fab.hidden = false;
                maybeIntro(session.user);
            } catch (e) { ready = false; }
        };
        _supabase.auth.getSession().then(({ data }) => onSession(data && data.session)).catch(() => {});
        _supabase.auth.onAuthStateChange((evt, session) => {
            if (evt === "SIGNED_IN" || evt === "SIGNED_OUT") onSession(session);
        });
    }

    window.Journal = { open, mountBook, showIntro };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
})();
