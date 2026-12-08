// CRUD & Import CSV Data Master Siswa (tabel: m_siswa)
// Field: nis (varchar), nama_lengkap (varchar), no_absen (varchar), kelas (varchar)

let siswaMasterCache = [];
let currentPage = 1;
let modalSiswaInstance = null;
let modalImportCsvInstance = null;
let parsedSiswaCsvRows = [];

document.addEventListener("DOMContentLoaded", async function () {
    const modalEl = document.getElementById("modalSiswa");
    if (modalEl && typeof bootstrap !== "undefined") {
        modalSiswaInstance = new bootstrap.Modal(modalEl);
    }

    const importModalEl = document.getElementById("modalImportCsvSiswa");
    if (importModalEl && typeof bootstrap !== "undefined") {
        modalImportCsvInstance = new bootstrap.Modal(importModalEl);
    }

    document.getElementById("btnOpenCreateSiswaModal")?.addEventListener("click", resetSiswaForm);
    document.getElementById("btnOpenImportCsvModal")?.addEventListener("click", resetImportCsvForm);
    document.getElementById("siswaForm")?.addEventListener("submit", handleSiswaSubmit);
    document.getElementById("importCsvSiswaForm")?.addEventListener("submit", handleImportCsvSubmit);
    document.getElementById("importCsvFileInput")?.addEventListener("change", handleCsvFileChange);
    document.getElementById("btnDownloadCsvSiswaTemplate")?.addEventListener("click", downloadCsvSiswaTemplate);

    document.getElementById("filterKelas")?.addEventListener("change", () => {
        currentPage = 1;
        renderSiswaTable();
    });
    document.getElementById("pageSizeSelect")?.addEventListener("change", () => {
        currentPage = 1;
        renderSiswaTable();
    });
    document.getElementById("searchInput")?.addEventListener("input", () => {
        currentPage = 1;
        renderSiswaTable();
    });

    await loadSiswaMaster();
});

async function loadSiswaMaster() {
    const tbody = document.getElementById("tableBody");
    if (tbody) {
        tbody.innerHTML = `<tr><td colspan="6" class="text-center py-4 text-muted">Memuat data siswa...</td></tr>`;
    }

    try {
        const { data, error } = await supabaseClient
            .from("m_siswa")
            .select("nis, nama_lengkap, no_absen, kelas")
            .order("kelas", { ascending: true })
            .order("no_absen", { ascending: true })
            .order("nis", { ascending: true });

        if (error) throw error;

        siswaMasterCache = Array.isArray(data) ? data : [];
        populateKelasFilter();
        renderSiswaTable();
    } catch (err) {
        console.error("[ADMIN TAMBAHSISWA LOAD]", err);
        showAlert("error", `Gagal memuat data siswa (m_siswa): ${err.message}`);
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="6" class="text-center py-4 text-danger">Gagal memuat data.</td></tr>`;
        }
    }
}

function populateKelasFilter() {
    const filterEl = document.getElementById("filterKelas");
    if (!filterEl) return;

    const prevValue = filterEl.value;
    const kelasSet = new Set(
        siswaMasterCache
            .map((item) => String(item.kelas || "").trim())
            .filter((k) => k.length > 0)
    );

    const sortedKelas = Array.from(kelasSet).sort((a, b) => a.localeCompare(b, "id", { numeric: true }));
    filterEl.innerHTML = `<option value="">Semua Kelas</option>`;
    sortedKelas.forEach((kelasName) => {
        const opt = document.createElement("option");
        opt.value = kelasName;
        opt.textContent = kelasName;
        filterEl.appendChild(opt);
    });

    if (prevValue && sortedKelas.includes(prevValue)) {
        filterEl.value = prevValue;
    }
}

function renderSiswaTable() {
    const tbody = document.getElementById("tableBody");
    if (!tbody) return;

    const filterKelas = (document.getElementById("filterKelas")?.value || "").trim();
    const keyword = (document.getElementById("searchInput")?.value || "").trim().toLowerCase();
    const pageSize = Number(document.getElementById("pageSizeSelect")?.value) || 10;

    const filtered = siswaMasterCache.filter((row) => {
        const matchKelas = !filterKelas || String(row.kelas || "").trim() === filterKelas;
        const matchSearch =
            !keyword ||
            String(row.nis || "").toLowerCase().includes(keyword) ||
            String(row.nama_lengkap || "").toLowerCase().includes(keyword) ||
            String(row.no_absen || "").toLowerCase().includes(keyword) ||
            String(row.kelas || "").toLowerCase().includes(keyword);
        return matchKelas && matchSearch;
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    if (currentPage > totalPages) currentPage = totalPages;

    const startIdx = (currentPage - 1) * pageSize;
    const pageRows = filtered.slice(startIdx, startIdx + pageSize);

    const infoEl = document.getElementById("tableInfoText");
    if (infoEl) {
        infoEl.textContent =
            total === 0
                ? "Showing 0 to 0 of 0 entries"
                : `Showing ${startIdx + 1} to ${Math.min(startIdx + pageSize, total)} of ${total} entries`;
    }

    renderPagination(totalPages);

    if (pageRows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" class="text-center py-4 text-muted">Tidak ada data siswa.</td></tr>`;
        return;
    }

    tbody.innerHTML = "";
    pageRows.forEach((row, index) => {
        const rowNumber = startIdx + index + 1;
        const nisSafe = encodeURIComponent(String(row.nis || ""));
        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td class="text-muted">${rowNumber}</td>
            <td class="siswa-nis-cell">${escapeHtml(row.nis)}</td>
            <td class="fw-medium">${escapeHtml(row.nama_lengkap || "-")}</td>
            <td><span class="siswa-absen-badge">${escapeHtml(row.no_absen || "-")}</span></td>
            <td><span class="siswa-kelas-badge">${escapeHtml(row.kelas || "-")}</span></td>
            <td>
                <button type="button" class="btn btn-info btn-sm text-white me-1" onclick="editSiswa('${nisSafe}')">
                    <i class="fa-solid fa-pen-to-square me-1"></i>Update
                </button>
                <button type="button" class="btn btn-danger btn-sm" onclick="deleteSiswa('${nisSafe}')">
                    <i class="fa-solid fa-trash me-1"></i>Delete
                </button>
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
        if (currentPage > 1) {
            currentPage--;
            renderSiswaTable();
        }
    });
    ul.appendChild(prevLi);

    for (let p = 1; p <= totalPages; p++) {
        const li = document.createElement("li");
        li.className = `page-item ${p === currentPage ? "active" : ""}`;
        li.innerHTML = `<a class="page-link" href="#">${p}</a>`;
        li.addEventListener("click", (e) => {
            e.preventDefault();
            currentPage = p;
            renderSiswaTable();
        });
        ul.appendChild(li);
    }

    const nextLi = document.createElement("li");
    nextLi.className = `page-item ${currentPage === totalPages ? "disabled" : ""}`;
    nextLi.innerHTML = `<a class="page-link" href="#">Next</a>`;
    nextLi.addEventListener("click", (e) => {
        e.preventDefault();
        if (currentPage < totalPages) {
            currentPage++;
            renderSiswaTable();
        }
    });
    ul.appendChild(nextLi);
}

