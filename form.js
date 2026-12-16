(() => {
  const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
  const MAX_DOC_BYTES = 10 * 1024 * 1024;
  const PHOTO_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
  const PHOTO_EXT = /\.(jpe?g|png|webp)$/i;
  const DOC_MIMES = new Set(["application/pdf", "image/jpeg", "image/png"]);
  const DOC_EXT = /\.(pdf|jpe?g|png)$/i;

  const profileForm = document.getElementById("profileForm");
  const profileServerStatus = document.getElementById("profileServerStatus");
  const photoInput = document.getElementById("photoInput");
  const photoDropzone = document.getElementById("photoDropzone");
  const avatarImage = document.getElementById("avatarImage");
  const avatarPlaceholder = document.getElementById("avatarPlaceholder");
  const btnRemovePhoto = document.getElementById("btnRemovePhoto");
  const togglePhotoRequired = document.getElementById("togglePhotoRequired");
  const photoRequirementTag = document.getElementById("photoRequirementTag");
  const btnSaveProfile = document.getElementById("btnSaveProfile");
  const bioCounter = document.getElementById("bioCounter");

  const profileFields = {
    fullName: document.getElementById("fullName"),
    birthPlace: document.getElementById("birthPlace"),
    birthDate: document.getElementById("birthDate"),
    address: document.getElementById("address"),
    email: document.getElementById("email"),
    phone: document.getElementById("phone"),
    education: document.getElementById("education"),
    institution: document.getElementById("institution"),
    jobTitle: document.getElementById("jobTitle"),
    bio: document.getElementById("bio"),
  };

  const docForm = document.getElementById("documentForm");
  const btnAddDoc = document.getElementById("btnAddDoc");
  const docAutofillStatus = document.getElementById("docAutofillStatus");
  const docFields = {
    docType: document.getElementById("docType"),
    docYear: document.getElementById("docYear"),
    docTitle: document.getElementById("docTitle"),
    docIssuer: document.getElementById("docIssuer"),
    docPeriod: document.getElementById("docPeriod"),
    docNotes: document.getElementById("docNotes"),
  };

  const docDropzone = document.getElementById("docDropzone");
  const docFileInput = document.getElementById("docFileInput");
  const docFileSummary = document.getElementById("docFileSummary");
  const docDropPrompt = document.getElementById("docDropPrompt");
  const docFileThumb = document.getElementById("docFileThumb");
  const docFileName = document.getElementById("docFileName");
  const docFileSize = document.getElementById("docFileSize");
  const btnRemoveDocFile = document.getElementById("btnRemoveDocFile");

  const savedDocsSummary = document.getElementById("savedDocsSummary");
  const savedDocsList = document.getElementById("savedDocsList");
  const toastEl = document.getElementById("toast");

  const todayIso = new Date().toISOString().split("T")[0];
  profileFields.birthDate.max = todayIso;

  let selectedPhotoFile = null;
  let serverPhotoUrl = "";
  let removePhotoFlag = false;
  let selectedDocFile = null;
  let toastTimer = null;

  function showToast(message, isError = false) {
    if (toastTimer) clearTimeout(toastTimer);
    toastEl.textContent = message;
    toastEl.classList.toggle("is-error", isError);
    toastEl.hidden = false;
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 3500);
  }

  function formatBytes(bytes) {
    if (!bytes) return "0 KB";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function setFieldError(fieldMap, dropzoneEl, key, message) {
    const errEl = document.getElementById(`err-${key}`);
    if (errEl) errEl.textContent = message;

    if (dropzoneEl && (key === "photo" || key === "docFile")) {
      dropzoneEl.classList.toggle("has-error", Boolean(message));
      return;
    }

    const inputEl = fieldMap[key];
    if (inputEl) {
      inputEl.classList.toggle("is-invalid", Boolean(message));
      inputEl.setAttribute("aria-invalid", message ? "true" : "false");
    }
  }

  function updateBioCounter() {
    bioCounter.textContent = `${profileFields.bio.value.length} / 500`;
  }

  function updatePhotoRequirementUI() {
    const isReq = togglePhotoRequired.checked;
    photoRequirementTag.textContent = isReq ? "Wajib" : "Opsional";
    photoRequirementTag.className = isReq ? "tag-required" : "tag-optional";
    if (!isReq) {
      setFieldError(profileFields, photoDropzone, "photo", "");
    }
  }

  function renderPhotoPreview() {
    if (selectedPhotoFile) {
      const objUrl = URL.createObjectURL(selectedPhotoFile);
      avatarImage.onload = () => URL.revokeObjectURL(objUrl);
      avatarImage.src = objUrl;
      avatarImage.hidden = false;
      avatarPlaceholder.hidden = true;
      btnRemovePhoto.hidden = false;
      return;
    }

    if (serverPhotoUrl && !removePhotoFlag) {
      avatarImage.src = serverPhotoUrl;
      avatarImage.hidden = false;
      avatarPlaceholder.hidden = true;
      btnRemovePhoto.hidden = false;
      return;
    }

    avatarImage.removeAttribute("src");
    avatarImage.hidden = true;
    avatarPlaceholder.hidden = false;
    btnRemovePhoto.hidden = true;
  }

  function handlePhotoFile(file) {
    if (!file) return;
    const valid = PHOTO_MIMES.has(file.type) && PHOTO_EXT.test(file.name);
    if (!valid) {
      setFieldError(profileFields, photoDropzone, "photo", "Format foto harus .jpg, .png, atau .webp.");
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setFieldError(profileFields, photoDropzone, "photo", "Ukuran foto maksimal 2 MB.");
      return;
    }

    selectedPhotoFile = file;
    removePhotoFlag = false;
    setFieldError(profileFields, photoDropzone, "photo", "");
    renderPhotoPreview();
  }

  function validateProfileField(key) {
    const val = profileFields[key].value.trim();
    switch (key) {
      case "fullName":
        if (!val) return "Nama lengkap wajib diisi.";
        if (val.length < 2) return "Nama lengkap minimal 2 karakter.";
        return "";
      case "birthPlace":
        return val ? "" : "Tempat lahir wajib diisi.";
      case "birthDate":
        if (!val) return "Tanggal lahir wajib diisi.";
        if (val > todayIso) return "Tanggal lahir tidak boleh di masa depan.";
        return "";
      case "address":
        if (!val) return "Alamat domisili wajib diisi.";
        if (val.length < 10) return "Mohon isi alamat lengkap (minimal 10 karakter).";
        return "";
      case "email":
        if (!val) return "Email wajib diisi.";
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val) ? "" : "Format email tidak valid.";
      case "phone": {
        if (!val) return "Nomor HP / WhatsApp wajib diisi.";
        const digits = val.replace(/[\s()-]/g, "");
        return /^\+?\d{9,15}$/.test(digits)
          ? ""
          : "Masukkan nomor HP/WhatsApp yang valid (9–15 digit).";
      }
      case "education":
        return val ? "" : "Pendidikan terakhir wajib diisi.";
      case "institution":
        return val ? "" : "Instansi atau perusahaan wajib diisi.";
      case "jobTitle":
        return val ? "" : "Jabatan saat ini wajib diisi.";
      case "bio":
        if (!val) return "Ringkasan profil wajib diisi.";
        if (val.length < 15) return "Ringkasan profil minimal 15 karakter.";
        return "";
      default:
        return "";
    }
  }

  function validateProfileForm() {
    let valid = true;
    let firstInvalid = null;

    const hasPhoto = Boolean(selectedPhotoFile || (serverPhotoUrl && !removePhotoFlag));
    if (togglePhotoRequired.checked && !hasPhoto) {
      setFieldError(profileFields, photoDropzone, "photo", "Foto profil wajib diunggah.");
      valid = false;
      firstInvalid = photoDropzone;
    } else {
      setFieldError(profileFields, photoDropzone, "photo", "");
    }

    Object.keys(profileFields).forEach((key) => {
      const msg = validateProfileField(key);
      setFieldError(profileFields, photoDropzone, key, msg);
      if (msg) {
        valid = false;
        if (!firstInvalid) firstInvalid = profileFields[key];
      }
    });

    if (firstInvalid) {
      firstInvalid.scrollIntoView({ behavior: "smooth", block: "center" });
      if (typeof firstInvalid.focus === "function") firstInvalid.focus({ preventScroll: true });
    }
    return valid;
  }

  // Dokumen Form Helpers
  function renderDocFilePreview() {
    const hasFile = Boolean(selectedDocFile);
    docFileSummary.hidden = !hasFile;
    docDropPrompt.hidden = hasFile;

    if (!hasFile) {
      docFileThumb.innerHTML = "PDF";
      docFileName.textContent = "";
      docFileSize.textContent = "";
      return;
    }

    docFileName.textContent = selectedDocFile.name;
    docFileSize.textContent = formatBytes(selectedDocFile.size);

    if (selectedDocFile.type.startsWith("image/")) {
      const objUrl = URL.createObjectURL(selectedDocFile);
      const img = document.createElement("img");
      img.onload = () => URL.revokeObjectURL(objUrl);
      img.src = objUrl;
      img.alt = selectedDocFile.name;
      docFileThumb.innerHTML = "";
      docFileThumb.appendChild(img);
    } else {
      docFileThumb.textContent = "PDF";
    }
  }

  function applyAutofillSuggestions(suggestions) {
    if (!suggestions) return;
    docFields.docType.value = suggestions.jenisDokumen || "Sertifikat";
    docFields.docYear.value = suggestions.tahunTerbit ? String(suggestions.tahunTerbit) : "";
    docFields.docTitle.value = suggestions.judul || "";
    docFields.docIssuer.value = suggestions.penerbit || "";
    docFields.docPeriod.value = suggestions.tanggalPeriode || "";
    docFields.docNotes.value = suggestions.keterangan || "";

    Object.keys(docFields).forEach((key) => {
      setFieldError(docFields, docDropzone, key, "");
    });
  }

  function clientFallbackAutofill(file) {
    const cleanName = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
    const yearMatch = cleanName.match(/\b(19[89]\d|20[0-3]\d)\b/);
    const modDate = file.lastModified ? new Date(file.lastModified) : new Date();
    const year = yearMatch ? Number(yearMatch[1]) : modDate.getFullYear();

    return {
      jenisDokumen: /\b(magang|intern|internship|pkl)\b/i.test(cleanName)
        ? "Magang"
        : /\b(pelatihan|seminar|workshop|bootcamp|training)\b/i.test(cleanName)
          ? "Pelatihan/Seminar"
          : /\b(penghargaan|award|juara)\b/i.test(cleanName)
            ? "Penghargaan"
            : "Sertifikat",
      judul: cleanName.replace(/\b(19[89]\d|20[0-3]\d)\b/g, "").trim() || "Dokumen Sertifikat",
      penerbit: "Terlampir pada Dokumen",
      tahunTerbit: year,
      tanggalPeriode: modDate.toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
      keterangan: "",
    };
  }

  async function inspectAndAutofillDoc(file) {
    docAutofillStatus.textContent = "Membaca isi file...";
    docAutofillStatus.className = "autofill-pill is-loading";

    try {
      const fd = new FormData();
      fd.append("fileDokumen", file);
      fd.append("lastModified", String(file.lastModified || Date.now()));

      const res = await fetch("/api/inspect-document", {
        method: "POST",
        body: fd,
      });
      const result = await res.json();
      if (!res.ok || !result.suggestions) {
        throw new Error(result.error || "Gagal membaca metadata file.");
      }

      applyAutofillSuggestions(result.suggestions);
      docAutofillStatus.textContent = "Terisi otomatis — silakan periksa";
      docAutofillStatus.className = "autofill-pill is-ready";
      showToast("Isian sertifikat terisi otomatis dari file!");
    } catch {
      applyAutofillSuggestions(clientFallbackAutofill(file));
      docAutofillStatus.textContent = "Terisi dari nama file";
      docAutofillStatus.className = "autofill-pill is-ready";
    }
  }

  function handleDocFile(file) {
    if (!file) return;
    const valid = DOC_MIMES.has(file.type) && DOC_EXT.test(file.name);
    if (!valid) {
      setFieldError(docFields, docDropzone, "docFile", "Format dokumen harus .pdf, .jpg, atau .png.");
      return;
    }
    if (file.size > MAX_DOC_BYTES) {
      setFieldError(docFields, docDropzone, "docFile", "Ukuran dokumen maksimal 10 MB.");
      return;
    }

    selectedDocFile = file;
    setFieldError(docFields, docDropzone, "docFile", "");
    renderDocFilePreview();
    inspectAndAutofillDoc(file);
  }

  function validateDocField(key) {
    const val = docFields[key].value.trim();
    switch (key) {
      case "docType":
        return val ? "" : "Jenis dokumen wajib dipilih.";
      case "docYear":
        if (!val) return "Tahun terbit wajib diisi.";
        if (!/^\d{4}$/.test(val) || Number(val) < 1970 || Number(val) > 2100) {
          return "Masukkan tahun 4 digit (1970–2100).";
        }
        return "";
      case "docTitle":
        if (!val) return "Judul / nama kegiatan / posisi magang wajib diisi.";
        return val.length < 2 ? "Minimal 2 karakter." : "";
      case "docIssuer":
        if (!val) return "Penerbit / instansi / perusahaan wajib diisi.";
        return val.length < 2 ? "Minimal 2 karakter." : "";
      case "docPeriod":
        if (!val) return "Tanggal terbit / periode wajib diisi.";
        return val.length < 3 ? "Mohon isi tanggal atau periode yang jelas." : "";
      default:
        return "";
    }
  }

  function validateDocForm() {
    let valid = true;
    let firstInvalid = null;

    Object.keys(docFields).forEach((key) => {
      const msg = validateDocField(key);
      setFieldError(docFields, docDropzone, key, msg);
      if (msg) {
        valid = false;
        if (!firstInvalid) firstInvalid = docFields[key];
      }
    });

    if (!selectedDocFile) {
      setFieldError(docFields, docDropzone, "docFile", "File dokumen (.pdf, .jpg, atau .png) wajib diunggah.");
      valid = false;
      if (!firstInvalid) firstInvalid = docDropzone;
    } else {
      setFieldError(docFields, docDropzone, "docFile", "");
    }

    if (firstInvalid) {
      firstInvalid.scrollIntoView({ behavior: "smooth", block: "center" });
      if (typeof firstInvalid.focus === "function") firstInvalid.focus({ preventScroll: true });
    }
    return valid;
  }

  function renderSavedDocsList(documents) {
    if (!documents || documents.length === 0) {
      savedDocsSummary.textContent = "Belum ada dokumen tersimpan di server.";
      savedDocsList.innerHTML =
        '<div class="empty-state"><p>Tambahkan sertifikat atau pengalaman magang melalui form di atas.</p></div>';
      return;
    }

    savedDocsSummary.textContent = `${documents.length} item tersimpan di SQLite (data/profile.db).`;
    savedDocsList.innerHTML = "";

    const sorted = [...documents].sort((a, b) => Number(b.tahunTerbit) - Number(a.tahunTerbit));
    sorted.forEach((doc) => {
      const row = document.createElement("div");
      row.className = "saved-doc-row";

      const info = document.createElement("div");
      info.className = "saved-doc-info";

      const title = document.createElement("strong");
      title.textContent = doc.judul;

      const meta = document.createElement("span");
      meta.textContent = `${doc.jenisDokumen} • ${doc.penerbit} • ${doc.tahunTerbit} (${doc.tanggalPeriode})`;

      info.append(title, meta);

      const actions = document.createElement("div");
      actions.className = "doc-item-actions";

      const downloadLink = document.createElement("a");
      downloadLink.href = doc.fileUrl;
      downloadLink.download = doc.fileName || "";
      downloadLink.className = "btn btn-outline btn-sm";
      downloadLink.textContent = "Unduh";

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-danger-ghost btn-sm";
      delBtn.textContent = "Hapus";
      delBtn.addEventListener("click", async () => {
        try {
          const res = await fetch(`/api/documents/${encodeURIComponent(doc.id)}`, {
            method: "DELETE",
          });
          const result = await res.json();
          if (!res.ok) throw new Error(result.error || "Gagal menghapus dokumen.");
          renderSavedDocsList(result.data.documents || []);
          showToast("Dokumen dihapus dari server.");
        } catch (err) {
          showToast(err.message, true);
        }
      });

      actions.append(downloadLink, delBtn);
      row.append(info, actions);
      savedDocsList.appendChild(row);
    });
  }

  async function loadInitialData() {
    try {
      const res = await fetch("/api/profile");
      if (!res.ok) throw new Error("Gagal mengambil data dari server.");
      const data = await res.json();

      if (data.profile) {
        const p = data.profile;
        profileFields.fullName.value = p.namaLengkap || "";
        profileFields.birthPlace.value = p.tempatLahir || "";
        profileFields.birthDate.value = p.tanggalLahir || "";
        profileFields.address.value = p.alamatDomisili || "";
        profileFields.email.value = p.email || "";
        profileFields.phone.value = p.nomorHp || "";
        profileFields.education.value = p.pendidikanTerakhir || "";
        profileFields.institution.value = p.instansi || "";
        profileFields.jobTitle.value = p.jabatanSaatIni || "";
        profileFields.bio.value = p.bioSingkat || "";
        togglePhotoRequired.checked = Boolean(p.fotoWajib);
        serverPhotoUrl = p.fotoUrl || "";

        profileServerStatus.textContent = "Data profil dimuat";
        profileServerStatus.classList.add("is-saved");
      } else {
        profileServerStatus.textContent = "Belum ada data tersimpan";
      }

      updatePhotoRequirementUI();
      updateBioCounter();
      renderPhotoPreview();
      renderSavedDocsList(data.documents || []);
    } catch (err) {
      profileServerStatus.textContent = "Gagal terhubung ke server";
      showToast(err.message, true);
    }
  }

  // Event Listeners: Foto Profil
  photoInput.addEventListener("change", (e) => {
    handlePhotoFile(e.target.files?.[0]);
    photoInput.value = "";
  });

  photoDropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    photoDropzone.classList.add("is-dragover");
  });
  photoDropzone.addEventListener("dragleave", () => {
    photoDropzone.classList.remove("is-dragover");
  });
  photoDropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    photoDropzone.classList.remove("is-dragover");
    handlePhotoFile(e.dataTransfer?.files?.[0]);
  });

  btnRemovePhoto.addEventListener("click", () => {
    selectedPhotoFile = null;
    removePhotoFlag = true;
    renderPhotoPreview();
    if (togglePhotoRequired.checked) {
      setFieldError(profileFields, photoDropzone, "photo", "Foto profil wajib diunggah.");
    }
  });

  togglePhotoRequired.addEventListener("change", updatePhotoRequirementUI);

  Object.keys(profileFields).forEach((key) => {
    const el = profileFields[key];
    el.addEventListener("input", () => {
      if (key === "bio") updateBioCounter();
      if (el.classList.contains("is-invalid")) {
        setFieldError(profileFields, photoDropzone, key, validateProfileField(key));
      }
    });
  });

  profileForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!validateProfileForm()) {
      showToast("Mohon lengkapi isian Data Diri yang wajib diisi.", true);
      return;
    }

    const formData = new FormData();
    formData.append("namaLengkap", profileFields.fullName.value.trim());
    formData.append("tempatLahir", profileFields.birthPlace.value.trim());
    formData.append("tanggalLahir", profileFields.birthDate.value);
    formData.append("alamatDomisili", profileFields.address.value.trim());
    formData.append("email", profileFields.email.value.trim());
    formData.append("nomorHp", profileFields.phone.value.trim());
    formData.append("pendidikanTerakhir", profileFields.education.value.trim());
    formData.append("instansi", profileFields.institution.value.trim());
    formData.append("jabatanSaatIni", profileFields.jobTitle.value.trim());
    formData.append("bioSingkat", profileFields.bio.value.trim());
    formData.append("fotoWajib", String(togglePhotoRequired.checked));
    formData.append("removePhoto", String(removePhotoFlag));
    if (selectedPhotoFile) {
      formData.append("fotoProfil", selectedPhotoFile);
    }

    btnSaveProfile.disabled = true;
    btnSaveProfile.textContent = "Menyimpan...";

    try {
      const res = await fetch("/api/save-profile", {
        method: "POST",
        body: formData,
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "Gagal menyimpan profil.");

      selectedPhotoFile = null;
      removePhotoFlag = false;
      serverPhotoUrl = result.data?.profile?.fotoUrl || "";
      renderPhotoPreview();

      profileServerStatus.textContent = "Tersimpan di server";
      profileServerStatus.classList.add("is-saved");
      showToast(result.message || "Data diri berhasil disimpan!");
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btnSaveProfile.disabled = false;
      btnSaveProfile.textContent = "Simpan Data Diri";
    }
  });

  // Event Listeners: Dokumen
  docFileInput.addEventListener("change", (e) => {
    handleDocFile(e.target.files?.[0]);
    docFileInput.value = "";
  });

  docDropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    docDropzone.classList.add("is-dragover");
  });
  docDropzone.addEventListener("dragleave", () => {
    docDropzone.classList.remove("is-dragover");
  });
  docDropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    docDropzone.classList.remove("is-dragover");
    handleDocFile(e.dataTransfer?.files?.[0]);
  });

  btnRemoveDocFile.addEventListener("click", () => {
    selectedDocFile = null;
    renderDocFilePreview();
    docAutofillStatus.textContent = "Isian otomatis aktif";
    docAutofillStatus.className = "autofill-pill";
    setFieldError(docFields, docDropzone, "docFile", "File dokumen wajib diunggah.");
  });

  Object.keys(docFields).forEach((key) => {
    const el = docFields[key];
    const evt = el.tagName === "SELECT" ? "change" : "input";
    el.addEventListener(evt, () => {
      if (el.classList.contains("is-invalid")) {
        setFieldError(docFields, docDropzone, key, validateDocField(key));
      }
    });
  });

  docForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!validateDocForm()) {
      showToast("Mohon lengkapi seluruh field item dokumen.", true);
      return;
    }

    const formData = new FormData();
    formData.append("jenisDokumen", docFields.docType.value);
    formData.append("tahunTerbit", docFields.docYear.value.trim());
    formData.append("judul", docFields.docTitle.value.trim());
    formData.append("penerbit", docFields.docIssuer.value.trim());
    formData.append("tanggalPeriode", docFields.docPeriod.value.trim());
    formData.append("keterangan", docFields.docNotes.value.trim());
    formData.append("fileDokumen", selectedDocFile);

    btnAddDoc.disabled = true;
    btnAddDoc.textContent = "Mengunggah...";

    try {
      const res = await fetch("/api/add-document", {
        method: "POST",
        body: formData,
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "Gagal menambahkan dokumen.");

      docForm.reset();
      selectedDocFile = null;
      docAutofillStatus.textContent = "Isian otomatis aktif";
      docAutofillStatus.className = "autofill-pill";
      renderDocFilePreview();
      renderSavedDocsList(result.data?.documents || []);
      showToast(result.message || "Dokumen berhasil ditambahkan!");
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btnAddDoc.disabled = false;
      btnAddDoc.textContent = "Tambah Dokumen";
    }
  });

  loadInitialData();
})();
