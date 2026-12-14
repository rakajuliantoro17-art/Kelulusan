(function () {
 "use strict";
 const form = document.getElementById("digitalSkillAssessment");
 const status = document.getElementById("digitalSkillFormState");
 const submit = document.getElementById("digitalSkillSubmit");
 if (!form || !status || !submit) return;

 const API = "/api/akademik?op=digital-skill-assessment";
 const MULTI = ["activities", "interests", "barriers"];

 function collect() {
  const fd = new FormData(form);
  const body = {};
  fd.forEach(function (value, key) {
   if (MULTI.indexOf(key) !== -1) { (body[key] = body[key] || []).push(value); }
   else body[key] = value;
  });
  MULTI.forEach(function (k) { body[k] = body[k] || []; });
  body.consent = !!form.querySelector('input[name="consent"]:checked');
  return body;
 }

 form.addEventListener("submit", async function (event) {
  event.preventDefault();
  const body = collect();
  const missing = MULTI.filter(function (k) { return !body[k].length; });
  if (missing.length) {
   status.textContent = "Lengkapi pilihan pada bagian aktivitas, minat, dan kendala sebelum mengirim.";
   status.setAttribute("data-state", "error");
   return;
  }
  submit.disabled = true;
  submit.textContent = "Mengirim...";
  status.textContent = "Mengirim jawaban...";
  status.setAttribute("data-state", "pending");
  try {
   const res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
   const data = await res.json().catch(function () { return {}; });
   if (res.ok && data.success) {
    status.textContent = data.message || "Asesmen berhasil disimpan.";
    status.setAttribute("data-state", "success");
    submit.textContent = "Terkirim";
    Array.from(form.elements).forEach(function (el) { el.disabled = true; });
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
   }
   status.textContent = data.message || "Pengiriman gagal. Coba lagi.";
   status.setAttribute("data-state", "error");
  } catch (err) {
   status.textContent = "Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.";
   status.setAttribute("data-state", "error");
  }
   submit.disabled = false;
  submit.textContent = "Kirim asesmen";
 });

 // Pilihan eksklusif ("Belum ...", "Tidak ada ...") dan batas maksimal per grup centang.
 Array.from(form.querySelectorAll(".digital-skill-group[role=group]")).forEach(function (group) {
  const boxes = Array.from(group.querySelectorAll('input[type="checkbox"]'));
  const exclusive = boxes.find(function (box) { return box.hasAttribute("data-exclusive"); });
  const max = parseInt(group.getAttribute("data-max") || "0", 10);
  boxes.forEach(function (box) {
   box.addEventListener("change", function () {
    if (!box.checked) return;
    if (exclusive && box === exclusive) {
     boxes.forEach(function (other) { if (other !== box) other.checked = false; });
     return;
    }
    if (exclusive) exclusive.checked = false;
    if (max && boxes.filter(function (b) { return b.checked; }).length > max) {
     box.checked = false;
     status.textContent = "Pilih paling banyak " + max + " bidang.";
     status.setAttribute("data-state", "pending");
    }
   });
  });
 });
})();
