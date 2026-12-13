// ============================================================
// The main menu (header) of every student page — ONE place to change it.
// 5 groups: კურსები · სამუშაო ▾ (with თამაშები) · ჩემი პროგრესი ▾ · გადახდა ▾ · ჩვენ შესახებ ▾
// It replaces the old <ul class="nav-links"> of the page. Load it BEFORE the page's own script
// (index.js / scores.js look for #exercisesNavLink, #vocabNavLink).
// ============================================================
(function () {
    "use strict";

    const MENU = [
        { label: "კურსები", href: "index.html", icon: "fa-solid fa-house" },
        { label: "სამუშაო", icon: "fa-solid fa-book-open", items: [
            { label: "დავალებები", href: "exercice.html", icon: "fa-solid fa-pen-to-square", id: "exercisesNavLink" },
            { label: "ლექსიკა", href: "vocab.html", icon: "fa-solid fa-spell-check", id: "vocabNavLink" },
            { label: "თამაშები", href: "games.html", icon: "fa-solid fa-gamepad" },
            { label: "ჩანაწერები", href: "recordings.html", icon: "fa-solid fa-circle-play", id: "recordingsNavLink" }
        ] },
        { label: "ჩემი პროგრესი", icon: "fa-solid fa-chart-line", items: [
            { label: "ქულები", href: "scores.html", icon: "fa-solid fa-star", id: "scoresNavLink", score: true },
            { label: "ჩემი მიღწევები", href: "progress.html", icon: "fa-solid fa-medal" }
        ] },
        { label: "გადახდა", icon: "fa-solid fa-wallet", items: [
            { label: "მიმდინარე გადასახადი", href: "payment.html", icon: "fa-solid fa-credit-card" },
            { label: "გადახდების ისტორია", href: "payment-history.html", icon: "fa-solid fa-clock-rotate-left" }
        ] },
        { label: "ჩვენ შესახებ", icon: "fa-solid fa-circle-info", items: [
            { label: "ზოგადი ინფორმაცია", href: "about.html", icon: "fa-solid fa-school" },
            { label: "კონტაქტი", href: "contact.html", icon: "fa-solid fa-envelope" }
        ] }
    ];

    const here = (location.pathname.split("/").pop() || "index.html").toLowerCase();

    function build(ul) {
        // the pages already contain the finished menu (written in the HTML, so nothing changes on screen);
        // it is only re-drawn here if a page still has an old menu
        if (!ul.classList.contains("site-nav")) {
            ul.classList.add("site-nav");
            ul.innerHTML = menuHtml();
        }
        wire(ul);
    }

    function menuHtml() {
        return MENU.map((g, gi) => {
            if (!g.items) {
                return `<li><a href="${g.href}" class="sn-top ${here === g.href ? "active" : ""}">${g.label}</a></li>`;
            }
            const active = g.items.some(it => it.href === here);
            return `<li class="sn-dd">
                <button type="button" class="sn-top ${active ? "active" : ""}" aria-haspopup="true" aria-expanded="false" aria-controls="snMenu${gi}">
                    ${g.label} <i class="fa-solid fa-chevron-down sn-chev"></i>
                </button>
                <div class="sn-menu" id="snMenu${gi}" role="menu">
                    ${g.items.map(it => `<a role="menuitem" href="${it.href}" ${it.id ? `id="${it.id}"` : ""} class="${it.href === here ? "active" : ""}">
                        <span class="sn-ic"><i class="${it.icon}"></i></span><span class="sn-label">${it.label}</span>
                        ${it.score ? '<span class="header-student-score" id="headerStudentScoreBox"><span id="headerStudentScore">0</span>/100</span>' : ""}
                    </a>`).join("")}
                </div>
            </li>`;
        }).join("");
    }

    function wire(ul) {
        // common.js / index.js still fill the student's name + score: keep the elements (hidden, as before)
        if (!document.getElementById("headerStudentName")) {
            const hiddenName = document.createElement("span");
            hiddenName.id = "headerStudentName"; hiddenName.hidden = true;
            ul.parentNode.appendChild(hiddenName);
        }

        // open / close (click for phones and keyboards, hover for computers via CSS)
        const close = (except) => ul.querySelectorAll(".sn-dd.open").forEach(li => {
            if (li === except) return;
            li.classList.remove("open");
            li.querySelector(".sn-top").setAttribute("aria-expanded", "false");
        });
        ul.querySelectorAll(".sn-dd > .sn-top").forEach(btn => {
            btn.addEventListener("click", e => {
                e.stopPropagation();
                const li = btn.parentNode, open = !li.classList.contains("open");
                close(li);
                li.classList.toggle("open", open);
                btn.setAttribute("aria-expanded", String(open));
            });
        });
        document.addEventListener("click", e => { if (!ul.contains(e.target)) close(); });
        document.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
    }

    // pages without their own login code (about, contact, terms…) still get a working გამოსვლა button
    if (typeof window.handleLogout !== "function") {
        window.handleLogout = async function () {
            try { if (window._supabase) await window._supabase.auth.signOut(); } catch (e) {}
            try { Object.keys(localStorage).filter(k => /^sb-.*-auth-token$/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (e) {}
            location.href = "index.html";
        };
    }

    const ul = document.querySelector("header nav .nav-links");
    if (ul) build(ul);
})();