function resetSiswaForm() {
    document.getElementById("originalNis").value = "";
    document.getElementById("inputNis").value = "";
    document.getElementById("inputNamaLengkap").value = "";
    document.getElementById("inputNoAbsen").value = "";
    document.getElementById("inputKelas").value = "";
    document.getElementById("modalSiswaTitle").textContent = "Tambah Data Siswa";
    document.getElementById("btnSubmitSiswaForm").textContent = "Simpan";
}

window.editSiswa = function (encodedNis) {
    const targetNis = decodeURIComponent(encodedNis || "");
    const found = siswaMasterCache.find((item) => String(item.nis) === targetNis);
    if (!found) return;

    document.getElementById("originalNis").value = String(found.nis || "");
    document.getElementById("inputNis").value = String(found.nis || "");
    document.getElementById("inputNamaLengkap").value = String(found.nama_lengkap || "");
    document.getElementById("inputNoAbsen").value = String(found.no_absen || "");
    document.getElementById("inputKelas").value = String(found.kelas || "");
    document.getElementById("modalSiswaTitle").textContent = `Update Data Siswa (${found.nis})`;
    document.getElementById("btnSubmitSiswaForm").textContent = "Update";
    modalSiswaInstance?.show();
};

async function handleSiswaSubmit(e) {
    e.preventDefault();

    const originalNis = document.getElementById("originalNis").value.trim();
    const nis = document.getElementById("inputNis").value.trim();
    const nama_lengkap = document.getElementById("inputNamaLengkap").value.trim();
    const no_absen = document.getElementById("inputNoAbsen").value.trim();
    const kelas = document.getElementById("inputKelas").value.trim();

    if (!nis || !nama_lengkap || !no_absen || !kelas) {
        showAlert("error", "NIS, Nama Lengkap, No. Absen, dan Kelas wajib diisi.");
        return;
    }

    const payload = {
        nis,
        nama_lengkap,
        no_absen,
        kelas
    };

    try {
        if (originalNis) {
            const { error } = await supabaseClient
                .from("m_siswa")
                .update(payload)
                .eq("nis", originalNis);
            if (error) throw error;
            showAlert("success", `Data siswa NIS ${nis} berhasil diperbarui.`);
        } else {
            const { error } = await supabaseClient
                .from("m_siswa")
                .insert(payload);
            if (error) throw error;
            showAlert("success", `Data siswa NIS ${nis} berhasil ditambahkan.`);
        }

        modalSiswaInstance?.hide();
        resetSiswaForm();
        await loadSiswaMaster();
    } catch (err) {
        console.error("[ADMIN TAMBAHSISWA SAVE]", err);
        showAlert("error", `Gagal menyimpan data siswa: ${err.message}`);
    }
}

