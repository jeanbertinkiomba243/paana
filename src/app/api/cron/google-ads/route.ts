import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { processPendingAdsEnhancements } from "@/lib/google/service";

// Tâche planifiée (toutes les 5 à 15 min) : envoie les conversions améliorées Google Ads
// des commandes récentes. Protégée par CRON_SECRET (en-tête Authorization: Bearer …).
async function handle(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const summary = await processPendingAdsEnhancements();
  return NextResponse.json({ ok: true, ...summary });
}

export const GET = handle; // Vercel Cron appelle en GET
export const POST = handle;
