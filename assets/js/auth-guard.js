// Penjaga sesi & hak akses halaman (auth-guard.js)
const SESSION_KEY = "ujian_login_session";

function getSession() {
    try {
        const raw = sessionStorage.getItem(SESSION_KEY);
        if (!raw) return null;
        return JSON.parse(raw);
    } catch (err) {
        console.warn("[AUTH] Gagal membaca sesi:", err);
        return null;
    }
}

function getNormalizedRole(session) {
    const rawRole = String(session?.role || "siswa").trim().toLowerCase();
    return rawRole === "admin" ? "admin" : "siswa";
}

function requireAuth() {
    const session = getSession();
    if (!session || !session.username) {
        window.location.replace("index.html");
        return null;
    }
    return session;
}

function requireAdmin() {
    const session = requireAuth();
    if (!session) return null;

    const role = getNormalizedRole(session);
    if (role !== "admin") {
        window.location.replace("siswa.html");
        return null;
    }
    return session;
}

function requireStudent() {
    const session = requireAuth();
    if (!session) return null;

    const role = getNormalizedRole(session);
    if (role === "admin") {
        window.location.replace("admin-siswa.html");
        return null;
    }
    return session;
}

async function logoutUser() {
    try {
        if (typeof supabaseClient !== "undefined" && supabaseClient?.auth?.signOut) {
            await supabaseClient.auth.signOut();
        }
    } catch (err) {
        console.warn("[AUTH] Sign out warning:", err);
    }

    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem("ujian_paket_aktif");
    sessionStorage.removeItem("ujian_kode_aktif");
    window.location.replace("index.html");
}
