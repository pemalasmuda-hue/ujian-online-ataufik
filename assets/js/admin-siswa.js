let akunCache = [];
let currentPage = 1;
let modalInstance = null;

document.addEventListener("DOMContentLoaded", async function () {
    const modalEl = document.getElementById("modalSiswa");
    if (modalEl && typeof bootstrap !== "undefined") {
        modalInstance = new bootstrap.Modal(modalEl);
    }

    document.getElementById("btnOpenCreateModal")?.addEventListener("click", resetForm);
    document.getElementById("siswaLoginForm")?.addEventListener("submit", handleSubmit);
    document.getElementById("pageSizeSelect")?.addEventListener("change", () => { currentPage = 1; renderTable(); });
    document.getElementById("searchInput")?.addEventListener("input", () => { currentPage = 1; renderTable(); });

    // Panel Import Excel
    document.getElementById("btnToggleImportPanel")?.addEventListener("click", () => {
        const panel = document.getElementById("importExcelBox");
        if (panel) panel.classList.toggle("d-none");
    });
    document.getElementById("btnCloseImportPanel")?.addEventListener("click", () => {
        document.getElementById("importExcelBox")?.classList.add("d-none");
    });
    document.getElementById("btnDownloadTemplateExcel")?.addEventListener("click", downloadImportTemplate);
    document.getElementById("btnExecuteImport")?.addEventListener("click", handleImportExcel);

    // Export Excel & PDF
    document.getElementById("btnExportExcel")?.addEventListener("click", (e) => {
        e.preventDefault();
        exportToExcel();
    });
    document.getElementById("btnExportPdf")?.addEventListener("click", (e) => {
        e.preventDefault();
        exportToPdf();
    });

    await loadData();
});

async function loadData() {
    const tbody = document.getElementById("tableBody");
    if (tbody) tbody.innerHTML = `<tr><td colspan="5" class="text-center py-4 text-muted">Memuat data...</td></tr>`;
    try {
        const { data, error } = await supabaseClient
            .from("sys_login")
            .select("*")
            .order("username", { ascending: true });
        if (error) throw error;
        akunCache = data || [];
        renderTable();
    } catch (err) {
        console.error("[ADMIN SISWA LOAD]", err);
        showAlert("error", `Gagal memuat data akun: ${err.message}`);
    }
}

function getFilteredRows() {
    const q = (document.getElementById("searchInput")?.value || "").trim().toLowerCase();
    return akunCache.filter((r) => {
        if (!q) return true;
        return String(r.username || "").toLowerCase().includes(q) || String(r.role || "").toLowerCase().includes(q);
    });
}

