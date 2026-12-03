/* PINTUKU TU dashboard — accessible shell interactions and role-aware identity. */
(() => {
 "use strict";
 const ROLE_LABEL={head_tu:"Kepala Tata Usaha",staff_tu:"Staf Tata Usaha",receptionist:"Resepsionis",fo_coordinator:"Koordinator Front Office",unit_officer:"Petugas Unit",principal:"Kepala Sekolah"};
 const ready=()=>{
  const sidebar=document.getElementById("tuSidebar"),toggle=document.getElementById("tuMenuToggle"),backdrop=document.getElementById("tuSidebarBackdrop");
  const isMobile=()=>window.matchMedia("(max-width: 900px)").matches;
  const focusables=()=>sidebar?[...sidebar.querySelectorAll('a[href],button:not([disabled]),summary,input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(el=>el.getClientRects().length>0):[];
  const close=(restore=false)=>{sidebar?.classList.remove("is-open");backdrop?.classList.remove("is-visible");toggle?.setAttribute("aria-expanded","false");document.body.classList.remove("tu-menu-open");if(restore&&isMobile())toggle?.focus({preventScroll:true});};
  const open=()=>{if(!sidebar||!toggle)return;sidebar.classList.add("is-open");backdrop?.classList.add("is-visible");toggle.setAttribute("aria-expanded","true");document.body.classList.add("tu-menu-open");const first=focusables()[0];if(first&&isMobile())first.focus({preventScroll:true});};
  toggle?.addEventListener("click",()=>sidebar?.classList.contains("is-open")?close(true):open());
  backdrop?.addEventListener("click",()=>close(false));sidebar?.querySelectorAll("a").forEach(a=>a.addEventListener("click",()=>close(true)));
  document.addEventListener("keydown",e=>{if(!sidebar?.classList.contains("is-open")||!isMobile())return;if(e.key==="Escape"){e.preventDefault();close(true);return;}if(e.key==="Tab"){const items=focusables();if(!items.length)return;const first=items[0],last=items[items.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}});
  window.addEventListener("resize",()=>{if(!isMobile())close(false);});
  const dashboardLink=sidebar?.querySelector('.tu-side-nav a[href="/tata-usaha/dashboard"]');
  const navLinks=[...(sidebar?.querySelectorAll('.tu-side-nav a[href^="#"]')||[])];
  const navTargets=navLinks.map(link=>({link,target:document.getElementById(decodeURIComponent(link.hash.slice(1)))})).filter(item=>item.target);
  const setActive=target=>{
   dashboardLink?.classList.remove("is-active");dashboardLink?.removeAttribute("aria-current");
   navLinks.forEach(link=>{
    const active=link===target;
    link.classList.toggle("is-active",active);
    if(active)link.setAttribute("aria-current","location");else link.removeAttribute("aria-current");
   });
  };
  if("IntersectionObserver" in window&&navTargets.length){
   const observer=new IntersectionObserver(entries=>{
    const visible=entries.filter(entry=>entry.isIntersecting).sort((a,b)=>b.intersectionRatio-a.intersectionRatio);
    if(visible.length){const match=navTargets.find(item=>item.target===visible[0].target);if(match)setActive(match.link);}
   },{rootMargin:"-18% 0px -68% 0px",threshold:[0,.15,.35,.6]});
   navTargets.forEach(item=>observer.observe(item.target));
  }
  navTargets.forEach(({link,target})=>link.addEventListener("click",()=>{
   setActive(link);
   target.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});
  }));
  if(!location.hash&&dashboardLink){dashboardLink.classList.add("is-active");dashboardLink.setAttribute("aria-current","page");}
  const menuToggle=document.getElementById("tuMenuToggle");
  menuToggle?.addEventListener("click",()=>{
   if(sidebar?.classList.contains("is-open"))sidebar.querySelector("a")?.focus();
  });
  const help=document.getElementById("tuHelpButton");help?.addEventListener("click",()=>{const guide=document.querySelector(".tu-guide");if(guide){guide.open=true;guide.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"center"});}});
  const now=new Date(),lang=document.documentElement.lang==="en"?"en":"id",date=document.getElementById("tuTodayDate"),time=document.getElementById("tuTodayTime");
  const paintDate=language=>{const current=new Date();if(date)date.textContent=new Intl.DateTimeFormat(language,{weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(current);if(time)time.textContent=new Intl.DateTimeFormat(language,{hour:"2-digit",minute:"2-digit"}).format(current);};
  paintDate(lang);
  document.addEventListener("pintuku:languagechange",event=>paintDate(event.detail?.language==="en"?"en":"id"));
  if(window.tuAuth?.getContext){
   window.tuAuth.getContext().then(context=>{
    const user=context.user||{},role=context.roles?.[0]?.role_code||window.tuAuth.getRole()||"";
    const chip=document.querySelector(".tu-user-chip");
    if(chip){const strong=chip.querySelector("strong"),small=chip.querySelector("small");if(strong)strong.textContent=user.nama||user.username||"Pengguna TU";if(small)small.textContent=ROLE_LABEL[role]||"Akun Tata Usaha";}
    document.body.dataset.tuRole=role;
    document.body.dataset.tuWorkspace=new URLSearchParams(location.search).get("workspace")||role;
   }).catch(()=>{});
  }
 };
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",ready,{once:true});else ready();
})();