const STRINGS = {
  en: {
    brandSub: "Phone photo",
    title: "Send a photo",
    lead: "Take a photo or choose one from the gallery. It is sent to the computer that showed the QR code.",
    pick: "Take photo",
    gallery: "Select photo",
    send: "Send photo",
    sending: "Sending...",
    sent: "Photo sent. You can return to the computer.",
    missing: "This link is missing its upload token. Scan the QR code again.",
    failed: "The photo could not be sent. Try again.",
    expired: "This session expired. Scan a new QR code on the computer.",
  },
  id: {
    brandSub: "Foto dari HP",
    title: "Kirim foto",
    lead: "Ambil foto atau pilih dari galeri. Foto dikirim ke komputer yang menampilkan kode QR.",
    pick: "Ambil foto",
    gallery: "Pilih foto",
    send: "Kirim foto",
    sending: "Mengirim...",
    sent: "Foto terkirim. Anda bisa kembali ke komputer.",
    missing: "Tautan ini tidak punya token unggah. Pindai kode QR lagi.",
    failed: "Foto tidak bisa dikirim. Coba lagi.",
    expired: "Sesi ini kedaluwarsa. Pindai kode QR baru di komputer.",
  },
};

const lang = (navigator.language || "en").toLowerCase().startsWith("id") ? "id" : "en";
const t = STRINGS[lang];
document.documentElement.lang = lang;
document.getElementById("brandSub").textContent = t.brandSub;
document.getElementById("title").textContent = t.title;
document.getElementById("lead").textContent = t.lead;
document.getElementById("pickLabel").textContent = t.pick;
document.getElementById("galleryLabel").textContent = t.gallery;
document.getElementById("send").textContent = t.send;

const cameraInput = document.getElementById("file");
const galleryInput = document.getElementById("gallery");
const preview = document.getElementById("preview");
const sendBtn = document.getElementById("send");
const statusEl = document.getElementById("status");
const inputs = [cameraInput, galleryInput];

const sessionId = location.pathname.split("/").filter(Boolean).pop() || "";
const uploadToken = new URLSearchParams(location.hash.replace(/^#/, "")).get("u") || "";

let file = null;
const previewWrap = document.getElementById("previewWrap");

function setInputsDisabled(disabled) {
  for (const input of inputs) input.disabled = disabled;
}

function setStatus(message, tone) {
  statusEl.textContent = message;
  if (tone) statusEl.dataset.tone = tone;
  else delete statusEl.dataset.tone;
}

if (!sessionId || !uploadToken) {
  setStatus(t.missing, "error");
  sendBtn.disabled = true;
  setInputsDisabled(true);
}

function onFilePicked(input) {
  file = input.files && input.files[0] ? input.files[0] : null;
  sendBtn.disabled = !file;
  if (!file) {
    previewWrap.hidden = true;
    preview.removeAttribute("src");
    return;
  }
  preview.src = URL.createObjectURL(file);
  previewWrap.hidden = false;
  setStatus("");
}

cameraInput.addEventListener("change", () => onFilePicked(cameraInput));
galleryInput.addEventListener("change", () => onFilePicked(galleryInput));

sendBtn.addEventListener("click", async () => {
  if (!file || !uploadToken) return;
  sendBtn.disabled = true;
  setStatus(t.sending);
  try {
    const res = await fetch(`/v1/sessions/${encodeURIComponent(sessionId)}/photo`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${uploadToken}`,
        "Content-Type": file.type || "application/octet-stream",
      },
      body: file,
    });
    if (res.status === 410) {
      setStatus(t.expired, "error");
      return;
    }
    if (!res.ok) throw new Error("upload failed");
    setStatus(t.sent, "ok");
    setInputsDisabled(true);
  } catch {
    setStatus(t.failed, "error");
    sendBtn.disabled = false;
  }
});
