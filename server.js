const express = require("express");
const multer = require("multer");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");

const db = require("./db");
const { inferDocumentFields } = require("./documentInspector");

const app = express();
const PORT = process.env.PORT || 3000;

const IS_VERCEL = Boolean(process.env.VERCEL);
const ROOT_DIR = __dirname;
const RUNTIME_BASE_DIR = IS_VERCEL ? path.join(os.tmpdir(), "my_profile") : ROOT_DIR;
const DATA_DIR = path.join(RUNTIME_BASE_DIR, "data");
const UPLOADS_DIR = path.join(RUNTIME_BASE_DIR, "uploads");
const PHOTO_DIR = path.join(UPLOADS_DIR, "photo");
const DOCUMENTS_DIR = path.join(UPLOADS_DIR, "documents");

const PHOTO_ALLOWED_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const PHOTO_ALLOWED_EXT = /\.(jpe?g|png|webp)$/i;
const DOC_ALLOWED_MIMES = new Set(["application/pdf", "image/jpeg", "image/png"]);
const DOC_ALLOWED_EXT = /\.(pdf|jpe?g|png)$/i;

function ensureDirectories() {
  [DATA_DIR, PHOTO_DIR, DOCUMENTS_DIR].forEach((dirPath) => {
    fs.mkdirSync(dirPath, { recursive: true });
  });
}

function sanitizeFilename(originalName) {
  const ext = path.extname(originalName).toLowerCase();
  const base = path
    .basename(originalName, ext)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const suffix = crypto.randomBytes(4).toString("hex");
  return `${Date.now()}-${base || "file"}-${suffix}${ext}`;
}

function safeDeleteUploadedFile(relativeUrl, expectedBaseDir) {
  if (!relativeUrl || typeof relativeUrl !== "string") return;
  const normalized = relativeUrl.replace(/^\/+/, "");
  const fullPath = path.resolve(RUNTIME_BASE_DIR, normalized);
  const resolvedBase = path.resolve(expectedBaseDir);

  if (!fullPath.startsWith(resolvedBase + path.sep)) return;
  if (fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch {
      // Abaikan jika file sedang terkunci
    }
  }
}

ensureDirectories();

// Konfigurasi Multer untuk Foto Profil
const photoStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, PHOTO_DIR),
  filename: (_req, file, cb) => cb(null, sanitizeFilename(file.originalname)),
});

const uploadPhoto = multer({
  storage: photoStorage,
  limits: { fileSize: 2 * 1024 * 1024 }, // 2 MB
  fileFilter: (_req, file, cb) => {
    const valid =
      PHOTO_ALLOWED_MIMES.has(file.mimetype) && PHOTO_ALLOWED_EXT.test(file.originalname);
    if (!valid) {
      return cb(new Error("Format foto profil harus .jpg, .png, atau .webp."));
    }
    cb(null, true);
  },
});

// Konfigurasi Multer untuk File Sertifikat / Magang / Dokumen
const docStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, DOCUMENTS_DIR),
  filename: (_req, file, cb) => cb(null, sanitizeFilename(file.originalname)),
});

const docFileFilter = (_req, file, cb) => {
  const valid = DOC_ALLOWED_MIMES.has(file.mimetype) && DOC_ALLOWED_EXT.test(file.originalname);
  if (!valid) {
    return cb(new Error("Format dokumen harus .pdf, .jpg, atau .png."));
  }
  cb(null, true);
};

const uploadDocument = multer({
  storage: docStorage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
  fileFilter: docFileFilter,
});

// Multer memoryStorage untuk inspeksi metadata/isi file sebelum disimpan
const inspectUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: docFileFilter,
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Sajikan file upload secara statis
app.use("/uploads", express.static(UPLOADS_DIR));

