const initSqlJs = require("sql.js");
const fs = require("fs");
const os = require("os");
const path = require("path");

const IS_VERCEL = Boolean(process.env.VERCEL);
const RUNTIME_BASE_DIR = IS_VERCEL ? path.join(os.tmpdir(), "my_profile") : __dirname;
const DATA_DIR = path.join(RUNTIME_BASE_DIR, "data");
const DB_PATH = path.join(DATA_DIR, "profile.db");
const LEGACY_JSON_PATH = path.join(__dirname, "data", "profile.json");

let sqlDb = null;
let initPromise = null;

function persistDbToDisk() {
  if (!sqlDb) return;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const data = sqlDb.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

function queryOne(sql, params = []) {
  const stmt = sqlDb.prepare(sql);
  stmt.bind(params);
  const row = stmt.step() ? stmt.getAsObject() : null;
  stmt.free();
  return row;
}

function queryAll(sql, params = []) {
  const stmt = sqlDb.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

function runSql(sql, params = []) {
  const stmt = sqlDb.prepare(sql);
  stmt.run(params);
  stmt.free();
}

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
    tahunTerbit: Number(row.tahun_terbit),
    tanggalPeriode: row.tanggal_periode,
    keterangan: row.keterangan || "",
    fileName: row.file_name,
    fileType: row.file_type,
    fileSize: Number(row.file_size) || 0,
    fileUrl: row.file_url,
    createdAt: row.created_at,
  };
}

function upsertProfileRow(p) {
  runSql(
    `INSERT INTO profile (
      id, nama_lengkap, tempat_lahir, tanggal_lahir, alamat_domisili,
      email, nomor_hp, pendidikan_terakhir, instansi, jabatan_saat_ini,
      bio_singkat, foto_wajib, foto_url, updated_at
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
      updated_at = excluded.updated_at`,
    [
      p.namaLengkap,
      p.tempatLahir,
      p.tanggalLahir,
      p.alamatDomisili,
      p.email,
      p.nomorHp,
      p.pendidikanTerakhir,
      p.instansi,
      p.jabatanSaatIni,
      p.bioSingkat,
      p.fotoWajib ? 1 : 0,
      p.fotoUrl || "",
      p.updatedAt,
    ]
  );
}

function insertDocumentRow(d) {
  runSql(
    `INSERT INTO documents (
      id, jenis_dokumen, judul, penerbit, tahun_terbit, tanggal_periode,
      keterangan, file_name, file_type, file_size, file_url, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      d.id,
      d.jenisDokumen,
      d.judul,
      d.penerbit,
      Number(d.tahunTerbit),
      d.tanggalPeriode,
      d.keterangan || "",
      d.fileName,
      d.fileType,
      Number(d.fileSize) || 0,
      d.fileUrl,
      d.createdAt,
    ]
  );
}

function migrateLegacyJsonIfNeeded() {
  const hasProfile = Boolean(queryOne("SELECT id FROM profile WHERE id = 1"));
  const docCountRow = queryOne("SELECT COUNT(*) AS cnt FROM documents");
  const docCount = docCountRow ? Number(docCountRow.cnt) : 0;

  if (hasProfile || docCount > 0 || !fs.existsSync(LEGACY_JSON_PATH)) return;

  try {
    const raw = fs.readFileSync(LEGACY_JSON_PATH, "utf8");
    const parsed = JSON.parse(raw);
    let changed = false;

    if (parsed.profile && parsed.profile.namaLengkap) {
      upsertProfileRow({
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
        fotoWajib: Boolean(parsed.profile.fotoWajib),
        fotoUrl: parsed.profile.fotoUrl || "",
        updatedAt: parsed.profile.updatedAt || new Date().toISOString(),
      });
      changed = true;
    }

    if (Array.isArray(parsed.documents)) {
      for (const doc of parsed.documents) {
        if (!doc || !doc.id) continue;
        insertDocumentRow({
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
        changed = true;
      }
    }

    if (changed) {
      persistDbToDisk();
    }
  } catch {
    // Abaikan jika profile.json lama tidak valid
  }
}

async function initialize() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const wasmPath = require.resolve("sql.js/dist/sql-wasm.wasm");
  const SQL = await initSqlJs({
    locateFile: () => wasmPath,
  });

  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    sqlDb = new SQL.Database(fileBuffer);
  } else {
    sqlDb = new SQL.Database();
  }

  sqlDb.run(`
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

  migrateLegacyJsonIfNeeded();
  if (!fs.existsSync(DB_PATH)) {
    persistDbToDisk();
  }
}

function ready() {
  if (!initPromise) {
    initPromise = initialize();
  }
  return initPromise;
}

function assertReady() {
  if (!sqlDb) {
    throw new Error("Database SQLite belum selesai diinisialisasi.");
  }
}

function getFullStore() {
  assertReady();
  const profile = mapProfileRow(queryOne("SELECT * FROM profile WHERE id = 1"));
  const documents = queryAll(
    "SELECT * FROM documents ORDER BY tahun_terbit DESC, created_at DESC"
  ).map(mapDocumentRow);
  const latestDocDate = documents[0]?.createdAt || null;
  const updatedAt = profile?.updatedAt || latestDocDate || null;

  return {
    updatedAt,
    profile,
    documents,
  };
}

function saveProfile(profileInput) {
  assertReady();
  const now = new Date().toISOString();
  upsertProfileRow({
    ...profileInput,
    updatedAt: now,
  });
  persistDbToDisk();
  return getFullStore();
}

function addDocument(docInput) {
  assertReady();
  insertDocumentRow(docInput);
  persistDbToDisk();
  return {
    item: docInput,
    data: getFullStore(),
  };
}

function getDocumentById(id) {
  assertReady();
  const row = queryOne("SELECT * FROM documents WHERE id = ?", [id]);
  return row ? mapDocumentRow(row) : null;
}

function deleteDocument(id) {
  assertReady();
  runSql("DELETE FROM documents WHERE id = ?", [id]);
  persistDbToDisk();
  return getFullStore();
}

function clearAllDataForTest() {
  assertReady();
  sqlDb.run("DELETE FROM documents; DELETE FROM profile;");
  persistDbToDisk();
}

module.exports = {
  DB_PATH,
  ready,
  getFullStore,
  saveProfile,
  addDocument,
  getDocumentById,
  deleteDocument,
  clearAllDataForTest,
};
