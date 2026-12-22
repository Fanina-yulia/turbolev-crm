import { NextRequest, NextResponse } from "next/server";
import { isServiceSecretAuthorized } from "@/src/security/cron-auth";
import {
  enqueueMissingVehicleImages,
  processQueuedVehicleImages,
} from "@/src/services/vehicle-images/vehicle-image-queue.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorized(request: NextRequest) {
  return isServiceSecretAuthorized(
    request.headers,
    [process.env.VEHICLE_IMAGE_BACKFILL_TOKEN, process.env.CRON_SECRET],
    "x-backfill-token",
  );
}

function hidden() {
  return NextResponse.json({ ok: false }, { status: 404, headers: { "Cache-Control": "no-store" } });
}

async function run(request: NextRequest) {
  if (!authorized(request)) return hidden();
  const requested = Number(request.nextUrl.searchParams.get("limit") || "8");
  const enqueued = await enqueueMissingVehicleImages(requested);
  const processed = await processQueuedVehicleImages(Math.min(requested, 4));
  return NextResponse.json({ ok: true, enqueued, processed }, { headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: NextRequest) {
  try {
    return await run(request);
  } catch (error) {
    console.error("vehicle image queue worker failed", error);
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Не вдалося обробити чергу зображень." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    return await run(request);
  } catch (error) {
    console.error("vehicle image queue worker failed", error);
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Не вдалося обробити чергу зображень." }, { status: 500 });
  }
}
