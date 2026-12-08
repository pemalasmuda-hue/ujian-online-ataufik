// Utilitas bersama halaman Admin (gaya sidebar + Bootstrap + dukungan partials)
let mapelListCache = [];

function syncAdminUserUi(session) {
    if (!session) return;
    const initials = String(session.username || "AD").trim().substring(0, 2).toUpperCase();
    const sidebarAvatar = document.getElementById("sidebarAvatar");
    const headerAvatar = document.getElementById("headerAvatar");
    const sidebarUserName = document.getElementById("sidebarUserName");
    const headerUserName = document.getElementById("headerUserName");
    const dropdownUserName = document.getElementById("dropdownUserName");

    if (sidebarAvatar) sidebarAvatar.textContent = initials;
    if (headerAvatar) headerAvatar.textContent = initials;
    if (sidebarUserName) sidebarUserName.textContent = session.username || "Admin";
    if (headerUserName) headerUserName.textContent = session.username || "admin";
    if (dropdownUserName) dropdownUserName.textContent = session.nama_lengkap || session.username || "Administrator";
}

function bindAdminLayoutEvents() {
    const wrapper = document.getElementById("adminWrapper");
    const btnToggle = document.getElementById("btnSidebarToggle");
    const backdrop = document.getElementById("sidebarBackdrop");

    function toggleSidebar() {
        if (!wrapper) return;
        if (window.innerWidth < 992) {
            wrapper.classList.toggle("sidebar-open");
        } else {
            wrapper.classList.toggle("sidebar-collapsed");
        }
    }

    if (btnToggle && btnToggle.dataset.bound !== "1") {
        btnToggle.dataset.bound = "1";
        btnToggle.addEventListener("click", toggleSidebar);
    }

    if (backdrop && backdrop.dataset.bound !== "1") {
        backdrop.dataset.bound = "1";
        backdrop.addEventListener("click", () => wrapper?.classList.remove("sidebar-open"));
    }

    const sidebarSearch = document.getElementById("sidebarMenuSearch");
    if (sidebarSearch && sidebarSearch.dataset.bound !== "1") {
        sidebarSearch.dataset.bound = "1";
        sidebarSearch.addEventListener("input", function () {
            const q = this.value.trim().toLowerCase();
            document.querySelectorAll("#sidebarMenu li").forEach((li) => {
                const txt = li.textContent.toLowerCase();
                li.style.display = !q || txt.includes(q) ? "" : "none";
            });
        });
    }

    ["btnLogoutAdmin", "btnLogoutHeader"].forEach((id) => {
        const btn = document.getElementById(id);
        if (btn && btn.dataset.logoutBound !== "1") {
            btn.dataset.logoutBound = "1";
            btn.addEventListener("click", async function (e) {
                e.preventDefault();
                e.stopPropagation();
                if (typeof logoutUser === "function") {
                    await logoutUser();
                } else {
                    sessionStorage.removeItem("ujian_login_session");
                    window.location.replace("index.html");
                }
            });
        }
    });
}

document.addEventListener("DOMContentLoaded", function () {
    const session = requireAdmin();
    if (!session) return;

    syncAdminUserUi(session);
    bindAdminLayoutEvents();
});

// Sinkronkan kembali setelah partial header/sidebar/footer selesai dimuat
document.addEventListener("adminLayoutReady", function () {
    const session = typeof getSession === "function" ? getSession() : null;
    if (session) {
        syncAdminUserUi(session);
    }
    bindAdminLayoutEvents();
});

function showAlert(type, message) {
    const box = document.getElementById("adminAlertBox");
    if (!box) return;
    const bsType = type === "error" ? "danger" : "success";
    box.innerHTML = `
        <div class="alert alert-${bsType} alert-dismissible fade show py-2 px-3 small" role="alert">
            ${escapeHtml(message)}
            <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Tutup"></button>
        </div>
    `;
}

function escapeHtml(val) {
    return String(val ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

async function fetchMapelOptions() {
    const { data, error } = await supabaseClient
        .from("m_mapel")
        .select("*")
        .order("id_mapel", { ascending: true });
    if (error) throw error;
    mapelListCache = data || [];
    return mapelListCache;
}

function getMapelText(idMapel) {
    const found = mapelListCache.find((m) => String(m.id_mapel) === String(idMapel));
    if (!found) return `Mapel #${idMapel ?? "-"}`;
    const kode = found.kode_mapel ? `[${found.kode_mapel}] ` : "";
    return `${kode}${found.mapel} - ${found.materi}`;
}
