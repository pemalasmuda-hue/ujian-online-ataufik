let soalCache = [];
let currentPage = 1;
let modalInstance = null;
let importModalInstance = null;
let parsedImportRows = [];

document.addEventListener("DOMContentLoaded", async function () {
    const modalEl = document.getElementById("modalSoal");
    if (modalEl && typeof bootstrap !== "undefined") {
        modalInstance = new bootstrap.Modal(modalEl);
    }

    const importModalEl = document.getElementById("modalImportSoal");
    if (importModalEl && typeof bootstrap !== "undefined") {
        importModalInstance = new bootstrap.Modal(importModalEl);
    }

    document.getElementById("btnOpenCreateModal")?.addEventListener("click", resetForm);
    document.getElementById("btnOpenImportModal")?.addEventListener("click", resetImportForm);
    document.getElementById("soalForm")?.addEventListener("submit", handleSubmit);
    document.getElementById("importSoalForm")?.addEventListener("submit", handleImportSubmit);
    document.getElementById("importFileInput")?.addEventListener("change", handleImportFileChange);
    document.getElementById("btnDownloadCsvTemplate")?.addEventListener("click", downloadCsvTemplate);
    document.getElementById("btnDownloadDocxTemplate")?.addEventListener("click", downloadDocxTemplate);

    document.getElementById("inputLinkGambar")?.addEventListener("input", updateImageLinkPreview);
    document.getElementById("selectJenis")?.addEventListener("change", togglePgSection);
    document.getElementById("filterMapel")?.addEventListener("change", () => { currentPage = 1; renderTable(); });
    document.getElementById("pageSizeSelect")?.addEventListener("change", () => { currentPage = 1; renderTable(); });
    document.getElementById("searchInput")?.addEventListener("input", () => { currentPage = 1; renderTable(); });

    togglePgSection();
    updateImageLinkPreview();
    await loadAll();
});

function normalizeDriveImageUrl(rawUrl) {
    const url = String(rawUrl || "").trim();
    if (!url) return "";

    const matchFileId =
        url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/) ||
        url.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/) ||
        url.match(/drive\.google\.com\/uc\?.*id=([a-zA-Z0-9_-]+)/) ||
        url.match(/drive\.google\.com\/thumbnail\?.*id=([a-zA-Z0-9_-]+)/);

    if (matchFileId && matchFileId[1]) {
        return `https://lh3.googleusercontent.com/d/${matchFileId[1]}`;
    }

    return url;
}

function updateImageLinkPreview() {
    const inputEl = document.getElementById("inputLinkGambar");
    const wrapEl = document.getElementById("previewLinkGambarWrap");
    const imgEl = document.getElementById("previewLinkGambarImg");
    if (!inputEl || !wrapEl || !imgEl) return;

    const previewUrl = normalizeDriveImageUrl(inputEl.value);
    if (!previewUrl) {
        imgEl.removeAttribute("src");
        wrapEl.classList.add("d-none");
        return;
    }

    imgEl.referrerPolicy = "no-referrer";
    imgEl.src = previewUrl;
    wrapEl.classList.remove("d-none");
}

async function loadAll() {
    const tbody = document.getElementById("tableBody");
    if (tbody) tbody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-muted">Memuat data...</td></tr>`;
    try {
        await fetchMapelOptions();
        populateSelects();

        const { data, error } = await supabaseClient
            .from("m_soal")
            .select("*")
            .order("id_mapel", { ascending: true })
            .order("nomor_soal", { ascending: true });
        if (error) throw error;
        soalCache = data || [];
        renderTable();
    } catch (err) {
        console.error("[ADMIN SOAL LOAD]", err);
        showAlert("error", `Gagal memuat bank soal: ${err.message}`);
    }
}

function populateSelects() {
    const formSel = document.getElementById("selectMapel");
    const importSel = document.getElementById("importSelectMapel");
    const filterSel = document.getElementById("filterMapel");
    const prevFilter = filterSel ? filterSel.value : "";

    [formSel, importSel].forEach((sel) => {
        if (!sel) return;
        sel.innerHTML = `<option value="">-- Pilih Mapel &amp; Materi --</option>`;
        mapelListCache.forEach((m) => {
            const opt = document.createElement("option");
            opt.value = m.id_mapel;
            opt.textContent = `${m.mapel} - ${m.materi}`;
            sel.appendChild(opt);
        });
    });

    if (filterSel) {
        filterSel.innerHTML = `<option value="">Semua Mapel</option>`;
        mapelListCache.forEach((m) => {
            const opt = document.createElement("option");
            opt.value = m.id_mapel;
            opt.textContent = `${m.mapel} - ${m.materi}`;
            filterSel.appendChild(opt);
        });
        if (prevFilter) filterSel.value = prevFilter;
    }
}

