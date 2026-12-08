let materiCache = [];
let selectedIds = new Set();
let currentPage = 1;
let modalInstance = null;

document.addEventListener("DOMContentLoaded", async function () {
    const modalEl = document.getElementById("modalMateri");
    if (modalEl && typeof bootstrap !== "undefined") {
        modalInstance = new bootstrap.Modal(modalEl);
    }

    document.getElementById("btnOpenCreateModal")?.addEventListener("click", resetForm);
    document.getElementById("materiForm")?.addEventListener("submit", handleSubmit);
    document.getElementById("pageSizeSelect")?.addEventListener("change", () => { currentPage = 1; renderTable(); });
    document.getElementById("searchInput")?.addEventListener("input", () => { currentPage = 1; renderTable(); });

    // Checkbox pilih semua
    document.getElementById("selectAllCheckbox")?.addEventListener("change", handleSelectAll);

    // Tombol Enable / Disable massal
    document.getElementById("btnBulkEnable")?.addEventListener("click", () => bulkSetEnabled(true));
    document.getElementById("btnBulkDisable")?.addEventListener("click", () => bulkSetEnabled(false));

    await loadData();
});

// Normalisasi status aktif/enabled dari field database (mendukung is_aktif / is_enabled / aktif)
function isMapelEnabled(row) {
    if (typeof row?.is_aktif === "boolean") return row.is_aktif;
    if (typeof row?.is_enabled === "boolean") return row.is_enabled;
    if (typeof row?.aktif === "boolean") return row.aktif;
    if (row?.is_aktif !== undefined && row?.is_aktif !== null) {
        return row.is_aktif === true || row.is_aktif === 1 || String(row.is_aktif).toLowerCase() === "true";
    }
    return true; // Default aktif jika kolom belum diset
}

async function loadData() {
    const tbody = document.getElementById("tableBody");
    if (tbody) tbody.innerHTML = `<tr><td colspan="9" class="text-center py-4 text-muted">Memuat data...</td></tr>`;
    try {
        materiCache = await fetchMapelOptions();
        const validIds = new Set(materiCache.map((m) => String(m.id_mapel)));
        selectedIds = new Set(Array.from(selectedIds).filter((id) => validIds.has(id)));
        renderTable();
        syncBulkToolbar();
    } catch (err) {
        console.error("[ADMIN MATERI LOAD]", err);
        showAlert("error", `Gagal memuat data mapel: ${err.message}`);
    }
}

