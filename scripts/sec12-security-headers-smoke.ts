/**
 * SEC-12 static contract: next.config.mjs must set baseline security headers,
 * and CSP must stay Report-Only (never an enforcing Content-Security-Policy here).
 * Run: npx tsx scripts/sec12-security-headers-smoke.ts
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

assert.ok(existsSync("next.config.mjs"), "next.config.mjs is missing");
const src = readFileSync("next.config.mjs", "utf8");

for (const key of ["X-Content-Type-Options", "Referrer-Policy", "X-Frame-Options", "Permissions-Policy", "Content-Security-Policy-Report-Only"]) {
  assert.ok(src.includes(`key: "${key}"`), `header ${key} is not configured`);
}
assert.ok(src.includes('"nosniff"'), "X-Content-Type-Options must be nosniff");
assert.ok(src.includes('"SAMEORIGIN"'), "X-Frame-Options must be SAMEORIGIN");
assert.ok(!/key:\s*"Content-Security-Policy"/.test(src), "CSP must not be enforcing yet (Report-Only only)");
assert.ok(/camera=\(self\)/.test(src) && /microphone=\(self\)/.test(src), "camera/microphone are used by the CRM and must stay allowed for self");
assert.ok(/source:\s*"\/:path\*"/.test(src), "headers must apply to all routes");

console.log("SEC-12 security headers contract: OK");
