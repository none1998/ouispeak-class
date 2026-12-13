// ============================================================
// Main page: small reminder when this month's course fee is not paid yet.
// Shows nothing while online payment is switched off (no bank keys / no price).
// Needs: _supabase (index.js), api() (api.js)
// ============================================================
(function () {
    "use strict";
    const MONTHS_KA = ["იანვრის", "თებერვლის", "მარტის", "აპრილის", "მაისის", "ივნისის",
        "ივლისის", "აგვისტოს", "სექტემბრის", "ოქტომბრის", "ნოემბრის", "დეკემბრის"];
    const HIDE_KEY = "ouispeak-pay-reminder-hidden";
    let shownFor = null;

    function hiddenToday() {
        try { return localStorage.getItem(HIDE_KEY) === new Date().toDateString(); } catch (e) { return false; }
    }

    async function check(session) {
        if (!session || !session.user || shownFor === session.user.id) return;
        shownFor = session.user.id;
        if (hiddenToday() || typeof api !== "function") return;
        let s;
        try { s = await api("/api/payments/status"); } catch (e) { return; }
        if (!s || !s.enabled || s.currentPaid) return;

        const month = MONTHS_KA[Number(String(s.currentMonth).split("-")[1]) - 1] || "";
        const box = document.createElement("div");
        box.className = "pay-reminder";
        box.innerHTML = `
            <span class="pay-reminder-icon"><i class="fa-solid fa-wallet"></i></span>
            <div class="pay-reminder-text">
                <b>${month} გადასახადი ჯერ არ არის გადახდილი</b>
                <span>${String(Math.round(s.price * 100) / 100).replace(".", ",")} € · გადაიხადე ონლაინ, ბარათით</span>
            </div>
            <a class="pay-reminder-btn" href="payment.html">გადახდა <i class="fa-solid fa-arrow-right"></i></a>
            <button type="button" class="pay-reminder-x" aria-label="დახურვა"><i class="fa-solid fa-xmark"></i></button>`;
        box.querySelector(".pay-reminder-x").onclick = () => {
            try { localStorage.setItem(HIDE_KEY, new Date().toDateString()); } catch (e) { /* private mode */ }
            box.remove();
        };
        const panel = document.getElementById("studentPanel");
        if (panel && panel.parentNode) panel.parentNode.insertBefore(box, panel.nextSibling);
        else return;
    }

    function start() {
        if (typeof _supabase === "undefined") return;
        _supabase.auth.getSession().then(({ data }) => check(data && data.session));
        _supabase.auth.onAuthStateChange((event, session) => { if (event === "SIGNED_OUT") shownFor = null; else check(session); });
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
