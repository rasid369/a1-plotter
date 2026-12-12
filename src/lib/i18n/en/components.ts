export const EN_COMPONENTS: Record<string, string> = {
  // top bar
  "Nama proyek": "Project name",
  "Urungkan (Ctrl+Z)": "Undo (Ctrl+Z)",
  "Ulangi (Ctrl+Shift+Z)": "Redo (Ctrl+Shift+Z)",
  "Pustaka proyek": "Project library",
  Pustaka: "Library",
  "Buka proyek (.json)": "Open project (.json)",
  Buka: "Open",
  "Simpan proyek (.json)": "Save project (.json)",
  Simpan: "Save",
  "Unduh .gcode.3mf untuk Bambu Studio": "Download .gcode.3mf for Bambu Studio",
  "Membuat...": "Building...",
  "Unduh G-code": "Download G-code",
  "Tampilkan / sembunyikan panel": "Show / hide panel",
  Bahasa: "Language",

  // project-panel: paper
  Kertas: "Paper",
  Tampil: "Shown",
  Mati: "Off",
  "Aktifkan untuk menampilkan area kertas di bed dan memakai tombol Pas ke kertas atau Isi halaman pada objek.":
    "Turn on to show the paper area on the bed and use the Fit to paper or Fill page buttons on objects.",
  "Ukuran sendiri": "Custom size",
  Ukuran: "Size",
  Lebar: "Width",
  Tinggi: "Height",
  Orientasi: "Orientation",
  "Warna kertas": "Paper colour",
  Potret: "Portrait",
  Lanskap: "Landscape",
  Margin: "Margin",
  "Geser X": "Offset X",
  "Geser Y": "Offset Y",
  "Kertas {w} x {h} mm, ditengahkan di bed. Garis kuning putus-putus menandai batas margin.":
    "Paper {w} x {h} mm, centered on the bed. The dashed yellow line marks the margin boundary.",
  "Kertas lebih besar dari bed {w} x {h} mm. Area gambar dipotong mengikuti bed, jadi hanya bagian yang muat yang bisa diplot.":
    "Paper is larger than the {w} x {h} mm bed. The drawing area is clipped to the bed, so only the part that fits can be plotted.",

  // project-panel: pens
  Tambah: "Add",
  "Warna {name}": "{name} color",
  "Nama pena {n}": "Pen {n} name",
  "Hapus pena": "Delete pen",
  "Jarak nozzle ke pena": "Nozzle to pen distance",
  "Offset nozzle ke pena": "Nozzle to pen offset",
  "Aktifkan offset nozzle ke pena": "Enable nozzle to pen offset",
  "Pena berada di depan nozzle (jarak ini berlaku untuk semua pena, dan bisa diatur sendiri per pena di tab Proyek). Kanvas menampilkan posisi pena; G-code dan preview Bambu Studio menampilkan posisi nozzle, jadi bergeser. Area merah di bagian atas kanvas tidak terjangkau pena.":
    "The pen sits in front of the nozzle (this distance applies to all pens, and can be set per pen in the Project tab). The canvas shows the pen position; G-code and the Bambu Studio preview show the nozzle position, so they are shifted. The red area at the top of the canvas cannot be reached by the pen.",
  "Mati: G-code memakai koordinat kanvas apa adanya (pena dianggap tepat di bawah nozzle).":
    "Off: G-code uses the canvas coordinates as they are (the pen is assumed to be right under the nozzle).",
  "Ada path di area merah yang tidak terjangkau pena (jarak nozzle ke pena {n} mm).":
    "Some paths are in the red area the pen cannot reach (nozzle to pen distance {n} mm).",
  "Z turun (tekanan)": "Z down (pressure)",
  "Atur sendiri": "Set manually",
  "Ikut mesin": "Use machine",
  "Atur pena tiap objek di tab Objek. Dengan lebih dari satu pena, G-code berhenti di tiap pergantian agar pena diganti dan tombol lanjut ditekan di printer. Z turun lebih kecil berarti tekanan lebih kuat.":
    "Set the pen for each object in the Object tab. With more than one pen, the G-code stops at every change so you can swap the pen and press resume on the printer. A smaller Z down means more pressure.",

  // project-panel: hop
  "Z pena naik dinamis": "Dynamic pen up Z",
  "Pakai Z berbeda untuk perpindahan dekat dan jauh": "Use different Z for near and far travel",
  "Dekat jika kurang dari": "Near if shorter than",
  "Z naik (dekat)": "Z up (near)",
  "Z naik (jauh)": "Z up (far)",
  "Ikuti Z pena naik di pengaturan mesin atau atur sendiri":
    "Follow the pen up Z from machine settings, or set it manually",
  "Z dekat terlalu rendah dibanding Z turun ({down} mm), jadi otomatis dinaikkan menjadi {up} mm.":
    "Near Z is too low compared to Z down ({down} mm), so it is automatically raised to {up} mm.",
  "Perpindahan antar path yang lebih pendek dari batas memakai Z dekat (cepat, getaran kecil). Yang lebih jauh memakai Z jauh. Pergantian pena dan dry run tetap memakai Z penuh.":
    "Travel between paths shorter than the threshold uses near Z (fast, low vibration). Longer moves use far Z. Pen changes and dry run still use full Z.",
  "Mati: semua perpindahan memakai Z pena naik dari pengaturan mesin ({z} mm).":
    "Off: all travel moves use the pen up Z from machine settings ({z} mm).",

  // library-dialog
  "Tersimpan di browser ini": "Saved in this browser",
  Impor: "Import",
  "Proyek baru": "New project",
  Tutup: "Close",
  "Memuat...": "Loading...",
  "Belum ada proyek tersimpan. Proyek yang sedang dikerjakan akan masuk ke sini otomatis.":
    "No saved projects yet. The project you are working on is added here automatically.",
  "{n} objek": "{n} objects",
  Aktif: "Active",
  "Ganti nama": "Rename",
  Duplikat: "Duplicate",
  "Ekspor .a1plot.json": "Export .a1plot.json",
  "Ya, hapus": "Yes, delete",
  Hapus: "Delete",
  "IndexedDB tidak tersedia.": "IndexedDB is not available.",
  "Gagal membuka pustaka proyek.": "Failed to open the project library.",
  "Transaksi pustaka gagal.": "Library transaction failed.",
  "Transaksi pustaka dibatalkan.": "Library transaction was aborted.",
  "Bukan file proyek A1 Plotter.": "Not an A1 Plotter project file.",
  "Isi proyek rusak.": "The project contents are corrupted.",

  // lan-print
  "Print langsung (LAN)": "Direct print (LAN)",
  "IP printer": "Printer IP",
  "Menguji...": "Testing...",
  "Tes koneksi dan status": "Test connection and status",
  Siaga: "Idle",
  Menyiapkan: "Preparing",
  Mencetak: "Printing",
  Dijeda: "Paused",
  Selesai: "Finished",
  Gagal: "Failed",
  "Tidak diketahui": "Unknown",
  "{m} mnt": "{m} min",
  "{h} j {m} mnt": "{h} h {m} min",
  "Nozzle {temp}° / Bed {bed}°": "Nozzle {temp}° / Bed {bed}°",
  "Layer {a}/{b}": "Layer {a}/{b}",
  "Sisa {time}": "Left {time}",
  "Job: {name}": "Job: {name}",
  "Printer melaporkan peringatan ({hms} HMS, kode {code}). Cek layar printer.":
    "The printer reported a warning ({hms} HMS, code {code}). Check the printer screen.",
  Lanjut: "Resume",
  Jeda: "Pause",
  "Ya, batalkan": "Yes, cancel",
  Tidak: "No",
  Batal: "Cancel",
  "Buat .gcode.3mf untuk mengecek tinggi pena": "Create a .gcode.3mf to check the pen height",
  "Kalibrasi Z": "Z calibration",
  "Membuat .gcode.3mf yang menurunkan pena pelan-pelan ke tinggi Z yang dipilih lalu menahannya di sana. Kepala tidak pindah ke poop chute karena memakai penahan waktu, bukan jeda manual.":
    "Creates a .gcode.3mf that slowly lowers the pen to the chosen Z height and holds it there. The head does not move to the poop chute because it uses a timed dwell, not a manual pause.",
  "Tinggi Z yang ditahan": "Z height to hold",
  "Lama ditahan": "Hold time",
  "mnt": "min",
  "Z pena turun saat ini di Machine: {z} mm.": "Current pen down Z in Machine: {z} mm.",
  "Letakkan kertas di bed sebelum mulai. Tidak ada jeda; printer langsung homing.":
    "Put paper on the bed before starting. There is no pause; the printer homes right away.",
  "Angkat dulu pena.": "Lift the pen first.",
  "Printer akan kalibrasi bed 1 titik saat homing, jadi ujung pena tidak boleh menyentuh bed.":
    "The printer does a 1-point bed calibration while homing, so the pen tip must not touch the bed.",
  "Printer akan kalibrasi bed 1 titik saat homing, jadi ujung pena tidak boleh menyentuh bed. Pasang pena saat printer jeda.":
    "The printer does a 1-point bed calibration while homing, so the pen tip must not touch the bed. Mount the pen when the printer pauses.",
  "Print file ini dari Bambu Studio atau Print langsung (LAN).":
    "Print this file from Bambu Studio or Direct print (LAN).",
  "Pena turun ke Z di atas dan berhenti. Lihat apakah ujungnya baru menyentuh kertas.":
    "The pen lowers to the Z above and stops. Check whether the tip just touches the paper.",
  "Ubah Z pena turun di Machine sampai garis tipis tercetak tanpa menekan kertas, lalu batalkan print untuk mengakhiri.":
    "Adjust pen down Z in Machine until a thin line is drawn without pressing the paper, then cancel the print to finish.",
  "Unduh .gcode.3mf": "Download .gcode.3mf",
  "Format kirim": "Send format",
  ".gcode.3mf (kirim dan print)": ".gcode.3mf (send and print)",
  "G-code mentah (kirim saja)": "Raw G-code (send only)",
  "G-code mentah hanya disimpan ke penyimpanan printer dan tidak langsung dicetak. Mulai print secara manual dari layar printer.":
    "Raw G-code is only stored on the printer and is not printed right away. Start the print manually from the printer screen.",
  "Kirim ke printer": "Send to printer",
  "File {name} tersimpan di penyimpanan printer. Pilih file itu di layar printer lalu tekan Print.":
    "File {name} is stored on the printer. Pick it on the printer screen, then press Print.",
  "Dikirim sebagai proyek .gcode.3mf lewat FTPS, lalu dijalankan dengan perintah project_file.":
    "Sent as a .gcode.3mf project over FTPS, then started with the project_file command.",
  "Printer akan langsung bergerak. Pastikan pena sudah diangkat, kertas rata dan terkunci, dan area gambar bebas.":
    "The printer will start moving right away. Make sure the pen is lifted, the paper is flat and secured, and the drawing area is clear.",
  "Ya, print": "Yes, print",
  "Mengirim...": "Sending...",
  "Kirim dan print": "Send and print",
  "Printer sudah menerima job.": "The printer has accepted the job.",
  "Printer belum memulai job setelah 40 detik. Cek layar printer atau coba format lain.":
    "The printer has not started the job after 40 seconds. Check the printer screen or try another format.",
  "Terhubung ke printer.": "Connected to the printer.",
  "Permintaan ke printer gagal.": "Request to the printer failed.",
  "{label}: perintah terkirim ke printer.": "{label}: command sent to the printer.",
  Dilanjutkan: "Resumed",
  Dibatalkan: "Cancelled",
  "File {name} terkirim dan perintah print dikirim ke A1.":
    "File {name} was uploaded and the print command was sent to the A1.",
  "Gagal: {message}. Pastikan app berjalan dengan npm run dev di PC satu LAN dengan A1 (Mode LAN aktif).":
    "Failed: {message}. Make sure the app is running with npm run dev on a PC on the same LAN as the A1 (LAN Mode enabled).",
  "Permintaan lintas situs ditolak.": "Cross-site request rejected.",
  "Body tidak valid.": "Invalid request body.",
  "Terlalu banyak permintaan ke printer. Coba lagi sebentar.":
    "Too many requests to the printer. Try again in a moment.",
  "IP, access code, dan serial printer wajib diisi.":
    "Printer IP, access code, and serial are required.",
  "G-code kosong / tidak valid.": "G-code is empty or invalid.",
  "G-code terlalu besar.": "G-code is too large.",
  "Print LAN tidak tersedia di app hosted. Unduh file, lalu jalankan npm run dev di komputer yang satu jaringan dengan A1 untuk mengirim print.":
    "LAN printing is not available in the hosted app. Download the file, then run npm run dev on a computer on the same network as the A1 to send the print.",

  // output-panel
  "{n} baris lagi tidak ditampilkan": "{n} more lines not shown",
  "Ringkasan job": "Job summary",
  Segmen: "Segments",
  "Garis gambar": "Draw length",
  Perpindahan: "Travel",
  "Ukuran hasil": "Output size",
  "Estimasi waktu": "Estimated time",
  "Optimalkan urutan path": "Optimize path order",
  "Mengoptimalkan urutan path...": "Optimizing path order...",
  "Perpindahan pena {x} mm menjadi {y} mm.": "Pen travel reduced from {x} mm to {y} mm.",
  "Mengurutkan ulang path (terdekat dulu, boleh dibalik) agar perpindahan pena lebih pendek.":
    "Reorders paths (nearest first, reversing allowed) to shorten pen travel.",
  "Uji gerak (dry run)": "Motion test (dry run)",
  "Aktif: pena tidak turun dan pergantian pena dilewati. Jalankan untuk memeriksa lintasan sebelum print asli, lalu matikan sebelum mengekspor.":
    "On: the pen does not go down and pen changes are skipped. Run it to check the toolpath before the real print, then turn it off before exporting.",
  "Matikan pena (Z tetap terangkat) agar lintasan bisa diperiksa tanpa menggambar.":
    "Disables the pen (Z stays raised) so the toolpath can be checked without drawing.",
  Kembalikan: "Restore",
  "G-code hasil": "Generated G-code",
  "G-code besar ({mb} MB): pratinjau dipotong dan tidak bisa diedit agar editor tetap responsif. Unduhan dan kirim ke printer tetap memakai G-code lengkap.":
    "Large G-code ({mb} MB): the preview is truncated and read-only to keep the editor responsive. Downloads and sending to the printer still use the full G-code.",
  "G-code diedit manual. Perubahan pada objek atau mesin akan menimpanya kembali.":
    "G-code was edited manually. Changes to objects or the machine will overwrite it.",
  "G-code dibuat otomatis dari semua objek yang terlihat. Boleh diedit sebelum diunduh.":
    "G-code is generated automatically from all visible objects. You can edit it before downloading.",

  // simulation-bar
  "Jeda simulasi": "Pause simulation",
  "Putar simulasi": "Play simulation",
  "Ulang dari awal": "Restart",
  "Posisi simulasi": "Simulation position",
  "Jalur pindah": "Travel moves",
  "Tutup simulasi": "Close simulation",

  // tool-rail
  Alat: "Tools",
  Pilih: "Select",
  "Geser kanvas": "Pan canvas",
  "Teks (klik di bed)": "Text (click on bed)",
  "Gambar bebas": "Freehand draw",
  "Bentuk: {name}": "Shape: {name}",
  "Bentuk dasar": "Basic shapes",
  "Seret di bed untuk menggambar. Shift membuat persegi/lingkaran sempurna.":
    "Drag on the bed to draw. Hold Shift for a perfect square/circle.",
  "Impor SVG, STL atau gambar": "Import SVG, STL or image",
  "Pola kalibrasi": "Calibration patterns",
  "Simulasi jalur pena": "Simulate pen path",
};