function renderTable() {
    const tbody = document.getElementById("tableBody");
    if (!tbody) return;

    const filterVal = document.getElementById("filterMapel")?.value || "";
    const q = (document.getElementById("searchInput")?.value || "").trim().toLowerCase();
    const pageSize = Number(document.getElementById("pageSizeSelect")?.value) || 10;

    const filtered = soalCache.filter((r) => {
        const matchMapel = !filterVal || String(r.id_mapel) === String(filterVal);
        const matchText = !q || String(r.pertanyaan || "").toLowerCase().includes(q) || getMapelText(r.id_mapel).toLowerCase().includes(q);
        return matchMapel && matchText;
    });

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
        tbody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-muted">Tidak ada data soal.</td></tr>`;
        return;
    }

    tbody.innerHTML = "";
    pageRows.forEach((row) => {
        const jenis = String(row.jenis_soal || "pg").toLowerCase();
        const badge = jenis === "uraian"
            ? `<span class="badge text-bg-secondary">URAIAN</span>`
            : `<span class="badge text-bg-primary">PG</span>`;
        const hasGambar = Boolean(String(row.link_gambar || "").trim());
        const gambarBadge = hasGambar
            ? `<span class="badge text-bg-info text-white ms-1" title="${escapeHtml(row.link_gambar)}"><i class="fa-solid fa-image me-1"></i>Gambar</span>`
            : "";
        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td class="fw-semibold">${escapeHtml(row.nomor_soal)}.</td>
            <td>${escapeHtml(getMapelText(row.id_mapel))}</td>
            <td>${badge}</td>
            <td class="question-preview-col">${escapeHtml(row.pertanyaan)}${gambarBadge}</td>
            <td class="fw-semibold">${escapeHtml(row.kunci_jawaban || "-")}</td>
            <td>${escapeHtml(row.bobot_nilai ?? 1)}</td>
            <td>
                <button type="button" class="btn btn-info btn-sm text-white me-1" onclick="editRow(${row.id_soal})"><i class="fa-solid fa-pen-to-square me-1"></i>Update</button>
                <button type="button" class="btn btn-danger btn-sm" onclick="deleteRow(${row.id_soal})"><i class="fa-solid fa-trash me-1"></i>Delete</button>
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

function togglePgSection() {
    const jenis = document.getElementById("selectJenis")?.value || "pg";
    const sec = document.getElementById("pgSection");
    if (!sec) return;
    sec.classList.toggle("d-none", jenis !== "pg");
}

async function handleSubmit(e) {
    e.preventDefault();
    const editId = document.getElementById("editIdSoal").value.trim();
    const id_mapel = Number(document.getElementById("selectMapel").value);
    const nomor_soal = Number(document.getElementById("inputNomor").value) || 1;
    const jenis_soal = document.getElementById("selectJenis").value;
    const bobot_nilai = Number(document.getElementById("inputBobot").value) || 1;
    const pertanyaan = document.getElementById("inputPertanyaan").value.trim();
    const link_gambar = document.getElementById("inputLinkGambar")?.value.trim() || null;

    if (!id_mapel || !pertanyaan) {
        showAlert("error", "Mapel/materi dan pertanyaan wajib diisi.");
        return;
    }

    const isPG = jenis_soal === "pg";
    const kunci = document.getElementById("kunciJawaban").value.trim() || null;
    if (isPG && !kunci) {
        showAlert("error", "Kunci jawaban wajib dipilih untuk soal Pilihan Ganda.");
        return;
    }

    const payload = {
        id_mapel,
        nomor_soal,
        jenis_soal,
        pertanyaan,
        link_gambar,
        opsi_a: isPG ? (document.getElementById("opsiA").value.trim() || null) : null,
        opsi_b: isPG ? (document.getElementById("opsiB").value.trim() || null) : null,
        opsi_c: isPG ? (document.getElementById("opsiC").value.trim() || null) : null,
        opsi_d: isPG ? (document.getElementById("opsiD").value.trim() || null) : null,
        opsi_e: isPG ? (document.getElementById("opsiE").value.trim() || null) : null,
        kunci_jawaban: isPG ? kunci : null,
        bobot_nilai
    };

    try {
        if (editId) {
            const { error } = await supabaseClient.from("m_soal").update(payload).eq("id_soal", editId);
            if (error) throw error;
            showAlert("success", `Soal nomor ${nomor_soal} berhasil diperbarui.`);
        } else {
            const { error } = await supabaseClient.from("m_soal").insert(payload);
            if (error) throw error;
            showAlert("success", `Soal nomor ${nomor_soal} berhasil ditambahkan.`);
        }
        modalInstance?.hide();
        resetForm();
        await loadAll();
    } catch (err) {
        console.error("[ADMIN SOAL SAVE]", err);
        showAlert("error", `Gagal menyimpan soal: ${err.message}`);
    }
}

function resetForm() {
    document.getElementById("editIdSoal").value = "";
    document.getElementById("inputNomor").value = String((soalCache.length || 0) + 1);
    document.getElementById("selectJenis").value = "pg";
    document.getElementById("inputBobot").value = "1";
    document.getElementById("inputPertanyaan").value = "";
    if (document.getElementById("inputLinkGambar")) {
        document.getElementById("inputLinkGambar").value = "";
    }
    document.getElementById("opsiA").value = "";
    document.getElementById("opsiB").value = "";
    document.getElementById("opsiC").value = "";
    document.getElementById("opsiD").value = "";
    document.getElementById("opsiE").value = "";
    document.getElementById("kunciJawaban").value = "";
    togglePgSection();
    updateImageLinkPreview();
    document.getElementById("modalTitle").textContent = "Tambah Soal Ujian";
    document.getElementById("btnSubmitForm").textContent = "Simpan";
}

window.editRow = function (idSoal) {
    const found = soalCache.find((r) => String(r.id_soal) === String(idSoal));
    if (!found) return;
    document.getElementById("editIdSoal").value = found.id_soal;
    document.getElementById("selectMapel").value = found.id_mapel ?? "";
    document.getElementById("inputNomor").value = found.nomor_soal ?? 1;
    document.getElementById("selectJenis").value = String(found.jenis_soal || "pg").toLowerCase() === "uraian" ? "uraian" : "pg";
    document.getElementById("inputBobot").value = found.bobot_nilai ?? 1;
    document.getElementById("inputPertanyaan").value = found.pertanyaan || "";
    if (document.getElementById("inputLinkGambar")) {
        document.getElementById("inputLinkGambar").value = found.link_gambar || "";
    }
    document.getElementById("opsiA").value = found.opsi_a || "";
    document.getElementById("opsiB").value = found.opsi_b || "";
    document.getElementById("opsiC").value = found.opsi_c || "";
    document.getElementById("opsiD").value = found.opsi_d || "";
    document.getElementById("opsiE").value = found.opsi_e || "";
    document.getElementById("kunciJawaban").value = found.kunci_jawaban || "";
    togglePgSection();
    updateImageLinkPreview();
    document.getElementById("modalTitle").textContent = `Update Soal #${found.nomor_soal}`;
    document.getElementById("btnSubmitForm").textContent = "Update";
    modalInstance?.show();
};

window.deleteRow = async function (idSoal) {
    if (!confirm(`Hapus soal ID #${idSoal}?`)) return;
    try {
        const { error } = await supabaseClient.from("m_soal").delete().eq("id_soal", idSoal);
        if (error) throw error;
        showAlert("success", `Soal ID #${idSoal} berhasil dihapus.`);
        await loadAll();
    } catch (err) {
        console.error("[ADMIN SOAL DELETE]", err);
        showAlert("error", `Gagal menghapus soal: ${err.message}`);
    }
};

/* ==========================================================================
   FITUR IMPORT SOAL (.CSV & .DOCX) + DOWNLOAD TEMPLATE
   ========================================================================== */

function resetImportForm() {
    parsedImportRows = [];
    document.getElementById("importSoalForm")?.reset();
    document.getElementById("importPreviewContainer")?.classList.add("d-none");
    document.getElementById("importPreviewBody").innerHTML = "";
    document.getElementById("btnSubmitImport").disabled = true;
}

async function handleImportFileChange(e) {
    const file = e.target.files?.[0];
    parsedImportRows = [];
    const previewContainer = document.getElementById("importPreviewContainer");
    const previewBody = document.getElementById("importPreviewBody");
    const previewCount = document.getElementById("importPreviewCount");
    const submitBtn = document.getElementById("btnSubmitImport");

    previewContainer.classList.add("d-none");
    previewBody.innerHTML = "";
    submitBtn.disabled = true;

    if (!file) return;

    const ext = file.name.split(".").pop().toLowerCase();

    try {
        if (ext === "csv") {
            parsedImportRows = await parseCsvFile(file);
        } else if (ext === "docx") {
            parsedImportRows = await parseDocxFile(file);
        } else {
            alert("Format file tidak didukung. Harap gunakan file .docx atau .csv.");
            return;
        }

        if (parsedImportRows.length === 0) {
            alert("Tidak ada data soal valid yang ditemukan di dalam file. Periksa kembali format file Anda.");
            return;
        }

        previewCount.textContent = `${parsedImportRows.length} soal siap diimport`;
        parsedImportRows.forEach((row) => {
            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td>${escapeHtml(row.nomor_soal)}</td>
                <td><span class="badge ${row.jenis_soal === "uraian" ? "text-bg-secondary" : "text-bg-primary"}">${row.jenis_soal.toUpperCase()}</span></td>
                <td>${escapeHtml(row.pertanyaan)}</td>
                <td>${row.link_gambar ? `<span class="badge text-bg-info text-white">Ada</span>` : `<span class="text-muted">-</span>`}</td>
                <td class="fw-semibold">${escapeHtml(row.kunci_jawaban || "-")}</td>
                <td>${escapeHtml(row.bobot_nilai)}</td>
            `;
            previewBody.appendChild(tr);
        });

        previewContainer.classList.remove("d-none");
        submitBtn.disabled = false;
    } catch (err) {
        console.error("[IMPORT PARSE ERROR]", err);
        alert(`Gagal membaca file: ${err.message}`);
    }
}

function parseCsvFile(file) {
    return new Promise((resolve, reject) => {
        Papa.parse(file, {
            header: true,
            skipEmptyLines: true,
            complete: function (results) {
                const rows = [];
                results.data.forEach((item, idx) => {
                    const pertanyaan = (item.pertanyaan || "").trim();
                    if (!pertanyaan) return;

                    const jenis = String(item.jenis_soal || "pg").trim().toLowerCase() === "uraian" ? "uraian" : "pg";
                    const kunci = (item.kunci_jawaban || "").trim().toUpperCase();
                    const linkGambar = String(item.link_gambar || item.gambar || "").trim() || null;

                    rows.push({
                        nomor_soal: Number(item.nomor_soal) || (idx + 1),
                        jenis_soal: jenis,
                        pertanyaan: pertanyaan,
                        link_gambar: linkGambar,
                        opsi_a: jenis === "pg" ? ((item.opsi_a || "").trim() || null) : null,
                        opsi_b: jenis === "pg" ? ((item.opsi_b || "").trim() || null) : null,
                        opsi_c: jenis === "pg" ? ((item.opsi_c || "").trim() || null) : null,
                        opsi_d: jenis === "pg" ? ((item.opsi_d || "").trim() || null) : null,
                        opsi_e: jenis === "pg" ? ((item.opsi_e || "").trim() || null) : null,
                        kunci_jawaban: jenis === "pg" && ["A", "B", "C", "D", "E"].includes(kunci) ? kunci : null,
                        bobot_nilai: Number(item.bobot_nilai) || 1
                    });
                });
                resolve(rows);
            },
            error: function (err) {
                reject(err);
            }
        });
    });
}

async function parseDocxFile(file) {
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer });
    const lines = result.value
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);

    const rows = [];
    let current = null;

    const pushCurrent = () => {
        if (!current || !current.pertanyaan) return;
        const isUraian = current.jenis_soal === "uraian" || (!current.opsi_a && !current.opsi_b);
        rows.push({
            nomor_soal: current.nomor_soal,
            jenis_soal: isUraian ? "uraian" : "pg",
            pertanyaan: current.pertanyaan.trim(),
            link_gambar: current.link_gambar || null,
            opsi_a: isUraian ? null : (current.opsi_a || null),
            opsi_b: isUraian ? null : (current.opsi_b || null),
            opsi_c: isUraian ? null : (current.opsi_c || null),
            opsi_d: isUraian ? null : (current.opsi_d || null),
            opsi_e: isUraian ? null : (current.opsi_e || null),
            kunci_jawaban: isUraian ? null : (current.kunci_jawaban || null),
            bobot_nilai: current.bobot_nilai || 1
        });
    };

    lines.forEach((line) => {
        const soalMatch = line.match(/^(\d+)[\.\)]\s+(.+)$/);
        const opsiMatch = line.match(/^([A-Ea-e])[\.\)]\s+(.+)$/);
        const kunciMatch = line.match(/^Kunci\s*:\s*([A-Ea-e])/i);
        const jenisMatch = line.match(/^Jenis\s*:\s*(pg|uraian)/i);
        const bobotMatch = line.match(/^Bobot\s*:\s*([\d\.]+)/i);
        const gambarMatch = line.match(/^(?:Gambar|Link_gambar|Link Gambar)\s*:\s*(.+)$/i);

        if (soalMatch) {
            pushCurrent();
            current = {
                nomor_soal: Number(soalMatch[1]),
                pertanyaan: soalMatch[2],
                link_gambar: null,
                jenis_soal: "pg",
                opsi_a: null,
                opsi_b: null,
                opsi_c: null,
                opsi_d: null,
                opsi_e: null,
                kunci_jawaban: null,
                bobot_nilai: 1
            };
        } else if (current) {
            if (gambarMatch) {
                current.link_gambar = gambarMatch[1].trim() || null;
            } else if (opsiMatch) {
                const huruf = opsiMatch[1].toLowerCase();
                current[`opsi_${huruf}`] = opsiMatch[2].trim();
            } else if (kunciMatch) {
                current.kunci_jawaban = kunciMatch[1].toUpperCase();
            } else if (jenisMatch) {
                current.jenis_soal = jenisMatch[1].toLowerCase();
            } else if (bobotMatch) {
                current.bobot_nilai = Number(bobotMatch[1]) || 1;
            } else {
                // Baris lanjutan dari pertanyaan
                current.pertanyaan += " " + line;
            }
        }
    });

    pushCurrent();
    return rows;
}

async function handleImportSubmit(e) {
    e.preventDefault();
    const id_mapel = Number(document.getElementById("importSelectMapel").value);

    if (!id_mapel) {
        showAlert("error", "Pilih Paket Mapel & Materi tujuan import terlebih dahulu.");
        return;
    }

    if (parsedImportRows.length === 0) {
        showAlert("error", "Tidak ada soal valid untuk diimport.");
        return;
    }

    const submitBtn = document.getElementById("btnSubmitImport");
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin me-1"></i>Mengimport...`;

    try {
        const payload = parsedImportRows.map((item) => ({
            id_mapel,
            ...item
        }));

        const { error } = await supabaseClient.from("m_soal").insert(payload);
        if (error) throw error;

        importModalInstance?.hide();
        resetImportForm();
        showAlert("success", `Berhasil mengimport ${payload.length} soal ke bank soal.`);
        await loadAll();
    } catch (err) {
        console.error("[IMPORT INSERT ERROR]", err);
        showAlert("error", `Gagal mengimport soal: ${err.message}`);
    } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `<i class="fa-solid fa-upload me-1"></i>Mulai Import`;
    }
}

function downloadCsvTemplate() {
    const csvContent = [
        "nomor_soal,jenis_soal,pertanyaan,link_gambar,opsi_a,opsi_b,opsi_c,opsi_d,opsi_e,kunci_jawaban,bobot_nilai",
        '1,pg,"Ibu kota negara Indonesia adalah...",https://drive.google.com/file/d/FILE_ID/view?usp=sharing,Bandung,Surabaya,Jakarta,Medan,Makassar,C,1',
        '2,pg,"Hasil dari 15 + 25 adalah...",,30,35,40,45,50,C,1',
        '3,uraian,"Jelaskan pengertian fotosintesis secara singkat!",,,,,,,5'
    ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "template-import-soal.csv";
    a.click();
    URL.revokeObjectURL(url);
}

async function downloadDocxTemplate() {
    if (typeof window.docx === "undefined") {
        alert("Library pembuat DOCX belum termuat. Periksa koneksi internet Anda.");
        return;
    }

    const { Document, Packer, Paragraph, TextRun } = window.docx;

    const lines = [
        "1. Ibu kota negara Indonesia adalah...",
        "Gambar: https://drive.google.com/file/d/FILE_ID/view?usp=sharing",
        "A. Bandung",
        "B. Surabaya",
        "C. Jakarta",
        "D. Medan",
        "E. Makassar",
        "Kunci: C",
        "Bobot: 1",
        "",
        "2. Hasil dari 15 + 25 adalah...",
        "A. 30",
        "B. 35",
        "C. 40",
        "D. 45",
        "E. 50",
        "Kunci: C",
        "Bobot: 1",
        "",
        "3. Jelaskan pengertian fotosintesis secara singkat!",
        "Jenis: uraian",
        "Bobot: 5"
    ];

    const doc = new Document({
        sections: [
            {
                children: lines.map((text) => new Paragraph({ children: [new TextRun(text)] }))
            }
        ]
    });

    const blob = await Packer.toBlob(doc);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "template-import-soal.docx";
    a.click();
    URL.revokeObjectURL(url);
}
