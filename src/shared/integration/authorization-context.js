"use strict";

const { resolveExternalIdentity } = require("./identity-resolver");
const { TU_ACCESS_ROLES } = require("./tu-read-adapter");
const { READ_ROLES: HUMAS_READ_ROLES } = require("./humas-read-adapter");
const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function fail(code,status=503){return Object.assign(new Error(code),{code,status});}
function activeRoleCodes(rows,allowed,userId){
  if(!Array.isArray(rows)) throw fail("source_roles_unavailable");
  // Defense in depth: even a misconfigured reader cannot authorize a role row
  // belonging to another principal. Readers must still query by userId.
  return [...new Set(rows.filter(row=>row&&
    typeof row.user_id==="string"&&row.user_id.toLowerCase()===userId&&
    row.is_active===true&&row.revoked_at===null&&allowed.includes(row.role_code)
  ).map(row=>row.role_code))];
}
/**
 * Server-only authorization context loader. Every reader must query trusted
 * stores using the already authenticated Supabase subject; no request body,
 * user metadata, email, or browser-selected role/scope is used as authority.
 * Role readers must return user_id with each row so ownership is checked here too.
 */
function createAuthorizationContextLoader(deps={}){
  const required=["loadSourceConfig","loadIdentityLinks","loadKesiswaanAccount","loadTuRoles","loadHumasRoles"];
  if(required.some(key=>typeof deps[key]!=="function")) throw fail("authorization_dependencies_incomplete",500);
  return async function loadAuthorizationContext({source,principal}={}){
    const userId=String(principal&&principal.userId||"").toLowerCase();
    if(!UUID_RE.test(userId)) throw fail("invalid_authenticated_subject",401);
    if(!["kesiswaan","tu","humas"].includes(source)) throw fail("invalid_source",400);
    const config=await deps.loadSourceConfig(source);
    if(!config||config.enabled!==true) return {sourceEnabled:false};
    if(source==="tu"){
      const rows=await deps.loadTuRoles({userId});
      const sourceRoles=activeRoleCodes(rows,TU_ACCESS_ROLES,userId);
      if(!sourceRoles.length) throw fail("source_role_not_allowed",403);
      return {sourceEnabled:true,sourceRoles};
    }
    if(source==="humas"){
      const rows=await deps.loadHumasRoles({userId});
      const sourceRoles=activeRoleCodes(rows,HUMAS_READ_ROLES,userId);
      if(!sourceRoles.length) throw fail("source_role_not_allowed",403);
      return {sourceEnabled:true,sourceRoles};
    }
    const links=await deps.loadIdentityLinks({source:"kesiswaan",userId});
    if(!Array.isArray(links)) throw fail("identity_registry_unavailable");
    const verified=links.filter(row=>row&&row.source_system==="kesiswaan"&&
      String(row.auth_user_id||"").toLowerCase()===userId&&row.link_status==="verified");
    if(verified.length!==1) throw fail(verified.length?"identity_link_ambiguous":"identity_link_not_found",403);
    const link=verified[0];
    const externalSubject=String(link.external_subject||"").trim();
    const identity=resolveExternalIdentity({source:"kesiswaan",externalSubject,sourceEnabled:true,links:[link]});
    const account=await deps.loadKesiswaanAccount({externalSubject});
    if(!account||account.username!==externalSubject||account.aktif!==true||!Array.isArray(account.roles)) throw fail("kesiswaan_account_unavailable",403);
    return {
      sourceEnabled:true,externalSubject,links:[link],
      identity,
      sourceAccount:{username:account.username,aktif:account.aktif,kelas:Array.isArray(account.classes)?account.classes:[]},
      roles:account.roles
    };
  };
}
module.exports={createAuthorizationContextLoader};
