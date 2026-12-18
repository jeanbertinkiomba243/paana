"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { clientIdFromGaCookie, gclidFromCookie, sessionCookieName, sessionIdFromCookie } from "@/lib/google/cookies";
import { sendGa4ServerEvent, shouldQueueAdsEnhancement } from "@/lib/google/service";
import { fbcFromClickId } from "@/lib/meta/capi";
import { purchaseEventId } from "@/lib/meta/events";
import { sendStoreEvent } from "@/lib/meta/service";
import { toMajor } from "@/lib/money";

export type CheckoutState = { error?: string } | undefined;

const schema = z.object({
  firstName: z.string().trim().min(1, "Prénom requis").max(80),
  lastName: z.string().trim().min(1, "Nom requis").max(80),
  email: z.email("E-mail invalide"),
  phone: z.string().trim().max(30).default(""),
  city: z.string().trim().max(80).default(""),
  address: z.string().trim().max(200).default(""),
  pageUrl: z.string().max(2000).default(""),
  items: z
    .string()
    .transform((s) => JSON.parse(s) as unknown)
    .pipe(
      z
        .array(z.object({ productId: z.string(), quantity: z.number().int().min(1).max(99) }))
        .min(1, "Panier vide")
        .max(50),
    ),
});

export async function placeOrder(storeSlug: string, _: CheckoutState, form: FormData): Promise<CheckoutState> {
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Formulaire invalide" };
  const data = parsed.data;

  const store = await db.store.findUnique({ where: { slug: storeSlug } });
  if (!store) return { error: "Boutique introuvable" };

  // Prix relus en base : le navigateur n'envoie que les identifiants et les quantités.
  const products = await db.product.findMany({
    where: { storeId: store.id, active: true, id: { in: data.items.map((i) => i.productId) } },
  });
  const lines = data.items.flatMap((i) => {
    const p = products.find((x) => x.id === i.productId);
    return p ? [{ product: p, quantity: i.quantity }] : [];
  });
  if (lines.length === 0) return { error: "Les produits du panier ne sont plus disponibles" };
  const totalMinor = lines.reduce((s, l) => s + l.product.priceMinor * l.quantity, 0);

  let order;
  for (let attempt = 0; ; attempt++) {
    const last = await db.order.findFirst({ where: { storeId: store.id }, orderBy: { number: "desc" } });
    try {
      order = await db.order.create({
        data: {
          storeId: store.id,
          number: (last?.number ?? 1000) + 1,
          email: data.email.toLowerCase(),
          phone: data.phone,
          firstName: data.firstName,
          lastName: data.lastName,
          city: data.city,
          address: data.address,
          totalMinor,
          currency: store.currency,
          metaPurchaseEventId: `pending.${crypto.randomUUID()}`,
          items: {
            create: lines.map((l) => ({
              productId: l.product.id,
              title: l.product.title,
              unitPriceMinor: l.product.priceMinor,
              quantity: l.quantity,
            })),
          },
        },
      });
      break;
    } catch (err) {
      if (attempt >= 4) throw err; // conflit de numéro de commande : on réessaie
    }
  }
  const eventId = purchaseEventId(order.id);

  // Purchase côté serveur (Conversions API) avec le même event_id que le pixel de la page de remerciement.
  const h = await headers();
  const jar = await cookies();
  const pageUrl = data.pageUrl.startsWith("http") ? data.pageUrl : `${env.appUrl}/s/${store.slug}/checkout`;
  let fbclid: string | null = null;
  let gclidParam: string | null = null;
  try {
    const u = new URL(pageUrl);
    fbclid = u.searchParams.get("fbclid");
    gclidParam = u.searchParams.get("gclid");
  } catch {}

  // Google : identifiants du visiteur (cookies posés par gtag.js sur la boutique).
  const googleClientId = clientIdFromGaCookie(jar.get("_ga")?.value);
  const googleGclid = gclidFromCookie(jar.get("_gcl_aw")?.value) ?? gclidParam ?? undefined;
  await db.order.update({
    where: { id: order.id },
    data: {
      metaPurchaseEventId: eventId,
      googleClientId,
      googleGclid,
      // La conversion améliorée Google Ads part plus tard (après la conversion du tag), via /api/cron/google-ads.
      googleAdsUpload: (await shouldQueueAdsEnhancement(store.id)) ? "PENDING" : "NONE",
    },
  });
  await sendStoreEvent(store.id, {
    eventName: "Purchase",
    eventId,
    eventSourceUrl: pageUrl,
    user: {
      email: data.email,
      phone: data.phone,
      firstName: data.firstName,
      lastName: data.lastName,
      city: data.city,
      externalId: data.email.toLowerCase(),
      clientIp: h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || undefined,
      userAgent: h.get("user-agent") ?? undefined,
      fbp: jar.get("_fbp")?.value,
      fbc: jar.get("_fbc")?.value ?? fbcFromClickId(fbclid),
    },
    customData: {
      currency: store.currency,
      value: toMajor(totalMinor, store.currency),
      order_id: order.id,
      content_type: "product",
      content_ids: lines.map((l) => l.product.id),
      contents: lines.map((l) => ({
        id: l.product.id,
        quantity: l.quantity,
        item_price: toMajor(l.product.priceMinor, store.currency),
      })),
      num_items: lines.reduce((s, l) => s + l.quantity, 0),
    },
  });

  // Purchase GA4 côté serveur (Measurement Protocol) vers le flux GA4 DE LA BOUTIQUE.
  const g = await db.googleConnection.findUnique({ where: { storeId: store.id }, select: { ga4MeasurementId: true } });
  await sendGa4ServerEvent(store.id, {
    name: "purchase",
    ref: order.id,
    clientId: googleClientId,
    sessionId: g?.ga4MeasurementId ? sessionIdFromCookie(jar.get(sessionCookieName(g.ga4MeasurementId))?.value) : undefined,
    email: data.email,
    phone: data.phone,
    params: {
      currency: store.currency,
      value: toMajor(totalMinor, store.currency),
      transaction_id: order.id,
      items: lines.map((l) => ({
        item_id: l.product.id,
        item_name: l.product.title,
        price: toMajor(l.product.priceMinor, store.currency),
        quantity: l.quantity,
      })),
    },
  });

  redirect(`/s/${store.slug}/orders/${order.id}`);
}
