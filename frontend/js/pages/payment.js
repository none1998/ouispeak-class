// ============================================================
// payment.html — monthly course fee with Bank of Georgia
// 1. shows the course, the monthly price and which months are paid
// 2. "გადახდა" → the API creates the payment at the bank → the student goes to the bank's secure page
// 3. the bank sends the student back here (?paid=… or ?failed=…) → we check the real result with the API
// Needs: config.js, common.js, api.js
// ============================================================
const _supabase = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const MONTHS_KA = ["იანვარი", "თებერვალი", "მარტი", "აპრილი", "მაისი", "ივნისი",
    "ივლისი", "აგვისტო", "სექტემბერი", "ოქტომბერი", "ნოემბერი", "დეკემბერი"];
let payState = null;
let payMonth = null;
let loadedFor = null;

async function handleLogout() {
    await _supabase.auth.signOut();
    window.location.href = "index.html";
}

function monthName(key) {                       // "2026-12" → "დეკემბერი 2026"
    const [y, m] = String(key).split("-").map(Number);
    return `${MONTHS_KA[m - 1] || key} ${y}`;
}
function money(n) {
    const v = Number(n) || 0;
    return (Math.round(v * 100) / 100).toString().replace(".", ",");
}
function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function dateKa(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    return `${d.getDate()} ${MONTHS_KA[d.getMonth()]} ${d.getFullYear()}`;
}

// ---------- login ----------
_supabase.auth.onAuthStateChange((event, session) => {
    const ok = !!(session && session.user);
    document.getElementById("authRequiredMessage").style.display = ok ? "none" : "block";
    document.getElementById("protectedContent").style.display = ok ? "block" : "none";
    document.getElementById("logoutBtn").style.display = ok ? "block" : "none";
    if (ok && loadedFor !== session.user.id) {
        loadedFor = session.user.id;
        if (typeof loadHeaderScore === "function") loadHeaderScore(session.user.email);
        handleReturnFromBank();
        loadStatus();
    }
    if (!ok) loadedFor = null;
});

// ---------- the page ----------
async function loadStatus() {
    try {
        payState = await api("/api/payments/status");
        render();
    } catch (e) {
        console.error(e);
        document.getElementById("payLoading").innerHTML =
            '<i class="fa-solid fa-triangle-exclamation"></i> ინფორმაცია ვერ ჩაიტვირთა. განაახლე გვერდი.';
    }
}

function render() {
    const s = payState;
    document.getElementById("payLoading").hidden = true;
    document.getElementById("payContent").hidden = false;
    document.getElementById("payCourse").textContent = s.course || "—";
    const priceBox = document.getElementById("payPriceBox");
    priceBox.innerHTML = '<strong id="payPrice"></strong><span>€ / თვე</span>';
    priceBox.classList.remove("is-free");
    document.getElementById("payPrice").textContent = s.price != null ? money(s.price) : "—";
    priceBox.classList.toggle("is-empty", s.price == null);
    // personal price lower than the course price → show the discount
    document.getElementById("payDiscount").hidden = !s.discount || s.free;
    if (s.free) {                                   // you set this student's price to 0
        document.getElementById("payPriceBox").innerHTML = '<strong class="pay-free-word">უფასო</strong>';
        document.getElementById("payPriceBox").classList.add("is-free");
    }
    if (s.discount) document.getElementById("payOldPrice").textContent = money(s.coursePrice) + " €";

    // this month + next month
    const months = [
        { key: s.currentMonth, paid: s.currentPaid || s.free, label: "მიმდინარე თვე" },
        { key: s.nextMonth, paid: s.nextPaid || s.free, label: "შემდეგი თვე" }
    ];
    document.getElementById("payMonths").innerHTML = months.map(m => `
        <div class="pay-month ${m.paid ? "is-paid" : ""}">
            <span class="pay-month-icon"><i class="fa-solid ${m.paid ? "fa-check" : "fa-calendar"}"></i></span>
            <div>
                <small>${m.label}</small>
                <b>${monthName(m.key)}</b>
            </div>
            <span class="pay-chip">${s.free ? "უფასო" : m.paid ? "გადახდილია" : "გადასახდელია"}</span>
        </div>`).join("");

    // which month the button pays
    payMonth = !s.currentPaid ? s.currentMonth : (!s.nextPaid ? s.nextMonth : null);

    const off = document.getElementById("payOff");
    const action = document.getElementById("payAction");
    const freeBox = document.getElementById("payFree");
    freeBox.hidden = !s.free;
    document.querySelector(".pay-secure").hidden = !!s.free;
    document.querySelector(".pay-methods").hidden = !!s.free;
    if (s.free) {
        off.hidden = true; action.hidden = true; payMonth = null;
    } else if (!s.enabled) {
        off.hidden = false; action.hidden = true;
        document.getElementById("payOffText").textContent = s.price == null && s.configured
            ? "შენი კურსის ფასი ჯერ არ არის მითითებული. გადახდის შესახებ დაგვიკავშირდით."
            : "ამ დროისთვის გადახდის შესახებ დაგვიკავშირდით.";
    } else if (!payMonth) {
        off.hidden = true; action.hidden = false;
        action.querySelector(".pay-agree").hidden = true;
        const btn = document.getElementById("payBtn");
        btn.disabled = true; btn.classList.add("is-done");
        btn.innerHTML = '<i class="fa-solid fa-circle-check"></i> ორივე თვე გადახდილია';
    } else {
        off.hidden = true; action.hidden = false;
        action.querySelector(".pay-agree").hidden = false;
        const btn = document.getElementById("payBtn");
        btn.classList.remove("is-done");
        btn.innerHTML = `<i class="fa-solid fa-lock"></i> <span>${s.currentPaid ? "წინასწარ გადახდა" : "გადახდა"} — ${monthName(payMonth)} · ${money(s.price)} €</span>`;
        btn.disabled = !document.getElementById("payAgree").checked;
    }

    // history
    const hist = (s.history || []);
    if (!document.getElementById("payHistory")) return;      // the history has its own page now (payment-history.html)
    document.getElementById("payHistory").hidden = hist.length === 0;
    document.getElementById("payHistoryList").innerHTML = hist.map(h => `
        <div class="pay-row ${h.status === "refunded" ? "is-refunded" : ""}">
            <div><b>${monthName(h.month)}</b><small>${dateKa(h.paidAt)}${h.method === "manual" ? " · სხვა გზით" : " · ბარათით"}</small></div>
            <div class="pay-row-amount">${money(h.amount)} €<span>${h.status === "refunded" ? "დაბრუნებულია" : "გადახდილია"}</span></div>
        </div>`).join("");
}

