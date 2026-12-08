"use strict";
const test=require("node:test");const assert=require("node:assert/strict");
const {createAuthorizationContextLoader}=require("./authorization-context");
const USER="9c859d0b-c7bd-4f49-9a44-6f19c6a4e9ad",VERIFIER="4b859d0b-c7bd-4f49-9a44-6f19c6a4e9ad",LINK="8b859d0b-c7bd-4f49-9a44-6f19c6a4e9ad";
const verified={id:LINK,source_system:"kesiswaan",external_subject:"staff:001",auth_user_id:USER,link_status:"verified",verified_by:VERIFIER,verified_at:"2026-12-01T00:00:00.000Z"};
function deps(overrides={}){return {loadSourceConfig:async()=>({enabled:true}),loadIdentityLinks:async()=>[verified],loadKesiswaanAccount:async()=>({username:"staff:001",roles:["walikelas"],classes:["X-1"]}),loadTuRoles:async()=>[{role_code:"unit_officer",is_active:true,revoked_at:null}],loadHumasRoles:async()=>[{role_code:"staff_humas",is_active:true,revoked_at:null}],...overrides};}
test("resolves TU roles from active trusted role rows only",async()=>{
 const load=createAuthorizationContextLoader(deps());assert.deepEqual(await load({source:"tu",principal:{userId:USER}}),{sourceEnabled:true,sourceRoles:["unit_officer"]});
});
test("does not grant generic teacher or revoked roles",async()=>{
 const load=createAuthorizationContextLoader(deps({loadTuRoles:async()=>[{role_code:"teacher",is_active:true,revoked_at:null},{role_code:"unit_officer",is_active:false,revoked_at:null}]}));
 await assert.rejects(load({source:"tu",principal:{userId:USER}}),{code:"source_role_not_allowed"});
});
test("resolves HUMAS roles separately from TU roles",async()=>{
 const load=createAuthorizationContextLoader(deps());assert.deepEqual(await load({source:"humas",principal:{userId:USER}}),{sourceEnabled:true,sourceRoles:["staff_humas"]});
});
test("requires exactly one verified identity link and an active source account",async()=>{
 const load=createAuthorizationContextLoader(deps());const out=await load({source:"kesiswaan",principal:{userId:USER}});
 assert.equal(out.externalSubject,"staff:001");assert.deepEqual(out.roles,["walikelas"]);assert.deepEqual(out.sourceAccount.kelas,["X-1"]);
 await assert.rejects(createAuthorizationContextLoader(deps({loadIdentityLinks:async()=>[]}))({source:"kesiswaan",principal:{userId:USER}}),{code:"identity_link_not_found"});
 await assert.rejects(createAuthorizationContextLoader(deps({loadIdentityLinks:async()=>[verified,verified]}))({source:"kesiswaan",principal:{userId:USER}}),{code:"identity_link_ambiguous"});
});
test("fails closed when source disabled or principal invalid",async()=>{
 const load=createAuthorizationContextLoader(deps({loadSourceConfig:async()=>({enabled:false})}));
 assert.deepEqual(await load({source:"humas",principal:{userId:USER}}),{sourceEnabled:false});
 await assert.rejects(load({source:"humas",principal:{userId:"bad"}}),{code:"invalid_authenticated_subject"});
});
