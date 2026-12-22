import { enforceRequestRateLimit, requestRateLimitHeaders } from "@/src/security/request-rate-limit";

/**
 * SEC-09: per-user budget for routes that call paid/external lookup providers
 * (NHTSA vPIC, MVS open data). Must be called AFTER authorize(); the identity is the
 * session user id, never a value from the request. Returns a 429 response when the budget
 * is spent, otherwise null. Infrastructure errors are not hidden: they surface as 503.
 */
export async function enforceLookupRateLimit(
  request: Request,
  userId: string | null | undefined,
  budget: { bucketKey: string; limit: number; windowSeconds: number },
): Promise<Response | null> {
  try {
    const rate = await enforceRequestRateLimit(request, { ...budget, identity: userId ?? "unknown" });
    if (rate.allowed) return null;
    return Response.json(
      { ok: false, error: "RATE_LIMITED", message: "Забагато запитів. Спробуйте трохи пізніше." },
      { status: 429, headers: requestRateLimitHeaders(rate) },
    );
  } catch (error) {
    console.error("lookup rate limit unavailable", error instanceof Error ? error.message : "unknown error");
    return Response.json({ ok: false, error: "RATE_LIMIT_UNAVAILABLE" }, { status: 503 });
  }
}