// Sajikan halaman frontend & aset spesifik secara eksplisit agar terbaca oleh bundler Vercel
app.get("/", (_req, res) => res.sendFile(path.join(ROOT_DIR, "index.html")));
app.get("/index.html", (_req, res) => res.sendFile(path.join(ROOT_DIR, "index.html")));
app.get("/form.html", (_req, res) => res.sendFile(path.join(ROOT_DIR, "form.html")));
app.get("/styles.css", (_req, res) => res.sendFile(path.join(ROOT_DIR, "styles.css")));
app.get("/app.js", (_req, res) => res.sendFile(path.join(ROOT_DIR, "app.js")));
app.get("/form.js", (_req, res) => res.sendFile(path.join(ROOT_DIR, "form.js")));

// Pastikan database SQLite (sql.js) siap sebelum memproses rute API
app.use("/api", async (_req, _res, next) => {
  try {
    await db.ready();
    next();
  } catch (err) {
    next(err);
  }
});

// GET /api/profile - Ambil seluruh data diri dan daftar dokumen dari SQLite
app.get("/api/profile", (_req, res) => {
  res.json(db.getFullStore());
});

// POST /api/save-profile - Simpan data diri (tanpa NIK) dan foto ke SQLite + uploads/photo
app.post("/api/save-profile", uploadPhoto.single("fotoProfil"), (req, res) => {
  const store = db.getFullStore();
  const body = req.body || {};

  const requiredFields = [
    ["namaLengkap", "Nama lengkap"],
    ["tempatLahir", "Tempat lahir"],
    ["tanggalLahir", "Tanggal lahir"],
    ["alamatDomisili", "Alamat domisili"],
    ["email", "Email"],
    ["nomorHp", "Nomor HP / WhatsApp"],
    ["pendidikanTerakhir", "Pendidikan terakhir"],
    ["instansi", "Instansi / Perusahaan"],
    ["jabatanSaatIni", "Jabatan saat ini"],
    ["bioSingkat", "Ringkasan profil / bio singkat"],
  ];

  for (const [key, label] of requiredFields) {
    if (!String(body[key] || "").trim()) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: `${label} wajib diisi.` });
    }
  }

  const removePhoto = body.removePhoto === "true";
  const fotoWajib = body.fotoWajib === "true";
  const prevPhotoUrl = store.profile?.fotoUrl || "";
  let nextPhotoUrl = prevPhotoUrl;

  if (req.file) {
    nextPhotoUrl = `/uploads/photo/${req.file.filename}`;
    if (prevPhotoUrl && prevPhotoUrl !== nextPhotoUrl) {
      safeDeleteUploadedFile(prevPhotoUrl, PHOTO_DIR);
    }
  } else if (removePhoto) {
    if (prevPhotoUrl) safeDeleteUploadedFile(prevPhotoUrl, PHOTO_DIR);
    nextPhotoUrl = "";
  }

  if (fotoWajib && !nextPhotoUrl) {
    return res.status(400).json({ error: "Foto profil wajib diunggah." });
  }

  const saved = db.saveProfile({
    namaLengkap: String(body.namaLengkap).trim(),
    tempatLahir: String(body.tempatLahir).trim(),
    tanggalLahir: String(body.tanggalLahir).trim(),
    alamatDomisili: String(body.alamatDomisili).trim(),
    email: String(body.email).trim(),
    nomorHp: String(body.nomorHp).trim(),
    pendidikanTerakhir: String(body.pendidikanTerakhir).trim(),
    instansi: String(body.instansi).trim(),
    jabatanSaatIni: String(body.jabatanSaatIni).trim(),
    bioSingkat: String(body.bioSingkat).trim(),
    fotoWajib,
    fotoUrl: nextPhotoUrl,
  });

  res.json({
    message: "Data diri dan foto profil berhasil disimpan ke database.",
    data: saved,
  });
});

// POST /api/inspect-document - Baca metadata/isi file untuk pengisian otomatis form
app.post("/api/inspect-document", inspectUpload.single("fileDokumen"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "File dokumen wajib disertakan." });
  }

  const suggestions = inferDocumentFields({
    buffer: req.file.buffer,
    originalName: req.file.originalname,
    mimeType: req.file.mimetype,
    lastModified: req.body?.lastModified,
  });

  res.json({ suggestions });
});

