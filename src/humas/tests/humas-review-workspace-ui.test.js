"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const root=path.resolve(__dirname,"../../..");
const read=(file)=>fs.readFileSync(path.join(root,file),"utf8");
test("HUMAS reviewer workspace is authenticated and wired to the server review API",()=>{
 const html=read("src/pintuku/dashboard/humas-admin.html");
 const js=read("src/pintuku/assets/js/humas-admin.js");
 assert.ok(html.includes('id="haReviewLoginForm"'));
 assert.ok(html.includes('id="haReviewWorkspace" hidden'));
 assert.ok(html.includes('id="haReviewRows"'));
 assert.ok(html.includes('id="haReviewRefresh"'));
 assert.ok(js.includes("/api/humas-account?op="));
 assert.ok(js.includes("/api/humas?op=login"));
 assert.ok(js.includes("pintuku_humas_access"));
 assert.ok(js.includes("data-review-action"));
 assert.ok(js.includes("target_user_id: userId"));
 for(const forbidden of ["reviewer_user_id","reviewed_by","role_code"]) assert.equal(js.includes(forbidden),false);
 assert.equal(/localStorage\.setItem\([^)]*(access|refresh)/i.test(js),false);
});
test("HUMAS reviewer workspace JavaScript parses without browser execution",()=>{
 const js=read("src/pintuku/assets/js/humas-admin.js");
 assert.doesNotThrow(()=>new vm.Script(js,{filename:"humas-admin.js"}));
});
test("HUMAS admin uses shared persistent theme setting and liquid glass in both themes",()=>{
 const html=read("src/pintuku/dashboard/humas-admin.html");
 const settings=read("src/pintuku/assets/js/portal-settings.js");
 const css=read("src/pintuku/assets/css/humas-admin-refine.css");
 assert.ok(html.includes("portal-settings.js"));
 assert.ok(settings.includes("localStorage.setItem(KEY, theme)"));
 assert.ok(css.includes('html[data-theme="light"]'));
 assert.ok(css.includes('html[data-theme="dark"]'));
 assert.ok(css.includes("backdrop-filter:blur"));
 assert.ok(css.includes("prefers-reduced-motion:reduce"));
 assert.ok(css.includes("@supports not (backdrop-filter"));
});
