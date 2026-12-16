const path = require("path");
const zlib = require("zlib");

const MONTHS_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

const GENERIC_PDF_AUTHORS =
  /^(adobe|canva|microsoft|google docs|chrome|mozilla|libreoffice|writer|preview|skia|pdfkit|wkhtmltopdf|jasper|unknown|user|admin)/i;

const KNOWN_ISSUERS = [
  "Dicoding Indonesia",
  "Dicoding",
  "Google Cloud",
  "Google",
  "Microsoft",
  "AWS",
  "Amazon Web Services",
  "Coursera",
  "Udemy",
  "edX",
  "LinkedIn Learning",
  "Cisco",
  "Oracle",
  "Meta",
  "IBM",
  "BNSP",
  "Kominfo",
  "Kemendikbud",
  "Kampus Merdeka",
  "MySkill",
  "RevoU",
  "Hacktiv8",
  "Binar Academy",
  "Sanbercode",
  "Ruangguru",
  "Skill Academy",
  "Alibaba Cloud",
];

function formatShortDateId(dateObj) {
  if (!dateObj || Number.isNaN(dateObj.getTime())) return "";
  const d = dateObj.getDate();
  const m = MONTHS_ID[dateObj.getMonth()];
  const y = dateObj.getFullYear();
  return `${d} ${m} ${y}`;
}

