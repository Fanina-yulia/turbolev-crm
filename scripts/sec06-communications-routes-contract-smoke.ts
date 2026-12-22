/**
 * SEC-06 static contract: communications link-client / retry and OLX poll / sync.
 * Run: npx tsx scripts/sec06-communications-routes-contract-smoke.ts
 * Source-level contract (no DB/session).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const routes = [
  "communications/[id]/link-client",
  "communications/[id]/messages/[messageId]/retry",
  "integrations/olx/poll",
  "integrations/olx/sync",
];

for (const file of routes) {
  const src = readFileSync(`app/api/${file}/route.ts`, "utf8");
  const start = src.indexOf("export async function POST(");
  assert.ok(start >= 0, `${file}: POST handler missing`);
  const body = src.slice(start);
  const firstAwait = body.search(/\bawait\b/);
  const gate = body.search(/await authorize\(PERMISSIONS\.COMMUNICATIONS_WRITE/);
  assert.ok(gate >= 0, `${file}: no COMMUNICATIONS_WRITE gate`);
  assert.equal(firstAwait, gate, `${file}: authorize must be the first await`);
  assert.ok(/strict: true/.test(body) && /minimumScope: "TEAM"/.test(body), `${file}: strict/TEAM scope missing`);
  assert.ok(/access\.allowed/.test(body), `${file}: gate result not checked`);
  assert.ok(!/request\.(json|formData|text)\(|getSqlPool\(|syncOlxInbox\(|isIntegrationConfigured\(/.test(body.slice(0, gate)), `${file}: data access before gate`);
}

// Origin check must fail closed: a request without Origin/Host must not pass.
const link = readFileSync("app/api/communications/[id]/link-client/route.ts", "utf8");
assert.ok(!/if \(!origin \|\| !host\) return true/.test(link), "link-client: sameOrigin must not allow a missing Origin header");
assert.ok(/if \(!origin \|\| !host\) return false/.test(link), "link-client: sameOrigin must return false without Origin/Host");

console.log(`SEC-06 communications contract smoke passed (${routes.length} routes)`);
