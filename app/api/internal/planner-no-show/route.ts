import { NextRequest, NextResponse } from "next/server";
import { isServiceSecretAuthorized } from "@/src/security/cron-auth";
import { markExpiredBookedAppointmentsAsNoShow } from "@/src/services/planner-no-show.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(request: NextRequest) {
  return isServiceSecretAuthorized(request.headers, [process.env.CRON_SECRET]);
}

function hidden() {
  return NextResponse.json(
    { ok: false },
    { status: 404, headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) return hidden();

  try {
    const limit = Number(request.nextUrl.searchParams.get("limit") || "250");
    const result = await markExpiredBookedAppointmentsAsNoShow(new Date(), limit);

    return NextResponse.json(
      { ok: true, ...result },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("planner no-show worker failed", error);
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Не вдалося оновити неприбулі записи.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