window.deleteSiswa = async function (encodedNis) {
    const targetNis = decodeURIComponent(encodedNis || "");
    if (!targetNis) return;

    if (!confirm(`Hapus data siswa dengan NIS "${targetNis}"?`)) return;

    try {
        const { error } = await supabaseClient
            .from("m_siswa")
            .delete()
            .eq("nis", targetNis);
        if (error) throw error;

        showAlert("success", `Data siswa NIS ${targetNis} berhasil dihapus.`);
        await loadSiswaMaster();
    } catch (err) {
        console.error("[ADMIN TAMBAHSISWA DELETE]", err);
        showAlert("error", `Gagal menghapus data siswa: ${err.message}`);
    }
};

/* ==========================================================================
   IMPORT CSV DATA SISWA (m_siswa)
   ========================================================================== */

function resetImportCsvForm() {
    parsedSiswaCsvRows = [];
    document.getElementById("importCsvSiswaForm")?.reset();
    document.getElementById("importCsvPreviewBox")?.classList.add("d-none");
    document.getElementById("importCsvPreviewBody").innerHTML = "";
    document.getElementById("btnSubmitImportCsv").disabled = true;
}

function handleCsvFileChange(e) {
    const file = e.target.files?.[0];
    parsedSiswaCsvRows = [];

    const previewBox = document.getElementById("importCsvPreviewBox");
    const previewBody = document.getElementById("importCsvPreviewBody");
    const countBadge = document.getElementById("importCsvCountBadge");
    const submitBtn = document.getElementById("btnSubmitImportCsv");

    previewBox.classList.add("d-none");
    previewBody.innerHTML = "";
    submitBtn.disabled = true;

    if (!file) return;

    if (typeof Papa === "undefined") {
        alert("Library PapaParse belum termuat.");
        return;
    }

    Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        transformHeader: (header) => String(header || "").trim().toLowerCase().replace(/\s+/g, "_"),
        complete: function (results) {
            const rows = [];
            (results.data || []).forEach((item) => {
                const nis = String(item.nis || "").trim();
                const nama_lengkap = String(item.nama_lengkap || item.nama || "").trim();
                const no_absen = String(item.no_absen || item.absen || "").trim();
                const kelas = String(item.kelas || item.rombel || "").trim();

                if (!nis || !nama_lengkap) return;

                rows.push({
                    nis,
                    nama_lengkap,
                    no_absen,
                    kelas
                });
            });

            parsedSiswaCsvRows = rows;

            if (parsedSiswaCsvRows.length === 0) {
                alert("Tidak ada baris valid ditemukan. Pastikan CSV memiliki kolom: nis, nama_lengkap, no_absen, kelas.");
                return;
            }

            countBadge.textContent = `${parsedSiswaCsvRows.length} data siswa siap diimport`;
            parsedSiswaCsvRows.forEach((row) => {
                const tr = document.createElement("tr");
                tr.innerHTML = `
                    <td class="fw-semibold">${escapeHtml(row.nis)}</td>
                    <td>${escapeHtml(row.nama_lengkap)}</td>
                    <td>${escapeHtml(row.no_absen || "-")}</td>
                    <td>${escapeHtml(row.kelas || "-")}</td>
                `;
                previewBody.appendChild(tr);
            });

            previewBox.classList.remove("d-none");
            submitBtn.disabled = false;
        },
        error: function (err) {
            console.error("[CSV PARSE ERROR]", err);
            alert(`Gagal membaca file CSV: ${err.message}`);
        }
    });
}

async function handleImportCsvSubmit(e) {
    e.preventDefault();

    if (parsedSiswaCsvRows.length === 0) {
        showAlert("error", "Pilih file CSV dengan data siswa valid terlebih dahulu.");
        return;
    }

    const submitBtn = document.getElementById("btnSubmitImportCsv");
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin me-1"></i>Mengimport...`;

    try {
        const { error } = await supabaseClient
            .from("m_siswa")
            .upsert(parsedSiswaCsvRows, { onConflict: "nis" });

        if (error) throw error;

        modalImportCsvInstance?.hide();
        resetImportCsvForm();
        showAlert("success", `Berhasil mengimport ${parsedSiswaCsvRows.length} data siswa ke m_siswa.`);
        await loadSiswaMaster();
    } catch (err) {
        console.error("[IMPORT CSV ERROR]", err);
        showAlert("error", `Gagal mengimport CSV siswa: ${err.message}`);
    } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `<i class="fa-solid fa-upload me-1"></i>Mulai Import CSV`;
    }
}

function downloadCsvSiswaTemplate() {
    const csvLines = [
        "nis,nama_lengkap,no_absen,kelas",
        '2026001,"Ahmad Pratama",01,"X TKJ 1"',
        '2026002,"Budi Santoso",02,"X TKJ 1"',
        '2026003,"Citra Lestari",03,"X TKJ 2"'
    ];

    const blob = new Blob([csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "template-data-siswa.csv";
    a.click();
    URL.revokeObjectURL(url);
}
