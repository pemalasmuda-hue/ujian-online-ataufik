// Logika Halaman Login (index.html) - Mendukung redirect Siswa & Admin
document.addEventListener("DOMContentLoaded", function () {
    const existingSession = getSession();
    if (existingSession && existingSession.username) {
        const role = getNormalizedRole(existingSession);
        window.location.replace(role === "admin" ? "admin-siswa.html" : "siswa.html");
        return;
    }

    const loginForm = document.getElementById("loginForm");
    const btnSubmit = document.getElementById("btnSubmit");
    const statusBox = document.getElementById("statusBox");

    function showStatus(type, message) {
        if (!statusBox) return;
        statusBox.className = `status-box ${type}`;
        statusBox.textContent = message;
    }

    if (!loginForm) return;

    loginForm.addEventListener("submit", async function (e) {
        e.preventDefault();

        const usernameInput = document.getElementById("username");
        const passwordInput = document.getElementById("password");

        const username = usernameInput ? usernameInput.value.trim() : "";
        const password = passwordInput ? passwordInput.value : "";

        if (!username || !password) {
            showStatus("error", "Username dan Password wajib diisi.");
            return;
        }

        if (typeof supabaseClient === "undefined") {
            showStatus("error", "Konfigurasi Supabase belum dimuat (supabase-config.js).");
            return;
        }

        if (btnSubmit) {
            btnSubmit.disabled = true;
            btnSubmit.textContent = "MEMERIKSA...";
        }

        try {
            const { data: userRow, error } = await supabaseClient
                .from("sys_login")
                .select("*")
                .eq("username", username)
                .maybeSingle();

            if (error) {
                console.error("[LOGIN ERROR]", error);
                showStatus("error", `Gagal terhubung ke database: ${error.message}`);
                return;
            }

            if (!userRow || String(userRow.password ?? "") !== String(password)) {
                showStatus("error", "Username atau Password tidak sesuai.");
                return;
            }

            const role = getNormalizedRole(userRow);
            const sessionPayload = {
                username: userRow.username,
                role: role,
                login_date: new Date().toISOString()
            };

            sessionStorage.setItem(SESSION_KEY, JSON.stringify(sessionPayload));
            showStatus("success", "Login berhasil! Mengalihkan halaman...");

            setTimeout(() => {
                window.location.replace(role === "admin" ? "admin-siswa.html" : "siswa.html");
            }, 350);
        } catch (err) {
            console.error("[LOGIN EXCEPTION]", err);
            showStatus("error", "Terjadi kesalahan saat proses login.");
        } finally {
            if (btnSubmit) {
                btnSubmit.disabled = false;
                btnSubmit.textContent = "LOGIN";
            }
        }
    });
});