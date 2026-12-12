export const EN_FONTS: Record<string, string> = {
  "{count} objek isian punya jarak lebih besar dari ukuran ujung pena, hasilnya akan berongga.":
    "{count} filled object(s) have a spacing larger than the pen tip size, so the result will have gaps.",
  "Bed leveling": "Bed leveling",
  "Aktifkan bed leveling": "Enable bed leveling",
  "Mesin homing lalu mengukur kerataan area gambar (kertas, atau batas gambar bila tanpa kertas). Pena WAJIB dilepas selama proses ini; pasang pena saat jeda berikutnya.":
    "The machine homes, then probes the flatness of the drawing area (the paper, or the drawing bounds when there is no paper). The pen MUST be removed during this step; install it at the next pause.",
  "Mati: homing X, Y, dan Z saja (satu sentuhan di tengah bed).":
    "Off: home X, Y and Z only (a single touch at the bed centre).",
  "Blok homing (G28 sampai G1 Z) tidak ditemukan di Start G-code, jadi toggle ini tidak berpengaruh.":
    "The homing block (G28 through G1 Z) was not found in the Start G-code, so this toggle has no effect.",
  "Ukuran ujung pena": "Pen tip size",
  "Bawaan": "Default",
  "Font tidak ditemukan di perangkat ini, diganti ke Roboto. Unggah ulang fontnya bila perlu.":
    "The font was not found on this device and was replaced with Roboto. Upload it again if needed.",
  "Gunakan file font .ttf, .otf, atau .woff.": "Use a .ttf, .otf or .woff font file.",
  "File font terlalu besar (maksimal 8 MB).": "The font file is too large (8 MB maximum).",
  "Font tidak bisa disimpan di browser ini.": "The font could not be stored in this browser.",
  "File font tidak bisa dibaca.": "The font file could not be read.",
  "Font {name} ditambahkan dan disimpan di browser ini.":
    "Font {name} was added and saved in this browser.",
  "Font dihapus dari browser ini dan teks diganti ke Roboto.":
    "The font was removed from this browser and the text now uses Roboto.",
  "Jenis font": "Font type",
  "Single-stroke": "Single-stroke",
  "Normal": "Normal",
  "Font normal": "Normal font",
  "unggahan": "uploaded",
  "Unggah font...": "Upload font...",
  "Cara menggambar huruf": "How letters are drawn",
  "Isi (hatch)": "Fill (hatch)",
  "Garis tepi ditarik ke dalam sejauh setengah ukuran ujung pena ({tip} mm) supaya tinta tidak melebihi tepi huruf.":
    "Outlines are pulled inward by half the pen tip size ({tip} mm) so the ink does not go past the letter edge.",
  "Atur ukuran ujung pena di tab Mesin (bagian Pena) agar garis tepi dikompensasi dan jarak isian mengikuti pena.":
    "Set the pen tip size in the Machine tab (Pens section) so outlines are compensated and the fill spacing follows the pen.",
  "Reset pengaturan ke default": "Reset settings to default",
  "Kosongkan proyek": "Clear project",
  "Pengaturan dikembalikan ke default.": "Settings restored to default.",
  "Proyek dikosongkan. Tekan Ctrl+Z untuk membatalkan.": "Project cleared. Press Ctrl+Z to undo.",
  "Reset pengaturan ke default?": "Reset settings to default?",
  "Kosongkan proyek?": "Clear the project?",
  "Pengaturan mesin, kertas, pena, ganti pena, dan Z naik dinamis kembali ke nilai awal. Objek di kanvas tidak berubah.":
    "Machine, paper, pen, pen change and dynamic Z lift settings go back to their defaults. Objects on the canvas are not changed.",
  "Semua objek di kanvas dihapus. Pengaturan mesin tetap. Anda masih bisa membatalkan dengan Ctrl+Z.":
    "All objects on the canvas are removed. Machine settings stay as they are. You can still undo with Ctrl+Z.",
  "Reset": "Reset",
  "Kosongkan": "Clear",
  "Batal": "Cancel",
  "Model 3D di MakerWorld": "3D models on MakerWorld",
  "Oleh {author} di MakerWorld": "By {author} on MakerWorld",
  "Dudukan pulpen, pensil, dan lainnya agar Bambu Lab A1 bisa dipakai sebagai pen plotter.":
    "Holders for pens, pencils and more, so the Bambu Lab A1 can work as a pen plotter.",
  "Ekspor .gcode.3mf": "Export .gcode.3mf",
  "Ekspor G-code": "Export G-code",
  "Membuat file...": "Creating file...",
  "Gagal membuat file": "Could not create the file",
  "File siap": "File ready",
  "Langkah berikutnya di Bambu Studio": "Next steps in Bambu Studio",
  "Langkah berikutnya di printer": "Next steps on the printer",
  "Buka Bambu Studio, lalu seret (drag and drop) file ini ke jendelanya, atau pilih File, Open Project.":
    "Open Bambu Studio, then drag and drop this file into its window, or choose File, Open Project.",
  "Periksa pratinjau di tab Preview, lalu tekan Print Plate.":
    "Check the result in the Preview tab, then press Print Plate.",
  "Pilih printer Bambu Lab A1 Anda dan kirim, atau simpan ke microSD.":
    "Pick your Bambu Lab A1 printer and send it, or save it to a microSD card.",
  "Salin file .gcode ke kartu microSD printer Bambu Lab Anda dengan card reader USB di komputer Anda.":
    "Copy the .gcode file to your Bambu Lab printer microSD card using a USB card reader on your computer.",
  "Masukkan microSD ke slot di printer A1.": "Insert the microSD card into the slot on the A1 printer.",
  "Di layar printer buka Files lalu SD Card, pilih file ini, dan mulai cetak.":
    "On the printer screen open Files, then SD Card, pick this file and start printing.",
  "Bed leveling aktif: lepas pena sebelum printer mulai mengukur, lalu pasang saat jeda berikutnya.":
    "Bed leveling is on: remove the pen before the printer starts probing, then install it at the next pause.",
  "Sebelum Print Plate, matikan (Off) semua opsi ini di Bambu Studio:":
    "Before Print Plate, turn all of these options Off in Bambu Studio:",
  "Urutan pena (printer jeda di tiap pergantian)":
    "Pen order (the printer pauses at each change)",
  "Timelapse": "Timelapse",
  "Flow Dynamics Calibration": "Flow Dynamics Calibration",
  "Auto Bed Leveling": "Auto Bed Leveling",
  "Opsi ini membuat printer menjalankan rutinitas FDM yang tidak dibutuhkan pen plotter.":
    "These options make the printer run FDM routines that a pen plotter does not need.",
  "Unduh lagi": "Download again",
  "Tutup": "Close",
  "Browser tidak bisa terhubung langsung ke printer lewat FTPS dan MQTT. Print langsung tersedia di aplikasi Windows (.exe); versi web mengekspor .gcode.3mf untuk Bambu Studio.":
    "Browsers cannot connect to the printer directly over FTPS and MQTT. Direct print is available in the Windows app (.exe); the web version exports .gcode.3mf for Bambu Studio.",
  "Unduh aplikasi Windows": "Download the Windows app",
};
