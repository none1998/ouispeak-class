// ============================================================
// Helpers used by several pages. Needs _supabase, which each
// page creates at the top of its own js/pages/*.js file.
// ============================================================
async function loadHeaderScore(userEmail) {
    try {
        const { data: student } = await _supabase
            .from('Students')
            .select('id, firstName, lastName')
            .eq('email', userEmail)
            .maybeSingle();
        if (!student) return;

        document.getElementById('headerStudentName').innerText = `${student.firstName} ${student.lastName}`;

        let { data: sc } = await _supabase
            .from('scores')
            .select('homework, vocab1, vocab2, writing, speaking')
            .eq('student_id', student.id)
            .maybeSingle();

        if (!sc) {
            ({ data: sc } = await _supabase
                .from('Scores')
                .select('homework, vocab1, vocab2, writing, speaking')
                .eq('student_id', student.id)
                .maybeSingle());
        }

        if (sc) {
            const total = ['homework', 'vocab1', 'vocab2', 'writing', 'speaking']
                .reduce((sum, k) => sum + (parseFloat(String(sc[k] ?? 0).replace(',', '.')) || 0), 0);
            document.getElementById('headerStudentScore').innerText = String(Math.round(total * 10) / 10).replace('.', ',');
            document.getElementById('headerStudentScoreBox').style.display = 'inline-block';
        }
    } catch (err) {
        console.error(err);
    }
}

// ============================================================
// "ჩემი პროგრესი" — small, private activity log (for the 🔥 streak and the badges).
// Pages call:  ouiTrack("card")  or  ouiTrack("exercise", "week3-block2")
//   kind      = what the student did (card, sentences, game, game_win, game_perfect, exercise,
//               delf, journal, robot, recording)
//   onceKey   = optional: count it only once per day for this key (e.g. the same word card)
// Messages are grouped and sent a few seconds later (one small request).
// ============================================================
(function () {
    const ONCE_STORE = "ouispeak-track-once";
    let queue = {}, timer = null;

    function localDay(d = new Date()) {
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }
    function seenToday(key) {
        try {
            const today = localDay();
            let s = JSON.parse(localStorage.getItem(ONCE_STORE) || "{}");
            if (s.day !== today) s = { day: today, keys: [] };
            if (s.keys.includes(key)) return true;
            s.keys.push(key);
            if (s.keys.length > 800) s.keys = s.keys.slice(-800);
            localStorage.setItem(ONCE_STORE, JSON.stringify(s));
        } catch (e) { /* private mode: just count it */ }
        return false;
    }
    async function flush() {
        timer = null;
        const items = Object.entries(queue).map(([kind, n]) => ({ kind, n }));
        queue = {};
        if (!items.length || typeof API_URL === "undefined" || typeof _supabase === "undefined") return;
        try {
            const { data } = await _supabase.auth.getSession();
            const token = data && data.session && data.session.access_token;
            if (!token) return;
            await fetch(API_URL + "/api/progress/track", {
                method: "POST", keepalive: true,
                headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
                body: JSON.stringify({ date: localDay(), items })
            });
        } catch (e) { /* never disturb the student */ }
    }
    window.ouiTrack = function (kind, onceKey) {
        if (!kind) return;
        if (onceKey && seenToday(kind + ":" + onceKey)) return;
        queue[kind] = (queue[kind] || 0) + 1;
        // night owl 🦉 / early bird 🐦 badges
        const h = new Date().getHours();
        if ((h >= 23 || h < 4) && !seenToday("night")) queue.night = 1;
        if (h >= 5 && h < 8 && !seenToday("early")) queue.early = 1;
        clearTimeout(timer);
        timer = setTimeout(flush, 2500);
    };
    window.addEventListener("pagehide", () => { if (timer) { clearTimeout(timer); flush(); } });
})();
