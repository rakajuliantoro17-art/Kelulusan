"use strict";
const FIELDS=Object.freeze(["requestId","correlationId","source","operation","status","durationMs","recordsSeen","recordsCreated","recordsUpdated","occurredAt"]);
function fail(code){return Object.assign(new Error(code),{code,status:503});}
/** Adapter for a server-side durable insert function (DB/RPC/queue). */
function createPersistentAuditWriter({insert}={}){
  if(typeof insert!=="function") throw fail("audit_writer_dependency_required");
  return async function writeAudit(metadata){
    if(!metadata||typeof metadata!=="object"||Array.isArray(metadata)) throw fail("audit_metadata_invalid");
    const row={};
    for(const key of FIELDS) {
      if(!Object.hasOwn(metadata,key)) throw fail("audit_metadata_invalid");
      row[key]=metadata[key];
    }
    if(Object.keys(metadata).some(key=>!FIELDS.includes(key))) throw fail("audit_metadata_invalid");
    await insert(Object.freeze(row));
  };
}
module.exports={AUDIT_FIELDS:FIELDS,createPersistentAuditWriter};
