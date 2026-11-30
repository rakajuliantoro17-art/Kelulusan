import { getAll, update, COLLECTION } from "../../../services/firebase/index.js";
import { initAdminPage, setText, toRows, escapeHtml, formatTimestamp } from "../shared/admin-shell.js";

let rows=[], canUpdate=false;
const allowedStatuses=["baru","proses","selesai"];
initAdminPage({key:"maintenance",title:"Maintenance",onReady:async({role})=>{
  canUpdate=["admin","staff","arsiparis"].includes(role);
  document.getElementById("searchInput").addEventListener("input",render);
  document.getElementById("statusFilter").addEventListener("change",render);
  await reload();
}});
async function reload(){
  try {
    rows=toRows(await getAll(COLLECTION.MAINTENANCE)).sort((a,b)=>new Date(b.createdAt||b.tanggal||0)-new Date(a.createdAt||a.tanggal||0));
    render();
    setText("maintenanceMsg",canUpdate?"Pilih status untuk mencatat tindak lanjut. Perubahan tersimpan bersama waktu dan pelaksana.":"Mode baca saja untuk peran Anda.");
  } catch(error) {
    console.error("Gagal memuat maintenance:",error);
    document.getElementById("dataTable").innerHTML='<tr><td colspan="5" class="page-empty">Gagal memuat data. Periksa hak akses Firestore.</td></tr>';
    setText("maintenanceMsg","Data pemeliharaan tidak dapat dimuat.");
  }
}
function render(){
  const term=document.getElementById("searchInput").value.trim().toLocaleLowerCase("id");
  const filter=document.getElementById("statusFilter").value;
  const filtered=rows.filter(row=>(!filter||normalizeStatus(row.status)===filter)&&JSON.stringify([row.namaBarang,row.kodeBarang,row.keterangan,row.deskripsi,row.status]).toLocaleLowerCase("id").includes(term));
  setText("rowCount",filtered.length+" data");
  document.getElementById("dataTable").innerHTML=filtered.length?filtered.map(row=>{
    const status=normalizeStatus(row.status);
    const action=canUpdate?`<select data-id="${escapeHtml(row.id)}" aria-label="Ubah status ${escapeHtml(row.namaBarang||row.kodeBarang||row.id)}">${allowedStatuses.map(value=>`<option value="${value}"${status===value?" selected":""}>${value==="baru"?"Baru":value==="proses"?"Diproses":"Selesai"}</option>`).join("")}</select>`:"—";
    return `<tr><td>${escapeHtml(row.namaBarang||row.kodeBarang||row.id)}</td><td>${escapeHtml(row.keterangan||row.deskripsi||"-")}</td><td>${escapeHtml(statusLabel(status))}</td><td>${escapeHtml(row.tanggal||formatTimestamp(row.createdAt))}</td><td>${action}</td></tr>`;
  }).join(""):'<tr><td colspan="5" class="page-empty">Tidak ada laporan pemeliharaan.</td></tr>';
  if(canUpdate) document.querySelectorAll("#dataTable select[data-id]").forEach(select=>select.addEventListener("change",()=>changeStatus(select)));
}
function normalizeStatus(value){const s=String(value||"baru").toLowerCase(); if(["selesai","closed","done"].includes(s))return "selesai";if(["proses","diproses","in_progress","progress"].includes(s))return "proses";return "baru";}
function statusLabel(value){return value==="proses"?"Diproses":value==="selesai"?"Selesai":"Baru";}
async function changeStatus(select){
  const row=rows.find(item=>item.id===select.dataset.id), next=select.value;
  if(!row||!allowedStatuses.includes(next))return;
  select.disabled=true;
  try{
    const now=new Date().toISOString();
    await update(COLLECTION.MAINTENANCE,row.id,{status:next,updatedAt:now,updatedBy:(await import("../../../firebase/firebase.auth.js")).auth.currentUser?.uid||null});
    row.status=next;row.updatedAt=now;
    setText("maintenanceMsg",`Status ${row.namaBarang||row.kodeBarang||"laporan"} disimpan sebagai ${statusLabel(next)}.`);
    render();
  }catch(error){
    console.error("Gagal memperbarui status:",error);
    select.value=normalizeStatus(row.status);
    setText("maintenanceMsg","Status gagal disimpan. Hak akses atau koneksi Firestore perlu diperiksa.");
    select.disabled=false;
  }
}
