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

 const appChecks = Array.from(form.querySelectorAll('input[name="apps"]'));
 const noExperience = appChecks.find(function (input) {
  return input.value === "Belum pernah menggunakan aplikasi tersebut";
 });
 if (noExperience) {
  noExperience.addEventListener("change", function () {
   if (noExperience.checked) appChecks.forEach(function (input) {
    if (input !== noExperience) input.checked = false;
   });
  });
  appChecks.filter(function (input) { return input !== noExperience; }).forEach(function (input) {
   input.addEventListener("change", function () {
    if (input.checked) noExperience.checked = false;
   });
  });
 }
})();