(function () {
 "use strict";
 const form = document.getElementById("digitalSkillAssessment");
 const status = document.getElementById("digitalSkillFormState");
 const submit = document.getElementById("digitalSkillSubmit");
 if (!form || !status || !submit) return;

 // Prevent accidental transmission until server-side identity verification,
 // database persistence, and role-based access controls are deployed.
 form.addEventListener("submit", function (event) {
  event.preventDefault();
  status.textContent = "Pengiriman belum tersedia. Jawaban belum disimpan. Silakan tunggu pengumuman resmi dari sekolah setelah integrasi dan keamanan data selesai diverifikasi.";
  status.setAttribute("data-state", "pending");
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
