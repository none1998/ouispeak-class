// ============================================================
// payment-history.html — every month the student paid (online or marked by the teacher)
// Data: GET /api/payments/status (history). Needs: config.js, common.js, api.js
// ============================================================
const _supabase = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const MONTHS_KA = ["იანვარი", "თებერვალი", "მარტი", "აპრილი", "მაისი", "ივნისი",
    "ივლისი", "აგვისტო", "სექტემბერი", "ოქტომბერი", "ნოემბერი", "დეკემბერი"];

async function handleLogout() {
    await _supabase.auth.signOut();
    window.location.href = "index.html";
}
function money(n) { return (Math.round((Number(n) || 0) * 100) / 100).toString().replace(".", ","); }
function monthName(key) { const [y, m] = String(key).split("-").map(Number); return `${MONTHS_KA[m - 1] || key} ${y}`; }
function dateKa(iso) { if (!iso) return ""; const d = new Date(iso); return `${d.getDate()} ${MONTHS_KA[d.getMonth()]} ${d.getFullYear()}`; }

let loadedFor = null;
_supabase.auth.onAuthStateChange((event, session) => {
    const ok = !!(session && session.user);
    document.getElementById("authRequiredMessage").style.display = ok ? "none" : "block";
    document.getElementById("protectedContent").style.display = ok ? "block" : "none";
    document.getElementById("logoutBtn").style.display = ok ? "block" : "none";
    if (ok && loadedFor !== session.user.id) {
        loadedFor = session.user.id;
        if (typeof loadHeaderScore === "function") loadHeaderScore(session.user.email);
        load();
    }
    if (!ok) loadedFor = null;
});

async function load() {
    try {
        const s = await api("/api/payments/status");
        const hist = (s.history || []).slice().sort((a, b) => String(b.month).localeCompare(String(a.month)));
        const paid = hist.filter(h => h.status === "paid");
        const total = paid.reduce((t, h) => t + Number(h.amount || 0), 0);
        document.getElementById("phSummary").innerHTML = `
            <div><b>${paid.length}</b><span>გადახდილი თვე</span></div>
            <div><b>${money(total)} €</b><span>სულ გადახდილი</span></div>
            <div><b>${paid[0] ? monthName(paid[0].month) : "—"}</b><span>ბოლო გადახდილი თვე</span></div>`;

        if (!hist.length) {
            document.getElementById("phList").innerHTML = `
                <div class="pay-card ph-empty"><i class="fa-solid fa-receipt"></i>
                გადახდები ჯერ არ არის.<br><a href="payment.html">გადაიხადე პირველი თვე →</a></div>`;
        } else {
            // grouped by year
            const years = [...new Set(hist.map(h => String(h.month).slice(0, 4)))];
            document.getElementById("phList").innerHTML = years.map(y => `
                <h3 class="ph-year">${y}</h3>
                <div class="pay-history-list">${hist.filter(h => String(h.month).startsWith(y)).map(h => `
                    <div class="pay-row ${h.status === "refunded" ? "is-refunded" : ""}">
                        <div><b>${monthName(h.month)}</b><small>${dateKa(h.paidAt)}${h.method === "manual" ? " · სხვა გზით" : " · ბარათით"}</small></div>
                        <div class="pay-row-amount">${money(h.amount)} €<span>${h.status === "refunded" ? "დაბრუნებულია" : "გადახდილია"}</span></div>
                    </div>`).join("")}</div>`).join("");
        }
        document.getElementById("phLoading").hidden = true;
        document.getElementById("phContent").hidden = false;
    } catch (e) {
        console.error(e);
        document.getElementById("phLoading").innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> ისტორია ვერ ჩაიტვირთა. განაახლე გვერდი.';
    }
}
