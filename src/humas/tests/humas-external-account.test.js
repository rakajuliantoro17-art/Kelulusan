"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const handler=require("../../server/api/humas-account.js");
const ROOT=path.resolve(__dirname,"../../..");
const USER_ID="11111111-1111-4111-8111-111111111111";
const migration=fs.readFileSync(path.join(ROOT,"src/humas/supabase/migrations/202611030010_humas_external_accounts.sql"),"utf8");

function validProfile(overrides={}){return{
 account_type:"alumni",full_name:"Alumni Pengujian",phone:"081234567890",
 graduation_year:"2020",consent_terms:true,...overrides
};}
async function invoke({method="GET",op="config",token="valid-token",body={}}={}){
 const old={url:process.env.SUPABASE_URL,pub:process.env.SUPABASE_PUBLISHABLE_KEY,key:process.env.SUPABASE_SECRET_KEY};
 process.env.SUPABASE_URL="https://example.supabase.co";
 process.env.SUPABASE_PUBLISHABLE_KEY="sb_publishable_test";
 process.env.SUPABASE_SECRET_KEY="sb_secret_test";
 const oldFetch=global.fetch,calls=[];
 global.fetch=async(input,options={})=>{
  const url=new URL(String(input));calls.push({url,options});
  if(url.pathname==="/auth/v1/user")return new Response(JSON.stringify(token==="invalid-token"?{message:"invalid"}:{id:USER_ID,email:"external@example.invalid"}),{status:token==="invalid-token"?401:200});
  if(url.pathname==="/rest/v1/external_profiles")return new Response(JSON.stringify([{user_id:USER_ID,account_type:"alumni",full_name:"Alumni Uji",profile_status:"complete",access_status:"pending_review"}]),{status:200});
  if(url.pathname.endsWith("/rpc/external_profile_upsert"))return new Response(JSON.stringify({user_id:USER_ID,account_type:"alumni",profile_status:"complete",access_status:"pending_review"}),{status:200});
  return new Response(JSON.stringify({message:"not found"}),{status:404});
 };
 const req={method,headers:token?{authorization:"Bearer "+token}:{},query:{op},body};
 const res={statusCode:200,headers:{},payload:null,status(code){this.statusCode=code;return this;},setHeader(k,v){this.headers[k]=v;},json(v){this.payload=v;return this;}};
 try{await handler(req,res);return{status:res.statusCode,payload:res.payload,calls,headers:res.headers};}
 finally{global.fetch=oldFetch;for(const [k,v] of Object.entries({SUPABASE_URL:old.url,SUPABASE_PUBLISHABLE_KEY:old.pub,SUPABASE_SECRET_KEY:old.key})){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
}

test("account config exposes only public Supabase configuration",async()=>{
 const r=await invoke();
 assert.equal(r.status,200);
 assert.deepEqual(Object.keys(r.payload.data).sort(),["publishableKey","supabaseUrl"]);
 assert.equal(JSON.stringify(r.payload).includes("sb_secret_test"),false);
 assert.equal(r.headers["Cache-Control"],"no-store, max-age=0");
});
test("profile endpoint requires a valid authenticated user",async()=>{
 assert.equal((await invoke({op:"profile",token:null})).status,401);
 assert.equal((await invoke({op:"profile",token:"invalid-token"})).status,401);
});
test("profile read is scoped to the UID returned by Supabase Auth",async()=>{
 const r=await invoke({op:"profile"});
 assert.equal(r.status,200);
 const call=r.calls.find(x=>x.url.pathname==="/rest/v1/external_profiles");
 assert.equal(call.url.searchParams.get("user_id"),"eq."+USER_ID);
 assert.match(call.url.searchParams.get("select"),/access_status/);
 assert.equal(r.payload.data.profile.access_status,"pending_review");
});
test("profile upsert derives UID from Auth and strips all privileged fields",async()=>{
 const r=await invoke({op:"profile",method:"POST",body:{...validProfile(),access_status:"approved",reviewed_by:USER_ID,reviewed_at:"2026-01-01",role_code:"admin_humas",user_id:"22222222-2222-4222-8222-222222222222"}});
 assert.equal(r.status,200);
 const call=r.calls.find(x=>x.url.pathname.endsWith("/rpc/external_profile_upsert"));
 assert.ok(call);
 const sent=JSON.parse(call.options.body);
 assert.equal(sent.p_user_id,USER_ID);
 assert.deepEqual(Object.keys(sent.p_payload).sort(),["account_type","city","consent_terms","full_name","graduation_year","organization_name","organization_role","phone","province","purpose","school_relationship"]);
 assert.equal(r.payload.data.profile.access_status,"pending_review");
});
test("internal roles cannot be self-selected as external account types",async()=>{
 const r=await invoke({op:"profile",method:"POST",body:validProfile({account_type:"staff_humas"})});
 assert.equal(r.status,400);
 assert.equal(r.calls.some(x=>x.url.pathname.endsWith("/rpc/external_profile_upsert")),false);
});
test("partner and committee accounts require an organization",async()=>{
 for(const account_type of ["partner","committee"]){
  const r=await invoke({op:"profile",method:"POST",body:validProfile({account_type})});
  assert.equal(r.status,400);
 }
});
test("migration keeps access decisions separate and profile upsert cannot rewrite them",()=>{
 assert.match(migration,/access_status text not null default 'pending_review'/);
 assert.match(migration,/alter table humas\.external_profiles enable row level security/);
 assert.match(migration,/revoke all on table humas\.external_profiles from public, anon, authenticated, service_role/);
 assert.match(migration,/grant select, insert, update on table humas\.external_profiles to service_role/);
 assert.match(migration,/on conflict \(user_id\) do update set[\s\S]*updated_at = now\(\)/);
 const upsertUpdate=migration.split(/on conflict \\(user_id\\) do update set/i)[1]?.split(/returning \\*/i)[0]||\"\";\n assert.ok(upsertUpdate);\n assert.doesNotMatch(upsertUpdate,/access_status\\s*=|reviewed_at\\s*=|reviewed_by\\s*=/i);
 assert.match(migration,/revoke all on function humas\.external_profile_upsert\(uuid,jsonb\) from public, anon, authenticated/);
 assert.match(migration,/grant execute on function humas\.external_profile_upsert\(uuid,jsonb\) to service_role/);
});
