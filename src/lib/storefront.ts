import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { db } from "./db";
import { resolveTheme } from "./theme";

/** Boutique publique + pixel choisi par SON marchand (jamais celui d'un autre). */
export const getStorefront = cache(async (slug: string) => {
  const store = await db.store.findUnique({
    where: { slug },
    include: { metaConnection: { select: { pixelId: true } } },
  });
  if (!store) notFound();
  return {
    ...store,
    pixelId: store.metaConnection?.pixelId ?? null,
    theme: resolveTheme(store.themeId, store.themeSettings),
  };
});
