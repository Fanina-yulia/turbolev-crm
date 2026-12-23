/**
 * SEC-14: негативний контракт «без сесії» для критичних API-маршрутів.
 * Джерело списку — scripts/check-critical-api-security.mjs (поле path), тож нові критичні маршрути підхоплюються автоматично.
 * Для КОЖНОГО експортованого обробника (GET/POST/PUT/PATCH/DELETE) перевіряємо:
 *   1) перший await — це перевірка доступу (authorize / authorizeScopedLocation / getAccessContext);
 *   2) до неї немає читання тіла запиту, звернень до БД чи fetch;
 *   3) результат перевірки обробляється (запит без сесії відхиляється, а не продовжується).
 * Це статичний контракт (без БД і сесії). Поведінку спільного guard покриває sec:r1:smoke.
 * Запуск: npx tsx scripts/sec14-no-session-negative-smoke.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
const DIRECT_GATE = /\bawait\s+(authorize|authorizeScopedLocation|getAccessContext)\s*\(/;
// маршрут може викликати локальний helper-гейт (verify…Access / …Access / guard); тоді сам helper мусить містити authorize
const HELPER_GATE = /\bawait\s+(verify\w*Access|\w*FinanceAccess|\w*Guard|guard\w*)\s*\(/;
const DB_OR_FETCH = /getPrisma\(|getSqlPool\(|prisma\.|\bfetch\(/;
const BODY_PARSE = /request\.(json|formData|text|arrayBuffer)\(|req\.(json|formData|text)\(/;
// Задокументований виняток: locationId береться з тіла, тож тіло розбирається ДО перевірки доступу (без звернень до БД).
const BODY_BEFORE_GATE_ALLOWED = new Set(["app/api/planner/[id]/route.ts PATCH", "app/api/finance/accounts/route.ts POST"]);
const DENIAL_HANDLED = /guard\.error|\.allowed\b|\.response\b|\.authenticated\b|access\.ok\b|!access\b|!context\b/;

export function criticalRoutePaths(guardSource: string): string[] {
  return [...guardSource.matchAll(/path:\s*"(app\/api\/[^"]+\/route\.ts)"/g)].map((m) => m[1]);
}

/** Повертає список порушень для вихідного коду одного маршруту. Порожній список = маршрут безпечний без сесії. */
export function noSessionViolations(file: string, src: string): string[] {
  const out: string[] = [];
  let found = 0;
  for (const method of METHODS) {
    const re = new RegExp(`export\\s+async\\s+function\\s+${method}\\s*\\(`);
    const m = re.exec(src);
    if (!m) continue;
    found++;
    // тіло обробника: до наступного експортованого обробника
    const rest = src.slice(m.index + m[0].length);
    const next = rest.search(/\nexport\s+(async\s+)?function\s/);
    const body = next >= 0 ? rest.slice(0, next) : rest;
    let gate = body.search(DIRECT_GATE);
    const helper = body.search(HELPER_GATE);
    if (gate < 0 && helper >= 0 && DIRECT_GATE.test(src)) gate = helper;
    if (gate < 0) { out.push(`${file} ${method}: немає перевірки доступу`); continue; }
    const firstAwait = body.search(/\bawait\b/);
    const early = body.slice(0, gate);
    const bodyOk = BODY_BEFORE_GATE_ALLOWED.has(`${file} ${method}`);
    // `await context.params` перед гейтом допустимий (це лише розбір адреси)
    const onlyParamsBefore = !bodyOk && /^\s*[\s\S]*?\bawait\s+context\.params\b/.test(body.slice(0, firstAwait + 40)) && firstAwait < gate && !/\bawait\b/.test(body.slice(body.indexOf("context.params") + 14, gate));
    if (firstAwait !== gate && !bodyOk && !onlyParamsBefore) out.push(`${file} ${method}: перевірка доступу не перший await`);
    if (DB_OR_FETCH.test(early)) out.push(`${file} ${method}: звернення до БД/fetch до перевірки доступу`);
    if (!bodyOk && BODY_PARSE.test(early)) out.push(`${file} ${method}: тіло запиту розбирається до перевірки доступу`);
    if (!DENIAL_HANDLED.test(body.slice(gate))) out.push(`${file} ${method}: результат перевірки не оброблено`);
  }
  if (found === 0) out.push(`${file}: не знайдено жодного HTTP-обробника`);
  return out;
}

const paths = criticalRoutePaths(readFileSync("scripts/check-critical-api-security.mjs", "utf8"));
assert.ok(paths.length >= 30, `список критичних маршрутів підозріло малий: ${paths.length}`);

// 1) реальні маршрути
const violations: string[] = [];
for (const p of paths) violations.push(...noSessionViolations(p, readFileSync(p, "utf8")));
assert.deepEqual(violations, [], `маршрути, відкриті без сесії:\n - ${violations.join("\n - ")}`);

// 2) самоперевірка тесту: без неї «зелений» результат нічого не доводить
const good = `export async function GET(request: Request) {\n  const access = await authorize(P, { request });\n  if (!access.allowed) return access.response!;\n  const x = await getPrisma().a.findMany();\n}`;
assert.deepEqual(noSessionViolations("good", good), []);
const noGate = `export async function GET(request: Request) {\n  const x = await getPrisma().a.findMany();\n}`;
assert.ok(noSessionViolations("noGate", noGate).length > 0, "маршрут без authorize має провалити тест");
const dataFirst = `export async function POST(request: Request) {\n  const body = await request.json();\n  const access = await authorize(P, { request });\n  if (!access.allowed) return access.response!;\n}`;
assert.ok(noSessionViolations("dataFirst", dataFirst).length > 0, "читання тіла до authorize має провалити тест");
const ignored = `export async function GET(request: Request) {\n  const access = await authorize(P, { request });\n  return Response.json(await getPrisma().a.findMany());\n}`;
assert.ok(noSessionViolations("ignored", ignored).length > 0, "ігнорування результату authorize має провалити тест");

console.log(`SEC-14 no-session negative contract: OK (${paths.length} критичних маршрутів)`);
