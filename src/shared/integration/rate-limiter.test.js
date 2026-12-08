"use strict";
const test=require("node:test");const assert=require("node:assert/strict");
const {createDistributedRateLimiter}=require("./rate-limiter");
test("uses shared atomic store and trusted key resolver",async()=>{
 let call;const limit=createDistributedRateLimiter({keyForRequest:async()=> "trusted-ip-hash",consume:async x=>(call=x,{allowed:true}),limits:{humas:{limit:20,windowSeconds:30}}});
 assert.deepEqual(await limit({source:"humas",operation:"dashboard",request:{}}),{allowed:true,retryAfterSeconds:30});
 assert.deepEqual(call,{key:"pintuku:integration:humas:trusted-ip-hash",limit:20,windowSeconds:30});
});
test("fails closed when shared store or trusted key is unavailable",async()=>{
 const limit=createDistributedRateLimiter({keyForRequest:async()=>"x",consume:async()=>null});
 await assert.rejects(limit({source:"tu"}),{code:"rate_limit_store_unavailable"});
});
test("rejects invalid policy and missing dependencies",async()=>{
 assert.throws(()=>createDistributedRateLimiter({}),{code:"rate_limiter_dependencies_required"});
 const invalid=createDistributedRateLimiter({keyForRequest:async()=>"x",consume:async()=>({allowed:true}),limits:{tu:{limit:0,windowSeconds:2}}});\n await assert.rejects(invalid({source:"tu"}),{code:"rate_limit_policy_invalid"});
});
