/**
 * SEC-08: службові секрети fail-closed.
 * Run: npx tsx scripts/sec08-secrets-smoke.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isServiceSecretAuthorized } from "../src/security/cron-auth";

const h = (init: Record<string, string>) => new Headers(init);

// 1) поведінка хелпера
assert.equal(isServiceSecretAuthorized(h({ "user-agent": "vercel-cron/1.0" }), [undefined]), false, "без секрету + vercel-cron UA має бути відмова");
assert.equal(isServiceSecretAuthorized(h({ authorization: "Bearer " }), [""]), false, "порожній Bearer + порожній секрет");
assert.equal(isServiceSecretAuthorized(h({}), ["s3cret"]), false, "без заголовка");
assert.equal(isServiceSecretAuthorized(h({ authorization: "Bearer wrong" }), ["s3cret"]), false, "хибний токен");
assert.equal(isServiceSecretAuthorized(h({ authorization: "Bearer s3cret" }), ["s3cret"]), true, "вірний Bearer");
assert.equal(isServiceSecretAuthorized(h({ "x-backfill-token": "b" }), ["b"], "x-backfill-token"), true, "вірний x-backfill-token");
assert.equal(isServiceSecretAuthorized(h({ "x-backfill-token": "b" }), ["b"]), false, "заголовок не дозволений без extraHeaderName");

// 2) статичний контракт маршрутів
const cronRoutes = [
  "app/api/internal/database-observability-snapshot/route.ts",
  "app/api/internal/planner-no-show/route.ts",
  "app/api/internal/vehicle-image-queue/route.ts",
  "app/api/internal/vehicle-image-backfill/route.ts",
];
for (const f of cronRoutes) {
  const src = readFileSync(f, "utf8");
  assert.ok(src.includes("isServiceSecretAuthorized("), `${f}: немає isServiceSecretAuthorized`);
  assert.ok(!/vercel-cron/i.test(src), `${f}: user-agent vercel-cron не має впливати на доступ`);
  assert.ok(!/searchParams\.get\("token"\)\s*===|=== BACKFILL_TOKEN/.test(src), `${f}: токен у query string`);
}
const backfill = readFileSync("app/api/internal/vehicle-image-backfill/route.ts", "utf8");
const allowedFn = backfill.slice(backfill.indexOf("function allowed("), backfill.indexOf("function hidden("));
assert.ok(!allowedFn.includes("searchParams"), "backfill allowed(): токен не з URL");

const tg = readFileSync("src/services/telegram.service.ts", "utf8");
const verify = tg.slice(tg.indexOf("export async function verifyTelegramWebhookSecret"));
assert.ok(!/if \(!cfg\.webhookSecret\) return true/.test(verify), "telegram: без секрету вебхук має відхиляти");
assert.ok(/!cfg\.webhookSecret \|\| !value\) return false/.test(verify), "telegram: fail-closed");

console.log("SEC-08 smoke: OK");
