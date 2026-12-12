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
 assert.match(html,/id="haReviewLoginForm"/);
 assert.match(html,/id="haReviewWorkspace" hidden/);
 assert.match(html,/id="haReviewRows"/);
 assert.match(html,/id="haReviewRefresh"/);
 assert.match(js,/\\/api\\/humas-account\\?op=/);
 assert.match(js,/\\/api\\/humas\\?op=login/);
 assert.match(js,/pintuku_humas_access/);
 assert.match(js,/data-review-action/);
 assert.match(js,/target_user_id: userId/);
 assert.doesNotMatch(js,/reviewer_user_id|reviewed_by|role_code/);
 assert.doesNotMatch(js,/localStorage\\.setItem\\([^)]*(access|refresh)/i);
});
test("HUMAS reviewer workspace JavaScript parses without browser execution",()=>{
 const js=read("src/pintuku/assets/js/humas-admin.js");
 assert.doesNotThrow(()=>new vm.Script(js,{filename:"humas-admin.js"}));
});
test("HUMAS admin uses shared persistent theme setting and liquid glass in both themes",()=>{
 const html=read("src/pintuku/dashboard/humas-admin.html");
 const settings=read("src/pintuku/assets/js/portal-settings.js");
 const css=read("src/pintuku/assets/css/humas-admin-refine.css");
 assert.match(html,/portal-settings\\.js/);
 assert.match(settings,/localStorage\\.setItem\\(KEY, theme\\)/);
 assert.match(css,/html\\[data-theme="light"\\]/);
 assert.match(css,/html\\[data-theme="dark"\\]/);
 assert.match(css,/backdrop-filter:blur/);
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.match(css,/@supports not \\(backdrop-filter/);
});
