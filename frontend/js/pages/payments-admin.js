// ============================================================
// payments-admin.html — admin only
// • monthly price of each course
// • who paid which month (online card payments + payments you mark by hand)
// Needs: config.js, api.js. Log in on admin.html first (same account).
// ============================================================
const _supabase = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = (id) => document.getElementById(id);
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const pa = { month: null, rows: [], prices: [] };

function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function money(n) { return n == null ? "—" : (Math.round(Number(n) * 100) / 100).toLocaleString("en-US") + " €"; }
function monthLabel(key) { const [y, m] = key.split("-").map(Number); return `${MONTHS[m - 1]} ${y}`; }
function shortDate(iso) { return iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : ""; }
function toast(message, isError = false) {
    const t = $("toast");
    t.textContent = message;
    t.className = "toast show" + (isError ? " error" : "");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => (t.className = "toast" + (isError ? " error" : "")), 3500);
}
function showMsg(html) { const m = $("paMsg"); m.innerHTML = html; m.hidden = false; }

// this month in Georgia (UTC+4)
function georgiaMonth() {
    const d = new Date(Date.now() + 4 * 3600 * 1000);
    return d.toISOString().slice(0, 7);
}

async function start() {
    const { data } = await _supabase.auth.getSession();
    if (!data.session) {
        showMsg('<i class="fa-solid fa-lock"></i> Please <a href="admin.html">sign in on the admin page</a> first, then come back here.');
        return;
    }
    // 2-step verification (js/admin-2fa.js)
    if (window.Admin2FA && !(await Admin2FA.ensure().catch(() => false))) {
        await _supabase.auth.signOut();
        showMsg('<i class="fa-solid fa-shield-halved"></i> 2-step verification is required. <a href="admin.html">Sign in again</a>.');
        return;
    }
    pa.month = new URLSearchParams(location.search).get("month") || georgiaMonth();
    $("paMonth").value = pa.month;
    try {
        await Promise.all([loadPrices(), loadMonth()]);
        $("paPricesCard").hidden = false;
        $("paListCard").hidden = false;
    } catch (e) {
        console.error(e);
        showMsg(/403|forbidden/i.test(e.message)
            ? '<i class="fa-solid fa-ban"></i> This account is not an admin.'
            : '<i class="fa-solid fa-triangle-exclamation"></i> Could not load payments. Did you run <b>sql/14_payments.sql</b> in Supabase and deploy the API?');
    }
}

// ---------- prices ----------
async function loadPrices() {
    const res = await api("/api/admin/payments/prices");
    pa.prices = res.courses || [];
    const bank = $("paBank");
    bank.hidden = false;
    bank.className = "pa-bank " + (res.configured ? "is-on" : "is-off");
    bank.innerHTML = !res.configured
        ? '<i class="fa-solid fa-plug-circle-xmark"></i> Online payment is <b>OFF</b> — add <code>Stripe__SecretKey</code> and <code>Stripe__WebhookSecret</code> in Render → Environment. Until then students see “ონლაინ გადახდა მალე ჩაირთვება”.'
        : res.provider === "stripe"
            ? (res.stripeTestMode
                ? '<i class="fa-solid fa-flask"></i> Stripe is connected in <b>TEST mode</b>: no real money. Pay with the test card 4242 4242 4242 4242 (any future date, any CVC). Put the <code>sk_live_</code> key in Render when you are ready for real payments.'
                : '<i class="fa-solid fa-circle-check"></i> Stripe is connected (<b>real payments</b>): money goes to your Crédit Agricole account.')
              + (res.stripeWebhook ? '' : ' <b>Missing:</b> <code>Stripe__WebhookSecret</code> — add the webhook so payments are saved even if a student closes the page.')
            : '<i class="fa-solid fa-circle-check"></i> Bank of Georgia is connected: students can pay online.';
    renderPrices();
}

