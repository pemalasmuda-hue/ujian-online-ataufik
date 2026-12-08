// Logika Halaman Lembar Ujian CBT (ujian.html) - Versi Lengkap
// - Dukungan field link_gambar (termasuk konversi otomatis link Google Drive + fallback gambar/gambar_soal/<img>)
// - Pengacakan urutan soal antar siswa (Fisher-Yates + konsisten per sesi NIS & paket, acak ulang saat reset)
// - Kompatibel dengan skema t_jawaban_siswa (int8) & t_nilai_siswa (int8 + timestampz)
// - Sistem Anti-Kecurangan (Fullscreen, deteksi pindah tab/blur/resize/pop-up AI & auto-reset jawaban)

let examQuestions = [];
let currentQuestionIdx = 0;
let userAnswers = {};
let totalSeconds = 5400; // Default 90 menit (5400 detik)
let timerInterval = null;
let activeSession = null;
let activePaket = null;

// Status pengawasan anti-kecurangan
let isExamActive = false;
let isResettingExam = false;
let resetCount = 0;
let windowMonitorInterval = null;

document.addEventListener("DOMContentLoaded", async function () {
    activeSession = typeof requireAuth === "function" ? requireAuth() : null;
    if (!activeSession) return;

    setupAntiCheatListeners();
    await renderParticipantHeader();

    // 1. Ambil paket ujian aktif dari sessionStorage, localStorage, atau parameter URL (?id_mapel=)
    activePaket = await resolveActivePaket();

    if (!activePaket || (!activePaket.id_mapel && !activePaket.mapel)) {
        alert("Paket mata pelajaran belum dipilih. Silakan pilih mapel terlebih dahulu.");
        window.location.replace("siswa.html");
        return;
    }

    // Simpan kembali ke sessionStorage agar konsisten jika halaman di-refresh
    sessionStorage.setItem("ujian_paket_aktif", JSON.stringify(activePaket));

    const durasiMenit = Number(activePaket.durasi_menit) || 90;
    totalSeconds = durasiMenit * 60;
    updateTimerDisplay();

    const mataUjianEl = document.getElementById("cbtMataUjian");
    if (mataUjianEl) {
        const kodeLabel = activePaket.kode_mapel ? `[${activePaket.kode_mapel}] ` : "";
        const materiLabel = activePaket.materi ? ` - ${activePaket.materi}` : "";
        mataUjianEl.textContent = `${kodeLabel}${activePaket.mapel || "Ujian"}${materiLabel}`;
    }

    await loadQuestionsFromSupabase();
    if (examQuestions.length > 0) {
        isExamActive = true;
        startTimer();
        showSecurityOverlay(
            "Mulai Mode Ujian Terkunci",
            "Klik tombol di bawah untuk mengaktifkan layar penuh. Jika Anda membuka tab baru, berpindah aplikasi, split-screen, atau membuka pop-up ChatGPT/Gemini, seluruh jawaban akan dihapus otomatis dan ujian diulang dari nomor 1."
        );
    }
});

// ============================================================================
// PENGACAKAN SOAL ANTAR SISWA (FISHER-YATES + KONSISTENSI SESI)
// ============================================================================

