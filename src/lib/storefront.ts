import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { db } from "./db";
import { adsTagId, type StoreGoogleTags } from "./google/events";
import { resolveTheme } from "./theme";

/** Boutique publique + pixel Meta et balises Google choisis par SON marchand (jamais ceux d'un autre). */
export const getStorefront = cache(async (slug: string) => {
  const store = await db.store.findUnique({
    where: { slug },
    include: {
      metaConnection: { select: { pixelId: true } },
      googleConnection: {
        select: { ga4MeasurementId: true, ga4ApiSecretEnc: true, ga4ServerEnabled: true, adsSendTo: true },
      },
    },
  });
  if (!store) notFound();
  const { metaConnection, googleConnection: g, ...rest } = store;
  const google: StoreGoogleTags = {
    measurementId: g?.ga4MeasurementId ?? null,
    adsSendTo: g?.adsSendTo ?? null,
    ga4ServerPurchase: Boolean(g?.ga4MeasurementId && g.ga4ApiSecretEnc && g.ga4ServerEnabled),
  };
  return {
    ...rest,
    pixelId: metaConnection?.pixelId ?? null,
    google,
    adsTagId: adsTagId(google.adsSendTo),
    theme: resolveTheme(store.themeId, store.themeSettings),
  };
});