function renderPrices() {
    $("paPrices").innerHTML = `
        <thead><tr><th>Course</th><th>Active students</th><th>Price / month</th><th></th></tr></thead>
        <tbody>${pa.prices.map((c, i) => `
            <tr>
                <td><b>${esc(c.course)}</b></td>
                <td>${c.students}</td>
                <td><div class="pa-price-input"><input type="number" min="0" step="0.5" inputmode="decimal" data-i="${i}" value="${c.price ?? ""}" placeholder="—"><span>€</span></div></td>
                <td><button class="btn btn-outline pa-save" data-i="${i}"><i class="fa-solid fa-floppy-disk"></i> Save</button></td>
            </tr>`).join("")}</tbody>`;
    $("paPrices").querySelectorAll(".pa-save").forEach(b => b.onclick = () => savePrice(+b.dataset.i));
    $("paPrices").querySelectorAll("input").forEach(inp => inp.onkeydown = e => { if (e.key === "Enter") savePrice(+inp.dataset.i); });
}

async function savePrice(i) {
    const c = pa.prices[i];
    const raw = $("paPrices").querySelector(`input[data-i="${i}"]`).value.trim().replace(",", ".");
    const price = raw === "" ? null : Number(raw);
    if (price != null && (!isFinite(price) || price < 0)) return toast("Write a number, e.g. 150", true);
    try {
        await api("/api/admin/payments/prices", { method: "PUT", body: JSON.stringify({ course: c.course, price: price || null }) });
        c.price = price || null;
        toast(price ? `Saved: ${c.course} = ${price} € / month` : `Price removed for ${c.course}`);
        await loadMonth();
    } catch (e) { toast(e.message, true); }
}

// ---------- who paid ----------
async function loadMonth() {
    const res = await api("/api/admin/payments?month=" + encodeURIComponent(pa.month));
    pa.rows = res.rows || [];
    renderList();
}

function renderList() {
    $("paListTitle").textContent = "Who paid — " + monthLabel(pa.month);
    const q = $("paSearch").value.trim().toLowerCase();
    const showInactive = $("paShowInactive").checked;
    const rows = pa.rows.filter(r => (showInactive || r.active) && (!q || (r.name + " " + r.course + " " + r.studentId).toLowerCase().includes(q)));

    const isFree = r => r.personalPrice != null && Number(r.personalPrice) === 0;
    const active = pa.rows.filter(r => r.active);
    const paid = active.filter(r => r.paymentId);
    const due = active.filter(r => !r.paymentId && !isFree(r));
    const total = pa.rows.filter(r => r.paymentId).reduce((s, r) => s + Number(r.paidAmount || 0), 0);
    $("paStats").innerHTML = `
        <div><b>${paid.length}</b><span>paid</span></div>
        <div class="is-due"><b>${due.length}</b><span>not paid yet</span></div>
        <div><b>${money(total)}</b><span>received this month</span></div>`;

    $("paList").innerHTML = `
        <thead><tr><th>Student</th><th>Course</th><th>Price</th><th>Status</th><th></th></tr></thead>
        <tbody>${rows.map(r => {
            const i = pa.rows.indexOf(r);
            const status = r.paymentId
                ? `<span class="pill pa-paid"><i class="fa-solid fa-check"></i> ${money(r.paidAmount)} · ${shortDate(r.paidAt)} · ${r.method === "manual" ? "by hand" : "card"}</span>
                   ${r.paidCount > 1 ? `<span class="pill pa-twice" title="Paid more than once: refund the extra payment in Business Internet Bank">paid ${r.paidCount}×</span>` : ""}
                   ${r.note ? `<small class="pa-note">${esc(r.note)}</small>` : ""}`
                : isFree(r) ? `<span class="pill pa-free"><i class="fa-solid fa-gift"></i> free</span>`
                : `<span class="pill pa-due">not paid</span>`;
            const action = (isFree(r) && !r.paymentId) ? "" : r.paymentId
                ? `<button class="btn btn-ghost danger pa-unpaid" data-i="${i}" title="Mark this month as NOT paid"><i class="fa-solid fa-rotate-left"></i> Mark unpaid</button>`
                : `<button class="btn btn-ghost pa-mark" data-i="${i}"><i class="fa-solid fa-hand-holding-dollar"></i> Mark paid</button>`;
            return `<tr class="${r.active ? "" : "pa-inactive"}">
                <td><b>${esc(r.name || "—")}</b><small class="pa-id">ID ${esc(r.studentId)}${r.active ? "" : " · inactive"}</small>
                    <button class="pa-histbtn" data-i="${i}" title="All payments of this student"><i class="fa-solid fa-clock-rotate-left"></i> History</button></td>
                <td>${esc(r.course || "—")}</td>
                <td class="pa-price-cell">
                    ${isFree(r)
                        ? `<b>0 €</b> <span class="pill pa-free">free</span>${r.priceNote ? `<small class="pa-old">${esc(r.priceNote)}</small>` : ""}`
                        : r.personalPrice != null
                        ? `<b>${money(r.personalPrice)}</b> <span class="pill pa-personal" title="Personal price (discount)${r.priceNote ? ": " + esc(r.priceNote) : ""}">personal</span>
                           ${r.coursePrice != null ? `<small class="pa-old"><s>${money(r.coursePrice)}</s>${r.priceNote ? " · " + esc(r.priceNote) : ""}</small>` : (r.priceNote ? `<small class="pa-old">${esc(r.priceNote)}</small>` : "")}`
                        : money(r.price)}
                    <button class="icon-btn pa-setprice" data-i="${i}" title="Personal price (discount) for this student"><i class="fa-solid fa-pen"></i></button>
                </td>
                <td>${status}</td>
                <td class="pa-actions">${action}</td>
            </tr>`;
        }).join("") || `<tr><td colspan="5" class="muted">No students.</td></tr>`}</tbody>`;
    $("paList").querySelectorAll(".pa-mark").forEach(b => b.onclick = () => markPaid(pa.rows[+b.dataset.i]));
    $("paList").querySelectorAll(".pa-unpaid").forEach(b => b.onclick = () => markUnpaid(pa.rows[+b.dataset.i]));
    $("paList").querySelectorAll(".pa-setprice").forEach(b => b.onclick = () => setStudentPrice(pa.rows[+b.dataset.i]));
    $("paList").querySelectorAll(".pa-histbtn").forEach(b => b.onclick = () => openHistory(pa.rows[+b.dataset.i]));
}

