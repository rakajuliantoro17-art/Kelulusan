"use strict";
function fail(code,status=503){return Object.assign(new Error(code),{code,status});}
/**
 * Distributed rate limiter. consume() must be an atomic fixed-window operation
 * in a shared store (e.g. Redis RPC); no process-memory fallback is provided.
 * keyForRequest must derive keys from a trusted platform client address/session.
 */
function createDistributedRateLimiter({consume,keyForRequest,limits={}}={}){
  if(typeof consume!=="function"||typeof keyForRequest!=="function") throw fail("rate_limiter_dependencies_required",500);
  const defaults=Object.freeze({limit:60,windowSeconds:60});
  return async function rateLimit({request,source,operation}={}){
    const key=await keyForRequest({request,source,operation});
    if(typeof key!=="string"||!key||key.length>200) throw fail("rate_limit_key_unavailable");
    const policy=limits[source]||defaults;
    const limit=Number(policy.limit),windowSeconds=Number(policy.windowSeconds);
    if(!Number.isSafeInteger(limit)||limit<1||limit>10000||!Number.isSafeInteger(windowSeconds)||windowSeconds<1||windowSeconds>86400) throw fail("rate_limit_policy_invalid",500);
    const result=await consume({key:"pintuku:integration:"+source+":"+key,limit,windowSeconds});
    if(!result||typeof result.allowed!=="boolean") throw fail("rate_limit_store_unavailable");
    return Object.freeze({allowed:result.allowed,retryAfterSeconds:Number.isSafeInteger(result.retryAfterSeconds)&&result.retryAfterSeconds>0?Math.min(result.retryAfterSeconds,windowSeconds):windowSeconds});
  };
}
module.exports={createDistributedRateLimiter};