document.getElementById("payAgree").addEventListener("change", e => {
    if (payMonth) document.getElementById("payBtn").disabled = !e.target.checked;
});

document.getElementById("payBtn").addEventListener("click", async () => {
    if (!payMonth || !document.getElementById("payAgree").checked) return;
    const btn = document.getElementById("payBtn");
    const err = document.getElementById("payError");
    err.hidden = true;
    btn.disabled = true;
    btn.innerHTML = '<span class="pay-spinner light"></span> ბანკის გვერდზე გადასვლა…';
    try {
        const res = await api("/api/payments/checkout", { method: "POST", body: JSON.stringify({ month: payMonth }) });
        window.location.href = res.url;                 // the bank's secure page
    } catch (e) {
        console.error(e);
        const msg = String(e.message || "");
        err.textContent = /already paid/i.test(msg) ? "ეს თვე უკვე გადახდილია."
            : /not switched on|No price/i.test(msg) ? "ონლაინ გადახდა ჯერ არ არის ჩართული."
            : "გადახდის დაწყება ვერ მოხერხდა. სცადე ცოტა ხანში თავიდან.";
        err.hidden = false;
        render();
    }
});

// ---------- back from the bank ----------
async function handleReturnFromBank() {
    const q = new URLSearchParams(location.search);
    const paidId = q.get("paid"), failedId = q.get("failed");
    const id = paidId || failedId;
    if (!id) return;
    history.replaceState(null, "", "payment.html");     // a refresh won't show the message again
    const box = document.getElementById("payResult");
    box.hidden = false;
    box.className = "pay-result is-wait";
    box.innerHTML = '<span class="pay-spinner"></span><div><b>გადახდის შემოწმება…</b><p>რამდენიმე წამი, ვამოწმებთ ბანკთან.</p></div>';

    // the bank's confirmation can take a few seconds: ask up to ~30 s
    let result = null;
    for (let i = 0; i < 10; i++) {
        try {
            result = await api(`/api/payments/${encodeURIComponent(id)}/check`);
            if (result.status !== "created") break;
        } catch (e) { console.warn(e); }
        await new Promise(r => setTimeout(r, 3000));
    }

    if (result && result.status === "paid") {
        box.className = "pay-result is-ok";
        box.innerHTML = `<span class="pay-result-icon"><i class="fa-solid fa-check"></i></span><div><b>გადახდა წარმატებით დასრულდა!</b><p>${monthName(result.month)} · ${money(result.amount)} €. მადლობა 💙</p></div>`;
    } else if (result && result.status === "created") {
        box.className = "pay-result is-wait";
        box.innerHTML = '<span class="pay-result-icon"><i class="fa-solid fa-hourglass-half"></i></span><div><b>გადახდა მუშავდება</b><p>ბანკის დადასტურება ჯერ არ მოსულა. რამდენიმე წუთში განაახლე გვერდი.</p></div>';
    } else if (!result) {
        box.className = "pay-result is-wait";
        box.innerHTML = '<span class="pay-result-icon"><i class="fa-solid fa-wifi"></i></span><div><b>შედეგი ვერ შევამოწმეთ</b><p>შეამოწმე ინტერნეტი და განაახლე გვერდი. თუ გადახდა შესრულდა, ქვემოთ ისტორიაში გამოჩნდება.</p></div>';
    } else {
        box.className = "pay-result is-fail";
        box.innerHTML = '<span class="pay-result-icon"><i class="fa-solid fa-xmark"></i></span><div><b>გადახდა არ შესრულდა</b><p>თანხა არ ჩამოგეჭრა. შეგიძლია სცადო თავიდან.</p></div>';
    }
    loadStatus();
}