// ---------- payment history of one student ----------
async function openHistory(r) {
    const dlg = $("paHistory");
    $("paHistTitle").textContent = r.name || "Student";
    $("paHistSub").textContent = `${r.course || "—"} · ID ${r.studentId}`;
    $("paHistBody").innerHTML = '<p class="muted">Loading…</p>';
    dlg.showModal();
    try {
        const res = await api("/api/admin/payments/student/" + encodeURIComponent(r.studentId));
        const rows = res.rows || [];
        const paid = rows.filter(h => h.status === "paid");
        const total = paid.reduce((s, h) => s + Number(h.amount || 0), 0);
        $("paHistBody").innerHTML = rows.length ? `
            <div class="pa-hist-sum"><b>${paid.length}</b> month${paid.length === 1 ? "" : "s"} paid · <b>${money(total)}</b> in total</div>
            <table class="pa-table pa-hist-table">
                <thead><tr><th>Month</th><th>Amount</th><th>How</th><th>Date</th><th>Status</th></tr></thead>
                <tbody>${rows.map(h => {
                    const unpaid = h.status !== "paid" && h.status !== "refunded";
                    const status = h.status === "paid" ? `<span class="pill pa-paid"><i class="fa-solid fa-check"></i> paid</span>`
                        : h.status === "refunded" ? `<span class="pill pa-due">refunded</span>`
                        : `<span class="pill pa-due">marked unpaid</span>`;
                    const note = (h.note || "").replace(/^marked unpaid by admin \d{4}-\d{2}-\d{2}( · )?/, "");
                    return `<tr class="${unpaid ? "pa-hist-off" : ""}">
                        <td><b>${monthLabel(h.month)}</b>${h.course && h.course !== r.course ? `<small class="pa-id">${esc(h.course)}</small>` : ""}</td>
                        <td>${money(h.amount)}</td>
                        <td>${h.method === "manual" ? "by hand" : "card"}${note ? `<small class="pa-note">${esc(note)}</small>` : ""}</td>
                        <td>${shortDate(h.paidAt || h.createdAt)} ${new Date(h.paidAt || h.createdAt).getFullYear()}</td>
                        <td>${status}</td>
                    </tr>`;
                }).join("")}</tbody>
            </table>` : '<p class="muted">No payments yet.</p>';
    } catch (e) {
        $("paHistBody").innerHTML = `<p class="muted">Could not load: ${esc(e.message)}</p>`;
    }
}

