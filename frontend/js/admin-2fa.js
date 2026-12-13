// ============================================================
// 2-step verification for the ADMIN pages (admin.html, payments-admin.html).
// After the password, the admin must type the 6-digit code from an authenticator app
// (Google Authenticator, Microsoft Authenticator, Authy…).
// The first time, a QR code is shown to connect the app (only once).
// The API (SupabaseAuthHandler.cs) refuses admin actions without this code.
// Uses Supabase MFA (TOTP). Needs: _supabase (created by the page).
// ============================================================
(function () {
    "use strict";

    const css = `
    .tfa-overlay { position: fixed; inset: 0; z-index: 9999; display: flex; align-items: center; justify-content: center;
        padding: 16px; background: rgba(15, 23, 42, 0.55); backdrop-filter: blur(4px); font-family: 'Inter', system-ui, sans-serif; }
    .tfa-card { width: min(420px, 100%); background: #fff; border-radius: 20px; padding: 28px 26px 24px;
        box-shadow: 0 30px 70px -30px rgba(8, 44, 85, 0.6); text-align: center; color: #0f172a; }
    .tfa-icon { width: 56px; height: 56px; border-radius: 16px; margin: 0 auto 12px; display: grid; place-items: center;
        background: #eaf2fb; color: #0055a5; font-size: 1.5rem; }
    .tfa-card h2 { margin: 0 0 6px; font-size: 1.3rem; }
    .tfa-card p { margin: 0 0 14px; color: #475569; font-size: 0.92rem; line-height: 1.5; }
    .tfa-card ol { text-align: left; color: #334155; font-size: 0.9rem; line-height: 1.6; padding-left: 1.2rem; margin: 0 0 12px; }
    .tfa-qr { width: 190px; height: 190px; margin: 4px auto 8px; padding: 8px; border-radius: 14px; background: #fff;
        box-shadow: 0 0 0 1px #e2e8f0; }
    .tfa-qr img { width: 100%; height: 100%; }
    .tfa-secret { font-family: ui-monospace, Menlo, monospace; font-size: 0.8rem; background: #f1f5f9; padding: 6px 10px;
        border-radius: 8px; word-break: break-all; margin-bottom: 14px; color: #334155; }
    .tfa-code { width: 100%; box-sizing: border-box; font: 600 1.6rem ui-monospace, Menlo, monospace; letter-spacing: 0.4em;
        text-align: center; padding: 12px; border-radius: 12px; border: 1.5px solid #cbd5e1; outline: none; }
    .tfa-code:focus { border-color: #0055a5; box-shadow: 0 0 0 3px rgba(0, 85, 165, 0.15); }
    .tfa-btn { width: 100%; margin-top: 14px; padding: 12px; border: none; border-radius: 12px; cursor: pointer;
        font: 700 1rem inherit; font-family: inherit; color: #fff; background: linear-gradient(135deg, #0055a5, #082c55); }
    .tfa-btn:disabled { opacity: 0.5; cursor: default; }
    .tfa-link { margin-top: 12px; background: none; border: none; color: #64748b; cursor: pointer; font: inherit; font-size: 0.85rem; text-decoration: underline; }
    .tfa-error { color: #b91c1c; font-size: 0.88rem; font-weight: 600; min-height: 1.2em; margin-top: 10px; }`;

    function addStyle() {
        if (document.getElementById("tfaStyle")) return;
        const st = document.createElement("style");
        st.id = "tfaStyle"; st.textContent = css;
        document.head.appendChild(st);
    }

    // Supabase gives the QR as "data:image/svg+xml;utf-8,<svg …>" (not encoded) or as plain "<svg …>":
    // turn it into a safe image address
    function qrSrc(qr) {
        const str = String(qr || "");
        const at = str.indexOf("<svg");
        if (at === -1) return str;                         // already a normal image address
        return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(str.slice(at));
    }

    // one dialog; resolves with true (verified) or false (cancelled)
    function dialog({ title, intro, steps, qr, secret, button }, onCode) {
        addStyle();
        return new Promise(resolve => {
            const box = document.createElement("div");
            box.className = "tfa-overlay";
            box.innerHTML = `
                <form class="tfa-card" autocomplete="off">
                    <div class="tfa-icon"><i class="fa-solid fa-shield-halved"></i></div>
                    <h2>${title}</h2>
                    <p>${intro}</p>
                    ${steps ? `<ol>${steps.map(s => `<li>${s}</li>`).join("")}</ol>` : ""}
                    ${qr ? `<div class="tfa-qr"><img alt="QR code"></div>` : ""}
                    ${secret ? `<div class="tfa-secret">Can't scan? Type this key in the app:<br><b>${secret}</b></div>` : ""}
                    <input class="tfa-code" inputmode="numeric" pattern="[0-9]*" maxlength="6" placeholder="000000" autocomplete="one-time-code">
                    <div class="tfa-error"></div>
                    <button type="submit" class="tfa-btn" disabled>${button}</button>
                    <button type="button" class="tfa-link">Cancel and sign out</button>
                </form>`;
            document.body.appendChild(box);
            if (qr) box.querySelector(".tfa-qr img").src = qrSrc(qr);   // set by code (the SVG contains quotes)
            const form = box.querySelector("form"), input = box.querySelector(".tfa-code");
            const btn = box.querySelector(".tfa-btn"), err = box.querySelector(".tfa-error");
            let busy = false;
            input.addEventListener("input", () => {
                input.value = input.value.replace(/\D/g, "").slice(0, 6);
                btn.disabled = input.value.length !== 6;
                if (input.value.length === 6) form.requestSubmit();
            });
            setTimeout(() => input.focus(), 50);
            form.addEventListener("submit", async e => {
                e.preventDefault();
                if (input.value.length !== 6 || busy) return;
                busy = true; btn.disabled = true; err.textContent = "";
                const message = await onCode(input.value);
                busy = false;
                if (!message) { box.remove(); resolve(true); return; }
                err.textContent = message;
                input.value = ""; input.focus();
            });
            box.querySelector(".tfa-link").onclick = () => { box.remove(); resolve(false); };
        });
    }

    async function verify(factorId, code) {
        const { error } = await _supabase.auth.mfa.challengeAndVerify({ factorId, code });
        if (!error) return null;
        console.warn("2FA:", error);
        return /invalid|expired|code/i.test(error.message || "") ? "Wrong or expired code. Try the new one in the app." : (error.message || "Error, try again.");
    }

    /** Makes sure the current session is "aal2" (password + code). true = ok, false = cancelled. */
    async function ensure() {
        const mfa = _supabase.auth.mfa;
        if (!mfa) return true;   // very old supabase-js: nothing to do (the API will still refuse)
        const { data: level } = await mfa.getAuthenticatorAssuranceLevel();
        if (level && level.currentLevel === "aal2") return true;

        const { data: factors, error } = await mfa.listFactors();
        if (error) { console.warn(error); return false; }
        const verified = (factors.totp || []).find(f => f.status === "verified");

        if (verified) {
            return dialog({
                title: "2-step verification",
                intro: "Open your authenticator app and type the 6-digit code for <b>OuiSpeak</b>.",
                button: "Verify"
            }, code => verify(verified.id, code));
        }

        // first time: connect an authenticator app
        for (const f of (factors.all || [])) {
            if (f.factor_type === "totp" && f.status !== "verified") await mfa.unenroll({ factorId: f.id });
        }
        const { data: enrolled, error: enrollError } = await mfa.enroll({ factorType: "totp", friendlyName: "OuiSpeak admin " + Date.now() });
        if (enrollError) {
            alert("2-step verification could not start: " + enrollError.message + "\n\nIn Supabase → Authentication → Multi-Factor, check that TOTP (App Authenticator) is enabled.");
            return false;
        }
        return dialog({
            title: "Turn on 2-step verification",
            intro: "To protect the admin pages, you'll type a code from your phone each time you sign in. Do this once:",
            steps: [
                "Install <b>Google Authenticator</b> (or Microsoft Authenticator / Authy) on your phone.",
                "In the app, tap <b>+</b> → <b>Scan a QR code</b> and scan this:",
                "Type the 6-digit code the app shows."
            ],
            qr: enrolled.totp.qr_code,
            secret: enrolled.totp.secret,
            button: "Turn on"
        }, code => verify(enrolled.id, code));
    }

    window.Admin2FA = { ensure };
})();
