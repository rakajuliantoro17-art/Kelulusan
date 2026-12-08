"use strict";
const test=require("node:test");const assert=require("node:assert/strict");
const {sanitizeKesiswaanRead}=require("./kesiswaan-read-sanitizer");
test("dashboard projection strips mode and unknown fields",()=>{
 const input={periode:{key:"tahun",label:"TA",from:"2026-07-01",to:"2027-06-30"},diperbarui:"2026-12-08",kpi:{total:3,siswaTerlibat:2,totalSiswa:100,totalPoin:12,perluPembinaan:1,bulanIni:2,bulanLalu:1,beratPeriode:0,private:99},perBulan:[],perKategori:[],topJenis:[],perKelas:[],perTingkat:[],tingkatDist:[],recent:[],mode:"service-account",raw:[1]};
 const out=sanitizeKesiswaanRead(input,{operation:"dashboard"});
 assert.equal(out.kpi.total,3);assert.equal("mode" in out,false);assert.equal("private" in out.kpi,false);
});
test("executive projection contains aggregates only",()=>{
 const out=sanitizeKesiswaanRead({ta:"2026/2027",hariIni:"2026-12-08",jumlahSiswa:10,ringkas:{totalPelanggaran:1,totalPoin:2,siswaMelanggar:1,bulanIni:1,bulanLaluSdTgl:0,suratTerkirim:0,perluTindakLanjut:0,ditangani:0},kpi:[],tren:[],distTingkat:[],tanpaPelanggaran:9,statusPembinaan:{Belum:0,"Surat dikirim":0,Dipanggil:0,Selesai:0},kelasTeratas:[],jenisTeratas:[],kategori:[],private:"secret"},{operation:"eksekutif"});
 assert.equal(out.jumlahSiswa,10);assert.equal("private" in out,false);
});
test("wali kelas projection preserves assigned-class student recommendations but drops unknown data",()=>{
 const input={kelas:"X-1",hariIni:"2026-12-08",minggu:{dari:"2026-12-02",sampai:"2026-12-08",label:"range"},jumlahSiswa:1,ta:"2026/2027",ringkas:{kasusMinggu:1,kasusMingguLalu:0,arah:"naik",poinMinggu:3,siswaTerlibatMinggu:1,kasusTahunAjaran:3},ringkasan:"summary",jenisTeratas:[],hariTerbanyak:null,perhatian:[{nis:"123",nama:"Siswa",poin:3,tingkat:"I",poinMinggu:3,level:2,alasan:["a"],saran:["b"],wa:"private"}],apresiasi:{jumlah:0,nama:[]},aturan:{sisaMendekati:10,ulangMin:3,lonjakanPoin:15},secret:"no"};
 const out=sanitizeKesiswaanRead(input,{operation:"walikelas"});
 assert.equal(out.perhatian[0].nama,"Siswa");assert.equal("wa" in out.perhatian[0],false);assert.equal("secret" in out,false);
});
test("rejects malformed projections and unknown operation",()=>{
 assert.throws(()=>sanitizeKesiswaanRead({}, {operation:"ringkasan"}),{code:"kesiswaan_projection_invalid"});
 assert.throws(()=>sanitizeKesiswaanRead({}, {operation:"other"}),{code:"kesiswaan_projection_invalid"});
});