function shuffleArray(list) {
    const arr = Array.isArray(list) ? [...list] : [];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

function getQuestionOrderStorageKey() {
    const nis = String(activeSession?.nis || activeSession?.username || "siswa").trim();
    const kodePaket = getPaketIdentifier() || "paket";
    return `cbt_soal_order_${nis}_${kodePaket}`;
}

function applyShuffledQuestionOrder(soalList, forceReshuffle = false) {
    const storageKey = getQuestionOrderStorageKey();

    if (!forceReshuffle) {
        try {
            const savedOrderRaw = sessionStorage.getItem(storageKey);
            if (savedOrderRaw) {
                const savedIds = JSON.parse(savedOrderRaw);
                if (Array.isArray(savedIds) && savedIds.length > 0) {
                    const mapById = new Map(soalList.map((q) => [String(q.id_soal), q]));
                    const ordered = [];
                    const usedIds = new Set();

                    savedIds.forEach((idVal) => {
                        const key = String(idVal);
                        if (mapById.has(key) && !usedIds.has(key)) {
                            ordered.push(mapById.get(key));
                            usedIds.add(key);
                        }
                    });

                    // Tambahkan soal baru bila ada yang belum masuk urutan tersimpan
                    soalList.forEach((q) => {
                        const key = String(q.id_soal);
                        if (!usedIds.has(key)) {
                            ordered.push(q);
                            usedIds.add(key);
                        }
                    });

                    if (ordered.length === soalList.length) {
                        return ordered;
                    }
                }
            }
        } catch (err) {
            console.warn("[SOAL ORDER] Gagal membaca urutan tersimpan:", err);
        }
    }

    const shuffled = shuffleArray(soalList);
    try {
        sessionStorage.setItem(storageKey, JSON.stringify(shuffled.map((q) => q.id_soal)));
    } catch (_) {}
    return shuffled;
}

// ============================================================================
// SISTEM ANTI-KECURANGAN (LOCKDOWN & RESET JAWABAN OTOMATIS)
// ============================================================================

function setupAntiCheatListeners() {
    const btnFullscreen = document.getElementById("btnEnterFullscreenExam");
    if (btnFullscreen) {
        btnFullscreen.addEventListener("click", async function () {
            await requestExamFullscreen();
            hideSecurityOverlay();
        });
    }

    // 1. Deteksi pindah tab / minimize / buka aplikasi lain (visibilitychange)
    document.addEventListener("visibilitychange", function () {
        if (document.hidden && isExamActive) {
            triggerCheatReset("Terdeteksi berpindah tab atau menyembunyikan halaman ujian!");
        }
    });

    // 2. Deteksi kehilangan fokus jendela (pop-up ChatGPT/Gemini, sidebar AI browser, Alt+Tab, jendela baru)
    window.addEventListener("blur", function () {
        if (isExamActive) {
            triggerCheatReset("Terdeteksi keluar dari jendela ujian atau membuka pop-up / panel lain!");
        }
    });

    // 3. Deteksi keluar dari mode Fullscreen (Esc / F11 / geser layar)
    document.addEventListener("fullscreenchange", function () {
        if (!document.fullscreenElement && isExamActive) {
            triggerCheatReset("Terdeteksi keluar dari mode Layar Penuh (Fullscreen)!");
        }
    });

    // 4. Deteksi split-screen / jendela diperkecil untuk menyandingkan ChatGPT/Gemini
    window.addEventListener("resize", function () {
        if (!isExamActive) return;
        const widthRatio = window.innerWidth / Math.max(window.screen.availWidth || window.innerWidth, 1);
        const heightRatio = window.innerHeight / Math.max(window.screen.availHeight || window.innerHeight, 1);
        if (widthRatio < 0.85 || heightRatio < 0.85) {
            triggerCheatReset("Terdeteksi mengubah ukuran layar / split-screen!");
        }
    });

    // 5. Deteksi berkala fokus jendela / pop-up AI
    if (windowMonitorInterval) clearInterval(windowMonitorInterval);
    windowMonitorInterval = setInterval(function () {
        if (!isExamActive || isResettingExam) return;
        if (document.hidden || !document.hasFocus()) {
            triggerCheatReset("Fokus halaman ujian terputus (terdeteksi pop-up / tab / aplikasi lain)!");
        }
    }, 1000);

    // 6. Blokir klik kanan, copy, cut, paste, dan pintasan keyboard berbahaya
    document.addEventListener("contextmenu", function (e) {
        if (isExamActive) e.preventDefault();
    });

    ["copy", "cut", "paste"].forEach((evtName) => {
        document.addEventListener(evtName, function (e) {
            if (!isExamActive) return;
            e.preventDefault();
        });
    });

    document.addEventListener("keydown", function (e) {
        if (!isExamActive) return;

        const key = String(e.key || "").toLowerCase();
        const ctrlOrMeta = e.ctrlKey || e.metaKey;

        if (
            (ctrlOrMeta && ["t", "n", "w", "tab", "c", "v", "x", "u", "p", "s", "f", "h", "j", "k"].includes(key)) ||
            (ctrlOrMeta && e.shiftKey && ["i", "j", "c", "n", "t"].includes(key)) ||
            key === "f12" ||
            e.altKey
        ) {
            e.preventDefault();
            e.stopPropagation();
            if (ctrlOrMeta && ["t", "n"].includes(key)) {
                triggerCheatReset("Percobaan membuka tab atau jendela baru terdeteksi!");
            }
        }
    });
}

async function requestExamFullscreen() {
    const elem = document.documentElement;
    try {
        if (!document.fullscreenElement) {
            if (elem.requestFullscreen) {
                await elem.requestFullscreen();
            } else if (elem.webkitRequestFullscreen) {
                await elem.webkitRequestFullscreen();
            } else if (elem.msRequestFullscreen) {
                await elem.msRequestFullscreen();
            }
        }
    } catch (err) {
        console.warn("[FULLSCREEN] Gagal masuk fullscreen otomatis:", err);
    }
}

function showSecurityOverlay(title, message) {
    const overlay = document.getElementById("cbtSecurityOverlay");
    const titleEl = document.getElementById("cbtSecurityTitle");
    const msgEl = document.getElementById("cbtSecurityMessage");
    const badgeEl = document.getElementById("cbtViolationInfo");

    if (titleEl) titleEl.textContent = title;
    if (msgEl) msgEl.innerHTML = message;
    if (badgeEl) {
        badgeEl.textContent = resetCount > 0
            ? `Total pelanggaran & reset pada sesi ini: ${resetCount} kali`
            : "Pengawasan aktif: Jangan tinggalkan halaman ini.";
    }
    if (overlay) overlay.classList.remove("hidden");
}

function hideSecurityOverlay() {
    const overlay = document.getElementById("cbtSecurityOverlay");
    if (overlay) overlay.classList.add("hidden");
}

async function triggerCheatReset(reason) {
    if (!isExamActive || isResettingExam) return;
    isResettingExam = true;
    resetCount++;

    console.warn("[ANTI-CHEAT RESET]", { reason, resetCount });

    // 1. Kosongkan seluruh jawaban di memori lokal dan reset posisi ke soal 1
    userAnswers = {};
    currentQuestionIdx = 0;

    // 2. Acak ulang urutan soal untuk sesi yang diulang dari awal
    if (examQuestions.length > 0) {
        examQuestions = applyShuffledQuestionOrder(examQuestions, true);
    }

    // 3. Hapus seluruh jawaban siswa untuk paket ini di database Supabase (t_jawaban_siswa)
    await clearAllAnswersInSupabase();

    // 4. Reset timer ujian kembali ke durasi awal paket
    const durasiMenit = Number(activePaket?.durasi_menit) || 90;
    totalSeconds = durasiMenit * 60;
    updateTimerDisplay();

    // 5. Render ulang tampilan ke soal pertama dalam keadaan bersih
    if (examQuestions.length > 0) {
        renderQuestion(0);
    }

    // 6. Tampilkan layar blokir peringatan dan wajibkan kembali ke mode layar penuh
    showSecurityOverlay(
        "Pelanggaran Terdeteksi — Ujian Diulang!",
        `<strong>Alasan:</strong> ${escapeHtml(reason)}<br><br>Seluruh jawaban Anda telah <strong>dihapus (clear)</strong>, urutan soal diacak ulang, dan ujian diulang dari <strong>Nomor 1</strong>. Klik tombol di bawah untuk kembali ke mode Layar Penuh.`
    );

    setTimeout(() => {
        isResettingExam = false;
    }, 600);
}

async function clearAllAnswersInSupabase() {
    const nis = String(activeSession?.nis || activeSession?.username || "").trim();
    const soalIdsStr = examQuestions
        .map((q) => q.id_soal)
        .filter((v) => v !== null && v !== undefined && String(v).trim() !== "")
        .map((id) => String(id));

    if (!nis || soalIdsStr.length === 0 || typeof supabaseClient === "undefined") return;

    try {
        const { error: delErr } = await supabaseClient
            .from("t_jawaban_siswa")
            .delete()
            .eq("nis", nis)
            .in("id_soal", soalIdsStr);

        if (delErr) {
            console.error("[ANTI-CHEAT DELETE t_jawaban_siswa ERROR]", delErr);
        } else {
            console.log("[ANTI-CHEAT] Seluruh jawaban di t_jawaban_siswa berhasil di-clear.");
        }

        const kodePaket = getPaketIdentifier();
        if (kodePaket) {
            await supabaseClient
                .from("t_nilai_siswa")
                .update({
                    jumlah_benar: 0,
                    jumlah_salah: 0,
                    nilai_akhir: 0,
                    status_ujian: "sedang_mengerjakan"
                })
                .eq("nis", nis)
                .eq("kode_ujian", kodePaket);
        }
    } catch (err) {
        console.error("[ANTI-CHEAT CLEAR EXCEPTION]", err);
    }
}

function escapeHtml(val) {
    return String(val ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

// ============================================================================
// LOGIKA DATA PESERTA, PAKET SOAL, GAMBAR GOOGLE DRIVE, JAWABAN & PENILAIAN
// ============================================================================

async function renderParticipantHeader() {
    const namaEl = document.getElementById("cbtNama");
    const kelasEl = document.getElementById("cbtKelas");
    const nis = String(activeSession.nis || activeSession.username || "").trim();

    let nama = activeSession.nama_lengkap || activeSession.nama || activeSession.username || "-";
    let kelas = activeSession.kelas || activeSession.rombel || "-";

    if ((nama === "-" || nama === nis || kelas === "-") && nis && typeof supabaseClient !== "undefined") {
        try {
            const { data } = await supabaseClient
                .from("m_siswa")
                .select("*")
                .eq("nis", nis)
                .maybeSingle();

            if (data) {
                nama = data.nama || data.nama_lengkap || nama;
                kelas = data.kelas || data.rombel || kelas;
            }
        } catch (err) {
            console.warn("[UJIAN BIODATA HEADER]", err);
        }
    }

    if (namaEl) namaEl.textContent = nama;
    if (kelasEl) kelasEl.textContent = kelas;
}

async function resolveActivePaket() {
    const paketKeys = ["ujian_paket_aktif", "cbt_selected_mapel", "selectedMapel"];

    for (const key of paketKeys) {
        try {
            const rawSession = sessionStorage.getItem(key);
            if (rawSession) {
                const parsed = JSON.parse(rawSession);
                if (parsed && (parsed.id_mapel || parsed.mapel)) {
                    return parsed;
                }
            }

            const rawLocal = localStorage.getItem(key);
            if (rawLocal) {
                const parsed = JSON.parse(rawLocal);
                if (parsed && (parsed.id_mapel || parsed.mapel)) {
                    return parsed;
                }
            }
        } catch (e) {
            console.warn(`[UJIAN] Gagal parse paket dari key "${key}":`, e);
        }
    }

    const params = new URLSearchParams(window.location.search);
    const idFromUrl = params.get("id_mapel") || params.get("mapel");
    if (!idFromUrl) return null;

    if (typeof supabaseClient !== "undefined") {
        try {
            const { data, error } = await supabaseClient
                .from("m_mapel")
                .select("*")
                .eq("id_mapel", idFromUrl)
                .maybeSingle();

            if (!error && data) {
                return data;
            }
        } catch (err) {
            console.warn("[UJIAN FETCH MAPEL BY URL]", err);
        }
    }

    return { id_mapel: idFromUrl };
}

async function loadQuestionsFromSupabase() {
    const qTextEl = document.getElementById("cbtQuestionText");
    if (qTextEl) qTextEl.textContent = "Memuat soal ujian dari database...";

    try {
        let query = supabaseClient
            .from("m_soal")
            .select("*")
            .order("nomor_soal", { ascending: true });

        if (activePaket.id_mapel !== undefined && activePaket.id_mapel !== null && String(activePaket.id_mapel).trim() !== "") {
            query = query.eq("id_mapel", activePaket.id_mapel);
        } else {
            if (activePaket.mapel) query = query.eq("mapel", activePaket.mapel);
            if (activePaket.materi) query = query.eq("materi", activePaket.materi);
        }

        const { data: soalList, error } = await query;
        console.log("[UJIAN m_soal result]:", { activePaket, soalList, error });

        if (error) {
            console.error("[UJIAN LOAD ERROR]", error);
            if (qTextEl) qTextEl.textContent = `Gagal memuat soal: ${error.message}`;
            return;
        }

        if (!soalList || soalList.length === 0) {
            if (qTextEl) {
                qTextEl.textContent = `Belum ada soal tersedia untuk paket "${activePaket.mapel || ""}${activePaket.materi ? " - " + activePaket.materi : ""}".`;
            }
            return;
        }

        // Acak urutan soal per siswa (tetap terikat pada id_soal)
        examQuestions = applyShuffledQuestionOrder(soalList, false);

        await loadExistingAnswers();
        await initAttemptRecord();

        renderGridSidebar();
        renderQuestion(0);
    } catch (err) {
        console.error("[UJIAN EXCEPTION]", err);
        if (qTextEl) qTextEl.textContent = "Terjadi kesalahan sistem saat memuat soal.";
    }
}

function getPaketIdentifier() {
    return String(activePaket.kode_mapel || activePaket.id_mapel || activePaket.mapel || "").trim();
}

// Konversi huruf/label jawaban (A/B/C/D/E atau 1..5) menjadi int8 untuk jawaban_diberikan
function encodeJawabanInt8(answerValue) {
    if (answerValue === null || answerValue === undefined) return null;
    const raw = String(answerValue).trim();
    if (!raw) return null;

    const mapHuruf = { A: 1, B: 2, C: 3, D: 4, E: 5 };
    const upper = raw.toUpperCase();
    if (Object.prototype.hasOwnProperty.call(mapHuruf, upper)) {
        return mapHuruf[upper];
    }

    const num = Number(raw);
    if (!Number.isNaN(num) && Number.isFinite(num)) {
        return Math.trunc(num);
    }

    return null;
}

// Konversi nilai int8 dari jawaban_diberikan kembali menjadi huruf (A..E) untuk tampilan grid/opsi
function decodeJawabanHuruf(storedVal) {
    if (storedVal === null || storedVal === undefined || String(storedVal).trim() === "") return "";
    const mapAngka = { 1: "A", 2: "B", 3: "C", 4: "D", 5: "E" };
    const num = Number(storedVal);
    if (!Number.isNaN(num) && Object.prototype.hasOwnProperty.call(mapAngka, num)) {
        return mapAngka[num];
    }
    return String(storedVal).trim().toUpperCase();
}

async function loadExistingAnswers() {
    const nis = String(activeSession.nis || activeSession.username || "").trim();
    const soalIds = examQuestions.map((q) => q.id_soal).filter((v) => v !== null && v !== undefined && String(v).trim() !== "");
    if (!nis || soalIds.length === 0) return;

    const soalIdsStr = soalIds.map((id) => String(id));

    const { data: savedRows, error } = await supabaseClient
        .from("t_jawaban_siswa")
        .select("id, id_soal, jawaban_diberikan")
        .eq("nis", nis)
        .in("id_soal", soalIdsStr);

    console.log("[DEBUG LOAD t_jawaban_siswa]", { savedRows, error });

    if (savedRows && savedRows.length > 0) {
        savedRows.forEach((row) => {
            if (row.jawaban_diberikan !== null && row.jawaban_diberikan !== undefined && String(row.jawaban_diberikan).trim() !== "") {
                userAnswers[String(row.id_soal)] = decodeJawabanHuruf(row.jawaban_diberikan);
            }
        });
    }
}

async function initAttemptRecord() {
    const nis = String(activeSession.nis || activeSession.username || "").trim();
    const kodePaket = getPaketIdentifier();
    if (!nis || !kodePaket) return;

    const { data: existing, error: selectErr } = await supabaseClient
        .from("t_nilai_siswa")
        .select("id, status_ujian")
        .eq("nis", nis)
        .eq("kode_ujian", kodePaket)
        .maybeSingle();

    console.log("[DEBUG INIT CHECK t_nilai_siswa]", { existing, selectErr });

    if (!existing) {
        const { data: inserted, error: insertErr } = await supabaseClient
            .from("t_nilai_siswa")
            .insert({
                nis: nis,
                kode_ujian: kodePaket,
                jumlah_benar: 0,
                jumlah_salah: 0,
                nilai_akhir: 0,
                status_ujian: "sedang_mengerjakan",
                insert_at: new Date().toISOString()
            })
            .select();

        console.log("[DEBUG INIT INSERT t_nilai_siswa]", { inserted, insertErr });
    }
}

function renderGridSidebar() {
    const gridPG = document.getElementById("cbtGridPG");
    const gridUraian = document.getElementById("cbtGridUraian");
    if (gridPG) gridPG.innerHTML = "";
    if (gridUraian) gridUraian.innerHTML = "";

    examQuestions.forEach((q, idx) => {
        const soalKey = String(q.id_soal);
        const displayNo = idx + 1;
        const item = document.createElement("div");
        const ans = userAnswers[soalKey];
        const isPG = (q.jenis_soal || "pg").toLowerCase() === "pg";

        item.className = `cbt-grid-item ${ans ? "answered" : ""} ${idx === currentQuestionIdx ? "active-question" : ""}`;
        item.onclick = () => renderQuestion(idx);

        const badge = isPG ? (ans || "&nbsp;") : (ans ? "✓" : "&nbsp;");
        item.innerHTML = `<span>${badge}</span><span>${displayNo}</span>`;

        if (isPG && gridPG) {
            gridPG.appendChild(item);
        } else if (!isPG && gridUraian) {
            gridUraian.appendChild(item);
        } else if (gridPG) {
            gridPG.appendChild(item);
        }
    });
}

// Normalisasi URL gambar (mendukung link share Google Drive & URL langsung)
function normalizeImageUrl(rawUrl) {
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

function renderQuestionTextWithImage(textEl, q) {
    if (!textEl) return;
    textEl.innerHTML = "";

    const imgUrl = normalizeImageUrl(q.link_gambar || q.gambar || q.gambar_soal);
    if (imgUrl) {
        const img = document.createElement("img");
        img.src = imgUrl;
        img.alt = `Gambar Soal ${currentQuestionIdx + 1}`;
        img.loading = "lazy";
        img.referrerPolicy = "no-referrer";
        img.style.maxWidth = "100%";
        img.style.maxHeight = "320px";
        img.style.display = "block";
        img.style.marginBottom = "12px";
        img.style.borderRadius = "8px";
        img.onerror = function () {
            img.style.display = "none";
            const errNote = document.createElement("div");
            errNote.style.fontSize = "12px";
            errNote.style.color = "#b91c1c";
            errNote.style.marginBottom = "8px";
            errNote.textContent = "Gambar soal gagal dimuat. Pastikan akses link Google Drive sudah diatur ke publik (Anyone with the link).";
            textEl.insertBefore(errNote, textWrap);
        };
        textEl.appendChild(img);
    }

    const textWrap = document.createElement("div");
    textWrap.innerHTML = String(q.pertanyaan || "").replace(/\n/g, "<br>");
    textWrap.querySelectorAll("img").forEach((el) => {
        el.src = normalizeImageUrl(el.getAttribute("src"));
        el.style.maxWidth = "100%";
        el.style.height = "auto";
        el.style.borderRadius = "8px";
        el.style.margin = "8px 0";
    });
    textEl.appendChild(textWrap);
}

function renderQuestion(idx) {
    if (idx < 0 || idx >= examQuestions.length) return;
    currentQuestionIdx = idx;

    const q = examQuestions[idx];
    const soalKey = String(q.id_soal);
    const displayNo = idx + 1;
    const isPG = (q.jenis_soal || "pg").toLowerCase() === "pg";

    const numEl = document.getElementById("cbtCurrentNum");
    const titleEl = document.getElementById("cbtQuestionTypeLabel");
    const textEl = document.getElementById("cbtQuestionText");
    const optionsContainer = document.getElementById("cbtOptionsContainer");

    if (numEl) numEl.textContent = displayNo;
    if (titleEl) titleEl.textContent = isPG ? "Soal Pilihan Ganda" : "Soal Uraian";
    renderQuestionTextWithImage(textEl, q);

    if (!optionsContainer) return;
    optionsContainer.innerHTML = "";

    const currentAnswer = userAnswers[soalKey] || "";

    if (isPG) {
        const opsiList = [
            { key: "A", text: q.opsi_a },
            { key: "B", text: q.opsi_b },
            { key: "C", text: q.opsi_c },
            { key: "D", text: q.opsi_d },
            { key: "E", text: q.opsi_e }
        ].filter((item) => item.text !== null && item.text !== undefined && String(item.text).trim() !== "");

        opsiList.forEach((opt) => {
            const card = document.createElement("div");
            card.className = `cbt-option-card ${currentAnswer === opt.key ? "selected" : ""}`;
            card.onclick = async () => {
                userAnswers[soalKey] = opt.key;
                renderQuestion(idx);
                await saveAnswerToSupabase(q, opt.key);
            };
            card.innerHTML = `<div class="cbt-option-circle">${opt.key}</div><div class="cbt-option-text">${opt.text}</div>`;
            optionsContainer.appendChild(card);
        });
    } else {
        const textarea = document.createElement("textarea");
        textarea.className = "cbt-uraian-input";
        textarea.rows = 6;
        textarea.style.width = "100%";
        textarea.style.padding = "12px";
        textarea.style.border = "2px solid #cbd5e1";
        textarea.style.borderRadius = "8px";
        textarea.style.fontSize = "14px";
        textarea.placeholder = "Tuliskan jawaban uraian Anda di sini...";
        textarea.value = currentAnswer;
        textarea.addEventListener("blur", async () => {
            if (isResettingExam) return;
            const val = textarea.value.trim();
            userAnswers[soalKey] = val;
            renderGridSidebar();
            await saveAnswerToSupabase(q, val);
        });
        optionsContainer.appendChild(textarea);
    }

    renderGridSidebar();
}

async function saveAnswerToSupabase(questionObj, answerValue) {
    if (isResettingExam) return;
    const nis = String(activeSession.nis || activeSession.username || "").trim();
    const idSoalStr = questionObj?.id_soal !== undefined && questionObj?.id_soal !== null
        ? String(questionObj.id_soal).trim()
        : "";
    if (!nis || !idSoalStr) return;

    const kodePaket = String(questionObj.kode_ujian || getPaketIdentifier() || "").trim();
    const jawabanInt = encodeJawabanInt8(answerValue);

    try {
        const { data: existing, error: selectErr } = await supabaseClient
            .from("t_jawaban_siswa")
            .select("id")
            .eq("nis", nis)
            .eq("id_soal", idSoalStr)
            .maybeSingle();

        if (selectErr) {
            console.error("[DEBUG SELECT t_jawaban_siswa ERROR]", selectErr);
        }

        if (existing) {
            await supabaseClient
                .from("t_jawaban_siswa")
                .update({
                    kode_ujian: kodePaket,
                    jawaban_diberikan: jawabanInt
                })
                .eq("id", existing.id);
        } else {
            await supabaseClient
                .from("t_jawaban_siswa")
                .insert({
                    nis: nis,
                    kode_ujian: kodePaket,
                    id_soal: idSoalStr,
                    jawaban_diberikan: jawabanInt,
                    created_at: new Date().toISOString()
                });
        }
    } catch (err) {
        console.error("[SAVE ANSWER EXCEPTION]", err);
    }
}

function prevQuestion() {
    if (currentQuestionIdx > 0) {
        renderQuestion(currentQuestionIdx - 1);
    }
}

function nextQuestion() {
    if (currentQuestionIdx < examQuestions.length - 1) {
        renderQuestion(currentQuestionIdx + 1);
    }
}

function updateTimerDisplay() {
    const hEl = document.getElementById("timerHour");
    const mEl = document.getElementById("timerMin");
    const sEl = document.getElementById("timerSec");

    if (hEl) hEl.textContent = String(Math.floor(totalSeconds / 3600)).padStart(2, "0");
    if (mEl) mEl.textContent = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, "0");
    if (sEl) sEl.textContent = String(totalSeconds % 60).padStart(2, "0");
}

function startTimer() {
    if (timerInterval) clearInterval(timerInterval);
    updateTimerDisplay();
    timerInterval = setInterval(() => {
        if (totalSeconds <= 0) {
            clearInterval(timerInterval);
            finishExam(true);
            return;
        }
        totalSeconds--;
        updateTimerDisplay();
    }, 1000);
}

async function finishExam(autoSubmit = false) {
    const prevExamState = isExamActive;
    isExamActive = false;

    if (!autoSubmit && !confirm("Yakin ingin menyelesaikan ujian? Jawaban akan dikunci dan dinilai.")) {
        isExamActive = prevExamState;
        return;
    }

    if (timerInterval) clearInterval(timerInterval);
    if (windowMonitorInterval) clearInterval(windowMonitorInterval);

    let jumlahBenar = 0;
    let jumlahSalah = 0;
    let totalBobot = 0;
    let skorDiperoleh = 0;

    examQuestions.forEach((q) => {
        const soalKey = String(q.id_soal);
        const bobot = Number(q.bobot_nilai) || 1;
        totalBobot += bobot;

        const ans = userAnswers[soalKey];
        if (!ans || String(ans).trim() === "") {
            jumlahSalah++;
        } else if ((q.jenis_soal || "pg").toLowerCase() === "pg") {
            if (String(ans).trim().toUpperCase() === String(q.kunci_jawaban || "").trim().toUpperCase()) {
                jumlahBenar++;
                skorDiperoleh += bobot;
            } else {
                jumlahSalah++;
            }
        }
    });

    const nilaiAkhir = totalBobot > 0 ? Math.round((skorDiperoleh / totalBobot) * 100) : 0;
    const nis = String(activeSession.nis || activeSession.username || "").trim();
    const kodePaket = getPaketIdentifier();

    const payload = {
        nis: nis,
        kode_ujian: kodePaket,
        jumlah_benar: Math.trunc(jumlahBenar),
        jumlah_salah: Math.trunc(jumlahSalah),
        nilai_akhir: Math.trunc(nilaiAkhir),
        status_ujian: "selesai",
        waktu_selesai: new Date().toISOString()
    };

    try {
        const { data: existing, error: selectErr } = await supabaseClient
            .from("t_nilai_siswa")
            .select("id")
            .eq("nis", nis)
            .eq("kode_ujian", kodePaket)
            .maybeSingle();

        if (selectErr) {
            console.error("[DEBUG SELECT t_nilai_siswa ERROR]", selectErr);
        }

        if (existing) {
            const { error: updateErr } = await supabaseClient
                .from("t_nilai_siswa")
                .update(payload)
                .eq("id", existing.id);

            if (updateErr) {
                alert(`Gagal menyimpan nilai akhir ke database: ${updateErr.message}`);
                return;
            }
        } else {
            const { error: insertErr } = await supabaseClient
                .from("t_nilai_siswa")
                .insert({
                    ...payload,
                    insert_at: new Date().toISOString()
                });

            if (insertErr) {
                alert(`Gagal menyimpan nilai akhir ke database: ${insertErr.message}`);
                return;
            }
        }

        if (document.fullscreenElement && document.exitFullscreen) {
            try { await document.exitFullscreen(); } catch (_) {}
        }

        try {
            sessionStorage.removeItem(getQuestionOrderStorageKey());
        } catch (_) {}
        sessionStorage.removeItem("ujian_paket_aktif");
        localStorage.removeItem("cbt_selected_mapel");
        localStorage.removeItem("selectedMapel");

        alert(`Ujian selesai!\nBenar: ${jumlahBenar} | Salah: ${jumlahSalah}\nNilai Akhir: ${nilaiAkhir}`);
        await logoutUser();
    } catch (err) {
        console.error("[FINISH EXAM EXCEPTION]", err);
        alert("Terjadi kesalahan saat menyimpan nilai akhir.");
    }
}
