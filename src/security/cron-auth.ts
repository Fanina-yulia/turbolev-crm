import { createHash, timingSafeEqual } from "node:crypto";

/**
 * SEC-08: fail-closed перевірка службових секретів (cron / backfill).
 * Якщо жоден секрет не заданий у середовищі — доступ заборонено завжди.
 * User-Agent "vercel-cron" більше НЕ є підставою для доступу (його можна підробити).
 */

function digest(value: string) {
  return createHash("sha256").update(value, "utf8").digest();
}

export function secretsEqual(supplied: string, expected: string) {
  if (!supplied || !expected) return false;
  return timingSafeEqual(digest(supplied), digest(expected));
}

export function readBearerToken(headers: Pick<Headers, "get">) {
  return (headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
}

/** Повертає true лише якщо хоча б один секрет заданий І збігається з Bearer-токеном (або extra-заголовком). */
export function isServiceSecretAuthorized(
  headers: Pick<Headers, "get">,
  secrets: Array<string | undefined | null>,
  extraHeaderName?: string,
) {
  const configured = secrets.map((s) => (s || "").trim()).filter(Boolean);
  if (configured.length === 0) return false;
  const candidates = [readBearerToken(headers)];
  if (extraHeaderName) candidates.push((headers.get(extraHeaderName) || "").trim());
  let ok = false;
  for (const candidate of candidates) {
    for (const secret of configured) {
      if (secretsEqual(candidate, secret)) ok = true;
    }
  }
  return ok;
}