function getFilteredRows() {
    const q = (document.getElementById("searchInput")?.value || "").trim().toLowerCase();
    return materiCache.filter((r) => {
        if (!q) return true;
        const statusLabel = isMapelEnabled(r) ? "enabled aktif" : "disabled nonaktif";
        return (
            String(r.kode_mapel || "").toLowerCase().includes(q) ||
            String(r.mapel || "").toLowerCase().includes(q) ||
            String(r.materi || "").toLowerCase().includes(q) ||
            String(r.kategori || "").toLowerCase().includes(q) ||
            statusLabel.includes(q)
        );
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
        tbody.innerHTML = `<tr><td colspan="9" class="text-center py-4 text-muted">Tidak ada data ditemukan.</td></tr>`;
        syncSelectAllState(pageRows);
        return;
    }

    tbody.innerHTML = "";
    pageRows.forEach((row, i) => {
        const idStr = String(row.id_mapel);
        const checked = selectedIds.has(idStr) ? "checked" : "";
        const enabled = isMapelEnabled(row);

        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td class="text-center">
                <input type="checkbox" class="form-check-input row-select-cb" data-id="${escapeHtml(idStr)}" ${checked} onchange="toggleRowSelect('${escapeHtml(idStr)}', this.checked)">
            </td>
            <td>${startIdx + i + 1}.</td>
            <td>${escapeHtml(row.kode_mapel || "-")}</td>
            <td class="fw-semibold">${escapeHtml(row.mapel || "-")}</td>
            <td>${escapeHtml(row.materi || "-")}</td>
            <td>${escapeHtml(row.kategori || "-")}</td>
            <td>${escapeHtml(row.durasi_menit ?? 90)} mnt</td>
            <td>
                <div class="form-check form-switch m-0 d-flex align-items-center gap-2">
                    <input class="form-check-input" type="checkbox" role="switch" id="switchMapel_${escapeHtml(idStr)}" ${enabled ? "checked" : ""} onchange="toggleSingleEnabled(${row.id_mapel}, this.checked)">
                    <label class="form-check-label small fw-semibold ${enabled ? "text-success" : "text-secondary"}" for="switchMapel_${escapeHtml(idStr)}">
                        ${enabled ? "Enabled" : "Disabled"}
                    </label>
                </div>
            </td>
            <td>
                <button type="button" class="btn btn-info btn-sm text-white me-1" onclick="editRow(${row.id_mapel})"><i class="fa-solid fa-pen-to-square me-1"></i>Update</button>
                <button type="button" class="btn btn-danger btn-sm" onclick="deleteRow(${row.id_mapel})"><i class="fa-solid fa-trash me-1"></i>Delete</button>
            </td>
        `;
        tbody.appendChild(tr);
    });

    syncSelectAllState(pageRows);
}

function syncSelectAllState(pageRows) {
    const selectAllEl = document.getElementById("selectAllCheckbox");
    if (!selectAllEl) return;

    if (!pageRows || pageRows.length === 0) {
        selectAllEl.checked = false;
        selectAllEl.indeterminate = false;
        return;
    }

    const pageIds = pageRows.map((r) => String(r.id_mapel));
    const checkedCount = pageIds.filter((id) => selectedIds.has(id)).length;

    selectAllEl.checked = checkedCount === pageIds.length;
    selectAllEl.indeterminate = checkedCount > 0 && checkedCount < pageIds.length;
}

function handleSelectAll(e) {
    const isChecked = Boolean(e.target.checked);
    const pageSize = Number(document.getElementById("pageSizeSelect")?.value) || 10;
    const filtered = getFilteredRows();
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    if (currentPage > totalPages) currentPage = totalPages;
    const startIdx = (currentPage - 1) * pageSize;
    const pageRows = filtered.slice(startIdx, startIdx + pageSize);

    pageRows.forEach((row) => {
        const idStr = String(row.id_mapel);
        if (isChecked) selectedIds.add(idStr);
        else selectedIds.delete(idStr);
    });

    renderTable();
    syncBulkToolbar();
}

window.toggleRowSelect = function (idStr, isChecked) {
    if (isChecked) selectedIds.add(String(idStr));
    else selectedIds.delete(String(idStr));

    const pageSize = Number(document.getElementById("pageSizeSelect")?.value) || 10;
    const filtered = getFilteredRows();
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    if (currentPage > totalPages) currentPage = totalPages;
    const startIdx = (currentPage - 1) * pageSize;
    const pageRows = filtered.slice(startIdx, startIdx + pageSize);

    syncSelectAllState(pageRows);
    syncBulkToolbar();
};

function syncBulkToolbar() {
    const group = document.getElementById("bulkActionGroup");
    const badge = document.getElementById("selectedCountBadge");
    const count = selectedIds.size;

    if (badge) badge.textContent = String(count);
    if (group) group.classList.toggle("d-none", count === 0);
}

// Ubah status Disable / Enable per baris
window.toggleSingleEnabled = async function (idMapel, enabled) {
    try {
        const { error } = await supabaseClient
            .from("m_mapel")
            .update({ is_aktif: Boolean(enabled) })
            .eq("id_mapel", idMapel);
        if (error) throw error;

        materiCache = materiCache.map((m) =>
            String(m.id_mapel) === String(idMapel) ? { ...m, is_aktif: Boolean(enabled) } : m
        );
        renderTable();
        showAlert("success", `Mapel #${idMapel} berhasil di-${enabled ? "Enable" : "Disable"}.`);
    } catch (err) {
        console.error("[TOGGLE ENABLE MATERI]", err);
        showAlert("error", `Gagal mengubah status mapel: ${err.message}`);
        await loadData();
    }
};

// Ubah status Disable / Enable massal untuk baris yang dipilih
async function bulkSetEnabled(enabled) {
    const ids = Array.from(selectedIds).map((id) => Number(id));
    if (ids.length === 0) return;

    try {
        const { error } = await supabaseClient
            .from("m_mapel")
            .update({ is_aktif: Boolean(enabled) })
            .in("id_mapel", ids);
        if (error) throw error;

        const idSet = new Set(ids.map(String));
        materiCache = materiCache.map((m) =>
            idSet.has(String(m.id_mapel)) ? { ...m, is_aktif: Boolean(enabled) } : m
        );
        renderTable();
        showAlert("success", `${ids.length} mapel terpilih berhasil di-${enabled ? "Enable" : "Disable"}.`);
    } catch (err) {
        console.error("[BULK ENABLE MATERI]", err);
        showAlert("error", `Gagal memperbarui status massal: ${err.message}`);
        await loadData();
    }
}

function renderPagination(totalPages) {
    const ul = document.getElementById("paginationList");
    if (!ul) return;
    ul.innerHTML = "";

    const prevLi = document.createElement("li");
    prevLi.className = `page-item ${currentPage === 1 ? "disabled" : ""}`;
    prevLi.innerHTML = `<a class="page-link" href="#">Previous</a>`;
    prevLi.addEventListener("click", (e) => { e.preventDefault(); if (currentPage > 1) { currentPage--; renderTable(); } });
    ul.appendChild(prevLi);

    for (let p = 1; p <= totalPages; p++) {
        const li = document.createElement("li");
        li.className = `page-item ${p === currentPage ? "active" : ""}`;
        li.innerHTML = `<a class="page-link" href="#">${p}</a>`;
        li.addEventListener("click", (e) => { e.preventDefault(); currentPage = p; renderTable(); });
        ul.appendChild(li);
    }

    const nextLi = document.createElement("li");
    nextLi.className = `page-item ${currentPage === totalPages ? "disabled" : ""}`;
    nextLi.innerHTML = `<a class="page-link" href="#">Next</a>`;
    nextLi.addEventListener("click", (e) => { e.preventDefault(); if (currentPage < totalPages) { currentPage++; renderTable(); } });
    ul.appendChild(nextLi);
}

async function handleSubmit(e) {
    e.preventDefault();
    const editId = document.getElementById("editIdMapel").value.trim();
    const isAktifVal = document.getElementById("selectStatusAktif").value === "true";
    const payload = {
        kode_mapel: document.getElementById("inputKode").value.trim() || null,
        mapel: document.getElementById("inputMapel").value.trim(),
        materi: document.getElementById("inputMateri").value.trim(),
        kategori: document.getElementById("inputKategori").value.trim() || null,
        durasi_menit: Number(document.getElementById("inputDurasi").value) || 90,
        is_aktif: isAktifVal
    };

    if (!payload.mapel || !payload.materi) {
        showAlert("error", "Mata pelajaran dan materi wajib diisi.");
        return;
    }

    try {
        if (editId) {
            const { error } = await supabaseClient.from("m_mapel").update(payload).eq("id_mapel", editId);
            if (error) throw error;
            showAlert("success", `Mapel "${payload.mapel} - ${payload.materi}" berhasil diperbarui.`);
        } else {
            const { error } = await supabaseClient.from("m_mapel").insert(payload);
            if (error) throw error;
            showAlert("success", `Mapel "${payload.mapel} - ${payload.materi}" berhasil ditambahkan.`);
        }
        modalInstance?.hide();
        resetForm();
        await loadData();
    } catch (err) {
        console.error("[ADMIN MATERI SAVE]", err);
        showAlert("error", `Gagal menyimpan mapel: ${err.message}`);
    }
}

function resetForm() {
    document.getElementById("editIdMapel").value = "";
    document.getElementById("inputKode").value = "";
    document.getElementById("inputMapel").value = "";
    document.getElementById("inputMateri").value = "";
    document.getElementById("inputKategori").value = "";
    document.getElementById("inputDurasi").value = "90";
    document.getElementById("selectStatusAktif").value = "true";
    document.getElementById("modalTitle").textContent = "Tambah Mapel & Materi";
    document.getElementById("btnSubmitForm").textContent = "Simpan";
}

window.editRow = function (idMapel) {
    const found = materiCache.find((r) => String(r.id_mapel) === String(idMapel));
    if (!found) return;
    document.getElementById("editIdMapel").value = found.id_mapel;
    document.getElementById("inputKode").value = found.kode_mapel || "";
    document.getElementById("inputMapel").value = found.mapel || "";
    document.getElementById("inputMateri").value = found.materi || "";
    document.getElementById("inputKategori").value = found.kategori || "";
    document.getElementById("inputDurasi").value = found.durasi_menit ?? 90;
    document.getElementById("selectStatusAktif").value = isMapelEnabled(found) ? "true" : "false";
    document.getElementById("modalTitle").textContent = `Update Mapel #${found.id_mapel}`;
    document.getElementById("btnSubmitForm").textContent = "Update";
    modalInstance?.show();
};

window.deleteRow = async function (idMapel) {
    if (!confirm(`Hapus mapel ID #${idMapel}?`)) return;
    try {
        const { error } = await supabaseClient.from("m_mapel").delete().eq("id_mapel", idMapel);
        if (error) throw error;
        selectedIds.delete(String(idMapel));
        showAlert("success", `Mapel ID #${idMapel} berhasil dihapus.`);
        await loadData();
    } catch (err) {
        console.error("[ADMIN MATERI DELETE]", err);
        showAlert("error", `Gagal menghapus mapel: ${err.message}`);
    }
};
