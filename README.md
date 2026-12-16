# My Profile — Web Profil & Arsip Sertifikat

Aplikasi web profil personal, pengelolaan sertifikat/magang/dokumen, pencarian per tahun, cetak PDF, serta penyimpanan database lokal **SQLite (`sql.js` WebAssembly)** menggunakan **Node.js + Express + Multer**.

## Fitur Utama
- **Data Diri & Foto Profil** (tanpa NIK untuk menjaga privasi).
- **Isian Otomatis Dokumen**: Unggah file sertifikat/dokumen (`.pdf`, `.jpg`, `.png`) dan field formulir (jenis, judul, penerbit, tahun terbit, periode, nomor sertifikat) terisi otomatis.
- **Database SQLite (`data/profile.db`)**: Penyimpanan relasional ringan dengan tabel `profile` dan `documents`, disertai migrasi otomatis dari `data/profile.json` bila tersedia.
- **Pencarian, Filter & Pengelompokan per Tahun**: Cari berdasarkan judul, penerbit, jenis, keterangan, atau tahun, serta filter dan urutkan dari tahun terbaru.
- **Cetak PDF & Cadangan Data**: Mendukung cetak/simpan PDF (`@media print`) dan unduh cadangan JSON (`/api/backup`) maupun database SQLite (`/api/backup-db`).

## Menjalankan Secara Lokal
```bash
npm install
npm start
```
- Halaman Input & Tambah Dokumen: `http://localhost:3000/form.html`
- Halaman Profil, Pencarian & Cetak PDF: `http://localhost:3000`

## Deploy ke Vercel
Proyek ini dilengkapi dengan [vercel.json](vercel.json). Saat berjalan di Vercel (`process.env.VERCEL`), penyimpanan runtime SQLite dan file unggahan otomatis diarahkan ke direktori `/tmp/my_profile` karena filesystem utama Vercel bersifat *read-only*.
> Catatan: Direktori `/tmp` pada serverless function bersifat sementara (ephemeral) dan ukuran payload upload serverless Vercel dibatasi hingga ~4,5 MB. Gunakan tombol **Unduh Cadangan Data (JSON)** secara berkala atau hubungkan ke database/storage cloud untuk persistensi permanen.
