/**
 * Loader dinamis untuk partials/sidebar.html, partials/header.html, dan partials/footer.html
 * Menandai menu aktif otomatis dan menghindari duplikasi event listener dengan admin-common.js.
 */
(function () {
    const FALLBACK_SIDEBAR = `<!-- Sidebar Admin -->
<aside class="admin-sidebar">
    <a href="admin-siswa.html" class="sidebar-brand">
        CBT<span>Panel</span>
    </a>

    <div class="sidebar-user">
        <div id="sidebarAvatar" class="sidebar-avatar">AD</div>
        <div>
            <div id="sidebarUserName" class="sidebar-user-name">Admin</div>
            <div class="sidebar-status">
                <span class="status-dot"></span>
                <span>Online</span>
            </div>
        </div>
    </div>

    <div class="sidebar-search">
        <div class="input-group input-group-sm">
            <input type="text" id="sidebarMenuSearch" class="form-control" placeholder="Search...">
            <button class="btn" type="button" tabindex="-1"><i class="fa-solid fa-magnifying-glass"></i></button>
        </div>
    </div>

    <div class="sidebar-section-title">MASTER</div>
    <ul id="sidebarMenu" class="sidebar-menu">
        <li><a href="admin-siswa.html" data-nav="admin-siswa.html"><i class="fa-solid fa-key"></i><span>Akun Login</span></a></li>
        <li><a href="admin-tambahdatasiswa.html" data-nav="admin-tambahdatasiswa.html"><i class="fa-solid fa-users"></i><span>Data Siswa</span></a></li>
    </ul>

    <div class="sidebar-section-title mt-2">MATERI &amp; UJIAN</div>
    <ul class="sidebar-menu">
        <li><a href="admin-materi.html" data-nav="admin-materi.html"><i class="fa-solid fa-book-open"></i><span>Mapel &amp; Materi</span></a></li>
        <li><a href="admin-soal.html" data-nav="admin-soal.html"><i class="fa-solid fa-file-circle-question"></i><span>Bank Soal</span></a></li>
    </ul>

    <div class="sidebar-section-title mt-2">HASIL &amp; LAPORAN</div>
    <ul class="sidebar-menu">
        <li><a href="admin-nilai.html" data-nav="admin-nilai.html"><i class="fa-solid fa-chart-column"></i><span>Skor &amp; Status Siswa</span></a></li>
    </ul>

    <div class="sidebar-section-title mt-2">AKUN</div>
    <ul class="sidebar-menu">
        <li>
            <a href="#" id="btnLogoutAdmin" role="button">
                <i class="fa-solid fa-right-from-bracket"></i>
                <span>Logout</span>
            </a>
        </li>
    </ul>
</aside>
`;
    const FALLBACK_HEADER = `<!-- Header Admin -->
<header class="admin-header">
    <button type="button" id="btnSidebarToggle" class="btn-sidebar-toggle" aria-label="Toggle Sidebar">
        <i class="fa-solid fa-bars"></i>
    </button>

    <div class="header-right">
        <div class="dropdown header-user-dropdown">
            <button type="button"
                    class="header-user-pill dropdown-toggle"
                    id="headerUserDropdown"
                    data-bs-toggle="dropdown"
                    aria-expanded="false">
                <span id="headerAvatar" class="header-avatar-sm">AD</span>
                <span id="headerUserName">admin</span>
                <i class="fa-solid fa-chevron-down ms-2 small"></i>
            </button>

            <ul class="dropdown-menu dropdown-menu-end shadow"
                aria-labelledby="headerUserDropdown">
                <li class="dropdown-header">
                    <div class="fw-semibold text-dark" id="dropdownUserName">
                        Administrator
                    </div>
                    <small class="text-muted">Administrator CBT Panel</small>
                </li>
                <li><hr class="dropdown-divider"></li>
                <li>
                    <a href="#" class="dropdown-item text-danger" id="btnLogoutHeader" role="button">
                        <i class="fa-solid fa-right-from-bracket me-2"></i>
                        Logout
                    </a>
                </li>
            </ul>
        </div>
    </div>
</header>
`;
    const FALLBACK_FOOTER = `<!-- Footer Admin -->
<footer class="admin-footer text-muted small py-3 px-4 border-top bg-white mt-auto">
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
        <div>&copy; <span id="footerYear">2026</span> CBT Panel Admin. Seluruh hak cipta dilindungi.</div>
        <div>Manajemen Ujian Berbasis Komputer</div>
    </div>
</footer>
`;

    async function fetchPartial(path, fallbackHtml) {
        try {
            const res = await fetch(path, { cache: "no-cache" });
            if (!res.ok) throw new Error("HTTP " + res.status);
            return await res.text();
        } catch (err) {
            console.warn("[LAYOUT LOADER] Menggunakan fallback untuk " + path + ":", err.message);
            return fallbackHtml;
        }
    }

    function setActiveNavItem() {
        const rawFile = decodeURIComponent((window.location.pathname.split("/").pop() || "").toLowerCase());
        let activeKey = rawFile || "admin-siswa.html";
        if (activeKey.startsWith("admin-nilai")) activeKey = "admin-nilai.html";
        if (activeKey.startsWith("admin-tambah")) activeKey = "admin-tambahdatasiswa.html";

        document.querySelectorAll(".admin-sidebar .sidebar-menu a").forEach((link) => {
            link.classList.remove("active");
            const navTarget = (link.getAttribute("data-nav") || link.getAttribute("href") || "").toLowerCase();
            if (navTarget && navTarget === activeKey) {
                link.classList.add("active");
            }
        });
    }

    function syncUserBadges() {
        try {
            const raw = sessionStorage.getItem("ujian_login_session");
            if (!raw) return;
            const user = JSON.parse(raw);
            const displayName = user.nama_lengkap || user.username || "Admin";
            const initials = displayName
                .split(" ")
                .filter(Boolean)
                .slice(0, 2)
                .map((s) => s[0].toUpperCase())
                .join("") || "AD";

            const setTxt = (id, val) => {
                const el = document.getElementById(id);
                if (el) el.textContent = val;
            };
            setTxt("sidebarAvatar", initials);
            setTxt("headerAvatar", initials);
            setTxt("sidebarUserName", displayName);
            setTxt("headerUserName", user.username || displayName);
            setTxt("dropdownUserName", displayName);
        } catch (_) {}
    }

    function bindPartialEvents() {
        const wrapper = document.getElementById("adminWrapper");
        const backdrop = document.getElementById("sidebarBackdrop");
        const toggleBtn = document.getElementById("btnSidebarToggle");

        if (toggleBtn && !toggleBtn.dataset.layoutBound) {
            toggleBtn.dataset.layoutBound = "1";
            toggleBtn.addEventListener("click", function () {
                if (!wrapper) return;
                if (window.innerWidth <= 991.98) {
                    wrapper.classList.toggle("sidebar-open");
                } else {
                    wrapper.classList.toggle("sidebar-collapsed");
                }
            });
        }

        if (backdrop && !backdrop.dataset.layoutBound) {
            backdrop.dataset.layoutBound = "1";
            backdrop.addEventListener("click", function () {
                wrapper?.classList.remove("sidebar-open");
            });
        }

        const searchInput = document.getElementById("sidebarMenuSearch");
        if (searchInput && !searchInput.dataset.layoutBound) {
            searchInput.dataset.layoutBound = "1";
            searchInput.addEventListener("input", function () {
                const q = this.value.trim().toLowerCase();
                document.querySelectorAll(".admin-sidebar .sidebar-menu li").forEach((li) => {
                    if (li.querySelector("#btnLogoutAdmin")) return;
                    const text = li.textContent.trim().toLowerCase();
                    li.style.display = !q || text.includes(q) ? "" : "none";
                });
            });
        }

        const handleLogout = async function (e) {
            e.preventDefault();
            if (typeof logoutUser === "function") {
                await logoutUser();
            } else {
                sessionStorage.clear();
                window.location.replace("index.html");
            }
        };

        ["btnLogoutAdmin", "btnLogoutHeader"].forEach((id) => {
            const btn = document.getElementById(id);
            if (btn && !btn.dataset.layoutBound) {
                btn.dataset.layoutBound = "1";
                btn.addEventListener("click", handleLogout);
            }
        });

        const yearEl = document.getElementById("footerYear");
        if (yearEl) {
            yearEl.textContent = String(new Date().getFullYear());
        }
    }

    async function loadAdminPartials() {
        const sidebarSlot = document.getElementById("adminSidebarSlot");
        const headerSlot = document.getElementById("adminHeaderSlot");
        const footerSlot = document.getElementById("adminFooterSlot");

        const [sbHtml, hdHtml, ftHtml] = await Promise.all([
            sidebarSlot ? fetchPartial("partials/sidebar.html", FALLBACK_SIDEBAR) : Promise.resolve(""),
            headerSlot ? fetchPartial("partials/header.html", FALLBACK_HEADER) : Promise.resolve(""),
            footerSlot ? fetchPartial("partials/footer.html", FALLBACK_FOOTER) : Promise.resolve("")
        ]);

        if (sidebarSlot) sidebarSlot.innerHTML = sbHtml;
        if (headerSlot) headerSlot.innerHTML = hdHtml;
        if (footerSlot) footerSlot.innerHTML = ftHtml;

        setActiveNavItem();
        syncUserBadges();
        bindPartialEvents();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", loadAdminPartials);
    } else {
        loadAdminPartials();
    }
})();
