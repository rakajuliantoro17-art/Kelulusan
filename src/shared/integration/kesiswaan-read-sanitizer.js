"use strict";

const { READ_POLICIES } = require("./kesiswaan-read-adapter");

function invalid() { return Object.assign(new Error("kesiswaan_projection_invalid"), { code: "kesiswaan_projection_invalid", status: 502 }); }
function object(value) { return value && typeof value === "object" && !Array.isArray(value) ? value : invalid(); }
function text(value, optional = false) {
  if (optional && (value === null || value === undefined)) return value === null ? null : "";
  if (typeof value !== "string" || value.length > 2000) throw invalid();
  return value;
}
function count(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw invalid();
  return value;
}
function decimal(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) throw invalid();
  return value;
}
function strings(value) {
  if (!Array.isArray(value) || value.length > 500) throw invalid();
  return Object.freeze(value.map(v=>text(v)));
}
function rows(value, project) {
  if (!Array.isArray(value) || value.length > 500) throw invalid();
  return value.map((row) => project(object(row)));
}
function pickCounts(input, keys) {
  const out = {};
  for (const key of keys) out[key] = count(input[key]);
  return out;
}
function sanitizeDashboard(value) {
  const x = object(value), periode = object(x.periode), kpi = object(x.kpi);
  return Object.freeze({
    periode: Object.freeze({ key: text(periode.key), label: text(periode.label), from: text(periode.from), to: text(periode.to) }),
    diperbarui: text(x.diperbarui),
    kpi: Object.freeze(pickCounts(kpi, ["total","siswaTerlibat","totalSiswa","totalPoin","perluPembinaan","bulanIni","bulanLalu","beratPeriode"])),
    perBulan: Object.freeze(rows(x.perBulan, r => Object.freeze({ key:text(r.key),label:text(r.label),jumlah:count(r.jumlah) }))),
    perKategori: Object.freeze(rows(x.perKategori, r => Object.freeze({ kategori:text(r.kategori),jumlah:count(r.jumlah) }))),
    topJenis: Object.freeze(rows(x.topJenis, r => Object.freeze({ jenis:text(r.jenis),jumlah:count(r.jumlah),kategori:text(r.kategori) }))),
    perKelas: Object.freeze(rows(x.perKelas, r => Object.freeze({ kelas:text(r.kelas),jumlah:count(r.jumlah) }))),
    perTingkat: Object.freeze(rows(x.perTingkat, r => Object.freeze({ tingkat:text(r.tingkat),jumlah:count(r.jumlah) }))),
    tingkatDist: Object.freeze(rows(x.tingkatDist, r => Object.freeze({ label:text(r.label),warna:text(r.warna),jumlah:count(r.jumlah) }))),
    recent: Object.freeze(rows(x.recent, r => Object.freeze({ tanggal:text(r.tanggal),kelas:text(r.kelas),jenis:text(r.jenis),kategori:text(r.kategori),poin:decimal(r.poin) })))
  });
}
function sanitizeExecutive(value) {
  const x = object(value), ringkas = object(x.ringkas);
  if (!Array.isArray(x.kpi) || !Array.isArray(x.tren) || !Array.isArray(x.distTingkat) ||
      !x.statusPembinaan || typeof x.statusPembinaan !== "object" || Array.isArray(x.statusPembinaan) || !Array.isArray(x.kelasTeratas) ||
      !Array.isArray(x.jenisTeratas) || !Array.isArray(x.kategori)) throw invalid();
  return Object.freeze({
    ta:text(x.ta), hariIni:text(x.hariIni), jumlahSiswa:count(x.jumlahSiswa),
    ringkas:Object.freeze(pickCounts(ringkas,["totalPelanggaran","totalPoin","siswaMelanggar","bulanIni","bulanLaluSdTgl","suratTerkirim","perluTindakLanjut","ditangani"])),
    kpi:Object.freeze(rows(x.kpi,r=>Object.freeze({kode:text(r.kode),nama:text(r.nama),nilai:r.nilai===null?null:decimal(r.nilai),satuan:text(r.satuan),target:typeof r.target==="number"?r.target:invalid(),arah:text(r.arah),contoh:r.contoh===true,status:text(r.status)}))),
    tren:Object.freeze(rows(x.tren,r=>Object.freeze({key:text(r.key),label:text(r.label),jumlah:count(r.jumlah),poin:count(r.poin)}))),
    distTingkat:Object.freeze(rows(x.distTingkat,r=>Object.freeze({label:text(r.label),warna:text(r.warna),jumlah:count(r.jumlah)}))),
    tanpaPelanggaran:count(x.tanpaPelanggaran),
    statusPembinaan:Object.freeze(Object.fromEntries(Object.entries(x.statusPembinaan).map(([key,value])=>[text(key),count(value)]))),
    kelasTeratas:Object.freeze(rows(x.kelasTeratas,r=>Object.freeze({kelas:text(r.kelas),jumlah:count(r.jumlah),per100:decimal(r.per100)}))),
    jenisTeratas:Object.freeze(rows(x.jenisTeratas,r=>Object.freeze({jenis:text(r.jenis),jumlah:count(r.jumlah)}))),
    kategori:Object.freeze(rows(x.kategori,r=>Object.freeze({kategori:text(r.kategori),jumlah:count(r.jumlah)}))),
    targetContoh:x.targetContoh===true
  });
}
function sanitizeCaseRows(value) {
  return Object.freeze(rows(value,r=>Object.freeze({
    nis:text(r.nis),nama:text(r.nama),kelas:text(r.kelas),tingkat:text(r.tingkat),
    poin:count(r.poin),status:text(r.status),sejak:text(r.sejak),
    hari:count(r.hari),hariStatus:r.hariStatus===null?null:count(r.hariStatus),wa:r.wa===true
  })));
}
function sanitizeRingkasan(value) {
  const x=object(value), h=object(x.hitung), cek=object(x.cek);
  const checks={};
  for(const key of ["tanpaKelasAtauNis"]) checks[key]=count(cek[key]);
  for(const key of ["nisGanda","waSalah","pelanggaranNisTakDikenal","perluTanpaWa"]){
    checks[key]=Object.freeze(rows(cek[key],r=>{
      const out={};
      for(const field of ["nis","nama","kelas"]) if(r[field]!==undefined) out[field]=text(r[field]);
      if(r.baris!==undefined) out.baris=Array.isArray(r.baris)?Object.freeze(r.baris.map(count)):count(r.baris);
      return Object.freeze(out);
    }));
  }
  return Object.freeze({
    hariIni:text(x.hariIni),
    hitung:Object.freeze(pickCounts(h,["hariIni","tujuhHari","perluTindakLanjut","belum","suratDikirim","dipanggil","selesai","terlambat"])),
    baru:sanitizeCaseRows(x.baru), terlambat:sanitizeCaseRows(x.terlambat),
    cek:Object.freeze(checks), pesan:text(x.pesan)
  });
}
function sanitizeHomeroom(value) {
  const x=object(value), minggu=object(x.minggu), ringkas=object(x.ringkas), apresiasi=object(x.apresiasi), aturan=object(x.aturan);
  return Object.freeze({
    kelas:text(x.kelas),hariIni:text(x.hariIni),
    minggu:Object.freeze({dari:text(minggu.dari),sampai:text(minggu.sampai),label:text(minggu.label)}),
    jumlahSiswa:count(x.jumlahSiswa),ta:text(x.ta),
    ringkas:Object.freeze({kasusMinggu:count(ringkas.kasusMinggu),kasusMingguLalu:count(ringkas.kasusMingguLalu),arah:text(ringkas.arah),poinMinggu:count(ringkas.poinMinggu),siswaTerlibatMinggu:count(ringkas.siswaTerlibatMinggu),kasusTahunAjaran:count(ringkas.kasusTahunAjaran)}),
    ringkasan:text(x.ringkasan),
    jenisTeratas:Object.freeze(rows(x.jenisTeratas,r=>Object.freeze({jenis:text(r.jenis),jumlah:count(r.jumlah)}))),
    hariTerbanyak:x.hariTerbanyak===null?null:Object.freeze({hari:text(object(x.hariTerbanyak).hari),jumlah:count(x.hariTerbanyak.jumlah)}),
    perhatian:Object.freeze(rows(x.perhatian,r=>Object.freeze({nis:text(r.nis),nama:text(r.nama),poin:count(r.poin),tingkat:text(r.tingkat),poinMinggu:count(r.poinMinggu),level:count(r.level),alasan:strings(r.alasan),saran:strings(r.saran)}))),
    apresiasi:Object.freeze({jumlah:count(apresiasi.jumlah),nama:strings(apresiasi.nama)}),
    aturan:Object.freeze({sisaMendekati:count(aturan.sisaMendekati),ulangMin:count(aturan.ulangMin),lonjakanPoin:count(aturan.lonjakanPoin)})
  });
}
function sanitizeKesiswaanRead(value, context = {}) {
  if (!READ_POLICIES[context.operation]) throw invalid();
  switch(context.operation) {
    case "dashboard": return sanitizeDashboard(value);
    case "eksekutif": return sanitizeExecutive(value);
    case "ringkasan": return sanitizeRingkasan(value);
    case "walikelas": return sanitizeHomeroom(value);
    default: throw invalid();
  }
}
module.exports={sanitizeKesiswaanRead};
