const Database = require("better-sqlite3");
const fs = require("fs");
const os = require("os");
const path = require("path");

const IS_VERCEL = Boolean(process.env.VERCEL);
const RUNTIME_BASE_DIR = IS_VERCEL ? path.join(os.tmpdir(), "my_profile") : __dirname;
const DATA_DIR = path.join(RUNTIME_BASE_DIR, "data");
const DB_PATH = path.join(DATA_DIR, "profile.db");
const LEGACY_JSON_PATH = path.join(__dirname, "data", "profile.json");

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");

db.exec(`
  CREATE TABLE IF NOT EXISTS profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    nama_lengkap TEXT NOT NULL,
    tempat_lahir TEXT NOT NULL,
    tanggal_lahir TEXT NOT NULL,
    alamat_domisili TEXT NOT NULL,
    email TEXT NOT NULL,
    nomor_hp TEXT NOT NULL,
    pendidikan_terakhir TEXT NOT NULL,
    instansi TEXT NOT NULL,
    jabatan_saat_ini TEXT NOT NULL,
    bio_singkat TEXT NOT NULL,
    foto_wajib INTEGER NOT NULL DEFAULT 0,
    foto_url TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    jenis_dokumen TEXT NOT NULL,
    judul TEXT NOT NULL,
    penerbit TEXT NOT NULL,
    tahun_terbit INTEGER NOT NULL,
    tanggal_periode TEXT NOT NULL,
    keterangan TEXT NOT NULL DEFAULT '',
    file_name TEXT NOT NULL,
    file_type TEXT NOT NULL,
    file_size INTEGER NOT NULL DEFAULT 0,
    file_url TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_documents_year ON documents (tahun_terbit DESC);
  CREATE INDEX IF NOT EXISTS idx_documents_type ON documents (jenis_dokumen);
`);

function mapProfileRow(row) {
  if (!row) return null;
  return {
    namaLengkap: row.nama_lengkap,
    tempatLahir: row.tempat_lahir,
    tanggalLahir: row.tanggal_lahir,
    alamatDomisili: row.alamat_domisili,
    email: row.email,
    nomorHp: row.nomor_hp,
    pendidikanTerakhir: row.pendidikan_terakhir,
    instansi: row.instansi,
    jabatanSaatIni: row.jabatan_saat_ini,
    bioSingkat: row.bio_singkat,
    fotoWajib: Boolean(row.foto_wajib),
    fotoUrl: row.foto_url || "",
    updatedAt: row.updated_at,
  };
}

function mapDocumentRow(row) {
  return {
    id: row.id,
    jenisDokumen: row.jenis_dokumen,
    judul: row.judul,
    penerbit: row.penerbit,
    tahunTerbit: row.tahun_terbit,
    tanggalPeriode: row.tanggal_periode,
    keterangan: row.keterangan || "",
    fileName: row.file_name,
    fileType: row.file_type,
    fileSize: row.file_size,
    fileUrl: row.file_url,
    createdAt: row.created_at,
  };
}

const stmtGetProfile = db.prepare("SELECT * FROM profile WHERE id = 1");
const stmtGetDocs = db.prepare(
  "SELECT * FROM documents ORDER BY tahun_terbit DESC, created_at DESC"
);
const stmtGetDocById = db.prepare("SELECT * FROM documents WHERE id = ?");
const stmtDeleteDoc = db.prepare("DELETE FROM documents WHERE id = ?");

const stmtUpsertProfile = db.prepare(`
  INSERT INTO profile (
    id, nama_lengkap, tempat_lahir, tanggal_lahir, alamat_domisili,
    email, nomor_hp, pendidikan_terakhir, instansi, jabatan_saat_ini,
    bio_singkat, foto_wajib, foto_url, updated_at
  ) VALUES (
    1, @namaLengkap, @tempatLahir, @tanggalLahir, @alamatDomisili,
    @email, @nomorHp, @pendidikanTerakhir, @instansi, @jabatanSaatIni,
    @bioSingkat, @fotoWajib, @fotoUrl, @updatedAt
  )
  ON CONFLICT(id) DO UPDATE SET
    nama_lengkap = excluded.nama_lengkap,
    tempat_lahir = excluded.tempat_lahir,
    tanggal_lahir = excluded.tanggal_lahir,
    alamat_domisili = excluded.alamat_domisili,
    email = excluded.email,
    nomor_hp = excluded.nomor_hp,
    pendidikan_terakhir = excluded.pendidikan_terakhir,
    instansi = excluded.instansi,
    jabatan_saat_ini = excluded.jabatan_saat_ini,
    bio_singkat = excluded.bio_singkat,
    foto_wajib = excluded.foto_wajib,
    foto_url = excluded.foto_url,
    updated_at = excluded.updated_at
`);

const stmtInsertDoc = db.prepare(`
  INSERT INTO documents (
    id, jenis_dokumen, judul, penerbit, tahun_terbit, tanggal_periode,
    keterangan, file_name, file_type, file_size, file_url, created_at
  ) VALUES (
    @id, @jenisDokumen, @judul, @penerbit, @tahunTerbit, @tanggalPeriode,
    @keterangan, @fileName, @fileType, @fileSize, @fileUrl, @createdAt
  )
`);

