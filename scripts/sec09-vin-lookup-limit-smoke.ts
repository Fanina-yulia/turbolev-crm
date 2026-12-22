/**
 * SEC-09 static contract: VIN / plate lookup routes (external providers) must authorize first,
 * then spend a per-user rate-limit budget BEFORE parsing the body or calling any provider.
 * Run: npx tsx scripts/sec09-vin-lookup-limit-smoke.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const routes = [
  { file: "vehicles/vin", method: "GET", bucket: "vehicle-vin" },
  { file: "vehicles/vin/batch", method: "POST", bucket: "vehicle-vin-batch" },
  { file: "vehicles/lookup", method: "GET", bucket: "vehicle-plate-lookup" },
  { file: "vehicles/lookup-year", method: "GET", bucket: "vehicle-plate-year-lookup" },
];

for (const r of routes) {
  const src = readFileSync(`app/api/${r.file}/route.ts`, "utf8");
  const body = src.slice(src.indexOf(`export async function ${r.method}(`));
  const gate = body.search(/await authorize\(/);
  const limit = body.search(/await enforceLookupRateLimit\(/);
  assert.ok(gate >= 0, `${r.file}: no authorize gate`);
  assert.ok(limit > gate, `${r.file}: rate limit must come after authorize`);
  assert.equal(body.search(/\bawait\b/), gate, `${r.file}: authorize must stay the first await`);
  const awaits = [...body.matchAll(/\bawait\b/g)].map((m) => m.index ?? 0);
  assert.equal(awaits[1], limit, `${r.file}: rate limit must be the second await (before body parsing / providers)`);
  assert.ok(body.includes(`bucketKey: "${r.bucket}"`), `${r.file}: bucket ${r.bucket} missing`);
  assert.ok(body.includes("access.context.user?.id"), `${r.file}: identity must come from the session`);
  assert.ok(/if \(limited\) return limited;/.test(body), `${r.file}: limited result not returned`);
}

const helper = readFileSync("src/security/lookup-rate-limit.ts", "utf8");
assert.ok(helper.includes("status: 429"), "helper must answer 429");
assert.ok(helper.includes("status: 503"), "helper must not hide infrastructure errors");

const batch = readFileSync("app/api/vehicles/vin/batch/route.ts", "utf8");
assert.ok(batch.includes(".slice(0, 50)"), "batch must keep the 50-VIN cap");

console.log(`SEC-09 lookup rate-limit contract smoke passed (${routes.length} routes)`);