// Personal monthly price for one student (discount). Empty = normal course price.
async function setStudentPrice(r) {
    const normal = r.coursePrice != null ? `Normal price of ${r.course}: ${money(r.coursePrice)}.\n` : "";
    const raw = prompt(`${r.name}\n${normal}Personal price per month (€) — 0 = FREE, leave EMPTY to use the normal price:`, r.personalPrice ?? "");
    if (raw == null) return;
    const txt = String(raw).trim().replace(",", ".");
    const price = txt === "" ? null : Number(txt);
    if (price != null && (!isFinite(price) || price < 0)) return toast("Write a number, e.g. 90 — 0 = free (or leave empty)", true);
    let note = "";
    if (price != null) {
        note = prompt("Reason (optional, only you see it) — e.g. sisters, scholarship:", r.priceNote || "");
        if (note === null) return;
    }
    try {
        await api("/api/admin/payments/student-price", { method: "PUT", body: JSON.stringify({ studentId: r.studentId, price, note }) });
        toast(price == null ? `${r.name}: back to the normal price` : price === 0 ? `${r.name}: free` : `${r.name}: ${money(price)} / month`);
        await loadMonth();
    } catch (e) { toast(e.message, true); }
}

// The student paid you another way (cash, bank transfer…)
async function markPaid(r) {
    const amountRaw = prompt(`${r.name} — ${monthLabel(pa.month)}\nAmount received (€):`, r.price ?? "");
    if (amountRaw == null) return;
    const amount = Number(String(amountRaw).replace(",", "."));
    if (!isFinite(amount) || amount < 0) return toast("Write a number, e.g. 150", true);
    const note = prompt("Note (optional) — e.g. cash, bank transfer:", "bank transfer");
    if (note === null) return;
    try {
        await api("/api/admin/payments/manual", { method: "POST", body: JSON.stringify({ studentId: r.studentId, month: pa.month, amount, note }) });
        toast(`${r.name}: marked as paid`);
        await loadMonth();
    } catch (e) { toast(e.message, true); }
}

// Mark a paid month as NOT paid — asks you first (twice for a card payment)
async function markUnpaid(r) {
    const month = monthLabel(pa.month);
    const card = r.method !== "manual";
    if (!confirm(`Are you sure?\n\n${r.name} — ${month}\nPaid: ${money(r.paidAmount)} ${card ? "(card)" : "(by hand)"}\n\nThis month will be marked as NOT PAID.`)) return;
    if (card && !confirm(`${r.name} paid ${money(r.paidAmount)} by CARD.\n\nMarking it unpaid does NOT send the money back.\nIf you want to refund it, do it in Stripe (Payments → this payment → Refund).\n\nMark ${month} as NOT PAID anyway?`)) return;
    try {
        await api("/api/admin/payments/unpaid", { method: "POST", body: JSON.stringify({ studentId: r.studentId, month: pa.month }) });
        toast(`${r.name}: ${month} marked as not paid`);
        await loadMonth();
    } catch (e) { toast(e.message, true); }
}

async function undoManual(r) {
    if (!confirm(`Remove the payment of ${r.name} for ${monthLabel(pa.month)}?`)) return;
    try {
        await api("/api/admin/payments/" + r.paymentId, { method: "DELETE" });
        toast("Removed");
        await loadMonth();
    } catch (e) { toast(e.message, true); }
}

$("paMonth").addEventListener("change", async e => {
    if (!/^\d{4}-\d{2}$/.test(e.target.value)) return;
    pa.month = e.target.value;
    history.replaceState(null, "", "?month=" + pa.month);
    try { await loadMonth(); } catch (err) { toast(err.message, true); }
});
$("paSearch").addEventListener("input", renderList);
$("paShowInactive").addEventListener("change", renderList);

start();
