// Memuat partials header, sidebar, dan footer secara terpisah serta mengikat event logout & navigasi
(function () {
    const PARTIAL_PATHS = {
        sidebar: "partials/sidebar.html",
        header: "partials/header.html",
        footer: "partials/footer.html"
    };

    async function fetchPartial(url) {
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) {
            throw new Error(`Gagal memuat ${url} (HTTP ${res.status})`);
        }
        return await res.text();
    }

    async function performAdminLogout(e) {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }

        try {
            if (typeof logoutUser === "function") {
                await logoutUser();
                return;
            }
        } catch (err) {
            console.warn("[LOGOUT FN WARN]", err);
        }

        try {
            sessionStorage.removeItem("ujian_login_session");
            sessionStorage.removeItem("ujian_paket_aktif");
            sessionStorage.removeItem("ujian_kode_aktif");
        } catch (_) {}

        window.location.replace("index.html");
    }

    function bindLogoutButtons() {
        const logoutSelectors = ["#btnLogoutAdmin", "#btnLogoutHeader", "[data-action='logout']"];
        logoutSelectors.forEach((selector) => {
            document.querySelectorAll(selector).forEach((el) => {
                if (el.dataset.logoutBound === "1") return;
                el.dataset.logoutBound = "1";
                el.addEventListener("click", performAdminLogout);
            });
        });
    }

    function setActiveSidebarMenu() {
        const currentPage = (window.location.pathname.split("/").pop() || "admin-tambahsiswa.html").toLowerCase();
        document.querySelectorAll(".admin-sidebar a[data-nav]").forEach((link) => {
            const target = String(link.getAttribute("data-nav") || "").toLowerCase();
            link.classList.toggle("active", target === currentPage);
        });
    }

    function initSidebarToggleAndSearch() {
        const wrapper = document.getElementById("adminWrapper");
        const toggleBtn = document.getElementById("btnSidebarToggle");
        const backdrop = document.getElementById("sidebarBackdrop");

        if (toggleBtn && wrapper && toggleBtn.dataset.toggleBound !== "1") {
            toggleBtn.dataset.toggleBound = "1";
            toggleBtn.addEventListener("click", function () {
                if (window.innerWidth < 992) {
                    wrapper.classList.toggle("sidebar-open");
                } else {
                    wrapper.classList.toggle("sidebar-collapsed");
                }
            });
        }

        if (backdrop && wrapper && backdrop.dataset.backdropBound !== "1") {
            backdrop.dataset.backdropBound = "1";
            backdrop.addEventListener("click", function () {
                wrapper.classList.remove("sidebar-open");
            });
        }

        const searchInput = document.getElementById("sidebarMenuSearch");
        if (searchInput && searchInput.dataset.searchBound !== "1") {
            searchInput.dataset.searchBound = "1";
            searchInput.addEventListener("input", function () {
                const keyword = searchInput.value.trim().toLowerCase();
                document.querySelectorAll(".admin-sidebar .sidebar-menu li").forEach((li) => {
                    const text = (li.textContent || "").toLowerCase();
                    li.style.display = !keyword || text.includes(keyword) ? "" : "none";
                });
            });
        }
    }

    function populateAdminIdentity() {
        try {
            const rawSession = sessionStorage.getItem("ujian_login_session");
            const sess = rawSession ? JSON.parse(rawSession) : null;
            const displayName = sess?.nama_lengkap || sess?.nama || sess?.username || "Admin";
            const initials = String(displayName)
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((part) => part[0] || "")
                .join("")
                .toUpperCase() || "AD";

            ["sidebarUserName", "headerUserName"].forEach((id) => {
                const el = document.getElementById(id);
                if (el) el.textContent = sess?.username || displayName;
            });

            const ddName = document.getElementById("dropdownUserName");
            if (ddName) ddName.textContent = displayName;

            ["sidebarAvatar", "headerAvatar"].forEach((id) => {
                const el = document.getElementById(id);
                if (el) el.textContent = initials;
            });

            const yearEl = document.getElementById("footerYear");
            if (yearEl) yearEl.textContent = String(new Date().getFullYear());
        } catch (_) {}
    }

    async function loadAdminLayoutPartials() {
        const sidebarSlot = document.getElementById("adminSidebarSlot");
        const headerSlot = document.getElementById("adminHeaderSlot");
        const footerSlot = document.getElementById("adminFooterSlot");

        const tasks = [];

        if (sidebarSlot) {
            tasks.push(
                fetchPartial(PARTIAL_PATHS.sidebar)
                    .then((html) => { sidebarSlot.innerHTML = html; })
                    .catch((err) => console.warn("[PARTIAL SIDEBAR]", err))
            );
        }

        if (headerSlot) {
            tasks.push(
                fetchPartial(PARTIAL_PATHS.header)
                    .then((html) => { headerSlot.innerHTML = html; })
                    .catch((err) => console.warn("[PARTIAL HEADER]", err))
            );
        }

        if (footerSlot) {
            tasks.push(
                fetchPartial(PARTIAL_PATHS.footer)
                    .then((html) => { footerSlot.innerHTML = html; })
                    .catch((err) => console.warn("[PARTIAL FOOTER]", err))
            );
        }

        await Promise.all(tasks);

        setActiveSidebarMenu();
        populateAdminIdentity();
        initSidebarToggleAndSearch();
        bindLogoutButtons();

        document.dispatchEvent(new CustomEvent("adminLayoutReady"));
    }

    document.addEventListener("click", function (e) {
        const logoutEl = e.target.closest("#btnLogoutAdmin, #btnLogoutHeader, [data-action='logout']");
        if (logoutEl) {
            performAdminLogout(e);
        }
    });

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", loadAdminLayoutPartials);
    } else {
        loadAdminLayoutPartials();
    }
})();
