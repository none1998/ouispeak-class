// ============================================================
// mistakes.html — "Mon journal" as a full page.
// The notebook itself is drawn by js/diary.js (window.MistakeDiary).
// ============================================================
        const _supabase = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        let journalLoadedFor = null;

        async function handleLogout() {
            await _supabase.auth.signOut();
            window.location.href = "index.html";
        }

        async function showJournal(session) {
            const logged = !!(session && session.user);
            document.getElementById('authRequiredMessage').style.display = logged ? 'none' : 'block';
            document.getElementById('protectedContent').style.display = logged ? 'block' : 'none';
            document.getElementById('logoutBtn').style.display = logged ? 'block' : 'none';
            if (!logged || journalLoadedFor === session.user.id || !window.MistakeDiary) return;
            journalLoadedFor = session.user.id;
            const book = window.MistakeDiary.mountBook(document.getElementById('diaryHost'));
            try {
                const notes = await book.load();
                if (notes.length) localStorage.setItem("ouispeak-diary-last-seen", JSON.stringify(Math.max(...notes.map(n => n.id))));
            } catch (e) {
                console.warn("Journal not loaded:", e);
                book.error();
            }
        }

        _supabase.auth.onAuthStateChange((event, session) => {
            // diary.js is loaded after this file: wait for it
            setTimeout(() => showJournal(event === 'SIGNED_OUT' ? null : session), 0);
        });
