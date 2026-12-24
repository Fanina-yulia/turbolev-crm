/**
 * SEC-03 (image render): маршрут картинки авто має подвійну авторизацію —
 * персонал (CLIENTS_READ) АБО клієнт кабінету, що володіє авто. Статичний контракт.
 * Run: npx tsx scripts/sec03-image-render-smoke.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync("app/api/vehicles/[id]/image/render/route.ts", "utf8");
const start = src.indexOf("export async function GET(");
assert.ok(start >= 0, "GET handler missing");
const body = src.slice(start).replace(/\/\/.*$/gm, "");

const firstAwait = body.search(/\bawait\b/);
assert.ok(firstAwait >= 0, "немає await");
assert.ok(body.slice(firstAwait).startsWith("await authorize(PERMISSIONS.CLIENTS_READ"), "перший await має бути authorize(CLIENTS_READ)");
assert.ok(body.includes("access.allowed"), "результат authorize не перевіряється");
assert.ok(body.includes("resolveClientPortalSession"), "немає гілки клієнтського кабінету");
assert.ok(/vehicle\.findFirst\(\{ where: \{ id, clientId: portal\.clientId \}/.test(body), "немає перевірки володіння авто");
const gate = body.indexOf("resolveVehicleImage(");
assert.ok(gate > body.indexOf("owned"), "картинка віддається до перевірки доступу");
assert.ok(!/public, max-age|s-maxage/.test(src), "персональний ресурс не можна кешувати публічно (public/s-maxage)");
console.log("SEC-03 image-render smoke passed");
