"use strict";
const test=require("node:test");const assert=require("node:assert/strict");
const {createAuthorizationContextLoader}=require("./authorization-context");
const USER="9c859d0b-c7bd-4f49-9a44-6f19c6a4e9ad",OTHER="7c859d0b-c7bd-4f49-9a44-6f19c6a4e9ad",VERIFIER="4b859d0b-c7bd-4f49-9a44-6f19c6a4e9ad",LINK="8b859d0b-c7bd-4f49-9a44-6f19c6a4e9ad";
const verified={id:LINK,source_system:"kesiswaan",external_subject:"staff:001",auth_user_id:USER,link_status:"verified",verified_by:VERIFIER,verified_at:"2026-12-01T00:00:00.000Z"};
function deps(overrides={}){return {loadSourceConfig:async()=>({enabled:true}),loadIdentityLinks:async()=>[verified],loadKesiswaanAccount:async()=>({username:"staff:001",aktif:true,roles:["walikelas"],classes:["X-1"]}),loadTuRoles:async()=>[{user_id:USER,role_code:"unit_officer",is_active:true,revoked_at:null}],loadHumasRoles:async()=>[{user_id:USER,role_code:"staff_humas",is_active:true,revoked_at:null}],...overrides};}
test("resolves TU roles from active trusted role rows owned by the authenticated user",async()=>{
 const load=createAuthorizationContextLoader(deps());assert.deepEqual(await load({source:"tu",principal:{userId:USER}}),{sourceEnabled:true,sourceRoles:["unit_officer"]});
});
test("does not grant generic, revoked, inactive, or another user's roles",async()=>{
 const load=createAuthorizationContextLoader(deps({loadTuRoles:async()=>[
  {user_id:USER,role_code:"teacher",is_active:true,revoked_at:null},
  {user_id:USER,role_code:"unit_officer",is_active:false,revoked_at:null},
  {user_id:OTHER,role_code:"principal",is_active:true,revoked_at:null}
 ]}));
 await assert.rejects(load({source:"tu",principal:{userId:USER}}),{code:"source_role_not_allowed"});
});
test("resolves HUMAS roles separately and enforces row ownership",async()=>{
 const load=createAuthorizationContextLoader(deps());assert.deepEqual(await load({source:"humas",principal:{userId:USER}}),{sourceEnabled:true,sourceRoles:["staff_humas"]});
 const foreign=createAuthorizationContextLoader(deps({loadHumasRoles:async()=>[{user_id:OTHER,role_code:"principal",is_active:true,revoked_at:null}]}));
 await assert.rejects(foreign({source:"humas",principal:{userId:USER}}),{code:"source_role_not_allowed"});
});
test("requires exactly one verified identity link and an active source account",async()=>{
 const load=createAuthorizationContextLoader(deps());const out=await load({source:"kesiswaan",principal:{userId:USER}});
 assert.equal(out.externalSubject,"staff:001");assert.deepEqual(out.roles,["walikelas"]);assert.deepEqual(out.sourceAccount.kelas,["X-1"]);
 await assert.rejects(createAuthorizationContextLoader(deps({loadIdentityLinks:async()=>[]}))({source:"kesiswaan",principal:{userId:USER}}),{code:"identity_link_not_found"});
 await assert.rejects(createAuthorizationContextLoader(deps({loadIdentityLinks:async()=>[verified,verified]}))({source:"kesiswaan",principal:{userId:USER}}),{code:"identity_link_ambiguous"});
});
test("rejects Kesiswaan accounts without an explicit active flag",async()=>{\n for(const account of [{username:"staff:001",roles:["walikelas"],classes:["X-1"]},{username:"staff:001",aktif:false,roles:["walikelas"],classes:["X-1"]}]){\n  const load=createAuthorizationContextLoader(deps({loadKesiswaanAccount:async()=>account}));\n  await assert.rejects(load({source:"kesiswaan",principal:{userId:USER}}),{code:"kesiswaan_account_unavailable"});\n }\n});\ntest("fails closed when source disabled or principal invalid",async()=>{
 const load=createAuthorizationContextLoader(deps({loadSourceConfig:async()=>({enabled:false})}));
 assert.deepEqual(await load({source:"humas",principal:{userId:USER}}),{sourceEnabled:false});
 await assert.rejects(load({source:"humas",principal:{userId:"bad"}}),{code:"invalid_authenticated_subject"});
});
