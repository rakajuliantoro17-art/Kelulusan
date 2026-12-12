"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const handler=require("../../server/api/humas-account.js");
const USER_ID="11111111-1111-4111-8111-111111111111";
const TARGET_ID="22222222-2222-4222-8222-222222222222";
async function invoke({op="review-queue",method="GET",token="valid",body={}}={}){
 const old={url:process.env.SUPABASE_URL,pub:process.env.SUPABASE_PUBLISHABLE_KEY,key:process.env.SUPABASE_SECRET_KEY};
 process.env.SUPABASE_URL="https://example.supabase.co";process.env.SUPABASE_PUBLISHABLE_KEY="sb_publishable_test";process.env.SUPABASE_SECRET_KEY="sb_secret_test";
 const oldFetch=global.fetch,calls=[];
 global.fetch=async(input,options={})=>{const url=new URL(String(input));calls.push({url,options});
  if(url.pathname==="/auth/v1/user")return new Response(JSON.stringify(token==="invalid"?{message:"invalid"}:{id:USER_ID}),{status:token==="invalid"?401:200});
  if(url.pathname.endsWith("/rpc/external_profile_review_queue"))return new Response(JSON.stringify({profiles:[]}),{status:200});
  if(url.pathname.endsWith("/rpc/external_profile_review"))return new Response(JSON.stringify({user_id:TARGET_ID,access_status:"approved"}),{status:200});
  return new Response(JSON.stringify({code:"42501"}),{status:403});
 };
 const req={method,headers:token?{authorization:"Bearer "+token}:{},query:{op},body};
 const res={statusCode:200,headers:{},payload:null,status(code){this.statusCode=code;return this;},setHeader(k,v){this.headers[k]=v;},json(v){this.payload=v;return this;}};
 try{await handler(req,res);return{status:res.statusCode,payload:res.payload,calls};}
 finally{global.fetch=oldFetch;for(const [k,v] of Object.entries({SUPABASE_URL:old.url,SUPABASE_PUBLISHABLE_KEY:old.pub,SUPABASE_SECRET_KEY:old.key})){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
}
test("review queue requires authenticated session",async()=>{assert.equal((await invoke({token:null})).status,401);assert.equal((await invoke({token:"invalid"})).status,401);});
test("review queue derives reviewer identity from Auth and delegates role check to RPC",async()=>{const r=await invoke();assert.equal(r.status,200);const call=r.calls.find(x=>x.url.pathname.endsWith("/rpc/external_profile_review_queue"));assert.ok(call);assert.deepEqual(JSON.parse(call.options.body),{p_reviewer_user_id:USER_ID});});
test("review action never accepts client-supplied reviewer identity",async()=>{const r=await invoke({op:"review",method:"POST",body:{target_user_id:TARGET_ID,decision:"approve",reviewer_user_id:"33333333-3333-4333-8333-333333333333",reviewed_by:"33333333-3333-4333-8333-333333333333"}});assert.equal(r.status,200);const call=r.calls.find(x=>x.url.pathname.endsWith("/rpc/external_profile_review"));assert.deepEqual(JSON.parse(call.options.body),{p_reviewer_user_id:USER_ID,p_target_user_id:TARGET_ID,p_decision:"approve",p_note:null});});
test("review action rejects malformed target and decision before RPC",async()=>{const r=await invoke({op:"review",method:"POST",body:{target_user_id:"bad",decision:"approved"}});assert.equal(r.status,400);assert.equal(r.calls.some(x=>x.url.pathname.endsWith("/rpc/external_profile_review")),false);});
test("review API maps database authorization failures to forbidden",async()=>{const oldFetch=global.fetch;global.fetch=async(input)=>{const url=new URL(String(input));if(url.pathname==="/auth/v1/user")return new Response(JSON.stringify({id:USER_ID}),{status:200});return new Response(JSON.stringify({code:"42501"}),{status:403});};try{const old={url:process.env.SUPABASE_URL,pub:process.env.SUPABASE_PUBLISHABLE_KEY,key:process.env.SUPABASE_SECRET_KEY};process.env.SUPABASE_URL="https://example.supabase.co";process.env.SUPABASE_PUBLISHABLE_KEY="sb_publishable_test";process.env.SUPABASE_SECRET_KEY="sb_secret_test";const req={method:"GET",headers:{authorization:"Bearer valid"},query:{op:"review-queue"}};const res={statusCode:200,status(c){this.statusCode=c;return this;},setHeader(){},json(v){this.payload=v;return this;}};await handler(req,res);assert.equal(res.statusCode,403);for(const [k,v] of Object.entries({SUPABASE_URL:old.url,SUPABASE_PUBLISHABLE_KEY:old.pub,SUPABASE_SECRET_KEY:old.key})){if(v===undefined)delete process.env[k];else process.env[k]=v;}}finally{global.fetch=oldFetch;}});
