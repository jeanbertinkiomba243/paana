import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { fbcFromClickId } from "@/lib/meta/capi";
import { BROWSER_EVENTS } from "@/lib/meta/events";
import { sendStoreEvent } from "@/lib/meta/service";

// Relais Conversions API pour les événements déclenchés dans le navigateur.
// Le navigateur envoie le même event_id au pixel et ici : Meta garde un seul événement.
// Purchase n'est PAS accepté ici : il part du serveur à la création de la commande
// (montant lu en base, impossible à falsifier depuis le navigateur).

const schema = z.object({
  storeSlug: z.string().min(1).max(80),
  eventName: z.enum(BROWSER_EVENTS),
  eventId: z.string().min(8).max(120),
  eventSourceUrl: z.url().max(2000),
  customData: z
    .object({
      currency: z.string().length(3).optional(),
      value: z.number().nonnegative().max(1e9).optional(),
      content_ids: z.array(z.string().max(64)).max(50).optional(),
      content_type: z.literal("product").optional(),
      content_name: z.string().max(200).optional(),
      contents: z
        .array(z.object({ id: z.string().max(64), quantity: z.number().int().min(1).max(999), item_price: z.number() }))
        .max(50)
        .optional(),
      num_items: z.number().int().min(0).max(9999).optional(),
    })
    .optional(),
});

export async function POST(req: NextRequest) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false }, { status: 400 });
  const body = parsed.data;

  const store = await db.store.findUnique({ where: { slug: body.storeSlug }, select: { id: true } });
  if (!store) return NextResponse.json({ ok: false }, { status: 404 });

  const fbclid = new URL(body.eventSourceUrl).searchParams.get("fbclid");
  const fbcCookie = req.cookies.get("_fbc")?.value;
  const fbc = fbcCookie ?? fbcFromClickId(fbclid);
  const ok = await sendStoreEvent(store.id, {
    eventName: body.eventName,
    eventId: body.eventId,
    eventSourceUrl: body.eventSourceUrl,
    customData: body.customData,
    user: {
      clientIp: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || undefined,
      userAgent: req.headers.get("user-agent") ?? undefined,
      fbp: req.cookies.get("_fbp")?.value,
      fbc,
    },
  });
  const res = NextResponse.json({ ok });
  // Garde le clic publicitaire (fbclid) pour les pages suivantes et l'achat, même si le pixel est bloqué.
  if (!fbcCookie && fbc) {
    res.cookies.set("_fbc", fbc, { maxAge: 90 * 86400, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" });
  }
  return res;
}