// Migrasi otomatis satu kali dari data/profile.json bila database masih kosong
function migrateLegacyJsonIfNeeded() {
  const hasProfile = Boolean(stmtGetProfile.get());
  const docCount = db.prepare("SELECT COUNT(*) AS cnt FROM documents").get().cnt;
  if (hasProfile || docCount > 0 || !fs.existsSync(LEGACY_JSON_PATH)) return;

  try {
    const raw = fs.readFileSync(LEGACY_JSON_PATH, "utf8");
    const parsed = JSON.parse(raw);

    const runMigration = db.transaction(() => {
      if (parsed.profile && parsed.profile.namaLengkap) {
        stmtUpsertProfile.run({
          namaLengkap: parsed.profile.namaLengkap || "",
          tempatLahir: parsed.profile.tempatLahir || "",
          tanggalLahir: parsed.profile.tanggalLahir || "",
          alamatDomisili: parsed.profile.alamatDomisili || "",
          email: parsed.profile.email || "",
          nomorHp: parsed.profile.nomorHp || "",
          pendidikanTerakhir: parsed.profile.pendidikanTerakhir || "",
          instansi: parsed.profile.instansi || "",
          jabatanSaatIni: parsed.profile.jabatanSaatIni || "",
          bioSingkat: parsed.profile.bioSingkat || "",
          fotoWajib: parsed.profile.fotoWajib ? 1 : 0,
          fotoUrl: parsed.profile.fotoUrl || "",
          updatedAt: parsed.profile.updatedAt || new Date().toISOString(),
        });
      }

      if (Array.isArray(parsed.documents)) {
        for (const doc of parsed.documents) {
          if (!doc || !doc.id) continue;
          stmtInsertDoc.run({
            id: doc.id,
            jenisDokumen: doc.jenisDokumen || "Sertifikat",
            judul: doc.judul || "Dokumen",
            penerbit: doc.penerbit || "-",
            tahunTerbit: Number(doc.tahunTerbit) || new Date().getFullYear(),
            tanggalPeriode: doc.tanggalPeriode || "-",
            keterangan: doc.keterangan || "",
            fileName: doc.fileName || "dokumen",
            fileType: doc.fileType || "application/pdf",
            fileSize: Number(doc.fileSize) || 0,
            fileUrl: doc.fileUrl || "",
            createdAt: doc.createdAt || new Date().toISOString(),
          });
        }
      }
    });

    runMigration();
  } catch {
    // Abaikan jika profile.json lama tidak valid
  }
}

migrateLegacyJsonIfNeeded();

function getFullStore() {
  const profile = mapProfileRow(stmtGetProfile.get());
  const documents = stmtGetDocs.all().map(mapDocumentRow);
  const latestDocDate = documents[0]?.createdAt || null;
  const updatedAt = profile?.updatedAt || latestDocDate || null;

  return {
    updatedAt,
    profile,
    documents,
  };
}

function saveProfile(profileInput) {
  const now = new Date().toISOString();
  stmtUpsertProfile.run({
    namaLengkap: profileInput.namaLengkap,
    tempatLahir: profileInput.tempatLahir,
    tanggalLahir: profileInput.tanggalLahir,
    alamatDomisili: profileInput.alamatDomisili,
    email: profileInput.email,
    nomorHp: profileInput.nomorHp,
    pendidikanTerakhir: profileInput.pendidikanTerakhir,
    instansi: profileInput.instansi,
    jabatanSaatIni: profileInput.jabatanSaatIni,
    bioSingkat: profileInput.bioSingkat,
    fotoWajib: profileInput.fotoWajib ? 1 : 0,
    fotoUrl: profileInput.fotoUrl || "",
    updatedAt: now,
  });
  return getFullStore();
}

function addDocument(docInput) {
  stmtInsertDoc.run({
    id: docInput.id,
    jenisDokumen: docInput.jenisDokumen,
    judul: docInput.judul,
    penerbit: docInput.penerbit,
    tahunTerbit: docInput.tahunTerbit,
    tanggalPeriode: docInput.tanggalPeriode,
    keterangan: docInput.keterangan || "",
    fileName: docInput.fileName,
    fileType: docInput.fileType,
    fileSize: docInput.fileSize,
    fileUrl: docInput.fileUrl,
    createdAt: docInput.createdAt,
  });
  return {
    item: docInput,
    data: getFullStore(),
  };
}

function getDocumentById(id) {
  const row = stmtGetDocById.get(id);
  return row ? mapDocumentRow(row) : null;
}

function deleteDocument(id) {
  stmtDeleteDoc.run(id);
  return getFullStore();
}

function clearAllDataForTest() {
  db.exec("DELETE FROM documents; DELETE FROM profile;");
}

module.exports = {
  DB_PATH,
  getFullStore,
  saveProfile,
  addDocument,
  getDocumentById,
  deleteDocument,
  clearAllDataForTest,
};
