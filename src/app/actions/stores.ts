"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireOwnedStore, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { CURRENCIES, slugify, toMinor } from "@/lib/money";

const RESERVED = new Set(["api", "admin", "dashboard", "login", "signup", "paana"]);

export async function createStore(form: FormData) {
  const user = await requireUser();
  const data = z
    .object({ name: z.string().trim().min(2).max(80), currency: z.enum(CURRENCIES) })
    .parse(Object.fromEntries(form));
  let base = slugify(data.name) || "boutique";
  if (RESERVED.has(base)) base = `${base}-shop`;
  let slug = base;
  for (let i = 2; await db.store.findUnique({ where: { slug } }); i++) slug = `${base}-${i}`;
  const store = await db.store.create({ data: { ownerId: user.id, name: data.name, slug, currency: data.currency } });
  redirect(`/dashboard/stores/${store.id}`);
}

export async function createProduct(storeId: string, form: FormData) {
  const { store } = await requireOwnedStore(storeId);
  const data = z
    .object({
      title: z.string().trim().min(1).max(120),
      price: z.coerce.number().nonnegative().max(1e9),
      description: z.string().max(5000).default(""),
      imageUrl: z.union([z.url(), z.literal("")]).default(""),
    })
    .parse(Object.fromEntries(form));
  const base = slugify(data.title) || "produit";
  let slug = base;
  for (let i = 2; await db.product.findUnique({ where: { storeId_slug: { storeId, slug } } }); i++) slug = `${base}-${i}`;
  await db.product.create({
    data: {
      storeId,
      slug,
      title: data.title,
      description: data.description,
      priceMinor: toMinor(data.price, store.currency),
      imageUrl: data.imageUrl || null,
    },
  });
  revalidatePath(`/dashboard/stores/${storeId}`);
}

export async function deleteProduct(storeId: string, productId: string) {
  await requireOwnedStore(storeId);
  await db.product.deleteMany({ where: { id: productId, storeId } });
  revalidatePath(`/dashboard/stores/${storeId}`);
}
