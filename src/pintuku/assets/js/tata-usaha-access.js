/* PINTUKU TU Access Governance UI — no client-side database access. */
(() => {
 "use strict";
 const $=(s)=>document.querySelector(s);
 const setAlert=(kind,title,detail)=>{const box=$("#accessStatus");if(!box)return;box.className="access-alert "+kind;box.querySelector(".access-alert-icon").textContent=kind==="is-ready"?"✓":kind==="is-error"?"!":"i";box.querySelector("strong").textContent=title;box.querySelector("p").textContent=detail;};
 const init=()=>{
  const sidebar=$("#tuSidebar"),toggle=$("#tuMenuToggle"),backdrop=$("#tuSidebarBackdrop");
  const isMobile=()=>window.matchMedia("(max-width: 900px)").matches;
  const focusables=()=>sidebar?[...sidebar.querySelectorAll('a[href],button:not([disabled]),summary,input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(el=>el.getClientRects().length>0):[];
  const close=(restore=false)=>{sidebar?.classList.remove("is-open");backdrop?.classList.remove("is-visible");toggle?.setAttribute("aria-expanded","false");document.body.classList.remove("tu-menu-open");if(restore&&isMobile())toggle?.focus({preventScroll:true});};
  const open=()=>{if(!sidebar||!toggle)return;sidebar.classList.add("is-open");backdrop?.classList.add("is-visible");toggle.setAttribute("aria-expanded","true");document.body.classList.add("tu-menu-open");const first=focusables()[0];if(first&&isMobile())first.focus({preventScroll:true});};
  toggle?.addEventListener("click",()=>sidebar?.classList.contains("is-open")?close(true):open());
  backdrop?.addEventListener("click",()=>close(false));sidebar?.querySelectorAll("a").forEach(a=>a.addEventListener("click",()=>close(true)));
  document.addEventListener("keydown",e=>{if(!sidebar?.classList.contains("is-open")||!isMobile())return;if(e.key==="Escape"){e.preventDefault();close(true);return;}if(e.key==="Tab"){const items=focusables();if(!items.length)return;const first=items[0],last=items[items.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}});
  window.addEventListener("resize",()=>{if(!isMobile())close(false);});
  const tabs=[...document.querySelectorAll("[data-access-tab]")];
  tabs.forEach(tab=>tab.addEventListener("click",()=>{const target=tab.dataset.accessTab;tabs.forEach(item=>{const active=item===tab;item.classList.toggle("is-active",active);item.setAttribute("aria-selected",String(active));});document.querySelectorAll(".access-panel").forEach(panel=>{const active=panel.id==="access"+target[0].toUpperCase()+target.slice(1);panel.hidden=!active;panel.classList.toggle("is-active",active);});}));
  const client=window.tuAuth;
  if(!client||typeof client.getAccessToken!=="function"){setAlert("is-blocked","Sesi Tata Usaha belum tersedia","Silakan masuk melalui halaman login khusus Tata Usaha.");return;}
  Promise.resolve(client.getAccessToken()).then(token=>{
   if(typeof token!=="string"||!token){setAlert("is-blocked","Silakan masuk melalui PINTUKU","Tidak ditemukan access token aktif. Muat ulang halaman setelah sesi login tersedia.");return null;}
   return fetch("/api/tu/context",{headers:{Authorization:"Bearer "+token},cache:"no-store"}).then(async response=>({response,data:await response.json().catch(()=>({}))}));
  }).then(result=>{
   if(!result)return;
   if(!result.response.ok){const message=result.data?.message||"Konteks akses tidak dapat dimuat.";setAlert(result.response.status===403?"is-blocked":"is-error",result.response.status===403?"Akses bisnis belum diberikan":"Layanan otorisasi belum tersedia",message);return;}
   setAlert("is-ready","Sesi dan peran berhasil diverifikasi","Konteks akun berhasil dimuat dari server. Tidak ada data otorisasi yang disimpan di browser.");
   const host=$("#accessUnitList");const units=Array.isArray(result.data.units)?result.data.units:[];
   if(host){host.replaceChildren();if(!units.length){host.textContent="Belum ada unit aktif.";return;}units.forEach(unit=>{const row=document.createElement("div");row.className="access-unit";const label=document.createElement("div");const name=document.createElement("strong");name.textContent=unit.unit_name||"Unit";const type=document.createElement("small");type.textContent=unit.unit_type||"Unit layanan";label.append(name,type);const code=document.createElement("code");code.textContent=unit.unit_code||"—";row.append(label,code);host.append(row);});}
  }).catch(()=>setAlert("is-error","Tidak dapat menghubungi layanan TU","Periksa koneksi jaringan atau status API. Tidak ada perubahan data yang dilakukan."));
 };
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();