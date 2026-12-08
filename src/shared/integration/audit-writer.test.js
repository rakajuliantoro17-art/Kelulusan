"use strict";
const test=require("node:test");const assert=require("node:assert/strict");
const {createPersistentAuditWriter,AUDIT_FIELDS}=require("./audit-writer");
test("writes only the explicit privacy-safe audit contract",async()=>{
 let saved;const write=createPersistentAuditWriter({insert:async row=>{saved=row;}});
 const row=Object.fromEntries(AUDIT_FIELDS.map(k=>[k,k==="source"?"humas":k==="operation"?"read":k==="status"?"succeeded":k==="occurredAt"?"2026-12-08T00:00:00.000Z":k==="durationMs"?3:0]));
 await write(row);assert.deepEqual(saved,row);assert.equal("subject" in saved,false);
});
test("rejects PII and arbitrary metadata fields",async()=>{
 const write=createPersistentAuditWriter({insert:async()=>{}});
 await assert.rejects(write({requestId:"id",subject:"student-123"}),{code:"audit_metadata_invalid"});
});
