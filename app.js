(() => {
  const TYPE_CLASS_MAP = {
    Sertifikat: "type-sertifikat",
    Magang: "type-magang",
    "Pelatihan/Seminar": "type-pelatihan",
    Penghargaan: "type-penghargaan",
    Lainnya: "type-lainnya",
  };

  const lastSyncInfo = document.getElementById("lastSyncInfo");
  const btnPrintPdf = document.getElementById("btnPrintPdf");

  const heroAvatarImg = document.getElementById("heroAvatarImg");
  const heroInitials = document.getElementById("heroInitials");
  const heroName = document.getElementById("heroName");
  const heroRole = document.getElementById("heroRole");
  const heroEducation = document.getElementById("heroEducation");
  const heroBio = document.getElementById("heroBio");
  const heroBirth = document.getElementById("heroBirth");
  const heroEmail = document.getElementById("heroEmail");
  const heroPhone = document.getElementById("heroPhone");
  const heroAddress = document.getElementById("heroAddress");

  const statCertificates = document.getElementById("statCertificates");
  const statInternships = document.getElementById("statInternships");
  const statOthers = document.getElementById("statOthers");

  const searchInput = document.getElementById("searchInput");
  const filterType = document.getElementById("filterType");
  const filterYear = document.getElementById("filterYear");
  const sortOrder = document.getElementById("sortOrder");
  const docResultSummary = document.getElementById("docResultSummary");
  const docGroupsContainer = document.getElementById("docGroupsContainer");

  const docModal = document.getElementById("docModal");
  const modalDocTitle = document.getElementById("modalDocTitle");
  const modalDocMeta = document.getElementById("modalDocMeta");
  const modalDocBody = document.getElementById("modalDocBody");
  const modalDownloadLink = document.getElementById("modalDownloadLink");
  const btnCloseModal = document.getElementById("btnCloseModal");
  const toastEl = document.getElementById("toast");

  let allDocuments = [];
  let toastTimer = null;

  function showToast(message, isError = false) {
    if (toastTimer) clearTimeout(toastTimer);
    toastEl.textContent = message;
    toastEl.classList.toggle("is-error", isError);
    toastEl.hidden = false;
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 3200);
  }

  function getInitials(name) {
    const parts = (name || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function formatIndonesianDate(isoDate) {
    if (!isoDate) return "";
    const parsed = new Date(`${isoDate}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return isoDate;
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(parsed);
  }

  function setTextOrFallback(el, value, fallback) {
    const clean = (value || "").trim();
    if (clean) {
      el.textContent = clean;
      el.classList.remove("empty-text");
    } else {
      el.textContent = fallback;
      el.classList.add("empty-text");
    }
  }

  function renderProfileHeader(profile) {
    if (!profile) {
      heroAvatarImg.hidden = true;
      heroInitials.hidden = false;
      heroInitials.textContent = "?";
      return;
    }

    if (profile.fotoUrl) {
      heroAvatarImg.src = profile.fotoUrl;
      heroAvatarImg.hidden = false;
      heroInitials.hidden = true;
    } else {
      heroAvatarImg.removeAttribute("src");
      heroAvatarImg.hidden = true;
      heroInitials.hidden = false;
      heroInitials.textContent = getInitials(profile.namaLengkap);
    }

    setTextOrFallback(heroName, profile.namaLengkap, "Data Diri Belum Diisi");
    const roleText = [profile.jabatanSaatIni, profile.instansi].filter(Boolean).join(" \u2022 ");
    setTextOrFallback(heroRole, roleText, "Jabatan \u2022 Instansi / Perusahaan");
    setTextOrFallback(heroEducation, profile.pendidikanTerakhir, "Pendidikan Terakhir");
    setTextOrFallback(
      heroBio,
      profile.bioSingkat,
      "Belum ada ringkasan profil."
    );

    const birthText = [profile.tempatLahir, formatIndonesianDate(profile.tanggalLahir)]
      .filter(Boolean)
      .join(", ");
    setTextOrFallback(heroBirth, birthText, "-");
    setTextOrFallback(heroEmail, profile.email, "-");
    setTextOrFallback(heroPhone, profile.nomorHp, "-");
    setTextOrFallback(heroAddress, profile.alamatDomisili, "-");
  }

  function populateYearFilter() {
    const selected = filterYear.value;
    const years = [...new Set(allDocuments.map((d) => String(d.tahunTerbit)))].sort(
      (a, b) => Number(b) - Number(a)
    );

    filterYear.innerHTML = '<option value="all">Semua Tahun</option>';
    years.forEach((yr) => {
      const opt = document.createElement("option");
      opt.value = yr;
      opt.textContent = yr;
      filterYear.appendChild(opt);
    });

    filterYear.value = years.includes(selected) ? selected : "all";
  }

  function openDocumentModal(item) {
    modalDocTitle.textContent = item.judul;
    modalDocMeta.textContent = `${item.jenisDokumen} \u2022 ${item.penerbit} (${item.tahunTerbit}) \u2014 ${item.fileName || "dokumen"}`;
    modalDownloadLink.href = item.fileUrl;
    modalDownloadLink.download = item.fileName || "";

    modalDocBody.innerHTML = "";
    if (item.fileType === "application/pdf" || /\.pdf$/i.test(item.fileUrl || "")) {
      const frame = document.createElement("iframe");
      frame.src = item.fileUrl;
      frame.title = item.judul;
      modalDocBody.appendChild(frame);
    } else {
      const img = document.createElement("img");
      img.src = item.fileUrl;
      img.alt = item.judul;
      modalDocBody.appendChild(img);
    }

    docModal.hidden = false;
  }

  function closeDocumentModal() {
    docModal.hidden = true;
    modalDocBody.innerHTML = "";
  }

  function updateStatsCards() {
    let certCount = 0;
    let internCount = 0;
    let otherCount = 0;

    allDocuments.forEach((item) => {
      if (item.jenisDokumen === "Sertifikat") {
        certCount += 1;
      } else if (item.jenisDokumen === "Magang") {
        internCount += 1;
      } else {
        otherCount += 1;
      }
    });

    statCertificates.textContent = String(certCount);
    statInternships.textContent = String(internCount);
    statOthers.textContent = String(otherCount);
  }

  function renderEmptyState(mode) {
    if (mode === "no-data") {
      docGroupsContainer.innerHTML = `
        <div class="empty-state empty-state-rich">
          <div class="empty-illustration" aria-hidden="true">
            <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="10" y="10" width="44" height="44" rx="10" fill="#eef2ff" stroke="#c7d2fe" />
              <circle cx="32" cy="27" r="7" stroke="#4f46e5" fill="#ffffff" />
              <path d="M35.8 32.8 38 44l-6-3.2L26 44l2.2-11.2" stroke="#4f46e5" stroke-linecap="round" stroke-linejoin="round" />
              <line x1="20" y1="49" x2="44" y2="49" stroke="#a5b4fc" stroke-linecap="round" />
            </svg>
          </div>
          <h3>Belum Ada Dokumen Portofolio</h3>
          <p>Unggah sertifikat, pengalaman magang, pelatihan, atau penghargaan Anda untuk langsung tertata rapi per tahun.</p>
          <a href="/form.html" class="btn btn-primary btn-sm no-print">+ Tambah Dokumen Pertama</a>
        </div>
      `;
      return;
    }

    docGroupsContainer.innerHTML = `
      <div class="empty-state empty-state-rich">
        <div class="empty-illustration" aria-hidden="true">
          <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="29" cy="29" r="14" fill="#eef2ff" stroke="#6366f1" />
            <line x1="39.5" y1="39.5" x2="52" y2="52" stroke="#4f46e5" stroke-width="3" stroke-linecap="round" />
            <line x1="24" y1="29" x2="34" y2="29" stroke="#4f46e5" stroke-linecap="round" />
          </svg>
        </div>
        <h3>Tidak Ditemukan Hasil yang Cocok</h3>
        <p>Coba ubah kata kunci pencarian atau atur ulang filter jenis dokumen dan tahun terbit.</p>
      </div>
    `;
  }

  function renderDocuments() {
    updateStatsCards();
    populateYearFilter();

    const query = searchInput.value.trim().toLowerCase();
    const typeVal = filterType.value;
    const yearVal = filterYear.value;
    const orderVal = sortOrder.value;

    const filtered = allDocuments.filter((item) => {
      if (typeVal !== "all" && item.jenisDokumen !== typeVal) return false;
      if (yearVal !== "all" && String(item.tahunTerbit) !== yearVal) return false;

      if (!query) return true;
      const haystack = [
        item.judul,
        item.penerbit,
        item.jenisDokumen,
        String(item.tahunTerbit),
        item.tanggalPeriode,
        item.keterangan,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });

    if (allDocuments.length === 0) {
      docResultSummary.textContent = "Belum ada sertifikat, magang, atau dokumen tersimpan.";
      renderEmptyState("no-data");
      return;
    }

    if (filtered.length === 0) {
      docResultSummary.textContent = `0 dari ${allDocuments.length} item cocok dengan filter.`;
      renderEmptyState("no-match");
      return;
    }

    docResultSummary.textContent = `Menampilkan ${filtered.length} dari ${allDocuments.length} item.`;

    const grouped = new Map();
    filtered.forEach((item) => {
      const yr = Number(item.tahunTerbit);
      if (!grouped.has(yr)) grouped.set(yr, []);
      grouped.get(yr).push(item);
    });

    const sortedYears = [...grouped.keys()].sort((a, b) =>
      orderVal === "asc" ? a - b : b - a
    );

    docGroupsContainer.innerHTML = "";
    sortedYears.forEach((year) => {
      const items = grouped.get(year);
      const groupEl = document.createElement("section");
      groupEl.className = "year-group";

      const yearHeader = document.createElement("div");
      yearHeader.className = "year-header";

      const yearTitle = document.createElement("h3");
      yearTitle.className = "year-title";
      yearTitle.textContent = `Tahun ${year}`;

      const yearCount = document.createElement("span");
      yearCount.className = "year-count";
      yearCount.textContent = `${items.length} item`;

      yearHeader.append(yearTitle, yearCount);
      groupEl.appendChild(yearHeader);

      const gridEl = document.createElement("div");
      gridEl.className = "doc-cards-grid";

      items.forEach((item) => {
        const card = document.createElement("article");
        card.className = "doc-item-card";

        const topRow = document.createElement("div");
        topRow.className = "doc-item-top";

        const badge = document.createElement("span");
        badge.className = `doc-type-badge ${TYPE_CLASS_MAP[item.jenisDokumen] || "type-lainnya"}`;
        badge.textContent = item.jenisDokumen;

        const period = document.createElement("span");
        period.className = "doc-period-pill";
        period.textContent = item.tanggalPeriode;

        topRow.append(badge, period);

        const titleEl = document.createElement("h4");
        titleEl.className = "doc-item-title";
        titleEl.textContent = item.judul;

        const issuerEl = document.createElement("p");
        issuerEl.className = "doc-item-issuer";
        issuerEl.textContent = item.penerbit;

        card.append(topRow, titleEl, issuerEl);

        if (item.keterangan) {
          const notesEl = document.createElement("p");
          notesEl.className = "doc-item-notes";
          notesEl.textContent = item.keterangan;
          card.appendChild(notesEl);
        }

        const footer = document.createElement("div");
        footer.className = "doc-item-footer no-print";

        const attachChip = document.createElement("div");
        attachChip.className = "doc-attachment-chip";
        const extLabel =
          item.fileType === "application/pdf" || /\.pdf$/i.test(item.fileUrl || "")
            ? "PDF"
            : "IMG";
        const tagStrong = document.createElement("strong");
        tagStrong.textContent = `[${extLabel}]`;
        const fileNameSpan = document.createElement("span");
        fileNameSpan.textContent = item.fileName || "dokumen";
        attachChip.append(tagStrong, fileNameSpan);

        const actions = document.createElement("div");
        actions.className = "doc-item-actions";

        const btnView = document.createElement("button");
        btnView.type = "button";
        btnView.className = "btn btn-outline btn-sm";
        btnView.textContent = "Lihat";
        btnView.addEventListener("click", () => openDocumentModal(item));

        const downloadLink = document.createElement("a");
        downloadLink.href = item.fileUrl;
        downloadLink.download = item.fileName || "";
        downloadLink.className = "btn btn-secondary btn-sm";
        downloadLink.textContent = "Unduh File";

        actions.append(btnView, downloadLink);
        footer.append(attachChip, actions);
        card.appendChild(footer);
        gridEl.appendChild(card);
      });

      groupEl.appendChild(gridEl);
      docGroupsContainer.appendChild(groupEl);
    });
  }

  async function loadProfileData() {
    try {
      const res = await fetch("/api/profile");
      if (!res.ok) throw new Error("Gagal memuat data profil dari server.");
      const data = await res.json();

      renderProfileHeader(data.profile);
      allDocuments = Array.isArray(data.documents) ? data.documents : [];
      renderDocuments();

      if (data.updatedAt) {
        const dt = new Date(data.updatedAt);
        lastSyncInfo.textContent = `Terakhir diperbarui: ${dt.toLocaleString("id-ID")}`;
      } else {
        lastSyncInfo.textContent = "Belum ada pembaruan tersimpan";
      }
    } catch (err) {
      lastSyncInfo.textContent = "Gagal terhubung ke server";
      showToast(err.message, true);
    }
  }

  btnPrintPdf.addEventListener("click", () => {
    window.print();
  });

  searchInput.addEventListener("input", renderDocuments);
  filterType.addEventListener("change", renderDocuments);
  filterYear.addEventListener("change", renderDocuments);
  sortOrder.addEventListener("change", renderDocuments);

  btnCloseModal.addEventListener("click", closeDocumentModal);
  docModal.addEventListener("click", (e) => {
    if (e.target === docModal) closeDocumentModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !docModal.hidden) closeDocumentModal();
  });

  loadProfileData();
})();