// POST /api/add-document - Upload file dokumen dan tambahkan item ke SQLite
app.post("/api/add-document", uploadDocument.single("fileDokumen"), (req, res) => {
  const body = req.body || {};

  const jenisDokumen = String(body.jenisDokumen || "").trim();
  const judul = String(body.judul || "").trim();
  const penerbit = String(body.penerbit || "").trim();
  const tahunRaw = String(body.tahunTerbit || "").trim();
  const tanggalPeriode = String(body.tanggalPeriode || "").trim();
  const keterangan = String(body.keterangan || "").trim();

  const cleanupFile = () => {
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
  };

  if (!jenisDokumen || !judul || !penerbit || !tahunRaw || !tanggalPeriode) {
    cleanupFile();
    return res.status(400).json({
      error: "Jenis dokumen, judul, penerbit, tahun terbit, dan tanggal/periode wajib diisi.",
    });
  }

  if (!/^\d{4}$/.test(tahunRaw) || Number(tahunRaw) < 1970 || Number(tahunRaw) > 2100) {
    cleanupFile();
    return res.status(400).json({ error: "Tahun terbit harus berupa angka 4 digit (1970–2100)." });
  }

  if (!req.file) {
    return res.status(400).json({ error: "File dokumen (.pdf, .jpg, atau .png) wajib diunggah." });
  }

  const newItem = {
    id: `doc_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
    jenisDokumen,
    judul,
    penerbit,
    tahunTerbit: Number(tahunRaw),
    tanggalPeriode,
    keterangan,
    fileName: req.file.originalname,
    fileType: req.file.mimetype,
    fileSize: req.file.size,
    fileUrl: `/uploads/documents/${req.file.filename}`,
    createdAt: new Date().toISOString(),
  };

  const result = db.addDocument(newItem);

  res.status(201).json({
    message: "Dokumen berhasil ditambahkan ke database.",
    item: result.item,
    data: result.data,
  });
});

// DELETE /api/documents/:id - Hapus item dokumen & filenya
app.delete("/api/documents/:id", (req, res) => {
  const { id } = req.params;
  const target = db.getDocumentById(id);

  if (!target) {
    return res.status(404).json({ error: "Item dokumen tidak ditemukan." });
  }

  safeDeleteUploadedFile(target.fileUrl, DOCUMENTS_DIR);
  const saved = db.deleteDocument(id);

  res.json({
    message: "Item dokumen berhasil dihapus.",
    data: saved,
  });
});

// GET /api/backup - Unduh cadangan JSON dari SQLite
app.get("/api/backup", (_req, res) => {
  const payload = db.getFullStore();
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="profile-backup.json"');
  res.send(JSON.stringify(payload, null, 2));
});

// GET /api/backup-db - Unduh cadangan file database SQLite mentah
app.get("/api/backup-db", (_req, res) => {
  res.download(db.DB_PATH, "profile-backup.db");
});

// Penanganan error upload Multer & error umum
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({ error: "Ukuran file melebihi batas yang diizinkan." });
    }
    return res.status(400).json({ error: `Gagal mengunggah file: ${err.message}` });
  }
  if (err) {
    return res.status(400).json({ error: err.message || "Terjadi kesalahan pada server." });
  }
});

if (require.main === module) {
  db.ready()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`Server profil berjalan di http://localhost:${PORT}`);
        console.log(`Database SQLite    : ${db.DB_PATH}`);
        console.log(`Halaman form input : http://localhost:${PORT}/form.html`);
        console.log(`Halaman tampilan   : http://localhost:${PORT}/`);
      });
    })
    .catch((err) => {
      console.error("Gagal menginisialisasi database SQLite:", err);
      process.exit(1);
    });
}

module.exports = app;
