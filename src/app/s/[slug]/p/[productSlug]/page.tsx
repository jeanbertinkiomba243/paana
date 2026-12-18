import { notFound } from "next/navigation";
import { AddToCartButton } from "@/components/storefront";
import { TrackOnMount } from "@/components/tracking";
import { db } from "@/lib/db";
import { formatMoney, toMajor } from "@/lib/money";
import { getStorefront } from "@/lib/storefront";

export default async function ProductPage({ params }: { params: Promise<{ slug: string; productSlug: string }> }) {
  const { slug, productSlug } = await params;
  const store = await getStorefront(slug);
  const product = await db.product.findUnique({ where: { storeId_slug: { storeId: store.id, slug: productSlug } } });
  if (!product || !product.active) notFound();
  const price = toMajor(product.priceMinor, store.currency);

  return (
    <div className="grid gap-8 md:grid-cols-2">
      <TrackOnMount
        name="ViewContent"
        data={{
          content_ids: [product.id],
          content_type: "product",
          content_name: product.title,
          currency: store.currency,
          value: price,
        }}
      />
      {product.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={product.imageUrl} alt={product.title} className="w-full rounded-xl object-cover" />
      ) : (
        <div className="aspect-square w-full rounded-xl bg-zinc-100" />
      )}
      <div className="space-y-4">
        <h1 className="text-3xl font-semibold">{product.title}</h1>
        <p className="text-xl">{formatMoney(product.priceMinor, store.currency)}</p>
        <p className="whitespace-pre-line text-zinc-600">{product.description}</p>
        <AddToCartButton
          storeSlug={store.slug}
          currency={store.currency}
          product={{ id: product.id, title: product.title, priceMinor: product.priceMinor }}
        />
      </div>
    </div>
  );
}
