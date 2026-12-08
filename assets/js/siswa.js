// Logika halaman Konfirmasi Data Siswa (siswa.html)
let daftarMapelAll = [];

document.addEventListener("DOMContentLoaded", async function () {
    const session = typeof requireStudent === "function" ? requireStudent() : null;
    if (!session) return;

    renderLoginMeta(session);
    await loadBiodataSiswa(session);
    await loadDaftarUjian();

    const selectEl = document.getElementById("pilihKodeUjian");
    if (selectEl) {
        selectEl.addEventListener("change", handleMapelSelectionChange);
    }

    const btnMulai = document.getElementById("btnMulaiUjian");
    if (btnMulai) {
        btnMulai.addEventListener("click", handleMulaiUjian);
    }
});

function renderLoginMeta(session) {
    const dateEl = document.getElementById("txtLoginDate");
    if (dateEl) {
        dateEl.textContent = new Date().toLocaleString("id-ID", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        });
    }

    const nisEl = document.getElementById("resNis");
    const namaEl = document.getElementById("resNama");
    const avatarEl = document.getElementById("avatarInitials");

    const nisFallback = session.username || "-";
    const namaFallback = session.nama || session.username || "Siswa";

    if (nisEl) nisEl.textContent = nisFallback;
    if (namaEl) namaEl.textContent = namaFallback;
    if (avatarEl) {
        avatarEl.textContent = getInitials(namaFallback);
    }
}

function getInitials(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "--";
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

async function loadBiodataSiswa(session) {
    const nis = String(session.username || "").trim();
    if (!nis) return;

    try {
        const { data, error } = await supabaseClient
            .from("m_siswa")
            .select("*")
            .eq("nis", nis)
            .maybeSingle();

        if (error) {
            console.warn("[BIODATA SISWA]", error.message);
            return;
        }

        if (data) {
            const nama = data.nama || data.nama_lengkap || session.username || "-";
            const absen = data.no_absen ?? data.absen ?? "-";
            const kelas = data.kelas || data.rombel || "-";

            const resNis = document.getElementById("resNis");
            const resNama = document.getElementById("resNama");
            const resAbsen = document.getElementById("resAbsen");
            const resKelas = document.getElementById("resKelas");
            const avatarEl = document.getElementById("avatarInitials");

            if (resNis) resNis.textContent = data.nis || nis;
            if (resNama) resNama.textContent = nama;
            if (resAbsen) resAbsen.textContent = absen;
            if (resKelas) resKelas.textContent = kelas;
            if (avatarEl) avatarEl.textContent = getInitials(nama);
        }
    } catch (err) {
        console.error("[LOAD BIODATA SISWA]", err);
    }
}

// Menentukan apakah mapel benar-benar aktif (true)
function isMapelAktif(row) {
    if (!row || typeof row !== "object") return false;
    if (typeof row.is_aktif === "boolean") return row.is_aktif === true;
    if (typeof row.is_enabled === "boolean") return row.is_enabled === true;
    if (typeof row.aktif === "boolean") return row.aktif === true;

    const rawVal = row.is_aktif ?? row.is_enabled ?? row.aktif;
    if (rawVal === undefined || rawVal === null) return false;
    if (typeof rawVal === "number") return rawVal === 1;
    return ["true", "1", "aktif", "active", "enabled"].includes(String(rawVal).trim().toLowerCase());
}

async function loadDaftarUjian() {
    const selectEl = document.getElementById("pilihKodeUjian");
    const btnMulai = document.getElementById("btnMulaiUjian");
    if (!selectEl) return;

    selectEl.innerHTML = `<option value="">Memuat daftar ujian...</option>`;
    selectEl.disabled = true;
    if (btnMulai) btnMulai.disabled = true;

    try {
        const { data, error } = await supabaseClient
            .from("m_mapel")
            .select("*")
            .order("id_mapel", { ascending: true });

        if (error) throw error;

        daftarMapelAll = Array.isArray(data) ? data : [];

        // Filter ketat: hanya mapel dengan status aktif (true) yang masuk ke pilihan
        const mapelAktifList = daftarMapelAll.filter((m) => isMapelAktif(m));

        selectEl.innerHTML = `<option value="">-- Pilih Mata Pelajaran / Paket Ujian --</option>`;

        if (mapelAktifList.length === 0) {
            selectEl.innerHTML = `<option value="">Belum ada mapel aktif tersedia</option>`;
            selectEl.disabled = true;
            if (btnMulai) btnMulai.disabled = true;
            setStatusMessage("warning", "Saat ini belum ada mata pelajaran atau paket ujian yang diaktifkan.");
            return;
        }

        mapelAktifList.forEach((m) => {
            const opt = document.createElement("option");
            opt.value = m.id_mapel;
            const durasi = m.durasi_menit ?? 90;
            opt.textContent = `${m.mapel} - ${m.materi} (${durasi} mnt)`;
            selectEl.appendChild(opt);
        });

        selectEl.disabled = false;
        if (btnMulai) btnMulai.disabled = false;
        clearStatusMessage();
    } catch (err) {
        console.error("[LOAD DAFTAR UJIAN]", err);
        selectEl.innerHTML = `<option value="">Gagal memuat daftar ujian</option>`;
        selectEl.disabled = true;
        if (btnMulai) btnMulai.disabled = true;
        setStatusMessage("error", `Gagal memuat daftar ujian: ${err.message}`);
    }
}

function handleMapelSelectionChange() {
    clearStatusMessage();
}

function handleMulaiUjian() {
    const selectEl = document.getElementById("pilihKodeUjian");
    const selectedId = selectEl ? selectEl.value : "";

    if (!selectedId) {
        setStatusMessage("warning", "Paket mata pelajaran belum dipilih. Silakan pilih mapel terlebih dahulu.");
        return;
    }

    const found = daftarMapelAll.find((m) => String(m.id_mapel) === String(selectedId));
    if (!found || !isMapelAktif(found)) {
        setStatusMessage("warning", "Mapel ini tidak aktif atau sudah tidak tersedia.");
        loadDaftarUjian();
        return;
    }

    sessionStorage.setItem("ujian_paket_aktif", JSON.stringify(found));
    localStorage.setItem("cbt_selected_mapel", JSON.stringify(found));
    localStorage.setItem("selectedMapel", JSON.stringify(found));
    window.location.href = `ujian.html?id_mapel=${encodeURIComponent(found.id_mapel)}`;
}

function setStatusMessage(type, message) {
    const box = document.getElementById("siswaStatusBox");
    if (!box) return;
    box.className = `status-box show status-${type}`;
    box.textContent = message;
}

function clearStatusMessage() {
    const box = document.getElementById("siswaStatusBox");
    if (!box) return;
    box.className = "status-box";
    box.textContent = "";
}
