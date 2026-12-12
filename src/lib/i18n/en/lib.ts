export const EN_LIB: Record<string, string> = {
  // Calibration patterns (CALIBRATION_LABELS)
  "Grid 10 mm": "10 mm grid",
  "Grid 100x100 mm untuk cek ukuran dan kelurusan.": "100x100 mm grid to check size and straightness.",
  "Penggaris X/Y": "X/Y ruler",
  "Penggaris 100 mm di sumbu X dan Y dengan label.": "100 mm ruler along the X and Y axes, with labels.",
  "Kotak ukuran": "Size boxes",
  "Kotak 10, 50 dan 100 mm plus lingkaran 50 mm untuk cek skala dan kebulatan.":
    "10, 50 and 100 mm boxes plus a 50 mm circle to check scale and roundness.",
  "Tes tinggi pena": "Pen height test",
  "5 titik uji (4 sudut dan tengah, nomor 1-5) untuk memeriksa tekanan pena merata di seluruh bed.":
    "5 test points (4 corners and center, numbered 1-5) to check that pen pressure is even across the bed.",

  // Paper presets (PAPER_PRESETS)
  "A4 (210 x 297)": "A4 (210 x 297)",
  "A5 (148 x 210)": "A5 (148 x 210)",
  "A6 (105 x 148)": "A6 (105 x 148)",
  "Kartu nama (90 x 55)": "Business card (90 x 55)",
  "Persegi (150 x 150)": "Square (150 x 150)",

  // Shapes (SHAPE_LABELS)
  "Persegi": "Rectangle",
  "Elips": "Ellipse",
  "Garis": "Line",
  "Poligon": "Polygon",
  "Bintang": "Star",
  "Spiral": "Spiral",

  // Trace presets (TRACE_PRESETS)
  "Tinta / line art": "Ink / line art",
  "Gambar tinta atau sketsa hitam di atas putih.": "Ink drawings or black sketches on white.",
  "Logo": "Logo",
  "Bentuk tegas, garis luar bersih.": "Bold shapes with clean outlines.",
  "Sketsa pensil": "Pencil sketch",
  "Goresan tipis dan tidak rata: threshold lokal dan garis tengah.":
    "Thin, uneven strokes: local threshold and centerline.",
  "Foto (hatching)": "Photo (hatching)",
  "Foto atau gambar bernada: arsir bertingkat.": "Photos or tonal images: layered hatching.",

  // Fonts (HERSHEY_FONTS names)
  "Sans 1 stroke": "Sans single-stroke",
  "Sans medium": "Sans medium",
  "Cursive": "Cursive",
  "Script complex": "Script complex",
  "Script 1 stroke": "Script single-stroke",
  "Serif medium": "Serif medium",
  "Serif bold": "Serif bold",
  "Serif italic": "Serif italic",
  "Serif bold italic": "Serif bold italic",
  "Gothic Inggris": "English Gothic",
  "Gothic Jerman": "German Gothic",
  "Gothic Italia": "Italian Gothic",
  "Markers": "Markers",
  "Cyrillic (peta tombol)": "Cyrillic (key map)",
  "Yunani 1 stroke (peta tombol)": "Greek single-stroke (key map)",
  "Yunani medium (peta tombol)": "Greek medium (key map)",
  "Simbol (peta tombol)": "Symbols (key map)",
  "Matematika bawah (peta tombol)": "Math lower (key map)",
  "Matematika atas (peta tombol)": "Math upper (key map)",
  "Astrologi (peta tombol)": "Astrology (key map)",
  "Meteorologi (peta tombol)": "Meteorology (key map)",
  "Musik (peta tombol)": "Music (key map)",

  // Default pen names and document name (constants)
  "Pena 1": "Pen 1",
  "Pena 2": "Pen 2",
  "Pena 3": "Pen 3",
  "Pena 4": "Pen 4",
  "Pena 5": "Pen 5",
  "Pena 6": "Pen 6",
  "Pena 7": "Pen 7",
  "Pena 8": "Pen 8",
  "Pena 9": "Pen 9",
  "Pena 10": "Pen 10",
  "Pena 11": "Pen 11",
  "Pena 12": "Pen 12",
  "Proyek tanpa judul": "Untitled project",

  // Automatic object and project names (created at call time)
  "Teks: {text}": "Text: {text}",
  "kosong": "empty",
  "Coretan": "Doodle",
  "Trace: {name}": "Trace: {name}",
  "Kalibrasi: {name}": "Calibration: {name}",
  "{name} salinan": "{name} copy",
  "{name} (salinan)": "{name} (copy)",
  "Proyek": "Project",

  // Import and parse errors
  "SVG tidak valid / gagal di-parse.": "Invalid SVG or it could not be parsed.",
  "Tidak menemukan path/garis di SVG.": "No paths or lines found in the SVG.",
  "STL binary terlalu pendek.": "Binary STL is too short.",
  "STL binary tidak lengkap.": "Binary STL is incomplete.",
  "STL kosong / tidak ada segitiga.": "STL is empty or has no triangles.",
  "Tidak bisa mengekstrak outline dari STL.": "Could not extract an outline from the STL.",

  // Project and library errors
  "Bukan file proyek A1 Plotter.": "Not an A1 Plotter project file.",
  "Isi proyek rusak.": "The project contents are corrupted.",
  "IndexedDB tidak tersedia.": "IndexedDB is not available.",
  "Gagal membuka pustaka proyek.": "Failed to open the project library.",
  "Transaksi pustaka gagal.": "Library transaction failed.",
  "Transaksi pustaka dibatalkan.": "Library transaction was aborted.",

  // Trace and optimization errors
  "Canvas tidak tersedia di browser ini.": "Canvas is not available in this browser.",
  "Worker trace gagal.": "Trace worker failed.",
  "Gambar tidak ada di worker.": "Image is not available in the worker.",
  "Worker optimasi gagal.": "Optimization worker failed.",

  // Printer (bambu.ts, server side; Indonesian is kept as the source text)
  "IP printer wajib diisi.": "Printer IP is required.",
  "Host printer tidak valid.": "Invalid printer host.",
  "Gunakan alamat IPv4 LAN printer (contoh 192.168.1.50).":
    "Use the printer's LAN IPv4 address (for example 192.168.1.50).",
  "IP tidak valid.": "Invalid IP address.",
  "Hanya IP LAN privat (10/8, 172.16-31, 192.168/16) yang diizinkan.":
    "Only private LAN IPs (10/8, 172.16-31, 192.168/16) are allowed.",
  "Access code printer wajib diisi.": "Printer access code is required.",
  "Serial printer tidak valid (huruf/angka, ada di layar printer).":
    "Invalid printer serial (letters/digits, shown on the printer screen).",
  "Timeout MQTT ke printer.": "MQTT connection to the printer timed out.",
  "Timeout menunggu respons printer.": "Timed out waiting for the printer to respond.",
  "Printer tidak mengirim status. Periksa serial dan access code.":
    "The printer sent no status. Check the serial and access code.",
};