function toTitleCase(str) {
  return str
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      if (/^[A-Z0-9]{2,5}$/.test(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

function decodePdfLiteral(raw) {
  if (!raw) return "";
  if (raw.startsWith("<") && raw.endsWith(">")) {
    const hex = raw.slice(1, -1).replace(/\s+/g, "");
    if (hex.toUpperCase().startsWith("FEFF")) {
      const buf = Buffer.from(hex.slice(4), "hex");
      // UTF-16BE -> swap bytes for UTF-16LE in Node
      const swapped = Buffer.alloc(buf.length);
      for (let i = 0; i + 1 < buf.length; i += 2) {
        swapped[i] = buf[i + 1];
        swapped[i + 1] = buf[i];
      }
      return swapped.toString("utf16le").replace(/\0/g, "").trim();
    }
    return Buffer.from(hex, "hex").toString("utf8").replace(/\0/g, "").trim();
  }

  return raw
    .replace(/\\([()\\])/g, "$1")
    .replace(/\\n/g, " ")
    .replace(/\\r/g, " ")
    .replace(/\\t/g, " ")
    .replace(/\\\d{3}/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractPdfDetails(buffer) {
  const rawLatin = buffer.toString("latin1");
  const meta = {
    title: "",
    author: "",
    subject: "",
    creationDate: "",
  };

  const infoRegex = /\/(Title|Author|Subject|CreationDate)\s*(\((?:\\.|[^\\)])*\)|<[0-9A-Fa-f\s]+>)/g;
  let match;
  while ((match = infoRegex.exec(rawLatin)) !== null) {
    const key = match[1].charAt(0).toLowerCase() + match[1].slice(1);
    const val = decodePdfLiteral(match[2].replace(/^\(|\)$/g, ""));
    if (val && !meta[key]) {
      meta[key] = val;
    }
  }

  // Ekstrak teks dari stream PDF (mendukung FlateDecode & stream teks biasa)
  const textChunks = [];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let streamCount = 0;
  while ((match = streamRegex.exec(rawLatin)) !== null && streamCount < 40) {
    streamCount += 1;
    const rawStream = Buffer.from(match[1], "latin1");
    let contentStr = "";

    try {
      contentStr = zlib.inflateSync(rawStream).toString("latin1");
    } catch {
      contentStr = match[1];
    }

    if (!contentStr.includes("Tj") && !contentStr.includes("TJ")) continue;

    const tjRegex = /\((?:\\.|[^\\)])*\)\s*Tj|\[((?:\\.|[^\]])*)\]\s*TJ/g;
    let tjMatch;
    while ((tjMatch = tjRegex.exec(contentStr)) !== null) {
      if (tjMatch[1]) {
        const innerRegex = /\(((?:\\.|[^\\)])*)\)/g;
        let partMatch;
        const parts = [];
        while ((partMatch = innerRegex.exec(tjMatch[1])) !== null) {
          parts.push(decodePdfLiteral(partMatch[1]));
        }
        const joined = parts.join("").trim();
        if (joined) textChunks.push(joined);
      } else {
        const single = tjMatch[0].replace(/\s*Tj$/, "");
        const decoded = decodePdfLiteral(single.slice(1, -1));
        if (decoded) textChunks.push(decoded);
      }
    }
  }

  return {
    meta,
    text: textChunks.join(" ").replace(/\s+/g, " ").trim(),
    lines: textChunks,
  };
}

function parsePdfCreationDate(creationStr) {
  if (!creationStr) return null;
  const m = creationStr.match(/D:(\d{4})(\d{2})?(\d{2})?/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = m[2] ? Number(m[2]) - 1 : 0;
  const d = m[3] ? Number(m[3]) : 1;
  const dt = new Date(y, mo, d);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function inferDocumentFields({ buffer, originalName, mimeType, lastModified }) {
  const baseName = path.basename(originalName || "dokumen", path.extname(originalName || ""));
  const cleanFileWords = baseName.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();

  let pdfInfo = { meta: {}, text: "", lines: [] };
  if (mimeType === "application/pdf" || /\.pdf$/i.test(originalName || "")) {
    try {
      pdfInfo = extractPdfDetails(buffer);
    } catch {
      // Abaikan jika PDF terenkripsi / struktur khusus
    }
  }

  const combinedText = [
    cleanFileWords,
    pdfInfo.meta.title,
    pdfInfo.meta.author,
    pdfInfo.meta.subject,
    pdfInfo.text,
  ]
    .filter(Boolean)
    .join(" ");

  // 1. Deteksi Jenis Dokumen
  let jenisDokumen = "Sertifikat";
  if (/\b(magang|intern|internship|pkl|praktik kerja)\b/i.test(combinedText)) {
    jenisDokumen = "Magang";
  } else if (/\b(pelatihan|seminar|workshop|webinar|bootcamp|training|kursus)\b/i.test(combinedText)) {
    jenisDokumen = "Pelatihan/Seminar";
  } else if (/\b(penghargaan|award|juara|winner|prestasi|apresiasi)\b/i.test(combinedText)) {
    jenisDokumen = "Penghargaan";
  } else if (/\b(sertifikat|certificate|cert|kelulusan|kompetensi|ijazah)\b/i.test(combinedText)) {
    jenisDokumen = "Sertifikat";
  }

  // 2. Deteksi Tahun Terbit (4 digit)
  const pdfDateObj = parsePdfCreationDate(pdfInfo.meta.creationDate);
  const fileModDate = lastModified ? new Date(Number(lastModified)) : null;

  let tahunTerbit = null;
  const yearMatches = combinedText.match(/\b(19[89]\d|20[0-3]\d)\b/g);
  if (yearMatches && yearMatches.length > 0) {
    // Prioritaskan tahun dari teks/nama file (ambil kemunculan terbaru yang masuk akal)
    tahunTerbit = Number(yearMatches[yearMatches.length - 1]);
  } else if (pdfDateObj) {
    tahunTerbit = pdfDateObj.getFullYear();
  } else if (fileModDate && !Number.isNaN(fileModDate.getTime())) {
    tahunTerbit = fileModDate.getFullYear();
  } else {
    tahunTerbit = new Date().getFullYear();
  }

  // 3. Deteksi Tanggal Terbit / Periode
  let tanggalPeriode = "";
  const rangeRegex =
    /\b((?:Jan(?:uari)?|Feb(?:ruari)?|Mar(?:et)?|Apr(?:il)?|Mei|May|Jun(?:i)?|Jul(?:i)?|Agu(?:stus)?|Aug|Sep(?:tember)?|Okt(?:ober)?|Oct|Nov(?:ember)?|Des(?:ember)?|Dec)\s*(?:-|\u2013|s\/d|to)\s*(?:Jan(?:uari)?|Feb(?:ruari)?|Mar(?:et)?|Apr(?:il)?|Mei|May|Jun(?:i)?|Jul(?:i)?|Agu(?:stus)?|Aug|Sep(?:tember)?|Okt(?:ober)?|Oct|Nov(?:ember)?|Des(?:ember)?|Dec)\s+\d{4})\b/i;
  const fullDateRegex =
    /\b(\d{1,2}\s+(?:Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember|Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Ags|Sep|Okt|Nov|Des|January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4})\b/i;
  const monthYearRegex =
    /\b((?:Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember|Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Sep|Okt|Nov|Des)\s+\d{4})\b/i;

  const rangeMatch = combinedText.match(rangeRegex);
  const fullDateMatch = combinedText.match(fullDateRegex);
  const monthYearMatch = combinedText.match(monthYearRegex);

  if (rangeMatch) {
    tanggalPeriode = rangeMatch[1];
  } else if (fullDateMatch) {
    tanggalPeriode = fullDateMatch[1];
  } else if (monthYearMatch) {
    tanggalPeriode = monthYearMatch[1];
  } else if (pdfDateObj) {
    tanggalPeriode = formatShortDateId(pdfDateObj);
  } else if (fileModDate && !Number.isNaN(fileModDate.getTime())) {
    tanggalPeriode = formatShortDateId(fileModDate);
  } else {
    tanggalPeriode = `Tahun ${tahunTerbit}`;
  }

  // 4. Deteksi Penerbit / Instansi / Perusahaan
  let penerbit = "";
  for (const known of KNOWN_ISSUERS) {
    const escaped = known.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b${escaped}\\b`, "i").test(combinedText)) {
      penerbit = known;
      break;
    }
  }

  if (!penerbit) {
    const orgMatch = combinedText.match(
      /\b((?:PT|CV|Yayasan|Universitas|Institut|Politeknik|Kementerian|Lembaga)\s+[A-Za-z0-9.&'\s]{2,40})/
    );
    if (orgMatch) {
      penerbit = orgMatch[1].trim().split(/\s+/).slice(0, 5).join(" ");
    }
  }

  if (
    !penerbit &&
    pdfInfo.meta.author &&
    !GENERIC_PDF_AUTHORS.test(pdfInfo.meta.author) &&
    pdfInfo.meta.author.length >= 2
  ) {
    penerbit = pdfInfo.meta.author;
  }

  if (!penerbit) {
    // Cek segmen tanda hubung di nama file, mis. "Sertifikat - Dicoding - React.pdf"
    const dashParts = baseName
      .split(/\s*-\s*|\s*_\s*/)
      .map((p) => p.trim())
      .filter((p) => p && !/^\d{4}$/.test(p) && !/^(sertifikat|magang|dokumen|pelatihan)$/i.test(p));
    if (dashParts.length >= 2) {
      penerbit = toTitleCase(dashParts[0]);
    }
  }

  if (!penerbit) {
    penerbit = "Terlampir pada Dokumen";
  }

  // 5. Deteksi Judul / Nama Kegiatan / Posisi Magang
  let judul = "";
  const metaTitle = (pdfInfo.meta.title || "").trim();
  if (
    metaTitle &&
    metaTitle.length >= 4 &&
    !/^(untitled|document|slide|canva|microsoft word|print)/i.test(metaTitle) &&
    !/\.(docx?|pptx?|xlsx?|pdf)$/i.test(metaTitle)
  ) {
    judul = metaTitle;
  }

  if (!judul) {
    let cleanedTitle = cleanFileWords
      .replace(/\b(19[89]\d|20[0-3]\d)\b/g, "")
      .replace(/^(sertifikat|certificate|cert|dokumen|file)\s+/i, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!cleanedTitle) {
      cleanedTitle = cleanFileWords || `Dokumen ${jenisDokumen}`;
    }
    judul = toTitleCase(cleanedTitle);
  }

  // 6. Deteksi Nomor Sertifikat / Keterangan Tambahan (Opsional)
  let keterangan = "";
  const certIdMatch = combinedText.match(
    /(?:No\.?\s*Sertifikat|Nomor\s*Sertifikat|Certificate\s*(?:ID|No\.?)|Credential\s*ID|No\.?)\s*[:#]?\s*([A-Z0-9][A-Z0-9\/._-]{4,30})/i
  );
  if (certIdMatch) {
    keterangan = `No. ${certIdMatch[1]}`;
  } else if (pdfInfo.meta.subject && pdfInfo.meta.subject.length >= 3) {
    keterangan = pdfInfo.meta.subject;
  }

  return {
    jenisDokumen,
    judul,
    penerbit,
    tahunTerbit,
    tanggalPeriode,
    keterangan,
  };
}

module.exports = {
  inferDocumentFields,
};