function renderTable() {
    const tbody = document.getElementById("tableBody");
    if (!tbody) return;

    const pageSize = Number(document.getElementById("pageSizeSelect")?.value) || 10;
    const filtered = getFilteredRows();

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    if (currentPage > totalPages) currentPage = totalPages;

    const startIdx = (currentPage - 1) * pageSize;
    const pageRows = filtered.slice(startIdx, startIdx + pageSize);

    const infoEl = document.getElementById("tableInfoText");
    if (infoEl) {
        infoEl.textContent = total === 0
            ? "Showing 0 to 0 of 0 entries"
            : `Showing ${startIdx + 1} to ${Math.min(startIdx + pageSize, total)} of ${total} entries`;
    }

    renderPagination(totalPages);

    if (pageRows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" class="text-center py-4 text-muted">Tidak ada data ditemukan.</td></tr>`;
        return;
    }

    tbody.innerHTML = "";
    pageRows.forEach((row, i) => {
        const role = String(row.role || "siswa").toLowerCase();
        const badge = role === "admin"
            ? `<span class="badge text-bg-warning">admin</span>`
            : `<span class="badge text-bg-success">siswa</span>`;
        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td>${startIdx + i + 1}.</td>
            <td class="fw-semibold">${escapeHtml(row.username)}</td>
            <td><code>${escapeHtml(row.password)}</code></td>
            <td>${badge}</td>
            <td>
                <button type="button" class="btn btn-info btn-sm text-white me-1" onclick="editRow('${escapeHtml(row.username)}')"><i class="fa-solid fa-pen-to-square me-1"></i>Update</button>
                <button type="button" class="btn btn-danger btn-sm" onclick="deleteRow('${escapeHtml(row.username)}')"><i class="fa-solid fa-trash me-1"></i>Delete</button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function renderPagination(totalPages) {
    const ul = document.getElementById("paginationList");
    if (!ul) return;
    ul.innerHTML = "";

    const prevLi = document.createElement("li");
    prevLi.className = `page-item ${currentPage === 1 ? "disabled" : ""}`;
    prevLi.innerHTML = `<a class="page-link" href="#">Previous</a>`;
    prevLi.addEventListener("click", (e) => {
        e.preventDefault();
        if (currentPage > 1) { currentPage--; renderTable(); }
    });
    ul.appendChild(prevLi);

    for (let p = 1; p <= totalPages; p++) {
        const li = document.createElement("li");
        li.className = `page-item ${p === currentPage ? "active" : ""}`;
        li.innerHTML = `<a class="page-link" href="#">${p}</a>`;
        li.addEventListener("click", (e) => {
            e.preventDefault();
            currentPage = p;
            renderTable();
        });
        ul.appendChild(li);
    }

    const nextLi = document.createElement("li");
    nextLi.className = `page-item ${currentPage === totalPages ? "disabled" : ""}`;
    nextLi.innerHTML = `<a class="page-link" href="#">Next</a>`;
    nextLi.addEventListener("click", (e) => {
        e.preventDefault();
        if (currentPage < totalPages) { currentPage++; renderTable(); }
    });
    ul.appendChild(nextLi);
}

// Download template Excel untuk format import
function downloadImportTemplate() {
    if (typeof XLSX === "undefined") {
        showAlert("error", "Library Excel (SheetJS) belum termuat.");
        return;
    }
    const sampleRows = [
        { username: "2026001", password: "123", role: "siswa" },
        { username: "2026002", password: "123", role: "siswa" }
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Format_Import_Siswa");
    XLSX.writeFile(wb, "format_import_login_siswa.xlsx");
}

// Eksekusi Import dari file Excel ke tabel sys_login
async function handleImportExcel() {
    if (typeof XLSX === "undefined") {
        showAlert("error", "Library Excel (SheetJS) belum termuat.");
        return;
    }

    const fileInput = document.getElementById("inputImportExcelFile");
    const file = fileInput?.files?.[0];
    if (!file) {
        showAlert("error", "Silakan pilih file Excel (.xlsx / .xls / .csv) terlebih dahulu.");
        return;
    }

    const btnImport = document.getElementById("btnExecuteImport");
    if (btnImport) {
        btnImport.disabled = true;
        btnImport.innerHTML = `<i class="fa-solid fa-spinner fa-spin me-1"></i>Memproses...`;
    }

    try {
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: "array" });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const rawRows = XLSX.utils.sheet_to_json(firstSheet, { defval: "" });

        if (!rawRows || rawRows.length === 0) {
            throw new Error("File Excel kosong atau tidak memiliki baris data.");
        }

        const recordsMap = new Map();
        rawRows.forEach((row) => {
            const norm = {};
            Object.keys(row).forEach((k) => {
                norm[String(k).trim().toLowerCase()] = row[k];
            });

            const username = String(norm.username ?? norm.nis ?? "").trim();
            const password = String(norm.password ?? "").trim();
            const rawRole = String(norm.role ?? "siswa").trim().toLowerCase();
            const role = rawRole === "admin" ? "admin" : "siswa";

            if (username && password) {
                recordsMap.set(username, { username, password, role });
            }
        });

        const payload = Array.from(recordsMap.values());
        if (payload.length === 0) {
            throw new Error("Tidak ditemukan baris valid. Pastikan terdapat kolom 'username' dan 'password'.");
        }

        const { error } = await supabaseClient
            .from("sys_login")
            .upsert(payload, { onConflict: "username" });

        if (error) throw error;

        if (fileInput) fileInput.value = "";
        showAlert("success", `Berhasil mengimport ${payload.length} data akun login siswa.`);
        await loadData();
    } catch (err) {
        console.error("[IMPORT EXCEL SISWA]", err);
        showAlert("error", `Gagal import Excel: ${err.message}`);
    } finally {
        if (btnImport) {
            btnImport.disabled = false;
            btnImport.innerHTML = `<i class="fa-solid fa-upload me-1"></i>Import`;
        }
    }
}

// Export data ke file Excel (.xlsx)
function exportToExcel() {
    if (typeof XLSX === "undefined") {
        showAlert("error", "Library Excel (SheetJS) belum termuat.");
        return;
    }
    const rows = getFilteredRows();
    if (rows.length === 0) {
        showAlert("error", "Tidak ada data untuk diexport.");
        return;
    }

    const exportData = rows.map((r, idx) => ({
        No: idx + 1,
        "Username (NIS)": r.username || "",
        Password: r.password || "",
        Role: r.role || "siswa"
    }));

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Data_Login_Siswa");
    XLSX.writeFile(wb, "data_login_siswa.xlsx");
}

// Export data ke file PDF (.pdf)
function exportToPdf() {
    if (!window.jspdf || !window.jspdf.jsPDF) {
        showAlert("error", "Library PDF (jsPDF) belum termuat.");
        return;
    }
    const rows = getFilteredRows();
    if (rows.length === 0) {
        showAlert("error", "Tidak ada data untuk diexport.");
        return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

    doc.setFontSize(14);
    doc.text("Daftar Akun Login Siswa", 14, 16);
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(`Dicetak pada: ${new Date().toLocaleString("id-ID")}`, 14, 22);

    const bodyRows = rows.map((r, idx) => [
        idx + 1,
        String(r.username || ""),
        String(r.password || ""),
        String(r.role || "siswa")
    ]);

    doc.autoTable({
        startY: 26,
        head: [["No", "Username (NIS)", "Password", "Role"]],
        body: bodyRows,
        styles: { fontSize: 9 },
        headStyles: { fillColor: [60, 141, 188] }
    });

    doc.save("data_login_siswa.pdf");
}

async function handleSubmit(e) {
    e.preventDefault();
    const original = document.getElementById("editOriginalUsername").value.trim();
    const username = document.getElementById("inputUsername").value.trim();
    const password = document.getElementById("inputPassword").value;
    const role = document.getElementById("inputRole").value;

    if (!username || !password) {
        showAlert("error", "Username dan password wajib diisi.");
        return;
    }

    try {
        if (original) {
            const { error } = await supabaseClient.from("sys_login").update({ username, password, role }).eq("username", original);
            if (error) throw error;
            showAlert("success", `Akun "${username}" berhasil diperbarui.`);
        } else {
            const { error } = await supabaseClient.from("sys_login").insert({ username, password, role });
            if (error) throw error;
            showAlert("success", `Akun "${username}" berhasil ditambahkan.`);
        }
        modalInstance?.hide();
        resetForm();
        await loadData();
    } catch (err) {
        console.error("[ADMIN SISWA SAVE]", err);
        showAlert("error", `Gagal menyimpan akun: ${err.message}`);
    }
}

function resetForm() {
    document.getElementById("editOriginalUsername").value = "";
    document.getElementById("inputUsername").value = "";
    document.getElementById("inputPassword").value = "";
    document.getElementById("inputRole").value = "siswa";
    document.getElementById("modalTitle").textContent = "Tambah Akun Login";
    document.getElementById("btnSubmitForm").textContent = "Simpan";
}

window.editRow = function (username) {
    const found = akunCache.find((r) => String(r.username) === String(username));
    if (!found) return;
    document.getElementById("editOriginalUsername").value = found.username;
    document.getElementById("inputUsername").value = found.username;
    document.getElementById("inputPassword").value = found.password ?? "";
    document.getElementById("inputRole").value = String(found.role || "siswa").toLowerCase() === "admin" ? "admin" : "siswa";
    document.getElementById("modalTitle").textContent = `Update Akun: ${found.username}`;
    document.getElementById("btnSubmitForm").textContent = "Update";
    modalInstance?.show();
};

window.deleteRow = async function (username) {
    if (!confirm(`Hapus akun login "${username}"?`)) return;
    try {
        const { error } = await supabaseClient.from("sys_login").delete().eq("username", username);
        if (error) throw error;
        showAlert("success", `Akun "${username}" berhasil dihapus.`);
        await loadData();
    } catch (err) {
        console.error("[ADMIN SISWA DELETE]", err);
        showAlert("error", `Gagal menghapus akun: ${err.message}`);
    }
};


