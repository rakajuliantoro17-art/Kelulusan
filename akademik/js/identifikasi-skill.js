(function(){
 "use strict";
 const meta=document.querySelector('meta[name="digital-skill-form-url"]');
 const raw=meta?String(meta.content||"").trim():"";
 const frame=document.getElementById("digitalSkillForm");
 const state=document.getElementById("digitalSkillFormState");
 if(!raw)return;
 try{
  const url=new URL(raw);
  const allowed=url.protocol==="https:"&&url.hostname==="docs.google.com"&&url.pathname.includes("/forms/");
  if(!allowed)return;
  if(!url.searchParams.has("embedded"))url.searchParams.set("embedded","true");
  frame.src=url.toString();
  frame.hidden=false;
  state.hidden=true;
 }catch(_){/* Invalid form URL: keep the safe setup notice visible. */}
})();